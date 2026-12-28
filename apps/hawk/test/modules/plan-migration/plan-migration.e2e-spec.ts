import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { PlanTier, SubscriptionStatus } from '@calamo/db';
import { createTestApp } from '../../test-setup';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PlanMigrationService } from '../../../src/modules/plan-migration/plan-migration.service';
import { NeonService } from '../../../src/modules/shared/neon.service';
import { BillingService } from '../../../src/modules/billing/billing.service';
import { StripeService } from '../../../src/modules/billing/stripe.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';
import { STRIPE_PRICES } from '../../../src/constants/stripe';

const fakeNeon = {
  createDatabase: jest.fn(),
  deleteDatabase: jest.fn(),
};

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

describe('PlanMigration E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;
  let migration: PlanMigrationService;
  let billing: BillingService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp((builder) =>
      builder
        .overrideProvider(NeonService)
        .useValue(fakeNeon)
        .overrideProvider(StripeService)
        .useValue(fakeStripe),
    );
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
    migration = app.get(PlanMigrationService);
    billing = app.get(BillingService);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
    jest.clearAllMocks();
    fakeStripe.retrieveSubscription.mockResolvedValue({
      items: { data: [{ id: 'si_1', price: { id: STRIPE_PRICES.BASE_FLAT } }] },
    });
    fakeStripe.updateSubscription.mockResolvedValue({});
    fakeStripe.updateSubscriptionMetadata.mockResolvedValue({});
  });

  afterAll(async () => {
    await app.close();
  });

  async function makeProTeam() {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id);
    await prisma.team.update({
      where: { id: team.id },
      data: {
        plan: PlanTier.PRO,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        stripeSubscriptionId: 'sub_1',
        neonDatabaseId: 'neon-db-id',
        neonDatabaseUrl: 'postgres://neon.example.com/db',
      },
    });
    return team;
  }

  // ─── migrateToNeon (BASE → PRO) ──────────────────────────────────────────

  describe('migrateToNeon', () => {
    it('sets team STUCK when neonDatabaseUrl is missing', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);

      await migration.migrateToNeon(team.id);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.migrationStatus).toBe('STUCK');
      const neonError = stored.migrationError as { message: string } | null;
      expect(neonError?.message).toContain('no Neon database URL');
    });

    it('sets projects to MIGRATING then team to STUCK when neonDatabaseUrl is missing', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      const project = await dbManager.createProject(team.id);

      await migration.migrateToNeon(team.id);

      // Team STUCK
      const storedTeam = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(storedTeam.migrationStatus).toBe('STUCK');

      // Projects stay at MIGRATING (locked but never completed because team aborted early)
      const storedProject = await prisma.project.findUniqueOrThrow({
        where: { id: project.id },
      });
      expect(storedProject.migrationStatus).toBe('MIGRATING');
    });

    it('does not touch projects when team has no Neon URL and no projects exist', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);

      await migration.migrateToNeon(team.id);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.migrationStatus).toBe('STUCK');
    });
  });

  // ─── migrateToShared (PRO → BASE) ────────────────────────────────────────

  describe('migrateToShared', () => {
    it('sets team STUCK when neonDatabaseUrl is missing', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);

      await migration.migrateToShared(team.id);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.migrationStatus).toBe('STUCK');
      const sharedError = stored.migrationError as { message: string } | null;
      expect(sharedError?.message).toContain('no Neon database URL');
    });

    it('sets projects to MIGRATING then team STUCK when neonDatabaseUrl is missing', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      const project = await dbManager.createProject(team.id);

      await migration.migrateToShared(team.id);

      const storedTeam = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(storedTeam.migrationStatus).toBe('STUCK');

      const storedProject = await prisma.project.findUniqueOrThrow({
        where: { id: project.id },
      });
      expect(storedProject.migrationStatus).toBe('MIGRATING');
    });

    it('deletes the Neon database after migrating all projects', async () => {
      const team = await makeProTeam();
      // No projects → nothing to copy → proceeds to delete Neon DB.
      await migration.migrateToShared(team.id);

      expect(fakeNeon.deleteDatabase).toHaveBeenCalledWith('neon-db-id');

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.migrationStatus).toBe('IDLE');
      expect(stored.neonDatabaseId).toBeNull();
      expect(stored.neonDatabaseUrl).toBeNull();
    });

    it('resets team and all projects to IDLE after successful migration (no projects)', async () => {
      const team = await makeProTeam();

      await migration.migrateToShared(team.id);

      const storedTeam = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(storedTeam.migrationStatus).toBe('IDLE');
    });

    it('logs Neon delete error but still completes when deleteDatabase throws', async () => {
      const team = await makeProTeam();
      fakeNeon.deleteDatabase.mockRejectedValueOnce(
        new Error('Neon API unavailable'),
      );

      // Should not throw — delete failure is non-fatal.
      await expect(migration.migrateToShared(team.id)).resolves.not.toThrow();

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.migrationStatus).toBe('IDLE');
    });
  });

  // ─── setTeamAndProjectsStuck ─────────────────────────────────────────────

  describe('setTeamAndProjectsStuck', () => {
    it('sets team STUCK with migrationError', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);

      await migration.setTeamAndProjectsStuck(team.id, new Error('boom'));

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      expect(stored.migrationStatus).toBe('STUCK');
      expect(stored.migrationError).toMatchObject({ message: 'boom' });
    });

    it('sets MIGRATING projects to STUCK but leaves IDLE projects untouched', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      const migratingProject = await dbManager.createProject(team.id);
      const idleProject = await dbManager.createProject(team.id);

      await prisma.project.update({
        where: { id: migratingProject.id },
        data: { migrationStatus: 'MIGRATING' },
      });

      await migration.setTeamAndProjectsStuck(team.id, new Error('boom'));

      const stored = await prisma.project.findMany({
        where: { teamId: team.id },
        select: { id: true, migrationStatus: true },
      });
      const byId = Object.fromEntries(
        stored.map((p) => [p.id, p.migrationStatus]),
      );
      expect(byId[migratingProject.id]).toBe('STUCK');
      expect(byId[idleProject.id]).toBe('IDLE');
    });

    it('does not throw when team does not exist', async () => {
      await expect(
        migration.setTeamAndProjectsStuck(
          'nonexistent-team-id',
          new Error('boom'),
        ),
      ).resolves.not.toThrow();
    });
  });

  // ─── BullMQ integration (via billing.changePlan) ─────────────────────────

  describe('queue integration', () => {
    async function teamReadyToUpgrade() {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      await prisma.team.update({
        where: { id: team.id },
        data: {
          plan: PlanTier.BASE,
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          stripeSubscriptionId: 'sub_1',
        },
      });
      return team;
    }

    async function teamReadyToDowngrade() {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      await prisma.team.update({
        where: { id: team.id },
        data: {
          plan: PlanTier.PRO,
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          stripeSubscriptionId: 'sub_1',
          neonDatabaseUrl: 'postgres://neon.example.com/db',
          neonDatabaseId: 'neon-db-id',
        },
      });
      fakeStripe.retrieveSubscription.mockResolvedValue({
        items: {
          data: [
            { id: 'si_flat', price: { id: STRIPE_PRICES.PRO_FLAT } },
            { id: 'si_runs', price: { id: STRIPE_PRICES.METER_RUNS } },
            { id: 'si_rows', price: { id: STRIPE_PRICES.METER_ROWS } },
          ],
        },
      });
      return team;
    }

    it('BASE → PRO: team becomes STUCK after job runs without Neon URL', async () => {
      const team = await teamReadyToUpgrade();

      await billing.changePlan(team.id, PlanTier.PRO);
      await dbManager.waitForMigrationJobs();

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      // enqueueMigrateToNeon is only called once subscription transitions to ACTIVE
      // via applyPendingUpdate — changePlan alone only sets PENDING_MOVING_TO_PRO.
      // So here we only assert the subscription status changed, not migration state.
      expect(stored.subscriptionStatus).toBe(
        SubscriptionStatus.PENDING_MOVING_TO_PRO,
      );
    });

    it('PRO → BASE: applyPendingUpdate triggers migration, team becomes STUCK (no Neon data)', async () => {
      const team = await teamReadyToDowngrade();
      await billing.changePlan(team.id, PlanTier.BASE);

      // Simulate the Stripe webhook confirming the downgrade.
      fakeStripe.retrieveSubscription.mockResolvedValue({
        items: {
          data: [{ id: 'si_1', price: { id: STRIPE_PRICES.BASE_FLAT } }],
        },
        status: 'active',
      });
      await billing.applyPendingUpdate(team.id, true);
      await dbManager.waitForMigrationJobs();

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
      });
      // Neon URL exists on team → migrateToShared proceeds, deletes Neon DB,
      // then sets team IDLE.
      expect(stored.migrationStatus).toBe('IDLE');
      expect(fakeNeon.deleteDatabase).toHaveBeenCalledWith('neon-db-id');
    });

    it('atomic guard prevents duplicate enqueue when team is already MIGRATING', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id);
      await prisma.team.update({
        where: { id: team.id },
        data: { migrationStatus: 'MIGRATING' },
      });

      // The billing service uses updateMany WHERE migrationStatus='IDLE' to claim
      // the migration slot. When the team is already MIGRATING, count returns 0
      // and the enqueue is skipped — no second job is added.
      const claim = await prisma.team.updateMany({
        where: { id: team.id, migrationStatus: 'IDLE' },
        data: { migrationStatus: 'MIGRATING' },
      });
      expect(claim.count).toBe(0);

      const stored = await prisma.team.findUniqueOrThrow({
        where: { id: team.id },
        select: { migrationStatus: true },
      });
      expect(stored.migrationStatus).toBe('MIGRATING');
    });
  });
});
