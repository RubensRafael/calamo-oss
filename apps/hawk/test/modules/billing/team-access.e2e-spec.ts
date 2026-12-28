import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import request from 'supertest';
import { SubscriptionStatus } from '@calamo/db';
import { TRIAL_DAYS } from '@calamo/shared';
import { createTestApp, authAs } from '../../test-setup';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { TeamAccessService } from '../../../src/modules/billing/team-access.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Team access enforcement E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;
  let teamAccess: TeamAccessService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
    teamAccess = app.get(TeamAccessService);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function teamWith(data: {
    subscriptionStatus: SubscriptionStatus;
    trialStartedAt?: Date | null;
  }) {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id);
    return prisma.team.update({
      where: { id: team.id },
      data: {
        subscriptionStatus: data.subscriptionStatus,
        trialStartedAt:
          data.trialStartedAt === undefined ? null : data.trialStartedAt,
      },
    });
  }

  describe('TeamAccessService.evaluate', () => {
    it('grants access to an ACTIVE subscription', async () => {
      const team = await teamWith({
        subscriptionStatus: SubscriptionStatus.ACTIVE,
      });
      const result = await teamAccess.evaluate(team.id);
      expect(result).toEqual({ hasAccess: true, via: 'ACTIVE' });
    });

    it('grants access during a valid trial', async () => {
      const team = await teamWith({
        subscriptionStatus: SubscriptionStatus.TRIALING,
        trialStartedAt: new Date(),
      });
      const result = await teamAccess.evaluate(team.id);
      expect(result).toEqual({ hasAccess: true, via: 'TRIAL' });
    });

    it('blocks and persists TRIAL_EXPIRED when the trial has lapsed', async () => {
      const team = await teamWith({
        subscriptionStatus: SubscriptionStatus.TRIALING,
        trialStartedAt: new Date(Date.now() - (TRIAL_DAYS + 1) * DAY_MS),
      });
      const result = await teamAccess.evaluate(team.id);
      expect(result).toEqual({ hasAccess: false, reason: 'TRIAL_EXPIRED' });

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.subscriptionStatus).toBe(SubscriptionStatus.TRIAL_EXPIRED);
    });

    it('blocks a PAST_DUE subscription', async () => {
      const team = await teamWith({
        subscriptionStatus: SubscriptionStatus.PAST_DUE,
      });
      const result = await teamAccess.evaluate(team.id);
      expect(result).toEqual({ hasAccess: false, reason: 'PAYMENT_OVERDUE' });
    });

    it('blocks a billing-unset team (PRO before checkout)', async () => {
      const team = await teamWith({
        subscriptionStatus: SubscriptionStatus.BILLING_AND_TRIAL_UNSET,
      });
      const result = await teamAccess.evaluate(team.id);
      expect(result).toEqual({ hasAccess: false, reason: 'BILLING_UNSET' });
    });

    it('blocks a CANCELED subscription', async () => {
      const team = await teamWith({
        subscriptionStatus: SubscriptionStatus.CANCELED,
      });
      const result = await teamAccess.evaluate(team.id);
      expect(result).toEqual({
        hasAccess: false,
        reason: 'SUBSCRIPTION_INACTIVE',
      });
    });

    it('blocks a PAUSED subscription', async () => {
      const team = await teamWith({
        subscriptionStatus: SubscriptionStatus.PAUSED,
      });
      const result = await teamAccess.evaluate(team.id);
      expect(result).toEqual({
        hasAccess: false,
        reason: 'SUBSCRIPTION_INACTIVE',
      });
    });
  });

  describe('SubscriptionGuard on resource creation', () => {
    it('allows project creation during a valid trial', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id); // TRIALING + fresh trial

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'proj-ok' })
        .expect(201);
    });

    it('blocks project creation when the trial has expired (403)', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      await prisma.team.update({
        where: { id: team.id },
        data: {
          subscriptionStatus: SubscriptionStatus.TRIALING,
          trialStartedAt: new Date(Date.now() - (TRIAL_DAYS + 1) * DAY_MS),
        },
      });

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'proj-blocked' })
        .expect(403);
    });

    it('blocks project creation when past due (403)', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      await prisma.team.update({
        where: { id: team.id },
        data: { subscriptionStatus: SubscriptionStatus.PAST_DUE },
      });

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'proj-pastdue' })
        .expect(403);
    });
  });
});
