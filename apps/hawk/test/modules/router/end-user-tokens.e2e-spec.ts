import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';
import type {
  CreateApiKeyResponseDto,
  CreateEndUserTokenResponseDto,
  EndUserTokenDto,
} from '@calamo/shared';

describe('End-user tokens — _tokens CRUD and auth', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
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
      slug: `eut-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return {
      token,
      projectId: project.id,
      projectSlug: project.slug,
      teamId: team.id,
    };
  }

  async function createApiKey(projectId: string, dashboardToken: string) {
    const res = await request(app.getHttpServer())
      .post(`/projects/${projectId}/api-keys`)
      .set(authAs(dashboardToken))
      .send({ label: 'test key' })
      .expect(201);
    return (res.body as CreateApiKeyResponseDto).token;
  }

  async function createScopeGroup(
    projectId: string,
    dashboardToken: string,
    slug: string,
    actionIds: string[],
  ) {
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(dashboardToken))
      .send({ name: slug, slug, actionIds })
      .expect(201);
  }

  /** Creates an object via HTTP (which auto-scaffolds route actions) and returns the list action ID. */
  async function setupRouteAction(
    projectId: string,
    token: string,
  ): Promise<string> {
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/objects`)
      .set(authAs(token))
      .send({
        name: 'item',
        pluralName: 'items',
        singularLabel: 'Item',
        pluralLabel: 'Items',
      })
      .expect(201);

    const action = await prisma.actionDefinition.findFirst({
      where: { projectId, name: 'list_items', type: 'route' },
      select: { id: true },
    });
    return action!.id;
  }

  // ── _tokens CRUD ──────────────────────────────────────────────────────────

  it('creates a token and returns raw value once (dashboard JWT auth)', async () => {
    const { token, projectSlug } = await setup();

    const res = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Alice session' })
      .expect(201);

    const body = res.body as CreateEndUserTokenResponseDto;
    expect(body.name).toBe('Alice session');
    expect(typeof body.token).toBe('string');
    expect(body.token.length).toBe(64);
    expect(body.prefix).toBe(body.token.slice(0, 8));
    expect(body.revokedAt).toBeNull();
  });

  it('creates a token via API key auth', async () => {
    const { token, projectId, projectSlug } = await setup();
    const apiKey = await createApiKey(projectId, token);

    await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${apiKey}`)
      .send({ name: 'Bob session' })
      .expect(201);
  });

  it('lists tokens without exposing hash', async () => {
    const { token, projectSlug } = await setup();

    await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'tok1' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'tok2' })
      .expect(201);

    const res = await request(app.getHttpServer())
      .get(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const tokens = res.body as Array<Record<string, unknown>>;
    expect(tokens).toHaveLength(2);
    expect(tokens[0].tokenHash).toBeUndefined();
    expect(typeof tokens[0].prefix).toBe('string');
  });

  it('revokes a token using the raw token value', async () => {
    const { token, projectSlug } = await setup();

    const created = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'to revoke' })
      .expect(201);

    const { token: rawToken } = created.body as CreateEndUserTokenResponseDto;

    const revoked = await request(app.getHttpServer())
      .delete(`/api/_tokens/${rawToken}`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect((revoked.body as EndUserTokenDto).revokedAt).toBeTruthy();
  });

  it('creates token with scope group slug', async () => {
    const { token, projectId, projectSlug } = await setup();
    await createScopeGroup(projectId, token, 'read_only', ['action-id-1']);

    const res = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'scoped', scopeGroups: ['read_only'] })
      .expect(201);

    expect(
      (res.body as CreateEndUserTokenResponseDto).scopeGroupSlugs,
    ).toContain('read_only');
  });

  // ── End-user token auth ───────────────────────────────────────────────────

  it('end-user token is rejected on _tokens admin endpoint (403)', async () => {
    const { token, projectSlug } = await setup();

    const created = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'end user' })
      .expect(201);
    const endUserToken = (created.body as CreateEndUserTokenResponseDto).token;

    await request(app.getHttpServer())
      .get(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${endUserToken}`)
      .expect(403);
  });

  it('revoked end-user token is rejected (401)', async () => {
    const { token, projectSlug } = await setup();

    const created = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'to revoke' })
      .expect(201);
    const { token: endUserToken } =
      created.body as CreateEndUserTokenResponseDto;

    await request(app.getHttpServer())
      .delete(`/api/_tokens/${endUserToken}`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/anything`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${endUserToken}`)
      .expect(401);
  });

  it('expired end-user token is rejected (401)', async () => {
    const { token, projectSlug } = await setup();

    const past = new Date(Date.now() - 1000).toISOString();
    const created = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'expired', expiresAt: past })
      .expect(201);
    const endUserToken = (created.body as CreateEndUserTokenResponseDto).token;

    await request(app.getHttpServer())
      .get(`/api/anything`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${endUserToken}`)
      .expect(401);
  });

  // ── Scope enforcement ─────────────────────────────────────────────────────

  it('end-user token with full access (no scope) can call any route', async () => {
    const { token, projectId, projectSlug } = await setup();
    await setupRouteAction(projectId, token);

    const created = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'full access' })
      .expect(201);
    const endUserToken = (created.body as CreateEndUserTokenResponseDto).token;

    // Route exists but fails at engine level (no object) — not a 401/403
    const res = await request(app.getHttpServer())
      .get(`/api/items`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${endUserToken}`);
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('end-user token with scope group containing the action ID can call the route', async () => {
    const { token, projectId, projectSlug } = await setup();
    const actionId = await setupRouteAction(projectId, token);
    await createScopeGroup(projectId, token, 'allowed', [actionId]);

    const created = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'scoped allowed', scopeGroups: ['allowed'] })
      .expect(201);
    const endUserToken = (created.body as CreateEndUserTokenResponseDto).token;

    const res = await request(app.getHttpServer())
      .get(`/api/items`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${endUserToken}`);
    expect(res.status).not.toBe(403);
  });

  it('end-user token with scope group that excludes the action ID gets 403', async () => {
    const { token, projectId, projectSlug } = await setup();
    await setupRouteAction(projectId, token);
    await createScopeGroup(projectId, token, 'restricted', ['other-action-id']);

    const created = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'scoped restricted', scopeGroups: ['restricted'] })
      .expect(201);
    const endUserToken = (created.body as CreateEndUserTokenResponseDto).token;

    await request(app.getHttpServer())
      .get(`/api/items`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${endUserToken}`)
      .expect(403);
  });
});
