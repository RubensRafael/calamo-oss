import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ObjectsService } from '../../../src/modules/objects/objects.service';
import { FieldsService } from '../../../src/modules/objects/fields.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';
import type { KnexService } from '../../../src/modules/shared/knex.service';
import type { ErrorEnvelope } from '@calamo/shared';

describe('Dynamic REST router (#9)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let objectsService: ObjectsService;
  let fieldsService: FieldsService;
  let prisma: PrismaService;
  let knex: KnexService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    objectsService = app.get(ObjectsService);
    fieldsService = app.get(FieldsService);
    prisma = ctx.prisma;
    knex = ctx.knex;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setupTeamWithObject() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `r${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);

    const obj = await objectsService.create(
      {
        type: 'project',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
      },
      {
        name: 'widget',
        pluralName: 'widgets',
        singularLabel: 'Widget',
        pluralLabel: 'Widgets',
      },
    );

    await fieldsService.create(
      {
        type: 'object',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        objectId: obj.id,
        pluralName: obj.pluralName,
      },
      {
        name: 'name',
        label: 'Name',
        type: 'TEXT',
        isRequired: true,
        isNullable: false,
      },
    );
    await fieldsService.create(
      {
        type: 'object',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        objectId: obj.id,
        pluralName: obj.pluralName,
      },
      {
        name: 'secret',
        label: 'Secret',
        type: 'TEXT',
        isRequired: false,
        isNullable: true,
        isVisible: false,
        isCreatable: false,
        isUpdatable: false,
      },
    );

    return { team, project, obj, token };
  }

  it('GET /api/<plural> returns an empty list initially', async () => {
    const { project, token } = await setupTeamWithObject();
    const res = await request(app.getHttpServer())
      .get(`/api/widgets`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const data = (res.body as { data: unknown[] }).data;
    expect(Array.isArray(data)).toBe(true);
    expect(data).toHaveLength(0);
  });

  it('POST /api/<plural> creates a row and strips non-visible keys from response', async () => {
    const { project, token } = await setupTeamWithObject();
    const res = await request(app.getHttpServer())
      .post(`/api/widgets`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Alpha' })
      .expect(201);
    const body = (res.body as { data: Record<string, unknown> }).data;
    expect(body.id).toBeDefined();
    expect(body.name).toBe('Alpha');
    expect('secret' in body).toBe(false);
  });

  it('POST body strip drops non-creatable keys before the action sees them', async () => {
    const { project, token } = await setupTeamWithObject();
    await request(app.getHttpServer())
      .post(`/api/widgets`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bravo', secret: 'leak' })
      .expect(201);
    const direct = (await knex
      .testOnlyKnex(`project_${project.id}.widgets`)
      .first()) as Record<string, unknown>;
    expect(direct.name).toBe('Bravo');
    expect(direct.secret).toBeNull();
  });

  it('GET /api/<plural>/:id returns a row by id', async () => {
    const { project, token } = await setupTeamWithObject();
    const created = (
      await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Charlie' })
        .expect(201)
    ).body as { data: { id: string } };
    const res = await request(app.getHttpServer())
      .get(`/api/widgets/${created.data.id}`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const body = (res.body as { data: Record<string, unknown> }).data;
    expect(body.id).toBe(created.data.id);
    expect(body.name).toBe('Charlie');
  });

  it('PATCH /api/<plural>/:id updates via partial payload and strips hidden keys', async () => {
    const { project, token } = await setupTeamWithObject();
    const created = (
      await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Delta' })
        .expect(201)
    ).body as { data: { id: string } };
    const res = await request(app.getHttpServer())
      .patch(`/api/widgets/${created.data.id}`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Delta2' })
      .expect(200);
    const body = (res.body as { data: Record<string, unknown> }).data;
    expect(body.name).toBe('Delta2');
    expect('secret' in body).toBe(false);
  });

  it('DELETE /api/<plural>/:id removes the row and returns projected shape', async () => {
    const { project, token } = await setupTeamWithObject();
    const created = (
      await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Echo' })
        .expect(201)
    ).body as { data: { id: string } };
    const res = await request(app.getHttpServer())
      .delete(`/api/widgets/${created.data.id}`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const body = (res.body as { data: Record<string, unknown> }).data;
    expect(body.id).toBe(created.data.id);
    expect('secret' in body).toBe(false);
  });

  it('returns 404 for a path that no action claims', async () => {
    const { project, token } = await setupTeamWithObject();
    await request(app.getHttpServer())
      .get(`/api/ghosts`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('returns 404 for an internal action even when path matches', async () => {
    const { project, token } = await setupTeamWithObject();
    await prisma.actionDefinition.updateMany({
      where: { projectId: project.id, name: 'list_widgets' },
      data: { type: 'function' },
    });
    await request(app.getHttpServer())
      .get(`/api/widgets`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  describe('error envelope', () => {
    const MISSING_ID = '00000000-0000-0000-0000-000000000000';

    it('emits ROUTE_NOT_FOUND envelope when no action claims the path', async () => {
      const { project, token } = await setupTeamWithObject();
      const res = await request(app.getHttpServer())
        .get(`/api/ghosts`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
      const body = res.body as ErrorEnvelope;
      expect(body.error.code).toBe('ROUTE_NOT_FOUND');
      expect(typeof body.error.message).toBe('string');
    });

    it('emits ROW_NOT_FOUND envelope on GET by missing id (throwIfMissing default)', async () => {
      const { project, token } = await setupTeamWithObject();
      const res = await request(app.getHttpServer())
        .get(`/api/widgets/${MISSING_ID}`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
      const body = res.body as ErrorEnvelope;
      expect(body.error.code).toBe('ROW_NOT_FOUND');
      expect(body.error.message).toContain('widgets');
      expect(body.error.details).toEqual({
        object: 'widgets',
        id: MISSING_ID,
      });
    });

    it('emits VALIDATION_FAILED envelope on GET by a malformed (non-UUID) id', async () => {
      const { project, token } = await setupTeamWithObject();
      const res = await request(app.getHttpServer())
        .get(`/api/widgets/not-a-uuid`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
      const body = res.body as ErrorEnvelope;
      expect(body.error.code).toBe('VALIDATION_FAILED');
      expect(typeof body.error.message).toBe('string');
    });

    it('emits VALIDATION_FAILED envelope when required field is missing', async () => {
      const { project, token } = await setupTeamWithObject();
      const res = await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({})
        .expect(400);
      const body = res.body as ErrorEnvelope;
      expect(body.error.code).toBe('VALIDATION_FAILED');
      // Field key reflects the zod path; required `name` lives under the
      // body input slot.
      const fields = body.error.fields ?? {};
      const hasNameField = Object.keys(fields).some((key) =>
        key.endsWith('name'),
      );
      expect(hasNameField).toBe(true);
    });

    it('emits ROW_NOT_FOUND envelope on PATCH for missing id', async () => {
      const { project, token } = await setupTeamWithObject();
      const res = await request(app.getHttpServer())
        .patch(`/api/widgets/${MISSING_ID}`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'X' })
        .expect(404);
      const body = res.body as ErrorEnvelope;
      expect(body.error.code).toBe('ROW_NOT_FOUND');
    });

    it('emits ROW_NOT_FOUND envelope on DELETE for missing id', async () => {
      const { project, token } = await setupTeamWithObject();
      const res = await request(app.getHttpServer())
        .delete(`/api/widgets/${MISSING_ID}`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);
      const body = res.body as ErrorEnvelope;
      expect(body.error.code).toBe('ROW_NOT_FOUND');
    });

    it('honors throwIfMissing=false on DB_GET_ONE_BY_ID (returns null body, 200)', async () => {
      const { project, token } = await setupTeamWithObject();
      // Authored action uses scaffolded `get_widget_by_id` — flip its option
      // and assert the engine returns null instead of throwing.
      await prisma.actionDefinition.updateMany({
        where: { projectId: project.id, name: 'get_widget_by_id' },
        data: {
          steps: [
            {
              kind: 'command',
              ref: 'DB_GET_ONE_BY_ID',
              args: { object: 'widgets', id: 'ref.inputs.id' },
              options: { throwIfMissing: false },
              output: 'row',
            },
          ],
        },
      });
      const res = await request(app.getHttpServer())
        .get(`/api/widgets/${MISSING_ID}?env=staging`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      // The envelope wraps null as `{ data: null }`. We just need the call
      // to succeed instead of throwing ROW_NOT_FOUND.
      expect((res.body as { data: unknown }).data).toBeNull();
    });
  });
});
