import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { FieldResponseDto, StepDto } from '@calamo/shared';
import { CommandError } from '../../../src/modules/engine/command-error';

describe('Fields E2E — validations', () => {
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
      slug: `val-${Math.random().toString(36).slice(2, 8)}`,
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
    return { token, project, projectCtx, object };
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

  async function createActionCtx(
    projectCtx: ProjectResourceContext,
    steps: StepDto[],
  ): Promise<ActionResourceContext> {
    const action = await actionsService.create(projectCtx, {
      name: `test_${Math.random().toString(36).slice(2, 8)}`,
      inputs: [],
      steps,
    });
    return {
      type: 'action',
      teamId: projectCtx.teamId,
      projectId: projectCtx.projectId,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
      actionId: action.id,
      actionName: action.name,
    };
  }

  it('stores validations and exposes them in GET response', async () => {
    const { token, object } = await setup();
    const res = await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isRequired: true,
      validations: { minLength: 2, maxLength: 10 },
    }).expect(201);
    const body = res.body as FieldResponseDto;
    expect(body.validations).toEqual({ minLength: 2, maxLength: 10 });
  });

  it('rejects DB_INSERT when TEXT value violates minLength', async () => {
    const { token, object, projectCtx } = await setup();
    await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isRequired: true,
      validations: { minLength: 3 },
    }).expect(201);

    const actionCtx = await createActionCtx(projectCtx, [
      {
        kind: 'command',
        ref: 'DB_INSERT',
        args: { object: 'items', data: { code: 'ab' } },
        output: 'row',
      },
    ]);
    await expect(
      actionsService.run(actionCtx, {}, 'INTERNAL'),
    ).rejects.toBeInstanceOf(CommandError);
  });

  it('accepts DB_INSERT when TEXT value satisfies minLength', async () => {
    const { token, object, projectCtx } = await setup();
    await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isRequired: true,
      validations: { minLength: 3 },
    }).expect(201);

    const actionCtx = await createActionCtx(projectCtx, [
      {
        kind: 'command',
        ref: 'DB_INSERT',
        args: { object: 'items', data: { code: 'abc' } },
        output: 'row',
      },
    ]);
    const result = await actionsService.run(actionCtx, {}, 'INTERNAL');
    expect(result).toMatchObject({ code: 'abc' });
  });

  it('rejects DB_INSERT when TEXT value is not in allowedValues', async () => {
    const { token, object, projectCtx } = await setup();
    await createField(token, object.id, {
      name: 'status',
      label: 'Status',
      type: 'TEXT',
      isRequired: true,
      validations: { allowedValues: ['active', 'inactive'] },
    }).expect(201);

    const actionCtx = await createActionCtx(projectCtx, [
      {
        kind: 'command',
        ref: 'DB_INSERT',
        args: { object: 'items', data: { status: 'pending' } },
        output: 'row',
      },
    ]);
    await expect(
      actionsService.run(actionCtx, {}, 'INTERNAL'),
    ).rejects.toBeInstanceOf(CommandError);
  });

  it('rejects DB_INSERT when NUMBER value violates min', async () => {
    const { token, object, projectCtx } = await setup();
    await createField(token, object.id, {
      name: 'qty',
      label: 'Qty',
      type: 'NUMBER',
      isRequired: true,
      validations: { min: 1 },
    }).expect(201);

    const actionCtx = await createActionCtx(projectCtx, [
      {
        kind: 'command',
        ref: 'DB_INSERT',
        args: { object: 'items', data: { qty: 0 } },
        output: 'row',
      },
    ]);
    await expect(
      actionsService.run(actionCtx, {}, 'INTERNAL'),
    ).rejects.toBeInstanceOf(CommandError);
  });

  it('updates validations via PATCH', async () => {
    const { token, object } = await setup();
    const createRes = await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isRequired: true,
      validations: { minLength: 2 },
    }).expect(201);

    const fieldId = (createRes.body as FieldResponseDto).id;
    const patchRes = await request(app.getHttpServer())
      .patch(`/fields/${fieldId}`)
      .set(authAs(token))
      .send({ validations: { minLength: 5, maxLength: 50 } })
      .expect(200);

    const body = patchRes.body as FieldResponseDto;
    expect(body.validations).toEqual({ minLength: 5, maxLength: 50 });
  });

  it('clears validations via PATCH', async () => {
    const { token, object } = await setup();
    const createRes = await createField(token, object.id, {
      name: 'tag',
      label: 'Tag',
      type: 'TEXT',
      isRequired: true,
      validations: { minLength: 3 },
    }).expect(201);
    const fieldId = (createRes.body as FieldResponseDto).id;

    const patchRes = await request(app.getHttpServer())
      .patch(`/fields/${fieldId}`)
      .set(authAs(token))
      .send({ validations: null })
      .expect(200);

    expect((patchRes.body as FieldResponseDto).validations).toBeNull();
  });

  it('tightens validations and rejects previously valid values on insert', async () => {
    const { token, object, projectCtx } = await setup();
    const createRes = await createField(token, object.id, {
      name: 'code',
      label: 'Code',
      type: 'TEXT',
      isRequired: true,
      validations: { minLength: 2 },
    }).expect(201);
    const fieldId = (createRes.body as FieldResponseDto).id;

    await request(app.getHttpServer())
      .patch(`/fields/${fieldId}`)
      .set(authAs(token))
      .send({ validations: { minLength: 10 } })
      .expect(200);

    const actionCtx = await createActionCtx(projectCtx, [
      {
        kind: 'command',
        ref: 'DB_INSERT',
        args: { object: 'items', data: { code: 'abc' } },
        output: 'row',
      },
    ]);
    await expect(
      actionsService.run(actionCtx, {}, 'INTERNAL'),
    ).rejects.toBeInstanceOf(CommandError);
  });
});
