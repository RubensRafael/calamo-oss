import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type { ProjectResourceContext } from '../../../src/modules/auth/resource-resolvers';
import type { StepDto } from '@calamo/shared';

describe('Publish guard — unpublished function references', () => {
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

  // ── HTTP endpoints ────────────────────────────────────────────────────────

  it('POST /actions/:id/publish blocks when a referenced function has no published version', async () => {
    const { token, projectCtx } = await setup();

    // Create an unpublished function action
    const fnRes = await request(app.getHttpServer())
      .post(`/projects/${projectCtx.projectId}/actions`)
      .set(authAs(token))
      .send({ name: 'my_helper', type: 'function', inputs: [], steps: [] })
      .expect(201);
    const fnId = (fnRes.body as { id: string }).id;

    // Create a route that calls the function
    const callStep: StepDto = {
      kind: 'action',
      ref: 'my_helper',
      args: {},
      output: 'result',
    };
    const routeRes = await request(app.getHttpServer())
      .post(`/projects/${projectCtx.projectId}/actions`)
      .set(authAs(token))
      .send({
        name: 'my_route',
        type: 'route',
        method: 'GET',
        path: '/my_route',
        inputs: [],
        steps: [callStep],
      })
      .expect(201);
    const routeId = (routeRes.body as { id: string }).id;

    // Publish the route — must be rejected
    const res = await request(app.getHttpServer())
      .post(`/actions/${routeId}/publish`)
      .set(authAs(token))
      .expect(400);

    expect((res.body as { details: string[] }).details[0]).toContain(
      'my_helper',
    );

    void fnId; // referenced only to confirm setup
  });

  it('POST /actions/:id/publish succeeds once the referenced function is published', async () => {
    const { user, token, projectCtx } = await setup();

    const fnRes = await request(app.getHttpServer())
      .post(`/projects/${projectCtx.projectId}/actions`)
      .set(authAs(token))
      .send({ name: 'my_helper', type: 'function', inputs: [], steps: [] })
      .expect(201);
    const fnId = (fnRes.body as { id: string }).id;

    const callStep: StepDto = {
      kind: 'action',
      ref: 'my_helper',
      args: {},
      output: 'result',
    };
    const routeRes = await request(app.getHttpServer())
      .post(`/projects/${projectCtx.projectId}/actions`)
      .set(authAs(token))
      .send({
        name: 'my_route',
        type: 'route',
        method: 'GET',
        path: '/my_route',
        inputs: [],
        steps: [callStep],
      })
      .expect(201);
    const routeId = (routeRes.body as { id: string }).id;

    // Publish the function first
    await actionsService.publish(
      {
        type: 'action',
        teamId: projectCtx.teamId,
        projectId: projectCtx.projectId,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId: fnId,
        actionName: 'my_helper',
      },
      user.id,
    );

    // Now the route publish must succeed
    await request(app.getHttpServer())
      .post(`/actions/${routeId}/publish`)
      .set(authAs(token))
      .expect(201);
  });

  // ── nested function inside IF_ELSE ────────────────────────────────────────

  it('blocks publish when an unpublished function is nested inside IF_ELSE', async () => {
    const { user, projectCtx } = await setup();

    const helperAction = await actionsService.create(projectCtx, {
      name: 'nested_helper',
      type: 'function',
      inputs: [],
      steps: [],
    });

    const callStep: StepDto = {
      kind: 'action',
      ref: 'nested_helper',
      args: {},
      output: 'inner_result',
    };
    // Wrap the call inside IF_ELSE then-branch
    const ifElseStep: StepDto = {
      kind: 'command',
      ref: 'IF_ELSE',
      args: {
        condition: [
          {
            kind: 'command',
            ref: 'BOOL_AND',
            args: { a: true, b: true },
            output: 'cond',
          },
        ],
        then: [callStep],
        else: [],
      },
      output: 'result',
    };

    const routeAction = await actionsService.create(projectCtx, {
      name: 'if_route',
      type: 'route',
      method: 'GET',
      path: '/if_route',
      inputs: [],
      steps: [ifElseStep],
    });

    const actionCtx = {
      type: 'action' as const,
      teamId: projectCtx.teamId,
      projectId: projectCtx.projectId,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
      actionId: routeAction.id,
      actionName: routeAction.name,
    };

    await expect(actionsService.publish(actionCtx, user.id)).rejects.toThrow(
      'nested_helper',
    );

    // Publishing the helper first unblocks the route
    await actionsService.publish(
      {
        ...actionCtx,
        actionId: helperAction.id,
        actionName: helperAction.name,
      },
      user.id,
    );
    await expect(
      actionsService.publish(actionCtx, user.id),
    ).resolves.toBeDefined();
  });
});
