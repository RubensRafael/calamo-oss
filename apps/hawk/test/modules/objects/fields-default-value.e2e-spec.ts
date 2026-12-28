import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { FieldResponseDto, StepDto } from '@calamo/shared';

describe('Fields E2E — defaultValue + isNullable toggle', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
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
      slug: `def-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    const projectCtx: ProjectResourceContext = {
      type: 'project',
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
    const object = await dbManager.createObject(project.id, {
      name: 'item',
      pluralName: 'items',
    });
    return {
      token,
      project,
      projectCtx,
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

  async function insert(
    projectCtx: ProjectResourceContext,
    name: string,
    data: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null> {
    const step: StepDto = {
      kind: 'command',
      ref: 'DB_INSERT',
      args: { object: 'items', data },
      output: 'row',
    };
    const action = await actionsService.create(projectCtx, {
      name,
      inputs: [],
      steps: [step],
    });
    const ctx: ActionResourceContext = {
      type: 'action',
      teamId: projectCtx.teamId,
      projectId: projectCtx.projectId,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
      actionId: action.id,
      actionName: action.name,
    };
    return (await actionsService.run(ctx, {}, 'INTERNAL')) as Record<
      string,
      unknown
    > | null;
  }

  it('applies a TEXT default when the field is omitted on insert', async () => {
    const { token, object, projectCtx } = await setup();
    await createField(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'TEXT',
      isNullable: false,
      isRequired: false,
      defaultValue: 'active',
    }).expect(201);

    const row = await insert(projectCtx, 'ins', {});
    expect(row?.status).toBe('active');
  });

  it('applies a NUMBER default (0) when omitted', async () => {
    const { token, object, projectCtx } = await setup();
    await createField(token, object.id, {
      name: 'qty',
      label: 'Qty',
      type: 'NUMBER',
      isNullable: false,
      isRequired: false,
      defaultValue: 0,
    }).expect(201);

    const row = await insert(projectCtx, 'ins', {});
    expect(Number(row?.qty)).toBe(0);
  });

  it('does not override an explicit null with the default on a nullable field', async () => {
    const { token, object, projectCtx } = await setup();
    await createField(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: true,
      isRequired: false,
      defaultValue: 'fallback',
    }).expect(201);

    const omitted = await insert(projectCtx, 'ins_omit', {});
    expect(omitted?.note).toBe('fallback'); // omission → default fills in

    const explicit = await insert(projectCtx, 'ins_null', { note: null });
    expect(explicit?.note).toBeNull(); // explicit null is preserved
  });

  it('exposes defaultValue in the field response', async () => {
    const { token, object } = await setup();
    const res = await createField(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'TEXT',
      isNullable: false,
      isRequired: false,
      defaultValue: 'active',
    }).expect(201);
    expect((res.body as FieldResponseDto).defaultValue).toBe('active');
  });

  it('rejects isNullable=false with no required and no default', async () => {
    const { token, object } = await setup();
    await createField(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'TEXT',
      isNullable: false,
      isRequired: false,
    }).expect(400);
  });

  it('rejects a default on a PASSWORD field', async () => {
    const { token, object } = await setup();
    await createField(token, object.id, {
      name: 'secret',
      label: 'Secret',
      type: 'PASSWORD',
      isNullable: true,
      isRequired: false,
      defaultValue: 'hunter2',
    }).expect(400);
  });

  it('rejects a default that does not match the field type', async () => {
    const { token, object } = await setup();
    await createField(token, object.id, {
      name: 'qty',
      label: 'Qty',
      type: 'NUMBER',
      isNullable: true,
      isRequired: false,
      defaultValue: 'not-a-number',
    }).expect(400);
  });

  it('toggles isNullable false → true via PATCH (DROP NOT NULL)', async () => {
    const { token, object, schema } = await setup();
    const res = await createField(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: false,
      isRequired: true,
    }).expect(201);
    const fieldId = (res.body as FieldResponseDto).id;
    expect(await dbManager.columnIsNullable(schema, 'items', 'note')).toBe(
      false,
    );

    await patchField(token, fieldId, { isNullable: true }).expect(200);
    expect(await dbManager.columnIsNullable(schema, 'items', 'note')).toBe(
      true,
    );
  });

  it('blocks isNullable true → false when null rows exist and no default', async () => {
    const { token, object, projectCtx } = await setup();
    const res = await createField(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: true,
      isRequired: false,
    }).expect(201);
    const fieldId = (res.body as FieldResponseDto).id;
    await insert(projectCtx, 'ins', {}); // note stays NULL

    // isRequired:true keeps the target state valid (so it isn't rejected by the
    // invariant) — the block here is the existing NULL row with no default.
    await patchField(token, fieldId, {
      isNullable: false,
      isRequired: true,
    }).expect(409);
  });

  it('backfills null rows from defaultValue and sets NOT NULL', async () => {
    const { token, object, projectCtx, schema } = await setup();
    const res = await createField(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: true,
      isRequired: false,
    }).expect(201);
    const fieldId = (res.body as FieldResponseDto).id;
    await insert(projectCtx, 'ins', {}); // note stays NULL

    await patchField(token, fieldId, {
      isNullable: false,
      defaultValue: 'n/a',
    }).expect(200);
    expect(await dbManager.columnIsNullable(schema, 'items', 'note')).toBe(
      false,
    );
  });

  it('rejects toggling isNullable=false via update with no required and no default', async () => {
    const { token, object } = await setup();
    const res = await createField(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: true,
      isRequired: false,
    }).expect(201);
    const fieldId = (res.body as FieldResponseDto).id;
    await patchField(token, fieldId, { isNullable: false }).expect(400);
  });

  it('rejects isRequired=true combined with isCreatable=false', async () => {
    const { token, object } = await setup();
    await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isRequired: true,
      isCreatable: false,
    }).expect(400);
  });

  it('rejects an ENUM default outside the allowed values', async () => {
    const { token, object } = await setup();
    await createField(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'ENUM',
      enumValues: ['active', 'inactive'],
      isNullable: true,
      isRequired: false,
      defaultValue: 'archived',
    }).expect(400);
  });

  it('rejects a default on a relation field', async () => {
    const { token, object, project } = await setup();
    await dbManager.createObject(project.id, {
      name: 'category',
      pluralName: 'categories',
    });
    await createField(token, object.id, {
      name: 'category_id',
      label: 'Category',
      type: 'UUID',
      relatesTo: 'categories',
      isNullable: true,
      isRequired: false,
      defaultValue: '11111111-1111-4111-8111-111111111111',
    }).expect(400);
  });

  it('applies a default set via update on a later insert', async () => {
    const { token, object, projectCtx } = await setup();
    const res = await createField(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: true,
      isRequired: false,
    }).expect(201);
    const fieldId = (res.body as FieldResponseDto).id;
    await patchField(token, fieldId, { defaultValue: 'patched' }).expect(200);

    const row = await insert(projectCtx, 'ins', {});
    expect(row?.note).toBe('patched');
  });

  it('clears defaultValue via PATCH and subsequent inserts receive null', async () => {
    const { token, object, projectCtx } = await setup();
    const res = await createField(token, object.id, {
      name: 'note',
      label: 'Note',
      type: 'TEXT',
      isNullable: true,
      isRequired: false,
      defaultValue: 'initial',
    }).expect(201);
    const fieldId = (res.body as FieldResponseDto).id;

    const patched = await patchField(token, fieldId, {
      defaultValue: null,
    }).expect(200);
    expect((patched.body as FieldResponseDto).defaultValue).toBeNull();

    const row = await insert(projectCtx, 'clr', {});
    expect(row?.note).toBeNull();
  });

  it('applies a DATETIME default when omitted', async () => {
    const { token, object, projectCtx } = await setup();
    await createField(token, object.id, {
      name: 'ts',
      label: 'Timestamp',
      type: 'DATETIME',
      isNullable: false,
      isRequired: false,
      defaultValue: '2026-01-01T00:00:00.000Z',
    }).expect(201);

    const row = await insert(projectCtx, 'ins', {});
    expect(new Date(String(row?.ts)).getUTCFullYear()).toBe(2026);
  });
});
