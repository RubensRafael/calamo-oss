import { Injectable, Logger } from '@nestjs/common';
import { PlanTier, SubscriptionStatus } from '@calamo/db';
import { STRIPE_METER_EVENTS } from 'src/constants/stripe';
import { EmailService } from 'src/modules/email/email.service';
import { StripeService } from './stripe.service';

export type BillableTeam = {
  plan: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  stripeCustomerId: string | null;
};

/**
 * Reports PRO consumer runs to the Stripe runs meter (sum, as they happen).
 * Only paying PRO teams are metered — BASE has no overage. Row usage is a daily
 * snapshot handled by `RowsMeterCron`.
 */
@Injectable()
export class UsageMeterService {
  private readonly logger = new Logger('UsageMeterService');

  constructor(
    private readonly stripe: StripeService,
    private readonly email: EmailService,
  ) {}

  private isBillable(
    team: BillableTeam,
  ): team is BillableTeam & { stripeCustomerId: string } {
    return (
      team.plan === PlanTier.PRO &&
      team.subscriptionStatus === SubscriptionStatus.ACTIVE &&
      !!team.stripeCustomerId
    );
  }

  /**
   * Report one consumer run to the runs meter. Awaited by the caller, but a
   * failure is swallowed (logged) so a meter hiccup never fails the run.
   */
  async reportRun(team: BillableTeam): Promise<void> {
    if (!this.isBillable(team)) return;
    await this.stripe
      .reportMeterEvent(STRIPE_METER_EVENTS.RUNS, 1, team.stripeCustomerId)
      .catch((error: unknown) => {
        this.logger.warn(
          `Failed to report run meter: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        void this.email.sendRunMeterFailureAlert(error);
      });
  }
}
