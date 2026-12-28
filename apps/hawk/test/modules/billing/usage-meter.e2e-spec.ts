import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { PlanTier, SubscriptionStatus } from '@calamo/db';
import { createTestApp } from '../../test-setup';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { StripeService } from '../../../src/modules/billing/stripe.service';
import { UsageMeterService } from '../../../src/modules/billing/usage-meter.service';
import { RowsMeterCron } from '../../../src/modules/billing/rows-meter.cron';
import { KnexService } from '../../../src/modules/shared/knex.service';
import { STRIPE_METER_EVENTS } from '../../../src/constants/stripe';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

const fakeStripe = {
  createCheckoutSession: jest.fn(),
  retrieveCheckoutSession: jest.fn(),
  constructWebhookEvent: jest.fn(),
  reportMeterEvent: jest.fn(),
  createPortalSession: jest.fn(),
};

describe('Usage meter E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;
  let meter: UsageMeterService;
  let rowsCron: RowsMeterCron;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp((builder) =>
      builder.overrideProvider(StripeService).useValue(fakeStripe),
    );
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
    meter = app.get(UsageMeterService);
    rowsCron = app.get(RowsMeterCron);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
    jest.clearAllMocks();
    fakeStripe.reportMeterEvent.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('reportRun', () => {
    const proActive = {
      plan: PlanTier.PRO,
      subscriptionStatus: SubscriptionStatus.ACTIVE,
      stripeCustomerId: 'cus_1',
    };

    it('reports a run for a paying PRO team', async () => {
      await meter.reportRun(proActive);
      expect(fakeStripe.reportMeterEvent).toHaveBeenCalledWith(
        STRIPE_METER_EVENTS.RUNS,
        1,
        'cus_1',
      );
    });

    it('does not report for a BASE team', async () => {
      await meter.reportRun({
        plan: PlanTier.BASE,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        stripeCustomerId: 'cus_1',
      });
      expect(fakeStripe.reportMeterEvent).not.toHaveBeenCalled();
    });

    it('does not report for a PRO team that is not active', async () => {
      await meter.reportRun({
        ...proActive,
        subscriptionStatus: SubscriptionStatus.TRIALING,
      });
      expect(fakeStripe.reportMeterEvent).not.toHaveBeenCalled();
    });

    it('does not report for a PRO team without a customer', async () => {
      await meter.reportRun({ ...proActive, stripeCustomerId: null });
      expect(fakeStripe.reportMeterEvent).not.toHaveBeenCalled();
    });
  });

  describe('reportRows', () => {
    it('reports the summed row count for each paying PRO team', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      await prisma.team.update({
        where: { id: team.id },
        data: {
          plan: PlanTier.PRO,
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          stripeCustomerId: 'cus_rows',
        },
      });
      const project = await dbManager.createProject(team.id);
      const prodSchema = KnexService.prodSchemaNameFor(project.id);
      await prisma.$executeRawUnsafe(
        `UPDATE "${prodSchema}"."_usage" SET row_count = 42`,
      );

      await rowsCron.reportRows();

      expect(fakeStripe.reportMeterEvent).toHaveBeenCalledWith(
        STRIPE_METER_EVENTS.ROWS,
        42,
        'cus_rows',
      );
    });

    it('skips BASE and non-active teams', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id); // BASE / TRIALING
      await dbManager.createProject(team.id);

      await rowsCron.reportRows();

      expect(fakeStripe.reportMeterEvent).not.toHaveBeenCalled();
    });
  });
});
