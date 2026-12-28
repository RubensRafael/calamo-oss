import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PlanTier, SubscriptionStatus } from '@calamo/db';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { readRecordCount } from 'src/modules/shared/helpers/knex-record-counter';
import { STRIPE_METER_EVENTS } from 'src/constants/stripe';
import { EmailService } from 'src/modules/email/email.service';
import { StripeService } from './stripe.service';

const CONCURRENCY = 20;

/**
 * Daily snapshot of stored rows to the Stripe rows meter (`last` aggregation —
 * Stripe only needs a recent count before the period closes, not a report per
 * row change). Only paying PRO teams are metered.
 */
@Injectable()
export class RowsMeterCron {
  private readonly logger = new Logger('RowsMeterCron');

  constructor(
    private readonly prisma: PrismaService,
    private readonly knex: KnexService,
    private readonly stripe: StripeService,
    private readonly email: EmailService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async reportRows(): Promise<void> {
    const teams = await this.prisma.team.findMany({
      where: {
        plan: PlanTier.PRO,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        stripeCustomerId: { not: null },
      },
      select: {
        stripeCustomerId: true,
        neonDatabaseUrl: true,
        projects: { select: { id: true, neonDatabaseUrl: true } },
      },
    });

    this.logger.log(`Reporting row usage for ${teams.length} PRO teams`);

    for (let offset = 0; offset < teams.length; offset += CONCURRENCY) {
      const batch = teams.slice(offset, offset + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map((team) => this.reportTeamRows(team)),
      );
      const failures = results.filter((r) => r.status === 'rejected');
      for (const result of failures) {
        this.logger.error('Failed to report row meter', result.reason);
      }
      if (failures.length > 0) {
        await this.email.sendRowsMeterFailureAlert(
          failures.length,
          batch.length,
          failures[0].reason,
        );
      }
    }
  }

  private async reportTeamRows(team: {
    stripeCustomerId: string | null;
    neonDatabaseUrl: string | null;
    projects: { id: string; neonDatabaseUrl: string | null }[];
  }): Promise<void> {
    if (!team.stripeCustomerId) return;
    let total = 0;
    for (const project of team.projects) {
      total += await this.knex.withProject(
        { ...project, teamNeonDatabaseUrl: team.neonDatabaseUrl },
        (db) => readRecordCount(db.knex, db.prodSchemaName),
      );
    }
    await this.stripe.reportMeterEvent(
      STRIPE_METER_EVENTS.ROWS,
      total,
      team.stripeCustomerId,
    );
  }
}
