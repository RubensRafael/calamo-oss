import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type {
  ConfirmableResponseDto,
  CreateEndUserTokenResponseDto,
  ScopeGroupDto,
} from '@calamo/shared';

describe('Scope groups (e2e)', () => {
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
      slug: `sg-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return { token, projectId: project.id, projectSlug: project.slug };
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────

  it('creates a scope group', async () => {
    const { token, projectId } = await setup();

    const res = await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'Read Only', slug: 'read_only', actionIds: ['id1', 'id2'] })
      .expect(201);

    const body = res.body as ScopeGroupDto;
    expect(body.name).toBe('Read Only');
    expect(body.slug).toBe('read_only');
    expect(body.actionIds).toEqual(['id1', 'id2']);
  });

  it('rejects duplicate slug within same project', async () => {
    const { token, projectId } = await setup();

    await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'First', slug: 'my_scope', actionIds: [] })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'Second', slug: 'my_scope', actionIds: [] })
      .expect(409);
  });

  it('lists scope groups', async () => {
    const { token, projectId } = await setup();

    await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'A', slug: 'group_a', actionIds: [] })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'B', slug: 'group_b', actionIds: [] })
      .expect(201);

    const res = await request(app.getHttpServer())
      .get(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .expect(200);

    expect((res.body as ScopeGroupDto[]).length).toBe(2);
  });

  it('updates actionIds and name', async () => {
    const { token, projectId } = await setup();

    const created = await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'Original', slug: 'orig', actionIds: ['old'] })
      .expect(201);
    const { id } = created.body as ScopeGroupDto;

    const res = await request(app.getHttpServer())
      .patch(`/projects/${projectId}/scope-groups/${id}`)
      .set(authAs(token))
      .send({ name: 'Updated', actionIds: ['new1', 'new2'] })
      .expect(200);

    const body = res.body as ScopeGroupDto;
    expect(body.name).toBe('Updated');
    expect(body.actionIds).toEqual(['new1', 'new2']);
  });

  // ── Delete ────────────────────────────────────────────────────────────────

  it('deletes a scope group with no active tokens directly', async () => {
    const { token, projectId } = await setup();

    const created = await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'Temp', slug: 'temp', actionIds: [] })
      .expect(201);
    const { id } = created.body as ScopeGroupDto;

    await request(app.getHttpServer())
      .delete(`/projects/${projectId}/scope-groups/${id}`)
      .set(authAs(token))
      .expect(200);

    const list = await request(app.getHttpServer())
      .get(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .expect(200);
    expect((list.body as ScopeGroupDto[]).length).toBe(0);
  });

  it('requires confirmation when active tokens use the group', async () => {
    const { token, projectId, projectSlug } = await setup();

    const createdGroup = await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'Guarded', slug: 'guarded', actionIds: [] })
      .expect(201);
    const groupId = (createdGroup.body as ScopeGroupDto).id;

    // Create an active token in this scope group
    await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'tok', scopeGroups: ['guarded'] })
      .expect(201);

    // First delete attempt — requires confirmation
    const firstAttempt = await request(app.getHttpServer())
      .delete(`/projects/${projectId}/scope-groups/${groupId}`)
      .set(authAs(token))
      .expect(200);

    const body = firstAttempt.body as ConfirmableResponseDto<ScopeGroupDto>;
    expect(body.requiresConfirmation).toBe(true);
    expect(body.token).toBeTruthy();
    expect(body.warnings[0]).toContain('1 active token');

    // Second attempt with confirmToken — succeeds and revokes the token
    await request(app.getHttpServer())
      .delete(
        `/projects/${projectId}/scope-groups/${groupId}?confirmToken=${body.token}`,
      )
      .set(authAs(token))
      .expect(200);

    const list = await request(app.getHttpServer())
      .get(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .expect(200);
    expect((list.body as ScopeGroupDto[]).length).toBe(0);
  });

  it('revoked token from deleted group is rejected on dynamic API', async () => {
    const { token, projectId, projectSlug } = await setup();

    const createdGroup = await request(app.getHttpServer())
      .post(`/projects/${projectId}/scope-groups`)
      .set(authAs(token))
      .send({ name: 'Bye', slug: 'bye', actionIds: [] })
      .expect(201);
    const groupId = (createdGroup.body as ScopeGroupDto).id;

    const created = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'tok', scopeGroups: ['bye'] })
      .expect(201);
    const endUserToken = (created.body as CreateEndUserTokenResponseDto).token;

    // Delete group with confirmation
    const firstAttempt = await request(app.getHttpServer())
      .delete(`/projects/${projectId}/scope-groups/${groupId}`)
      .set(authAs(token))
      .expect(200);
    const { token: confirmToken } =
      firstAttempt.body as ConfirmableResponseDto<ScopeGroupDto>;

    await request(app.getHttpServer())
      .delete(
        `/projects/${projectId}/scope-groups/${groupId}?confirmToken=${confirmToken}`,
      )
      .set(authAs(token))
      .expect(200);

    // End-user token was revoked — dynamic API rejects it
    await request(app.getHttpServer())
      .get(`/api/anything`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${endUserToken}`)
      .expect(401);
  });
});
