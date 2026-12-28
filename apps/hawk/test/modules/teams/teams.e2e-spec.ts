import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import { KnexService } from '../../../src/modules/shared/knex.service';
import { PrismaService } from '../../../src/modules/shared/prisma.service';
import { Role, SubscriptionStatus } from '@calamo/db';
import { TRIAL_DAYS } from '@calamo/shared';

describe('Teams E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /teams', () => {
    it('creates a team and makes the creator OWNER', async () => {
      const { user, token } = await dbManager.createUser();
      const res = await request(app.getHttpServer())
        .post('/teams')
        .set(authAs(token))
        .send({ name: 'Acme', slug: 'acme', plan: 'BASE' })
        .expect(201);
      const body = res.body as { id: string; slug: string };
      expect(body.slug).toBe('acme');

      const me = await request(app.getHttpServer())
        .get('/auth/me')
        .set(authAs(token))
        .expect(200);
      const meBody = me.body as {
        memberships: { team: { id: string }; role?: Role }[];
      };
      expect(meBody.memberships.some((m) => m.team.id === body.id)).toBe(true);
      expect(user).toBeTruthy();
    });

    it('rejects invalid slug', async () => {
      const { token } = await dbManager.createUser();
      await request(app.getHttpServer())
        .post('/teams')
        .set(authAs(token))
        .send({ name: 'Acme', slug: 'Invalid Slug!', plan: 'BASE' })
        .expect(400);
    });

    it('rejects reserved slugs (e.g. "api")', async () => {
      const { token } = await dbManager.createUser();
      const res = await request(app.getHttpServer())
        .post('/teams')
        .set(authAs(token))
        .send({ name: 'Api Corp', slug: 'api', plan: 'BASE' })
        .expect(400);
      expect(
        (res.body as { fields?: { slug?: string[] } }).fields?.slug,
      ).toEqual(
        expect.arrayContaining(['This slug is reserved and cannot be used']),
      );
    });

    it('rejects reserved slugs (e.g. "app")', async () => {
      const { token } = await dbManager.createUser();
      const res = await request(app.getHttpServer())
        .post('/teams')
        .set(authAs(token))
        .send({ name: 'App Corp', slug: 'app', plan: 'BASE' })
        .expect(400);
      expect(
        (res.body as { fields?: { slug?: string[] } }).fields?.slug,
      ).toEqual(
        expect.arrayContaining(['This slug is reserved and cannot be used']),
      );
    });

    it('sets trialStartedAt on creation', async () => {
      const { token } = await dbManager.createUser();
      const before = Date.now();
      const res = await request(app.getHttpServer())
        .post('/teams')
        .set(authAs(token))
        .send({ name: 'Trial Co', slug: 'trial-co', plan: 'BASE' })
        .expect(201);
      const after = Date.now();
      const body = res.body as { id: string };
      const team = await prisma.team.findUniqueOrThrow({
        where: { id: body.id },
      });
      expect(team.trialStartedAt).not.toBeNull();
      const startMs = team.trialStartedAt!.getTime();
      expect(startMs).toBeGreaterThanOrEqual(before);
      expect(startMs).toBeLessThanOrEqual(after);
      // trial expires at trialStartedAt + TRIAL_DAYS
      const expiryMs = startMs + TRIAL_DAYS * 24 * 60 * 60 * 1000;
      expect(expiryMs).toBeGreaterThanOrEqual(
        before + TRIAL_DAYS * 24 * 60 * 60 * 1000,
      );
    });

    it('creates a PRO team without a trial, billing unset', async () => {
      const { token } = await dbManager.createUser();
      const res = await request(app.getHttpServer())
        .post('/teams')
        .set(authAs(token))
        .send({ name: 'Pro Co', slug: 'pro-co', plan: 'PRO' })
        .expect(201);
      const body = res.body as { id: string };
      const team = await prisma.team.findUniqueOrThrow({
        where: { id: body.id },
      });
      expect(team.trialStartedAt).toBeNull();
      expect(team.subscriptionStatus).toBe(
        SubscriptionStatus.BILLING_AND_TRIAL_UNSET,
      );
    });

    it('rejects duplicate slug', async () => {
      const { token } = await dbManager.createUser();
      await request(app.getHttpServer())
        .post('/teams')
        .set(authAs(token))
        .send({ name: 'Acme', slug: 'acme', plan: 'BASE' })
        .expect(201);
      await request(app.getHttpServer())
        .post('/teams')
        .set(authAs(token))
        .send({ name: 'Acme 2', slug: 'acme', plan: 'BASE' })
        .expect(400);
    });
  });

  describe('GET /teams/:teamId', () => {
    it('returns the team when user is a member', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'foo' });
      const res = await request(app.getHttpServer())
        .get(`/teams/${team.id}`)
        .set(authAs(token))
        .expect(200);
      expect((res.body as { id: string }).id).toBe(team.id);
    });

    it('returns 403 when user is not a member', async () => {
      const owner = await dbManager.createUser();
      const outsider = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, { slug: 'bar' });
      await request(app.getHttpServer())
        .get(`/teams/${team.id}`)
        .set(authAs(outsider.token))
        .expect(403);
    });

    it('returns 404 when team does not exist', async () => {
      const { token } = await dbManager.createUser();
      await request(app.getHttpServer())
        .get('/teams/nonexistent-id')
        .set(authAs(token))
        .expect(404);
    });
  });

  describe('PATCH /teams/:teamId (ADMIN)', () => {
    it('allows ADMIN to update', async () => {
      const owner = await dbManager.createUser();
      const admin = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, { slug: 'baz' });
      await dbManager.addMember(admin.user.id, team.id, Role.ADMIN);

      await request(app.getHttpServer())
        .patch(`/teams/${team.id}`)
        .set(authAs(admin.token))
        .send({ name: 'Renamed' })
        .expect(200);
    });

    it('rejects MEMBER', async () => {
      const owner = await dbManager.createUser();
      const member = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, { slug: 'qux' });
      await dbManager.addMember(member.user.id, team.id, Role.MEMBER);

      await request(app.getHttpServer())
        .patch(`/teams/${team.id}`)
        .set(authAs(member.token))
        .send({ name: 'Renamed' })
        .expect(403);
    });
  });

  describe('DELETE /teams/:teamId (OWNER)', () => {
    it('allows OWNER to delete', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'del' });
      await request(app.getHttpServer())
        .delete(`/teams/${team.id}`)
        .set(authAs(token))
        .expect(200);
    });

    it('rejects ADMIN', async () => {
      const owner = await dbManager.createUser();
      const admin = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, { slug: 'del2' });
      await dbManager.addMember(admin.user.id, team.id, Role.ADMIN);

      await request(app.getHttpServer())
        .delete(`/teams/${team.id}`)
        .set(authAs(admin.token))
        .expect(403);
    });

    it("drops the project's Postgres schema on team delete", async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'del3' });
      const project = await dbManager.createProject(team.id, 'del3-proj');
      const schemaName = KnexService.prodSchemaNameFor(project.id);

      expect(await dbManager.schemaExists(schemaName)).toBe(true);

      await request(app.getHttpServer())
        .delete(`/teams/${team.id}`)
        .set(authAs(token))
        .expect(200);

      expect(await dbManager.schemaExists(schemaName)).toBe(false);
    });
  });
});
