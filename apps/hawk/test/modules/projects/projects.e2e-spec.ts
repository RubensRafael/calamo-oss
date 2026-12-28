import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import { KnexService } from '../../../src/modules/shared/knex.service';
import { PlanTier, Role } from '@calamo/db';
import type { ProjectResponseDto } from '@calamo/shared';

describe('Projects E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /teams/:teamId/projects (OWNER)', () => {
    it('creates a project and its physical schema', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'proj-team' });

      const res = await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'main' })
        .expect(201);

      const body = res.body as ProjectResponseDto;
      expect(body.slug).toBe('proj-team-main');
      expect(body.teamId).toBe(team.id);

      const schemaName = KnexService.prodSchemaNameFor(body.id);
      expect(await dbManager.schemaExists(schemaName)).toBe(true);
    });

    it('returns 403 when the team hit its plan project limit', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'p-team-2' });
      await dbManager.createProject(team.id, 'first');

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'second' })
        .expect(403);
    });

    it('returns 400 when slug is already taken on the same team', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: 't-dup',
        plan: PlanTier.PRO,
      });

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'shared-slug' })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'shared-slug' })
        .expect(400);
    });

    it('rejects invalid slug format', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'p-team-3' });
      await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'Not Valid!' })
        .expect(400);
    });

    it('rejects a slug whose composed form is reserved (brand word)', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'p-team-rsv' });
      // Composed slug "p-team-rsv-calamo" contains the reserved brand word.
      const res = await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'calamo' })
        .expect(400);
      expect(
        (res.body as { fields?: { slug?: string[] } }).fields?.slug,
      ).toEqual(
        expect.arrayContaining(['This slug is reserved and cannot be used']),
      );
    });

    it('allows a bare reserved token as a project slug (composed slug is safe)', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'p-team-rsv2' });
      // "api" alone is reserved, but the subdomain is "p-team-rsv2-api", which
      // does not collide with the reserved "api" subdomain.
      const res = await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .send({ slug: 'api' })
        .expect(201);
      expect((res.body as ProjectResponseDto).slug).toBe('p-team-rsv2-api');
    });

    it('rejects ADMIN (only OWNER can create)', async () => {
      const owner = await dbManager.createUser();
      const admin = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, {
        slug: 'p-team-4',
      });
      await dbManager.addMember(admin.user.id, team.id, Role.ADMIN);

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/projects`)
        .set(authAs(admin.token))
        .send({ slug: 'by-admin' })
        .expect(403);
    });
  });

  describe('GET /teams/:teamId/projects', () => {
    it('lists projects of the team', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'p-list' });
      const project = await dbManager.createProject(team.id, 'onlyone');

      const res = await request(app.getHttpServer())
        .get(`/teams/${team.id}/projects`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as ProjectResponseDto[];
      expect(body).toHaveLength(1);
      expect(body[0].id).toBe(project.id);
      expect(body[0].slug).toBe('onlyone');
    });
  });

  describe('GET /projects/:projectId', () => {
    it('returns the project when the user is a member', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'p-get' });
      const project = await dbManager.createProject(team.id, 'get-me');

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}`)
        .set(authAs(token))
        .expect(200);

      expect((res.body as ProjectResponseDto).id).toBe(project.id);
    });

    it('returns 403 when user is not a member of the project’s team', async () => {
      const a = await dbManager.createUser();
      const b = await dbManager.createUser();
      const teamA = await dbManager.createTeam(a.user.id, { slug: 'p-a' });
      await dbManager.createTeam(b.user.id, { slug: 'p-b' });
      const projectA = await dbManager.createProject(teamA.id, 'only-a');

      await request(app.getHttpServer())
        .get(`/projects/${projectA.id}`)
        .set(authAs(b.token))
        .expect(403);
    });

    it('returns 404 when project does not exist', async () => {
      const { token } = await dbManager.createUser();
      await request(app.getHttpServer())
        .get(`/projects/nonexistent-id`)
        .set(authAs(token))
        .expect(404);
    });
  });
});
