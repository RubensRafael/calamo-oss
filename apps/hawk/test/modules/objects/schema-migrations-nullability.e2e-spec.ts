import { randomUUID } from 'crypto';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type {
  FieldResponseDto,
  SchemaMigrationResponseDto,
} from '@calamo/shared';
import { KnexService } from '../../../src/modules/shared/knex.service';

describe('SchemaMigrations E2E — nullability + restore', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let knex: KnexService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    knex = ctx.knex;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setup(slug: string) {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, { slug });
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

  function createField(token: string, objectId: string, body: object) {
    return request(app.getHttpServer())
      .post('/objects/' + objectId + '/fields')
      .set(authAs(token))
      .send(body);
  }

  function patchField(token: string, fieldId: string, body: object) {
    return request(app.getHttpServer())
      .patch('/fields/' + fieldId)
      .set(authAs(token))
      .send(body);
  }

  function listMigrations(token: string, projectId: string) {
    return request(app.getHttpServer())
      .get('/projects/' + projectId + '/schema-migrations')
      .set(authAs(token));
  }

  function rollback(token: string, projectId: string) {
    return request(app.getHttpServer())
      .post('/projects/' + projectId + '/schema-migrations/rollback')
      .set(authAs(token));
  }

  async function insertRow(
    schema: string,
    row: Record<string, unknown>,
  ): Promise<void> {
    await knex.testOnlyKnex(schema + '.items').insert({
      id: randomUUID(),
      ...row,
    });
  }

  async function createFieldId(
    token: string,
    objectId: string,
    body: object,
  ): Promise<string> {
    const res = await createField(token, objectId, body).expect(201);
    return (res.body as FieldResponseDto).id;
  }

  it('records an alterNullability migration on a nullability toggle', async () => {
    const { token, project, object } = await setup('snm-1');
    const fieldId = await createFieldId(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: false,
      isRequired: true,
    });

    await patchField(token, fieldId, { isNullable: true }).expect(200);

    const res = await listMigrations(token, project.id).expect(200);
    const migrations = res.body as SchemaMigrationResponseDto[];
    expect(migrations[0].operation).toBe('alterNullability');
    expect(migrations[0].reversible).toBe(true);
    expect(migrations[0].sql.toLowerCase()).toContain('drop not null');
    expect(migrations[0].description.toLowerCase()).toContain('nullable');
  });

  it('rolls back a nullability toggle and restores the column + metadata', async () => {
    const { token, project, object, schema } = await setup('snm-2');
    const fieldId = await createFieldId(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: false,
      isRequired: true,
    });
    await patchField(token, fieldId, { isNullable: true }).expect(200);
    expect(await dbManager.columnIsNullable(schema, 'items', 'note')).toBe(
      true,
    );

    await rollback(token, project.id).expect(200);

    expect(await dbManager.columnIsNullable(schema, 'items', 'note')).toBe(
      false,
    );
    const fields = await request(app.getHttpServer())
      .get('/objects/' + object.id + '/fields')
      .set(authAs(token))
      .expect(200);
    const note = (fields.body as FieldResponseDto[]).find(
      (field) => field.name === 'note',
    );
    expect(note?.isNullable).toBe(false);
  });

  it('blocks rollback when reverting to NOT NULL with null rows and no default', async () => {
    const { token, project, object, schema } = await setup('snm-3');
    const fieldId = await createFieldId(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: false,
      isRequired: true,
    });
    await patchField(token, fieldId, {
      isNullable: true,
      isRequired: false,
    }).expect(200);
    await insertRow(schema, { note: null });

    await rollback(token, project.id).expect(400);
  });

  it('backfills from the field default when reverting to NOT NULL', async () => {
    const { token, project, object, schema } = await setup('snm-4');
    const fieldId = await createFieldId(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: false,
      isRequired: false,
      defaultValue: 'n/a',
    });
    await patchField(token, fieldId, { isNullable: true }).expect(200);
    await insertRow(schema, { note: null });

    await rollback(token, project.id).expect(200);
    expect(await dbManager.columnIsNullable(schema, 'items', 'note')).toBe(
      false,
    );
  });

  it('restores defaultValue when rolling back a dropped column', async () => {
    const { token, project, object } = await setup('snm-5');
    const fieldId = await createFieldId(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'TEXT',
      isNullable: false,
      isRequired: false,
      defaultValue: 'active',
    });

    await request(app.getHttpServer())
      .delete('/fields/' + fieldId)
      .set(authAs(token))
      .expect(200);

    await rollback(token, project.id).expect(200);

    const fields = await request(app.getHttpServer())
      .get('/objects/' + object.id + '/fields')
      .set(authAs(token))
      .expect(200);
    const status = (fields.body as FieldResponseDto[]).find(
      (field) => field.name === 'status',
    );
    expect(status?.defaultValue).toBe('active');
  });
});
