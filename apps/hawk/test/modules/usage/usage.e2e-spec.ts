import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import { ActionRunner } from '../../../src/modules/engine/action-runner.service';
import { UsageService } from '../../../src/modules/usage/usage.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { StepDto, UsageSummaryDto } from '@calamo/shared';

const okStep: StepDto = {
  kind: 'command',
  ref: 'STR_CONCAT',
  args: { text1: 'a', text2: 'b' },
  output: 'out',
};

describe('Usage metering', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let usageService: UsageService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    usageService = app.get(UsageService);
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
      slug: `usg-${Math.random().toString(36).slice(2, 8)}`,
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
    return { user, token, team, project, projectCtx };
  }

  async function makeAction(
    projectCtx: ProjectResourceContext,
    name: string,
    overrides?: { inputs?: StepDto[] | unknown[]; steps?: StepDto[] },
  ): Promise<ActionResourceContext> {
    const action = await actionsService.create(projectCtx, {
      name,
      inputs: (overrides?.inputs as never) ?? [],
      steps: overrides?.steps ?? [okStep],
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

  it('records served runs and aggregates them by source', async () => {
    const { projectCtx, project } = await setup();
    const ctx = await makeAction(projectCtx, 'ok_action');

    await actionsService.run(ctx, {}, 'DASHBOARD');
    await actionsService.run(ctx, {}, 'DASHBOARD');
    await actionsService.run(ctx, {}, 'API');

    const summary = await usageService.getProjectSummary(project.id);
    expect(summary.totalRuns).toBe(3);
    expect(summary.bySource.DASHBOARD).toBe(2);
    expect(summary.bySource.API).toBe(1);
    expect(summary.bySource.MCP).toBe(0);
    expect(summary.byEnv.PROD).toBe(3);
  });

  it('splits runs by the schema they touched (env)', async () => {
    const { projectCtx, project } = await setup();
    const ctx = await makeAction(projectCtx, 'env_action');

    // env=staging touches the staging schema; omitted env runs draft on prod.
    await actionsService.run({ ...ctx, env: 'staging' }, {}, 'DASHBOARD');
    await actionsService.run(ctx, {}, 'DASHBOARD');

    const summary = await usageService.getProjectSummary(project.id);
    expect(summary.byEnv.STAGING).toBe(1);
    expect(summary.byEnv.PROD).toBe(1);
    expect(summary.totalRuns).toBe(2);
  });

  it('counts a served consumer error (CommandError) as usage', async () => {
    const { projectCtx, project } = await setup();
    // A required input (default for declared primitives) with empty inputs fails
    // validation at runtime → CommandError → still a served call.
    const ctx = await makeAction(projectCtx, 'err_action', {
      inputs: [{ name: 'required_field', type: 'TEXT' }],
    });

    await expect(actionsService.run(ctx, {}, 'API')).rejects.toThrow();

    const summary = await usageService.getProjectSummary(project.id);
    expect(summary.totalRuns).toBe(1);
    expect(summary.bySource.API).toBe(1);
  });

  it('does not count our own crashes (non-CommandError)', async () => {
    const { projectCtx, project } = await setup();
    const ctx = await makeAction(projectCtx, 'crash_action');

    const runner = app.get(ActionRunner);
    const spy = jest
      .spyOn(runner, 'run')
      .mockRejectedValueOnce(new Error('boom'));

    await expect(actionsService.run(ctx, {}, 'API')).rejects.toThrow('boom');
    spy.mockRestore();

    const summary = await usageService.getProjectSummary(project.id);
    expect(summary.totalRuns).toBe(0);
  });

  it('exposes the project summary over GET /projects/:id/usage', async () => {
    const { projectCtx, project, token } = await setup();
    const ctx = await makeAction(projectCtx, 'http_action');
    await actionsService.run(ctx, {}, 'DASHBOARD');

    const res = await request(app.getHttpServer())
      .get(`/projects/${project.id}/usage`)
      .set(authAs(token))
      .expect(200);

    const body = res.body as UsageSummaryDto;
    expect(body.totalRuns).toBe(1);
    expect(body.bySource.DASHBOARD).toBe(1);
    expect(typeof body.periodStart).toBe('string');
  });
});
