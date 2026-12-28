import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { PlanTier, SubscriptionStatus } from '@calamo/db';
import { LIVE_SUBSCRIPTION_STATUSES } from '@calamo/shared';
import { createTestApp } from '../../test-setup';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { BillingService } from '../../../src/modules/billing/billing.service';
import { StripeService } from '../../../src/modules/billing/stripe.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';
import {
  STRIPE_PRICES,
  STRIPE_PRICES_BY_CURRENCY,
} from '../../../src/constants/stripe';

interface CheckoutParams {
  line_items: Array<{ price: string; quantity?: number }>;
  metadata: Record<string, string>;
  customer?: string;
  adaptive_pricing?: { enabled: boolean };
}

/** Stub for the only collaborator that hits the real Stripe API. */
const fakeStripe = {
  createCheckoutSession: jest.fn(),
  retrieveCheckoutSession: jest.fn(),
  constructWebhookEvent: jest.fn(),
  reportMeterEvent: jest.fn(),
  createPortalSession: jest.fn(),
  retrieveSubscription: jest.fn(),
  updateSubscription: jest.fn(),
  updateSubscriptionMetadata: jest.fn(),
};

function checkoutParams(): CheckoutParams {
  const calls = fakeStripe.createCheckoutSession.mock.calls as [
    CheckoutParams,
  ][];
  return calls[0][0];
}

