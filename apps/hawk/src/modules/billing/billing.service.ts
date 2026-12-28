import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { PlanTier, SubscriptionStatus, Team } from '@calamo/db';
import {
  BillingCurrency,
  ChangePlanResponseDto,
  DowngradeEligibilityResponseDto,
  FulfillCheckoutResponseDto,
  LIVE_SUBSCRIPTION_STATUSES,
  ProjectDowngradeCheckDto,
  planLimits,
} from '@calamo/shared';
import { appEnv } from 'src/config/env';
import { STRIPE_PRICES_BY_CURRENCY } from 'src/constants/stripe';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { NeonService } from 'src/modules/shared/neon.service';
import { readRecordCount } from 'src/modules/shared/helpers/knex-record-counter';
import { PlanMigrationProducerService } from 'src/modules/plan-migration/plan-migration-producer.service';
import { EmailService } from 'src/modules/email/email.service';
import { BillingMetadata, readBillingMetadata } from './billing.types';
import { StripeService } from './stripe.service';
import { currencyOfSubscription } from './subscription-currency';
import type {
  StripeCheckoutSession,
  StripeEvent,
  StripeInvoice,
  StripeSubscription,
} from './stripe.types';

/** Ordered rank for each plan tier. Higher = more features. Adding a new PlanTier here is a compile error if omitted. */
const PLAN_RANK: Record<PlanTier, number> = {
  [PlanTier.BASE]: 0,
  [PlanTier.PRO]: 1,
};

