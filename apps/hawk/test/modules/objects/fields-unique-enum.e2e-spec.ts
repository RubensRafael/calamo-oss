import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type { FieldResponseDto } from '@calamo/shared';

describe('Fields E2E — isUnique and enumValues via PATCH', () => {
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
      slug: `ue-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    const object = await dbManager.createObject(project.id, {
      name: 'item',
      pluralName: 'items',
    });
    return {
      token,
      project,
      object,
      schema: KnexService.prodSchemaNameFor(project.id),
    };
  }

  function createField(
    token: string,
    objectId: string,
    body: Record<string, unknown>,
  ) {
    return request(app.getHttpServer())
      .post(`/objects/${objectId}/fields`)
      .set(authAs(token))
      .send(body);
  }

  function patchField(
    token: string,
    fieldId: string,
    body: Record<string, unknown>,
  ) {
    return request(app.getHttpServer())
      .patch(`/fields/${fieldId}`)
      .set(authAs(token))
      .send(body);
  }

  // ── isUnique ──────────────────────────────────────────────────────────────

  it('adds UNIQUE constraint when toggling isUnique false → true', async () => {
    const { token, object, schema } = await setup();

    const created = await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isNullable: true,
    }).expect(201);
    const fieldId = (created.body as FieldResponseDto).id;
    expect((created.body as FieldResponseDto).isUnique).toBe(false);

    const res = await patchField(token, fieldId, { isUnique: true }).expect(
      200,
    );
    expect((res.body as FieldResponseDto).isUnique).toBe(true);

    const exists = await dbManager.constraintExists(
      schema,
      object.pluralName,
      `${object.pluralName}_code_unique`,
    );
    expect(exists).toBe(true);
  });

  it('removes UNIQUE constraint when toggling isUnique true → false', async () => {
    const { token, object, schema } = await setup();

    const created = await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isNullable: true,
      isUnique: true,
    }).expect(201);
    const fieldId = (created.body as FieldResponseDto).id;

    const res = await patchField(token, fieldId, { isUnique: false }).expect(
      200,
    );
    expect((res.body as FieldResponseDto).isUnique).toBe(false);

    const exists = await dbManager.constraintExists(
      schema,
      object.pluralName,
      `${object.pluralName}_code_unique`,
    );
    expect(exists).toBe(false);
  });

  it('blocks adding UNIQUE when duplicate values exist in prod', async () => {
    const { token, object } = await setup();

    const created = await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isNullable: true,
    }).expect(201);
    const fieldId = (created.body as FieldResponseDto).id;

    // Insert two rows with the same value via meta-actions endpoint.
    await request(app.getHttpServer())
      .post(`/objects/${object.id}/records`)
      .set(authAs(token))
      .send({ data: { code: 'dup' } })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/objects/${object.id}/records`)
      .set(authAs(token))
      .send({ data: { code: 'dup' } })
      .expect(201);

    await patchField(token, fieldId, { isUnique: true }).expect(409);
  });

  // ── enumValues ────────────────────────────────────────────────────────────

  it('adds an enum value (happy path)', async () => {
    const { token, object } = await setup();

    const created = await createField(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'ENUM',
      isNullable: true,
      enumValues: ['active', 'archived'],
    }).expect(201);
    const fieldId = (created.body as FieldResponseDto).id;

    const res = await patchField(token, fieldId, {
      enumValues: ['active', 'archived', 'pending'],
    }).expect(200);

    expect((res.body as FieldResponseDto).enumValues).toEqual([
      'active',
      'archived',
      'pending',
    ]);
  });

  it('removes an enum value that no row holds (happy path)', async () => {
    const { token, object } = await setup();

    const created = await createField(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'ENUM',
      isNullable: true,
      enumValues: ['active', 'archived'],
    }).expect(201);
    const fieldId = (created.body as FieldResponseDto).id;

    const res = await patchField(token, fieldId, {
      enumValues: ['active'],
    }).expect(200);

    expect((res.body as FieldResponseDto).enumValues).toEqual(['active']);
  });

  it('blocks removing an enum value that rows hold', async () => {
    const { token, object } = await setup();

    const created = await createField(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'ENUM',
      isNullable: true,
      enumValues: ['active', 'archived'],
    }).expect(201);
    const fieldId = (created.body as FieldResponseDto).id;

    await request(app.getHttpServer())
      .post(`/objects/${object.id}/records`)
      .set(authAs(token))
      .send({ data: { status: 'archived' } })
      .expect(201);

    await patchField(token, fieldId, { enumValues: ['active'] }).expect(409);
  });

  it('rejects setting enumValues on a non-ENUM field', async () => {
    const { token, object } = await setup();

    const created = await createField(token, object.id, {
      name: 'name',
      label: 'Name',
      type: 'TEXT',
      isNullable: true,
    }).expect(201);
    const fieldId = (created.body as FieldResponseDto).id;

    await patchField(token, fieldId, {
      enumValues: ['a', 'b'],
    }).expect(400);
  });
});