describe('Billing E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;
  let billing: BillingService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp((builder) =>
      builder.overrideProvider(StripeService).useValue(fakeStripe),
    );
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
    billing = app.get(BillingService);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
    jest.clearAllMocks();
    fakeStripe.createCheckoutSession.mockResolvedValue({
      url: 'https://stripe.test/checkout',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  async function makeTeam() {
    const { user } = await dbManager.createUser();
    return dbManager.createTeam(user.id);
  }

  describe('createCheckout', () => {
    it('uses a single flat line item for BASE', async () => {
      const team = await makeTeam();
      const url = await billing.createCheckout(team.id, PlanTier.BASE);

      expect(url).toBe('https://stripe.test/checkout');
      expect(checkoutParams().line_items).toEqual([
        { price: STRIPE_PRICES.BASE_FLAT, quantity: 1 },
      ]);
      expect(checkoutParams().metadata).toEqual({
        teamId: team.id,
        plan: 'BASE',
      });
    });

    it('adds the metered prices for PRO', async () => {
      const team = await makeTeam();
      await billing.createCheckout(team.id, PlanTier.PRO);

      expect(checkoutParams().line_items).toEqual([
        { price: STRIPE_PRICES.PRO_FLAT, quantity: 1 },
        { price: STRIPE_PRICES.METER_RUNS },
        { price: STRIPE_PRICES.METER_ROWS },
      ]);
    });

    it('enables Adaptive Pricing so customers see their local currency', async () => {
      const team = await makeTeam();
      await billing.createCheckout(team.id, PlanTier.BASE);

      expect(checkoutParams().adaptive_pricing).toEqual({ enabled: true });
    });

    it('uses the BRL price set and disables Adaptive Pricing for BRL', async () => {
      const team = await makeTeam();
      await billing.createCheckout(team.id, PlanTier.PRO, 'brl');

      const brl = STRIPE_PRICES_BY_CURRENCY.brl;
      expect(checkoutParams().line_items).toEqual([
        { price: brl.PRO_FLAT, quantity: 1 },
        { price: brl.METER_RUNS },
        { price: brl.METER_ROWS },
      ]);
      expect(checkoutParams().adaptive_pricing).toEqual({ enabled: false });
    });

    it('reuses an existing Stripe customer id', async () => {
      const team = await makeTeam();
      await prisma.team.update({
        where: { id: team.id },
        data: { stripeCustomerId: 'cus_123' },
      });

      await billing.createCheckout(team.id, PlanTier.PRO);

      expect(checkoutParams().customer).toBe('cus_123');
    });

    it.each(LIVE_SUBSCRIPTION_STATUSES)(
      'refuses a second checkout when subscription status is %s',
      async (status) => {
        const team = await makeTeam();
        await prisma.team.update({
          where: { id: team.id },
          data: {
            stripeSubscriptionId: 'sub_1',
            subscriptionStatus: status,
          },
        });

        await expect(
          billing.createCheckout(team.id, PlanTier.PRO),
        ).rejects.toMatchObject({ response: { code: 'SUBSCRIPTION_EXISTS' } });
        expect(fakeStripe.createCheckoutSession).not.toHaveBeenCalled();
      },
    );
  });

  describe('createPortal', () => {
    it('returns a portal URL for a team with a customer', async () => {
      const team = await makeTeam();
      await prisma.team.update({
        where: { id: team.id },
        data: { stripeCustomerId: 'cus_123' },
      });
      fakeStripe.createPortalSession.mockResolvedValue(
        'https://stripe.test/portal',
      );

      const url = await billing.createPortal(team.id);

      expect(url).toBe('https://stripe.test/portal');
      expect(fakeStripe.createPortalSession).toHaveBeenCalledWith(
        'cus_123',
        expect.stringContaining('/billing'),
      );
    });

    it('rejects when the team has no billing account', async () => {
      const team = await makeTeam();
      await expect(billing.createPortal(team.id)).rejects.toThrow();
    });
  });

  describe('fulfillCheckout', () => {
    const paidSession = (teamId: string, overrides = {}) => ({
      id: 'cs_1',
      payment_status: 'paid',
      metadata: { teamId, plan: 'PRO' },
      subscription: 'sub_1',
      customer: 'cus_1',
      ...overrides,
    });

    it('activates the subscription and upgrades the plan', async () => {
      const team = await makeTeam();
      fakeStripe.retrieveCheckoutSession.mockResolvedValue(
        paidSession(team.id),
      );

      const result = await billing.fulfillCheckout('cs_1');

      expect(result).toEqual({
        status: 'fulfilled',
        plan: PlanTier.PRO,
        teamId: team.id,
      });
      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.stripeSubscriptionId).toBe('sub_1');
      expect(stored.stripeCustomerId).toBe('cus_1');
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.ACTIVE);
      expect(stored.plan).toBe(PlanTier.PRO);
    });

    it('is idempotent when the subscription is already linked', async () => {
      const team = await makeTeam();
      await prisma.team.update({
        where: { id: team.id },
        data: {
          stripeSubscriptionId: 'sub_1',
          plan: PlanTier.PRO,
          subscriptionStatus: SubscriptionStatus.ACTIVE,
        },
      });
      fakeStripe.retrieveCheckoutSession.mockResolvedValue(
        paidSession(team.id),
      );

      const result = await billing.fulfillCheckout('cs_1');

      expect(result).toEqual({
        status: 'fulfilled',
        plan: PlanTier.PRO,
        teamId: team.id,
      });
    });

    it('returns pending without mutating when payment is unpaid', async () => {
      const team = await makeTeam();
      fakeStripe.retrieveCheckoutSession.mockResolvedValue(
        paidSession(team.id, { payment_status: 'unpaid' }),
      );

      const result = await billing.fulfillCheckout('cs_1');

      expect(result).toEqual({
        status: 'pending',
        plan: null,
        teamId: team.id,
      });
      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.stripeSubscriptionId).toBeNull();
    });
  });

  describe('changePlan', () => {
    async function teamOnPlan(
      plan: PlanTier,
      status: SubscriptionStatus = SubscriptionStatus.ACTIVE,
    ) {
      const team = await makeTeam();
      await prisma.team.update({
        where: { id: team.id },
        data: {
          plan,
          stripeSubscriptionId: 'sub_1',
          subscriptionStatus: status,
        },
      });
      return team;
    }

    it('upgrades BASE → PRO: sets PENDING status and calls Stripe with always_invoice', async () => {
      const team = await teamOnPlan(PlanTier.BASE);
      fakeStripe.retrieveSubscription.mockResolvedValue({
        items: {
          data: [{ id: 'si_base', price: { id: STRIPE_PRICES.BASE_FLAT } }],
        },
      });
      fakeStripe.updateSubscription.mockResolvedValue({});

      const result = await billing.changePlan(team.id, PlanTier.PRO);

      expect(result).toEqual({ plan: PlanTier.PRO });
      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(
        SubscriptionStatus.PENDING_MOVING_TO_PRO,
      );
      expect(fakeStripe.updateSubscription).toHaveBeenCalledWith(
        'sub_1',
        [
          { id: 'si_base', deleted: true },
          { price: STRIPE_PRICES.PRO_FLAT, quantity: 1 },
          { price: STRIPE_PRICES.METER_RUNS },
          { price: STRIPE_PRICES.METER_ROWS },
        ],
        'always_invoice',
      );
    });

    it('keeps the subscription currency when switching plans', async () => {
      const team = await teamOnPlan(PlanTier.BASE);
      const brl = STRIPE_PRICES_BY_CURRENCY.brl;
      fakeStripe.retrieveSubscription.mockResolvedValue({
        currency: 'brl',
        items: { data: [{ id: 'si_base', price: { id: brl.BASE_FLAT } }] },
      });
      fakeStripe.updateSubscription.mockResolvedValue({});

      await billing.changePlan(team.id, PlanTier.PRO);

      expect(fakeStripe.updateSubscription).toHaveBeenCalledWith(
        'sub_1',
        [
          { id: 'si_base', deleted: true },
          { price: brl.PRO_FLAT, quantity: 1 },
          { price: brl.METER_RUNS },
          { price: brl.METER_ROWS },
        ],
        'always_invoice',
      );
    });

    it('downgrades PRO → BASE: sets PENDING status and calls Stripe with create_prorations', async () => {
      const team = await teamOnPlan(PlanTier.PRO);
      fakeStripe.retrieveSubscription.mockResolvedValue({
        items: {
          data: [
            { id: 'si_flat', price: { id: STRIPE_PRICES.PRO_FLAT } },
            { id: 'si_runs', price: { id: STRIPE_PRICES.METER_RUNS } },
            { id: 'si_rows', price: { id: STRIPE_PRICES.METER_ROWS } },
          ],
        },
      });
      fakeStripe.updateSubscription.mockResolvedValue({});

      const result = await billing.changePlan(team.id, PlanTier.BASE);

      expect(result).toEqual({ plan: PlanTier.BASE });
      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(
        SubscriptionStatus.PENDING_MOVING_TO_BASE,
      );
      expect(fakeStripe.updateSubscription).toHaveBeenCalledWith(
        'sub_1',
        [
          { id: 'si_flat', deleted: true },
          { id: 'si_runs', deleted: true },
          { id: 'si_rows', deleted: true },
          { price: STRIPE_PRICES.BASE_FLAT, quantity: 1 },
        ],
        'create_prorations',
      );
    });

    it('rejects when team has no active subscription', async () => {
      const team = await makeTeam();

      await expect(billing.changePlan(team.id, PlanTier.PRO)).rejects.toThrow();
      expect(fakeStripe.updateSubscription).not.toHaveBeenCalled();
    });

    it('rejects when a plan change is already in progress', async () => {
      const team = await teamOnPlan(
        PlanTier.BASE,
        SubscriptionStatus.PENDING_MOVING_TO_PRO,
      );

      await expect(
        billing.changePlan(team.id, PlanTier.BASE),
      ).rejects.toMatchObject({ response: { code: 'PLAN_CHANGE_PENDING' } });
      expect(fakeStripe.updateSubscription).not.toHaveBeenCalled();
    });

    it('rejects when team is already on the requested plan', async () => {
      const team = await teamOnPlan(PlanTier.PRO);

      await expect(
        billing.changePlan(team.id, PlanTier.PRO),
      ).rejects.toMatchObject({ response: { code: 'PLAN_UNCHANGED' } });
      expect(fakeStripe.updateSubscription).not.toHaveBeenCalled();
    });
  });

  describe('handleWebhookEvent', () => {
    const subscription = (teamId: string, overrides = {}) => ({
      id: 'sub_1',
      status: 'active',
      metadata: { teamId },
      items: { data: [{ price: { id: STRIPE_PRICES.PRO_FLAT } }] },
      ...overrides,
    });

    async function teamWithSubscription() {
      const team = await makeTeam();
      await prisma.team.update({
        where: { id: team.id },
        data: { stripeSubscriptionId: 'sub_1', plan: PlanTier.PRO },
      });
      return team;
    }

    it('skips syncSubscription when subscription has pending_update with active status', async () => {
      const team = await teamWithSubscription();
      await prisma.team.update({
        where: { id: team.id },
        data: { subscriptionStatus: SubscriptionStatus.PENDING_MOVING_TO_PRO },
      });
      fakeStripe.retrieveSubscription.mockResolvedValue(
        subscription(team.id, {
          status: 'active',
          pending_update: { expires_at: 9999999999 },
        }),
      );

      await billing.handleWebhookEvent({
        type: 'customer.subscription.updated',
        data: {
          object: subscription(team.id, {
            status: 'active',
            pending_update: { expires_at: 9999999999 },
          }),
        },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(
        SubscriptionStatus.PENDING_MOVING_TO_PRO,
      );
    });

    it('applies past_due even when pending_update is present (renewal failure during plan change)', async () => {
      const team = await teamWithSubscription();
      await prisma.team.update({
        where: { id: team.id },
        data: { subscriptionStatus: SubscriptionStatus.PENDING_MOVING_TO_BASE },
      });
      fakeStripe.retrieveSubscription.mockResolvedValue(
        subscription(team.id, {
          status: 'past_due',
          pending_update: { expires_at: 9999999999 },
        }),
      );

      await billing.handleWebhookEvent({
        type: 'customer.subscription.updated',
        data: {
          object: subscription(team.id, {
            status: 'past_due',
            pending_update: { expires_at: 9999999999 },
          }),
        },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.PAST_DUE);
    });

    it('pending_update_applied sets ACTIVE and syncs the new plan', async () => {
      const team = await teamWithSubscription();
      await prisma.team.update({
        where: { id: team.id },
        data: { subscriptionStatus: SubscriptionStatus.PENDING_MOVING_TO_PRO },
      });
      fakeStripe.retrieveSubscription.mockResolvedValue(
        subscription(team.id, {
          status: 'active',
          items: { data: [{ price: { id: STRIPE_PRICES.PRO_FLAT } }] },
        }),
      );

      await billing.handleWebhookEvent({
        type: 'customer.subscription.pending_update_applied',
        data: {
          object: subscription(team.id, {
            status: 'active',
            items: { data: [{ price: { id: STRIPE_PRICES.PRO_FLAT } }] },
          }),
        },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.ACTIVE);
      expect(stored.plan).toBe(PlanTier.PRO);
    });

    it('recognizes the BRL PRO price as the PRO plan', async () => {
      const team = await teamWithSubscription();
      const brlPro = subscription(team.id, {
        items: {
          data: [{ price: { id: STRIPE_PRICES_BY_CURRENCY.brl.PRO_FLAT } }],
        },
      });
      fakeStripe.retrieveSubscription.mockResolvedValue(brlPro);

      await billing.handleWebhookEvent({
        type: 'customer.subscription.updated',
        data: { object: brlPro },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.plan).toBe(PlanTier.PRO);
    });

    it('pending_update_expired sets ERROR_MOVING_TO_PRO', async () => {
      const team = await teamWithSubscription();
      await prisma.team.update({
        where: { id: team.id },
        data: { subscriptionStatus: SubscriptionStatus.PENDING_MOVING_TO_PRO },
      });
      fakeStripe.retrieveSubscription.mockResolvedValue(subscription(team.id));

      await billing.handleWebhookEvent({
        type: 'customer.subscription.pending_update_expired',
        data: { object: subscription(team.id) },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(
        SubscriptionStatus.ERROR_MOVING_TO_PRO,
      );
    });

    it('syncSubscription does not overwrite ERROR states', async () => {
      const team = await teamWithSubscription();
      await prisma.team.update({
        where: { id: team.id },
        data: { subscriptionStatus: SubscriptionStatus.ERROR_MOVING_TO_PRO },
      });
      fakeStripe.retrieveSubscription.mockResolvedValue(
        subscription(team.id, { status: 'active' }),
      );

      await billing.handleWebhookEvent({
        type: 'customer.subscription.updated',
        data: { object: subscription(team.id, { status: 'active' }) },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(
        SubscriptionStatus.ERROR_MOVING_TO_PRO,
      );
    });

    it('syncs status when subscription becomes past_due but keeps the current plan', async () => {
      const team = await teamWithSubscription();
      fakeStripe.retrieveSubscription.mockResolvedValue(
        subscription(team.id, { status: 'past_due' }),
      );

      await billing.handleWebhookEvent({
        type: 'customer.subscription.updated',
        data: { object: subscription(team.id, { status: 'past_due' }) },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.PAST_DUE);
      // Plan stays PRO — it was already PRO; we don't touch plan on non-active events
      // so a failed upgrade payment cannot grant the new plan before it's paid for.
      expect(stored.plan).toBe(PlanTier.PRO);
    });

    it('updates plan when subscription becomes active', async () => {
      const team = await teamWithSubscription();
      fakeStripe.retrieveSubscription.mockResolvedValue(
        subscription(team.id, {
          status: 'active',
          items: { data: [{ price: { id: STRIPE_PRICES.BASE_FLAT } }] },
        }),
      );
      // Simulate recovery after past_due — Stripe fires updated with active
      await billing.handleWebhookEvent({
        type: 'customer.subscription.updated',
        data: {
          object: subscription(team.id, {
            status: 'active',
            items: { data: [{ price: { id: STRIPE_PRICES.BASE_FLAT } }] },
          }),
        },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.ACTIVE);
      expect(stored.plan).toBe(PlanTier.BASE);
    });

    it('cancels the subscription on subscription.deleted without touching plan', async () => {
      const team = await teamWithSubscription();

      await billing.handleWebhookEvent({
        type: 'customer.subscription.deleted',
        data: { object: subscription(team.id) },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.CANCELED);
      expect(stored.plan).toBe(PlanTier.PRO);
    });

    it('marks the team past_due on invoice.payment_failed', async () => {
      const team = await teamWithSubscription();
      fakeStripe.retrieveSubscription.mockResolvedValue(
        subscription(team.id, { status: 'past_due' }),
      );

      await billing.handleWebhookEvent({
        type: 'invoice.payment_failed',
        data: { object: { subscription: 'sub_1' } },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.PAST_DUE);
    });

    it('syncSubscription uses fresh state from Stripe, ignoring stale payload', async () => {
      const team = await teamWithSubscription();
      // The event payload claims canceled (stale/out-of-order), but Stripe
      // reports active — the handler must apply the fresh state, not the payload.
      fakeStripe.retrieveSubscription.mockResolvedValue(
        subscription(team.id, {
          status: 'active',
          items: { data: [{ price: { id: STRIPE_PRICES.BASE_FLAT } }] },
        }),
      );

      await billing.handleWebhookEvent({
        type: 'customer.subscription.updated',
        data: { object: subscription(team.id, { status: 'canceled' }) },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.ACTIVE);
      expect(stored.plan).toBe(PlanTier.BASE);
    });

    it('ignores unhandled event types', async () => {
      const team = await teamWithSubscription();

      await billing.handleWebhookEvent({
        type: 'customer.created',
        data: { object: {} },
      } as never);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.TRIALING);
    });
  });
});