/** Stripe subscription status (lowercase) → our enum. Excludes `trialing`. */
const STRIPE_STATUS_MAP: Record<string, SubscriptionStatus> = {
  active: SubscriptionStatus.ACTIVE,
  past_due: SubscriptionStatus.PAST_DUE,
  paused: SubscriptionStatus.PAUSED,
  canceled: SubscriptionStatus.CANCELED,
  incomplete: SubscriptionStatus.INCOMPLETE,
  incomplete_expired: SubscriptionStatus.INCOMPLETE_EXPIRED,
  unpaid: SubscriptionStatus.UNPAID,
};

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
    private readonly neon: NeonService,
    private readonly knex: KnexService,
    private readonly migrationProducer: PlanMigrationProducerService,
    private readonly email: EmailService,
  ) {}

  async createCheckout(
    teamId: string,
    plan: PlanTier,
    currency: BillingCurrency = 'usd',
  ): Promise<string> {
    const team = await this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
    });

    // Don't let a team with a live subscription start a second one — that would
    // double-bill. Includes plan-transition states which also hold a live sub.
    if (
      team.stripeSubscriptionId &&
      LIVE_SUBSCRIPTION_STATUSES.includes(team.subscriptionStatus)
    ) {
      throw new ConflictException({
        code: 'SUBSCRIPTION_EXISTS',
        message: 'This team already has a subscription. Manage it in billing.',
      });
    }

    const webOrigin = appEnv.WEB_ORIGIN;
    const metadata: BillingMetadata = { teamId, plan };

    const session = await this.stripe.createCheckoutSession({
      mode: 'subscription',
      line_items: this.lineItemsForPlan(plan, currency),
      adaptive_pricing: { enabled: currency === 'usd' },
      success_url: `${webOrigin}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${webOrigin}/billing/cancel?teamId=${teamId}`,
      metadata,
      subscription_data: { metadata },
      ...(team.stripeCustomerId ? { customer: team.stripeCustomerId } : {}),
    });

    if (!session.url) {
      this.logger.error(
        `Checkout session ${session.id} created without a URL for team ${teamId}`,
      );
      throw new InternalServerErrorException(
        'Could not start checkout. Please try again.',
      );
    }
    return session.url;
  }

  /** Stripe billing portal — change card, switch plan, cancel, pause. */
  async createPortal(teamId: string): Promise<string> {
    const team = await this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
    });
    if (!team.stripeCustomerId) {
      throw new BadRequestException('This team has no billing account yet.');
    }
    return this.stripe.createPortalSession(
      team.stripeCustomerId,
      `${appEnv.WEB_ORIGIN}/billing`,
    );
  }

  /**
   * Idempotent: safe to call multiple times for the same session. Invoked both
   * by the webhook and by the success-page redirect, which can race.
   */
  async fulfillCheckout(
    sessionId: string,
  ): Promise<FulfillCheckoutResponseDto> {
    const session = await this.stripe.retrieveCheckoutSession(sessionId);
    const metadata = readBillingMetadata(session.metadata);
    if (!metadata) {
      throw new BadRequestException('Checkout session is missing metadata');
    }

    if (session.payment_status !== 'paid') {
      return new FulfillCheckoutResponseDto('pending', null, metadata.teamId);
    }

    const team = await this.prisma.team.findUniqueOrThrow({
      where: { id: metadata.teamId },
    });

    const subscriptionId = this.idOf(session.subscription);
    if (team.stripeSubscriptionId === subscriptionId) {
      return new FulfillCheckoutResponseDto('fulfilled', team.plan, team.id);
    }

    const updated = await this.prisma.team.update({
      where: { id: metadata.teamId },
      data: {
        plan: metadata.plan,
        stripeCustomerId: this.idOf(session.customer),
        stripeSubscriptionId: subscriptionId,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
      },
    });

    if (metadata.plan !== PlanTier.BASE) {
      await this.provisionNeonIfNeeded(updated);
      await this.enqueueMigrateToNeon(updated.id);
    }

    return new FulfillCheckoutResponseDto(
      'fulfilled',
      updated.plan,
      updated.id,
    );
  }

  /**
   * Switch a team's plan by reconciling the Stripe subscription line items.
   * Immediately sets the team's status to PENDING_MOVING_TO_* before calling
   * Stripe. The final state is driven by webhooks:
   * - `pending_update_applied` → ACTIVE + new plan (upgrades via always_invoice)
   * - `pending_update_expired` → ERROR_MOVING_TO_*
   * - `subscription.updated` (no pending_update) → ACTIVE + plan (downgrades)
   */
  async changePlan(
    teamId: string,
    targetPlan: PlanTier,
  ): Promise<ChangePlanResponseDto> {
    const team = await this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
    });

    if (
      !team.stripeSubscriptionId ||
      !LIVE_SUBSCRIPTION_STATUSES.includes(team.subscriptionStatus)
    ) {
      throw new BadRequestException(
        'No active subscription to change. Subscribe first.',
      );
    }
    if (
      team.subscriptionStatus === SubscriptionStatus.PENDING_MOVING_TO_PRO ||
      team.subscriptionStatus === SubscriptionStatus.PENDING_MOVING_TO_BASE
    ) {
      throw new ConflictException({
        code: 'PLAN_CHANGE_PENDING',
        message: 'A plan change is already in progress.',
      });
    }
    if (team.plan === targetPlan) {
      throw new ConflictException({
        code: 'PLAN_UNCHANGED',
        message: 'Team is already on the requested plan.',
      });
    }

    if (PLAN_RANK[targetPlan] < PLAN_RANK[team.plan]) {
      const eligibility = await this.computeDowngradeEligibility(teamId);
      if (!eligibility.eligible) {
        throw new ConflictException({
          code: 'DOWNGRADE_NOT_ELIGIBLE',
          message:
            'Downgrade blocked: reduce projects or row counts to fit the BASE plan limits.',
        });
      }
    }

    const pendingStatus =
      targetPlan === PlanTier.PRO
        ? SubscriptionStatus.PENDING_MOVING_TO_PRO
        : SubscriptionStatus.PENDING_MOVING_TO_BASE;

    await this.prisma.team.update({
      where: { id: teamId },
      data: { subscriptionStatus: pendingStatus },
    });

    try {
      const sub = await this.stripe.retrieveSubscription(
        team.stripeSubscriptionId,
      );
      const deleteItems = sub.items.data.map((item) => ({
        id: item.id,
        deleted: true as const,
      }));
      await this.stripe.updateSubscription(
        team.stripeSubscriptionId,
        [
          ...deleteItems,
          ...this.lineItemsForPlan(targetPlan, currencyOfSubscription(sub)),
        ],
        targetPlan === PlanTier.PRO ? 'always_invoice' : 'create_prorations',
      );
      await this.stripe.updateSubscriptionMetadata(team.stripeSubscriptionId, {
        teamId: team.id,
        plan: targetPlan,
      });
    } catch (error) {
      await this.prisma.team.update({
        where: { id: teamId },
        data: { subscriptionStatus: team.subscriptionStatus },
      });
      throw error;
    }

    return new ChangePlanResponseDto(targetPlan);
  }

  async handleWebhookEvent(event: StripeEvent): Promise<void> {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await this.fulfillCheckout(
          (event.data.object as StripeCheckoutSession).id,
        );
        break;
      case 'customer.subscription.updated':
        await this.syncSubscription(event.data.object as StripeSubscription);
        break;
      case 'customer.subscription.deleted':
        await this.deactivateSubscription(
          event.data.object as StripeSubscription,
        );
        break;
      case 'customer.subscription.pending_update_applied':
        await this.applyPendingUpdate(event.data.object as StripeSubscription);
        break;
      case 'customer.subscription.pending_update_expired':
        await this.expirePendingUpdate(event.data.object as StripeSubscription);
        break;
      case 'invoice.payment_failed':
        await this.markPaymentFailed(event.data.object as StripeInvoice);
        break;
      default:
        // Unhandled event types are acknowledged with 200 and ignored.
        break;
    }
  }

  private async syncSubscription(
    subscription: StripeSubscription,
  ): Promise<void> {
    // Re-fetch to avoid acting on a stale payload when events arrive out of order.
    const fresh = await this.stripe.retrieveSubscription(subscription.id);
    const isActive = fresh.status === 'active';

    // When Stripe reports active + a pending_update, the plan change payment is
    // still in flight — skip and let pending_update_applied/expired drive state.
    // Any non-active status (past_due, canceled, etc.) bypasses this: the
    // subscription itself has a problem that must be reflected immediately.
    if (fresh.pending_update && isActive) return;

    const team = await this.findTeamForSubscription(fresh);
    if (!team) return;

    // Error states persist until the user retries via changePlan — but only
    // when Stripe is still active. A non-active event (e.g. renewal past_due
    // while a plan change was pending) must overwrite the error.
    const isErrorState =
      team.subscriptionStatus === SubscriptionStatus.ERROR_MOVING_TO_PRO ||
      team.subscriptionStatus === SubscriptionStatus.ERROR_MOVING_TO_BASE;
    if (isErrorState && isActive) return;

    // Plan is only committed when Stripe confirms active status — a generic
    // subscription.updated can fire for past_due, paused, etc. where the plan
    // has not actually changed.
    await this.applySubscriptionUpdate({
      team,
      fresh,
      status: this.mapStatus(fresh.status),
      changePlanPaymentConfirmed: false,
    });
  }

  /** Fired when a pending subscription update is successfully paid and applied. */
  private async applyPendingUpdate(
    subscription: StripeSubscription,
  ): Promise<void> {
    // Re-fetch to avoid acting on a stale payload when events arrive out of order.
    const fresh = await this.stripe.retrieveSubscription(subscription.id);
    const team = await this.findTeamForSubscription(fresh);
    if (!team) return;
    const mappedStatus = this.mapStatus(fresh.status);
    // Only fall back to ACTIVE when the team is in a transition state —
    // pending_update_applied means payment succeeded, so ACTIVE is correct.
    // For teams already in a stable state, leave subscriptionStatus untouched
    // if the Stripe status doesn't map (preserves the existing value).
    const isTransitionState =
      team.subscriptionStatus === SubscriptionStatus.PENDING_MOVING_TO_PRO ||
      team.subscriptionStatus === SubscriptionStatus.PENDING_MOVING_TO_BASE ||
      team.subscriptionStatus === SubscriptionStatus.ERROR_MOVING_TO_PRO ||
      team.subscriptionStatus === SubscriptionStatus.ERROR_MOVING_TO_BASE;
    const status =
      mappedStatus ??
      (isTransitionState ? SubscriptionStatus.ACTIVE : undefined);

    // Payment confirmed — plan is always committed regardless of the mapped status.
    await this.applySubscriptionUpdate({
      team,
      fresh,
      status,
      changePlanPaymentConfirmed: true,
    });
  }

  /**
   * Persists plan/status/period from a Stripe subscription and triggers
   * migration if the plan changed direction.
   *
   * changePlanPaymentConfirmed: true  — plan is always written (pending_update_applied)
   * changePlanPaymentConfirmed: false — plan is only written when status is ACTIVE
   *                          (subscription.updated fires for non-active states too)
   */
  private async applySubscriptionUpdate({
    team,
    fresh,
    status,
    changePlanPaymentConfirmed,
  }: {
    team: Team;
    fresh: StripeSubscription;
    status: SubscriptionStatus | undefined;
    changePlanPaymentConfirmed: boolean;
  }): Promise<void> {
    const newPlan = this.planFromSubscription(fresh);
    const period = this.periodFromSubscription(fresh);
    const planCommitted =
      changePlanPaymentConfirmed || status === SubscriptionStatus.ACTIVE;
    const isUpgrade =
      planCommitted && PLAN_RANK[newPlan] > PLAN_RANK[team.plan];
    const isDowngrade =
      planCommitted && PLAN_RANK[newPlan] < PLAN_RANK[team.plan];

    const updated = await this.prisma.team.update({
      where: { id: team.id },
      data: {
        ...(status ? { subscriptionStatus: status } : {}),
        ...(planCommitted ? { plan: newPlan } : {}),
        ...(period
          ? { stripePeriodStart: period.start, stripePeriodEnd: period.end }
          : {}),
      },
    });

    if (isUpgrade) {
      await this.provisionNeonIfNeeded(updated);
      await this.enqueueMigrateToNeon(updated.id);
    }
    if (isDowngrade) {
      await this.enqueueMigrateToShared(team.id);
    }
  }

  /** Fired when a pending subscription update expires without being paid. */
  private async expirePendingUpdate(
    subscription: StripeSubscription,
  ): Promise<void> {
    // Re-fetch to avoid acting on a stale payload when events arrive out of order.
    const fresh = await this.stripe.retrieveSubscription(subscription.id);
    const team = await this.findTeamForSubscription(fresh);
    if (!team) return;

    const errorStatus =
      team.subscriptionStatus === SubscriptionStatus.PENDING_MOVING_TO_PRO
        ? SubscriptionStatus.ERROR_MOVING_TO_PRO
        : team.subscriptionStatus === SubscriptionStatus.PENDING_MOVING_TO_BASE
          ? SubscriptionStatus.ERROR_MOVING_TO_BASE
          : null;

    if (!errorStatus) {
      this.logger.warn(
        `pending_update_expired for team ${team.id} in unexpected status ${team.subscriptionStatus}`,
      );
      return;
    }

    await this.prisma.team.update({
      where: { id: team.id },
      data: { subscriptionStatus: errorStatus },
    });
  }

  private async deactivateSubscription(
    subscription: StripeSubscription,
  ): Promise<void> {
    const team = await this.findTeamForSubscription(subscription);
    if (!team) return;
    await this.prisma.team.update({
      where: { id: team.id },
      data: { subscriptionStatus: SubscriptionStatus.CANCELED },
    });
  }

  private async markPaymentFailed(invoice: StripeInvoice): Promise<void> {
    const subscriptionId = this.idOf(
      (invoice as { subscription?: string | { id: string } | null })
        .subscription,
    );
    if (!subscriptionId) return;
    // Re-fetch to avoid acting on a stale payload when events arrive out of order.
    // If payment was retried and succeeded before this event was processed, the
    // fresh subscription status will reflect that (e.g. active) rather than PAST_DUE.
    const subscription = await this.stripe.retrieveSubscription(subscriptionId);
    const team = await this.prisma.team.findFirst({
      where: { stripeSubscriptionId: subscriptionId },
    });
    if (!team) return;
    const status = this.mapStatus(subscription.status);
    if (!status) return;
    await this.prisma.team.update({
      where: { id: team.id },
      data: { subscriptionStatus: status },
    });
  }

  private async provisionNeonIfNeeded(team: Team): Promise<void> {
    if (appEnv.NODE_ENV !== 'production' || team.neonDatabaseUrl) return;
    try {
      const neonDb = await this.neon.createDatabase(team.slug);
      await this.prisma.team.update({
        where: { id: team.id },
        data: {
          neonDatabaseId: neonDb.databaseId,
          neonDatabaseUrl: neonDb.connectionUrl,
        },
      });
    } catch (error) {
      await this.email.sendNeonProvisioningFailureAlert(team.id, error);
      throw error;
    }
  }

  private async findTeamForSubscription(
    subscription: StripeSubscription,
  ): Promise<Team | null> {
    const metadata = readBillingMetadata(subscription.metadata);
    if (metadata) {
      const team = await this.prisma.team.findUnique({
        where: { id: metadata.teamId },
      });
      if (team) return team;
    }
    return this.prisma.team.findFirst({
      where: { stripeSubscriptionId: subscription.id },
    });
  }

  private lineItemsForPlan(
    plan: PlanTier,
    currency: BillingCurrency,
  ): Array<{ price: string; quantity?: number }> {
    const prices = STRIPE_PRICES_BY_CURRENCY[currency];
    if (plan === PlanTier.PRO) {
      return [
        { price: prices.PRO_FLAT, quantity: 1 },
        { price: prices.METER_RUNS },
        { price: prices.METER_ROWS },
      ];
    }
    return [{ price: prices.BASE_FLAT, quantity: 1 }];
  }

  private periodFromSubscription(
    subscription: StripeSubscription,
  ): { start: Date; end: Date } | undefined {
    const item = subscription.items.data[0];
    if (item?.current_period_start == null || item?.current_period_end == null)
      return undefined;
    return {
      start: new Date(item.current_period_start * 1000),
      end: new Date(item.current_period_end * 1000),
    };
  }

  private planFromSubscription(subscription: StripeSubscription): PlanTier {
    const proPriceIds = Object.values(STRIPE_PRICES_BY_CURRENCY).map(
      (prices) => prices.PRO_FLAT,
    );
    const hasProPrice = subscription.items.data.some((item) =>
      proPriceIds.includes(item.price.id),
    );
    return hasProPrice ? PlanTier.PRO : PlanTier.BASE;
  }

  /**
   * Maps a Stripe subscription status to our enum. Our own states
   * (BILLING_AND_TRIAL_UNSET, TRIALING, TRIAL_EXPIRED) are intentionally absent
   * — they're never derived from a Stripe event. Returns undefined for any
   * unmapped status so the caller leaves the current value untouched.
   */
  private mapStatus(status: string): SubscriptionStatus | undefined {
    const mapped = STRIPE_STATUS_MAP[status];
    if (!mapped) {
      this.logger.warn(`Unmapped Stripe subscription status: ${status}`);
      return;
    }
    return mapped;
  }

  /** Stripe fields are `string | { id } | null`; normalize to the id string. */
  private idOf(
    value: string | { id: string } | null | undefined,
  ): string | null {
    if (!value) return null;
    return typeof value === 'string' ? value : value.id;
  }

  async checkDowngradeEligibility(
    teamId: string,
  ): Promise<DowngradeEligibilityResponseDto> {
    return this.computeDowngradeEligibility(teamId);
  }

  private async computeDowngradeEligibility(
    teamId: string,
  ): Promise<DowngradeEligibilityResponseDto> {
    const { maxProjects, maxRecordsPerProject } = planLimits(PlanTier.BASE);

    const projects = await this.prisma.project.findMany({
      where: { teamId },
      select: {
        id: true,
        slug: true,
        neonDatabaseUrl: true,
        team: { select: { neonDatabaseUrl: true } },
      },
    });

    const projectChecks = await Promise.all(
      projects.map(async (project) => {
        const rowCount = await this.knex.withProject(
          {
            id: project.id,
            neonDatabaseUrl: project.neonDatabaseUrl,
            teamNeonDatabaseUrl: project.team.neonDatabaseUrl,
          },
          (db) => readRecordCount(db.knex, db.prodSchemaName),
        );
        const eligible = rowCount <= maxRecordsPerProject;
        return new ProjectDowngradeCheckDto(
          project.id,
          project.slug,
          rowCount,
          maxRecordsPerProject,
          eligible,
        );
      }),
    );

    const eligible =
      projects.length <= maxProjects && projectChecks.every((p) => p.eligible);
    return new DowngradeEligibilityResponseDto(
      eligible,
      projects.length,
      maxProjects,
      projectChecks,
    );
  }

  /**
   * Enqueue BASE→PRO migration jobs for all projects in the team.
   * Called after the team's Neon DB is provisioned.
   */
  private async enqueueMigrateToNeon(teamId: string): Promise<void> {
    // Atomic guard: only the first caller wins when both applyPendingUpdate and
    // syncSubscription fire for the same upgrade event.
    const claimed = await this.prisma.team.updateMany({
      where: { id: teamId, migrationStatus: 'IDLE' },
      data: { migrationStatus: 'MIGRATING' },
    });
    if (claimed.count === 0) {
      this.logger.log(
        `Team ${teamId} already migrating to Neon — skipping duplicate enqueue`,
      );
      return;
    }

    await this.migrationProducer.enqueueMigrateToNeon({ teamId });
    this.logger.log(`Enqueued BASE→PRO migration for team ${teamId}`);
  }

  /**
   * Enqueue PRO→BASE migration jobs for all projects in the team.
   * Checks that the team is within BASE plan limits before enqueuing.
   * If limits are exceeded, sets migrationStatus = STUCK and logs an error.
   */
  private async enqueueMigrateToShared(teamId: string): Promise<void> {
    const claimed = await this.prisma.team.updateMany({
      where: { id: teamId, migrationStatus: 'IDLE' },
      data: { migrationStatus: 'MIGRATING' },
    });
    if (claimed.count === 0) {
      this.logger.log(
        `Team ${teamId} already migrating to shared — skipping duplicate enqueue`,
      );
      return;
    }

    const eligibility = await this.computeDowngradeEligibility(teamId);
    if (!eligibility.eligible) {
      this.logger.error(
        `Team ${teamId} does not meet BASE limits — downgrade triggered outside changePlan. Resetting to IDLE.`,
      );
      await this.prisma.team.update({
        where: { id: teamId },
        data: { migrationStatus: 'IDLE' },
      });
      return;
    }

    await this.migrationProducer.enqueueMigrateToShared({ teamId });
    this.logger.log(`Enqueued PRO→BASE migration for team ${teamId}`);
  }
}
