import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { PlanTier } from '@calamo/db';
import { ProjectsService } from '../../../src/modules/projects/projects.service';
import { StripeService } from '../../../src/modules/billing/stripe.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

const FAKE_ITEM_ID = 'si_fake_extra_project';

const fakeStripe = {
  createCheckoutSession: jest.fn(),
  retrieveCheckoutSession: jest.fn(),
  constructWebhookEvent: jest.fn(),
  createPortalSession: jest.fn(),
  retrieveSubscription: jest.fn(),
  updateSubscription: jest.fn(),
  updateSubscriptionMetadata: jest.fn(),
  reportMeterEvent: jest.fn(),
  createSubscriptionItem: jest.fn(),
  deleteSubscriptionItem: jest.fn(),
};

describe('Extra project billing', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let projectsService: ProjectsService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp((builder) =>
      builder.overrideProvider(StripeService).useValue(fakeStripe),
    );
    app = ctx.app;
    dbManager = ctx.dbManager;
    projectsService = app.get(ProjectsService);
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
    jest.clearAllMocks();
    fakeStripe.retrieveSubscription.mockResolvedValue({ currency: 'usd' });
    fakeStripe.createSubscriptionItem.mockResolvedValue(FAKE_ITEM_ID);
    fakeStripe.deleteSubscriptionItem.mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  async function proTeamWithSubscription() {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id);
    await prisma.team.update({
      where: { id: team.id },
      data: { plan: PlanTier.PRO, stripeSubscriptionId: 'sub_test_123' },
    });
    return {
      ...team,
      plan: PlanTier.PRO,
      stripeSubscriptionId: 'sub_test_123',
    };
  }

  async function proTeamWithoutSubscription() {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id);
    await prisma.team.update({
      where: { id: team.id },
      data: { plan: PlanTier.PRO, stripeSubscriptionId: null },
    });
    return team;
  }

  // ── create ────────────────────────────────────────────────────────────────

  it('creates first two projects on PRO without charging', async () => {
    const team = await proTeamWithSubscription();

    await projectsService.create(team.id, `${team.slug}-p1`);
    await projectsService.create(team.id, `${team.slug}-p2`);

    expect(fakeStripe.createSubscriptionItem).not.toHaveBeenCalled();
  });

  it('charges for the 3rd project on PRO and saves the item id', async () => {
    const team = await proTeamWithSubscription();

    await projectsService.create(team.id, `${team.slug}-p1`);
    await projectsService.create(team.id, `${team.slug}-p2`);
    const extra = await projectsService.create(team.id, `${team.slug}-p3`);

    expect(fakeStripe.createSubscriptionItem).toHaveBeenCalledWith(
      'sub_test_123',
      'price_1TjLQBLA3ry6KvnpUK823kom',
    );
    expect(extra.stripeSubscriptionItemId).toBe(FAKE_ITEM_ID);
  });

  it('charges the extra project in the subscription currency', async () => {
    const team = await proTeamWithSubscription();
    fakeStripe.retrieveSubscription.mockResolvedValue({ currency: 'brl' });

    await projectsService.create(team.id, `${team.slug}-p1`);
    await projectsService.create(team.id, `${team.slug}-p2`);
    await projectsService.create(team.id, `${team.slug}-p3`);

    expect(fakeStripe.createSubscriptionItem).toHaveBeenCalledWith(
      'sub_test_123',
      'price_1UMcSNLA3ry6KvnprPOmkHuT',
    );
  });

  it('allows unlimited extra projects on PRO (charges for each)', async () => {
    const team = await proTeamWithSubscription();

    for (let index = 1; index <= 4; index++) {
      await projectsService.create(team.id, `${team.slug}-p${index}`);
    }

    // maxProjects for PRO is 2, so projects 3 and 4 are extra
    expect(fakeStripe.createSubscriptionItem).toHaveBeenCalledTimes(2);
  });

  it('skips Stripe when PRO team has no stripeSubscriptionId', async () => {
    const team = await proTeamWithoutSubscription();

    await projectsService.create(team.id, `${team.slug}-p1`);
    await projectsService.create(team.id, `${team.slug}-p2`);
    const extra = await projectsService.create(team.id, `${team.slug}-p3`);

    expect(fakeStripe.createSubscriptionItem).not.toHaveBeenCalled();
    expect(extra.stripeSubscriptionItemId).toBeNull();
  });

  it('blocks BASE team at maxProjects', async () => {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id);

    await projectsService.create(team.id, `${team.slug}-p1`);

    await expect(
      projectsService.create(team.id, `${team.slug}-p2`),
    ).rejects.toMatchObject({ status: 403 });

    expect(fakeStripe.createSubscriptionItem).not.toHaveBeenCalled();
  });

  // ── delete ────────────────────────────────────────────────────────────────

  it('deletes the Stripe subscription item when removing an extra project', async () => {
    const team = await proTeamWithSubscription();

    await projectsService.create(team.id, `${team.slug}-p1`);
    await projectsService.create(team.id, `${team.slug}-p2`);
    const extra = await projectsService.create(team.id, `${team.slug}-p3`);
    expect(extra.stripeSubscriptionItemId).toBe(FAKE_ITEM_ID);

    await projectsService.delete(extra.id);

    expect(fakeStripe.deleteSubscriptionItem).toHaveBeenCalledWith(
      FAKE_ITEM_ID,
    );
    await expect(
      prisma.project.findUnique({ where: { id: extra.id } }),
    ).resolves.toBeNull();
  });

  it('deletes a project without a subscription item without calling Stripe', async () => {
    const team = await proTeamWithSubscription();

    const project = await projectsService.create(team.id, `${team.slug}-p1`);
    jest.clearAllMocks();

    await projectsService.delete(project.id);

    expect(fakeStripe.deleteSubscriptionItem).not.toHaveBeenCalled();
  });
});
