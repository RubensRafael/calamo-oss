import type { INestApplication } from '@nestjs/common';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import type { App } from 'supertest/types';
import request from 'supertest';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type {
  ActionResponseDto,
  ApiKeyResponseDto,
  CreateApiKeyResponseDto,
} from '@calamo/shared';

describe('API keys (e2e)', () => {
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

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `ak-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return { token, teamId: team.id, projectId: project.id };
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────

  it('creates a key and returns the full token once', async () => {
    const { token, projectId } = await setup();
    const res = await request(app.getHttpServer())
      .post(`/projects/${projectId}/api-keys`)
      .set(authAs(token))
      .send({ label: 'my key' })
      .expect(201);

    const body = res.body as CreateApiKeyResponseDto;
    expect(body.label).toBe('my key');
    expect(typeof body.token).toBe('string');
    expect(body.token.length).toBe(64);
    expect(body.prefix).toBe(body.token.slice(0, 8));
    expect(body.revokedAt).toBeNull();
  });

  it('lists keys without exposing hash or full token', async () => {
    const { token, projectId } = await setup();
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/api-keys`)
      .set(authAs(token))
      .send({ label: 'k1' })
      .expect(201);

    const res = await request(app.getHttpServer())
      .get(`/projects/${projectId}/api-keys`)
      .set(authAs(token))
      .expect(200);

    // Asserts token/keyHash are absent, so the type must allow reading those keys — ApiKeyResponseDto omits them by design.
    const keys = res.body as Array<Record<string, unknown>>;
    expect(keys).toHaveLength(1);
    expect(keys[0].label).toBe('k1');
    expect(keys[0].token).toBeUndefined();
    expect(keys[0].keyHash).toBeUndefined();
  });

  it('revokes a key', async () => {
    const { token, projectId } = await setup();
    const createRes = await request(app.getHttpServer())
      .post(`/projects/${projectId}/api-keys`)
      .set(authAs(token))
      .send({ label: 'revoke me' })
      .expect(201);

    const { id } = createRes.body as CreateApiKeyResponseDto;

    await request(app.getHttpServer())
      .delete(`/projects/${projectId}/api-keys/${id}`)
      .set(authAs(token))
      .expect(200);

    const listRes = await request(app.getHttpServer())
      .get(`/projects/${projectId}/api-keys`)
      .set(authAs(token))
      .expect(200);

    const keys = listRes.body as ApiKeyResponseDto[];
    expect(keys[0].revokedAt).not.toBeNull();
  });

  it('returns 409 revoking an already-revoked key', async () => {
    const { token, projectId } = await setup();
    const { id } = (
      await request(app.getHttpServer())
        .post(`/projects/${projectId}/api-keys`)
        .set(authAs(token))
        .send({ label: 'x' })
        .expect(201)
    ).body as CreateApiKeyResponseDto;

    await request(app.getHttpServer())
      .delete(`/projects/${projectId}/api-keys/${id}`)
      .set(authAs(token))
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/projects/${projectId}/api-keys/${id}`)
      .set(authAs(token))
      .expect(409);
  });

  // ── Dynamic router auth ───────────────────────────────────────────────────

  async function setupWithAction() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `rk-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);

    // Create a minimal GET action
    const actionRes = await request(app.getHttpServer())
      .post(`/projects/${project.id}/actions`)
      .set(authAs(token))
      .send({
        name: 'ping',
        type: 'route',
        method: 'GET',
        path: '/ping',
        inputs: [],
        steps: [
          {
            kind: 'command',
            ref: 'STR_CONCAT',
            args: { text1: 'pong', text2: '' },
            output: 'result',
          },
        ],
      })
      .expect(201);

    expect(actionRes.body).toBeDefined();
    const actionId = (actionRes.body as ActionResponseDto).id;

    await request(app.getHttpServer())
      .post(`/actions/${actionId}/publish`)
      .set(authAs(token))
      .expect(201);

    return { token, projectSlug: project.slug, projectId: project.id };
  }

  it('allows dynamic route call with valid JWT (dashboard traffic)', async () => {
    const { token, projectSlug } = await setupWithAction();
    await request(app.getHttpServer())
      .get(`/api/ping`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('allows dynamic route call with valid API key', async () => {
    const { token, projectSlug, projectId } = await setupWithAction();
    const { token: apiToken } = (
      await request(app.getHttpServer())
        .post(`/projects/${projectId}/api-keys`)
        .set(authAs(token))
        .send({ label: 'consumer' })
        .expect(201)
    ).body as CreateApiKeyResponseDto;

    await request(app.getHttpServer())
      .get(`/api/ping`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${apiToken}`)
      .expect(200);
  });

  it('rejects dynamic route call with revoked API key', async () => {
    const { token, projectSlug, projectId } = await setupWithAction();
    const { id, token: apiToken } = (
      await request(app.getHttpServer())
        .post(`/projects/${projectId}/api-keys`)
        .set(authAs(token))
        .send({ label: 'revoke-me' })
        .expect(201)
    ).body as CreateApiKeyResponseDto;

    await request(app.getHttpServer())
      .delete(`/projects/${projectId}/api-keys/${id}`)
      .set(authAs(token))
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/ping`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${apiToken}`)
      .expect(401);
  });

  it('rejects dynamic route call with no credentials', async () => {
    const { projectSlug } = await setupWithAction();
    await request(app.getHttpServer())
      .get(`/api/ping`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .expect(401);
  });

  it('rejects dynamic route call with unknown token', async () => {
    const { projectSlug } = await setupWithAction();
    await request(app.getHttpServer())
      .get(`/api/ping`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set(
        'Authorization',
        'Bearer deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
      )
      .expect(401);
  });
});
