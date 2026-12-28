import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';
import type { KnexService } from '../../../src/modules/shared/knex.service';

describe('ProjectUser setup (e2e)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;
  let knex: KnexService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
    knex = ctx.knex;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `pu-${Math.random().toString(36).slice(2, 6)}`,
    });
    const project = await dbManager.createProject(team.id, 'myapp');
    return { token, project };
  }

  async function runSetup(projectId: string, token: string) {
    return request(app.getHttpServer())
      .post(`/projects/${projectId}/setup-users`)
      .set(authAs(token))
      .expect(201);
  }

  // ── Setup endpoint ─────────────────────────────────────────────────────────

  describe('POST /projects/:id/setup-users', () => {
    it('creates the users object with email and password_hash fields', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);

      const obj = await prisma.objectDefinition.findFirst({
        where: { projectId: project.id, pluralName: 'myapp_users' },
        include: { fields: { select: { name: true, type: true } } },
      });

      expect(obj).toBeTruthy();
      expect(obj!.name).toBe('myapp_user');
      const fieldNames = obj!.fields.map((f) => f.name);
      expect(fieldNames).toContain('email');
      expect(fieldNames).toContain('password_hash');
      expect(obj!.fields.find((f) => f.name === 'password_hash')?.type).toBe(
        'PASSWORD',
      );
    });

    it('creates register and login route actions', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);

      const actions = await prisma.actionDefinition.findMany({
        where: { projectId: project.id, name: { in: ['register', 'login'] } },
        select: {
          name: true,
          method: true,
          path: true,
          publishedVersionId: true,
        },
      });

      expect(actions).toHaveLength(2);
      const register = actions.find((a) => a.name === 'register')!;
      const login = actions.find((a) => a.name === 'login')!;
      expect(register.method).toBe('POST');
      expect(register.path).toBe('/myapp_users/register');
      expect(login.path).toBe('/myapp_users/login');
      // Both must be published so they work in prod mode.
      expect(register.publishedVersionId).toBeTruthy();
      expect(login.publishedVersionId).toBeTruthy();
    });

    it('does NOT create a create_myapp_user scaffold action', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);

      const action = await prisma.actionDefinition.findFirst({
        where: { projectId: project.id, name: 'create_myapp_user' },
      });
      expect(action).toBeNull();
    });

    it('is idempotent — calling twice returns the same objectId', async () => {
      const { token, project } = await setup();
      const first = await runSetup(project.id, token);
      const second = await runSetup(project.id, token);
      expect((second.body as { objectId: string }).objectId).toBe(
        (first.body as { objectId: string }).objectId,
      );
    });

    it('requires OWNER role', async () => {
      const { project } = await setup();
      const { token: memberToken } = await dbManager.createUser();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/setup-users`)
        .set(authAs(memberToken))
        .expect(403);
    });
  });

  // ── Register route ─────────────────────────────────────────────────────────

  describe('POST /:slug/api/myapp_users/register', () => {
    it('creates a user and returns an end-user token', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);

      const res = await request(app.getHttpServer())
        .post(`/api/myapp_users/register`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'alice@example.com', password: 'secret123' })
        .expect(201);

      const registerData = (res.body as { data: string }).data;
      expect(typeof registerData).toBe('string');
      expect(registerData.length).toBe(64);
    });

    it('password is stored as bcrypt hash — never plain text', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);

      await request(app.getHttpServer())
        .post(`/api/myapp_users/register`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'bob@example.com', password: 'hunter2' })
        .expect(201);

      const rows: Array<{ password_hash: string }> = await knex
        .testOnlyKnex(`project_${project.id}.myapp_users`)
        .select('password_hash');
      expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
      expect(rows[0].password_hash).not.toBe('hunter2');
    });

    it('register response does not include password_hash', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);

      const res = await request(app.getHttpServer())
        .post(`/api/myapp_users/register`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'carol@example.com', password: 'pass' })
        .expect(201);

      // The result is the token string, not the user object — password_hash cannot leak.
      expect(typeof (res.body as { data: string }).data).toBe('string');
    });
  });

  // ── Login route ────────────────────────────────────────────────────────────

  describe('POST /:slug/api/myapp_users/login', () => {
    async function registerUser(
      projectSlug: string,
      dashboardToken: string,
      email: string,
      password: string,
    ): Promise<string> {
      const res = await request(app.getHttpServer())
        .post(`/api/myapp_users/register`)
        .set(PROJECT_SLUG_HEADER, projectSlug)
        .set('Authorization', `Bearer ${dashboardToken}`)
        .send({ email, password })
        .expect(201);
      return (res.body as { data: string }).data;
    }

    it('returns an end-user token with valid credentials', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);
      await registerUser(project.slug, token, 'dave@example.com', 'mypassword');

      const res = await request(app.getHttpServer())
        .post(`/api/myapp_users/login`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'dave@example.com', password: 'mypassword' })
        .expect(201);

      const loginData = (res.body as { data: string }).data;
      expect(typeof loginData).toBe('string');
      expect(loginData.length).toBe(64);
    });

    it('rejects wrong password with 401', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);
      await registerUser(project.slug, token, 'eve@example.com', 'correctpass');

      await request(app.getHttpServer())
        .post(`/api/myapp_users/login`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'eve@example.com', password: 'wrongpass' })
        .expect(401);
    });

    it('rejects unknown email with 401', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);

      await request(app.getHttpServer())
        .post(`/api/myapp_users/login`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'ghost@example.com', password: 'anything' })
        .expect(401);
    });

    it('token from login authenticates subsequent API calls', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);
      await registerUser(project.slug, token, 'frank@example.com', 'pass123');

      const loginRes = await request(app.getHttpServer())
        .post(`/api/myapp_users/login`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'frank@example.com', password: 'pass123' })
        .expect(201);

      const endUserToken = (loginRes.body as { data: string }).data;

      // End-user token can call the list route.
      const listRes = await request(app.getHttpServer())
        .get(`/api/myapp_users`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${endUserToken}`);

      expect(listRes.status).not.toBe(401);
      expect(listRes.status).not.toBe(403);
    });

    it('token from login has email in metadata (isAuthTokenMetadata)', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);
      await registerUser(project.slug, token, 'grace@example.com', 'pw');

      const loginRes = await request(app.getHttpServer())
        .post(`/api/myapp_users/login`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'grace@example.com', password: 'pw' })
        .expect(201);

      const endUserToken = (loginRes.body as { data: string }).data;

      // The token record should carry the email in metadata.
      const record = await prisma.endUserToken.findFirst({
        where: { prefix: endUserToken.slice(0, 8) },
        select: { metadata: true },
      });
      expect((record!.metadata as Record<string, unknown>).email).toBe(
        'grace@example.com',
      );
    });

    it('register and login tokens differ (new token each call)', async () => {
      const { token, project } = await setup();
      await runSetup(project.id, token);

      const registerToken = await registerUser(
        project.slug,
        token,
        'henry@example.com',
        'pw',
      );
      const loginRes = await request(app.getHttpServer())
        .post(`/api/myapp_users/login`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'henry@example.com', password: 'pw' })
        .expect(201);

      expect((loginRes.body as { data: string }).data).not.toBe(registerToken);
    });
  });
});
