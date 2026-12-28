import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import { ObjectsService } from '../../../src/modules/objects/objects.service';
import { FieldsService } from '../../../src/modules/objects/fields.service';
import type { ProjectResourceContext } from '../../../src/modules/auth/resource-resolvers';
import type {
  ActionResponseDto,
  ActionVersionResponseDto,
  StepDto,
} from '@calamo/shared';

describe('Action rollback', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let objectsService: ObjectsService;
  let fieldsService: FieldsService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    objectsService = app.get(ObjectsService);
    fieldsService = app.get(FieldsService);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id);
    const project = await dbManager.createProject(team.id);
    const projectCtx: ProjectResourceContext = {
      type: 'project',
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
    return { user, token, project, projectCtx };
  }

  // ── HTTP endpoints ─────────────────────────────────────────────────────────

  it('GET /actions/:id/versions lists published versions newest first', async () => {
    const { user, token, projectCtx } = await setup();

    const actionRes = await request(app.getHttpServer())
      .post(`/projects/${projectCtx.projectId}/actions`)
      .set(authAs(token))
      .send({ name: 'my_action', inputs: [], steps: [] })
      .expect(201);
    const actionId = (actionRes.body as { id: string }).id;

    await actionsService.publish(
      {
        type: 'action',
        teamId: projectCtx.teamId,
        projectId: projectCtx.projectId,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId,
        actionName: 'my_action',
      },
      user.id,
    );
    await actionsService.publish(
      {
        type: 'action',
        teamId: projectCtx.teamId,
        projectId: projectCtx.projectId,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId,
        actionName: 'my_action',
      },
      user.id,
    );

    const res = await request(app.getHttpServer())
      .get(`/actions/${actionId}/versions`)
      .set(authAs(token))
      .expect(200);

    const versions = res.body as ActionVersionResponseDto[];
    expect(versions).toHaveLength(2);
    expect(versions[0].createdAt >= versions[1].createdAt).toBe(true);
  });

  it('POST /actions/:id/rollback sets publishedVersionId to the given version', async () => {
    const { user, token, projectCtx } = await setup();

    const actionRes = await request(app.getHttpServer())
      .post(`/projects/${projectCtx.projectId}/actions`)
      .set(authAs(token))
      .send({ name: 'my_action', inputs: [], steps: [] })
      .expect(201);
    const actionId = (actionRes.body as { id: string }).id;
    const actionCtx = {
      type: 'action' as const,
      teamId: projectCtx.teamId,
      projectId: projectCtx.projectId,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
      actionId,
      actionName: 'my_action',
    };

    const v1 = await actionsService.publish(actionCtx, user.id);
    await actionsService.publish(actionCtx, user.id);

    const res = await request(app.getHttpServer())
      .post(`/actions/${actionId}/rollback`)
      .set(authAs(token))
      .send({ versionId: v1.id })
      .expect(201);

    expect((res.body as ActionVersionResponseDto).id).toBe(v1.id);
  });

  // ── runtime behavior ───────────────────────────────────────────────────────

  /**
   * Proves the runner uses the rolled-back version's steps, not the draft.
   *
   * v1 steps: DB_LIST on an object → returns an array
   * v2 steps: DB_COUNT on the same object → returns a number
   * After rollback to v1, prod run must return an array again.
   */
  it('after rollback to v1, prod run executes v1 steps (not v2 or draft)', async () => {
    const { user, projectCtx } = await setup();

    const obj = await objectsService.create(projectCtx, {
      name: 'item',
      pluralName: 'items',
      singularLabel: 'Item',
      pluralLabel: 'Items',
    });
    await fieldsService.create(
      {
        type: 'object',
        teamId: projectCtx.teamId,
        projectId: projectCtx.projectId,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        objectId: obj.id,
        pluralName: obj.pluralName,
      },
      { name: 'title', label: 'Title', type: 'TEXT', isNullable: true },
    );

    const listStep: StepDto = {
      kind: 'command',
      ref: 'DB_LIST',
      args: { object: obj.pluralName },
      output: 'result',
    };
    const countStep: StepDto = {
      kind: 'command',
      ref: 'DB_COUNT',
      args: { object: obj.pluralName },
      output: 'result',
    };

    const action = await actionsService.create(projectCtx, {
      name: 'version_test',
      type: 'route',
      method: 'GET',
      path: '/version_test',
      inputs: [],
      steps: [listStep],
    });
    const actionCtx = {
      type: 'action' as const,
      teamId: projectCtx.teamId,
      projectId: projectCtx.projectId,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
      actionId: action.id,
      actionName: action.name,
    };

    // Publish v1 (DB_LIST → array)
    const v1 = await actionsService.publish(actionCtx, user.id);

    // Update draft to DB_COUNT and publish as v2
    await actionsService.update(actionCtx, { steps: [countStep] });
    await actionsService.publish(actionCtx, user.id);

    // v2 in prod returns a number
    const v2Result = await actionsService.run(
      { ...actionCtx, env: 'prod' },
      {},
      'INTERNAL',
    );
    expect(typeof v2Result).toBe('number');

    // Rollback to v1
    await actionsService.rollback(actionCtx, v1.id);

    // v1 in prod returns an array (even though the draft still has countStep)
    const rolledBackResult = await actionsService.run(
      { ...actionCtx, env: 'prod' },
      {},
      'INTERNAL',
    );
    expect(Array.isArray(rolledBackResult)).toBe(true);
  });

  // ── restore-draft endpoints ────────────────────────────────────────────────

  it('POST /actions/:id/restore-draft overwrites draft steps with version steps', async () => {
    const { user, token, projectCtx } = await setup();

    const obj = await objectsService.create(projectCtx, {
      name: 'widget',
      pluralName: 'widgets',
      singularLabel: 'Widget',
      pluralLabel: 'Widgets',
    });

    const listStep: StepDto = {
      kind: 'command',
      ref: 'DB_LIST',
      args: { object: obj.pluralName },
      output: 'result',
    };

    const actionRes = await request(app.getHttpServer())
      .post(`/projects/${projectCtx.projectId}/actions`)
      .set(authAs(token))
      .send({ name: 'my_action', inputs: [], steps: [listStep] })
      .expect(201);
    const actionId = (actionRes.body as { id: string }).id;
    const actionCtx = {
      type: 'action' as const,
      teamId: projectCtx.teamId,
      projectId: projectCtx.projectId,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
      actionId,
      actionName: 'my_action',
    };

    const v1 = await actionsService.publish(actionCtx, user.id);

    // Overwrite draft with empty steps
    await actionsService.update(actionCtx, { steps: [] });

    const res = await request(app.getHttpServer())
      .post(`/actions/${actionId}/restore-draft`)
      .set(authAs(token))
      .send({ versionId: v1.id })
      .expect(201);

    const body = res.body as ActionResponseDto;
    expect(body.steps).toHaveLength(1);
    expect(body.steps[0].ref).toBe('DB_LIST');
  });

  it('POST /actions/:id/restore-draft returns 404 for unknown version', async () => {
    const { token, projectCtx } = await setup();

    const actionRes = await request(app.getHttpServer())
      .post(`/projects/${projectCtx.projectId}/actions`)
      .set(authAs(token))
      .send({ name: 'my_action', inputs: [], steps: [] })
      .expect(201);
    const actionId = (actionRes.body as { id: string }).id;

    await request(app.getHttpServer())
      .post(`/actions/${actionId}/restore-draft`)
      .set(authAs(token))
      .send({ versionId: 'nonexistent-id' })
      .expect(404);
  });

  it('after restore-draft, staging run executes restored steps', async () => {
    const { user, projectCtx } = await setup();

    const obj = await objectsService.create(projectCtx, {
      name: 'item2',
      pluralName: 'items2',
      singularLabel: 'Item2',
      pluralLabel: 'Items2',
    });

    const listStep: StepDto = {
      kind: 'command',
      ref: 'DB_LIST',
      args: { object: obj.pluralName },
      output: 'result',
    };
    const countStep: StepDto = {
      kind: 'command',
      ref: 'DB_COUNT',
      args: { object: obj.pluralName },
      output: 'result',
    };

    const action = await actionsService.create(projectCtx, {
      name: 'restore_test',
      type: 'function',
      inputs: [],
      steps: [listStep],
    });
    const actionCtx = {
      type: 'action' as const,
      teamId: projectCtx.teamId,
      projectId: projectCtx.projectId,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
      actionId: action.id,
      actionName: action.name,
    };

    // Publish v1 (DB_LIST)
    const v1 = await actionsService.publish(actionCtx, user.id);

    // Update draft to DB_COUNT — staging now returns a number
    await actionsService.update(actionCtx, { steps: [countStep] });
    const countResult = await actionsService.run(actionCtx, {}, 'INTERNAL');
    expect(typeof countResult).toBe('number');

    // Restore draft to v1 — staging must return an array again
    await actionsService.restoreDraft(actionCtx, v1.id);
    const restoredResult = await actionsService.run(actionCtx, {}, 'INTERNAL');
    expect(Array.isArray(restoredResult)).toBe(true);
  });
});
