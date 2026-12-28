import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { StepDto } from '@calamo/shared';
import type { RunLogListResponseDto } from '@calamo/shared';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import { MongoService } from '../../../src/modules/mongo/mongo.service';
import type { RunLogDocument } from '../../../src/modules/mongo/mongo.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { CommandHandler } from '../../../src/modules/engine/command.types';
import { coreCommands } from '../../../src/modules/engine/commands';
import { CommandError } from '../../../src/modules/engine/command-error';
import { STEP_OUTPUT_SIZE_LIMIT } from '../../../src/modules/run-log/run-log.types';

// ── Test commands ────────────────────────────────────────────────────────────

const TEST_ECHO = 'RUN_LOG_TEST_ECHO';
const TEST_FAIL_CMD = 'RUN_LOG_TEST_FAIL_CMD';
const TEST_FAIL_INTERNAL = 'RUN_LOG_TEST_FAIL_INTERNAL';
const TEST_LARGE = 'RUN_LOG_TEST_LARGE';

const stubCatalog = {
  description: 'test',
  args: [],
  returns: { type: 'UNKNOWN' as const },
};

const testEcho: CommandHandler = {
  name: TEST_ECHO,
  catalog: stubCatalog,
  execute: (args) => Promise.resolve({ value: args.value }),
};

const testFailCmd: CommandHandler = {
  name: TEST_FAIL_CMD,
  catalog: stubCatalog,
  execute: () =>
    Promise.reject(
      new CommandError('VALIDATION_FAILED', 'test command failure'),
    ),
};

const testFailInternal: CommandHandler = {
  name: TEST_FAIL_INTERNAL,
  catalog: stubCatalog,
  execute: () => Promise.reject(new Error('raw internal error details')),
};

const testLarge: CommandHandler = {
  name: TEST_LARGE,
  catalog: stubCatalog,
  execute: () =>
    Promise.resolve({ data: 'x'.repeat(STEP_OUTPUT_SIZE_LIMIT + 100) }),
};

// ── Helpers ───────────────────────────────────────────────────────────────────

const commandStep = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'command', ref, args, output });

async function waitForLog(
  mongo: MongoService,
  filter: Partial<RunLogDocument>,
  maxMs = 3000,
): Promise<RunLogDocument | null> {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    const doc = await mongo.runLogs.findOne(filter);
    if (doc) return doc;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

async function assertNoLog(
  mongo: MongoService,
  filter: Partial<RunLogDocument>,
  waitMs = 300,
): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  const doc = await mongo.runLogs.findOne(filter);
  expect(doc).toBeNull();
}

async function setupProject(dbManager: TestDatabaseManager) {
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
  return { user, token, team, project, projectCtx };
}

async function createAndPublishAction(
  actionsService: ActionsService,
  projectCtx: ProjectResourceContext,
  userId: string,
  name: string,
  steps: StepDto[],
): Promise<ActionResourceContext> {
  const action = await actionsService.create(projectCtx, {
    name,
    inputs: [],
    steps,
  });
  const actionCtx: ActionResourceContext = {
    type: 'action',
    teamId: projectCtx.teamId,
    projectId: projectCtx.projectId,
    neonDatabaseUrl: null,
    teamNeonDatabaseUrl: null,
    migrating: false,
    actionId: action.id,
    actionName: action.name,
    env: 'prod',
  };
  await actionsService.publish(actionCtx, userId);
  return actionCtx;
}

// ── Spec ─────────────────────────────────────────────────────────────────────

describe('Run log collection and querying', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let mongo: MongoService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    mongo = app.get(MongoService);

    coreCommands[TEST_ECHO] = testEcho;
    coreCommands[TEST_FAIL_CMD] = testFailCmd;
    coreCommands[TEST_FAIL_INTERNAL] = testFailInternal;
    coreCommands[TEST_LARGE] = testLarge;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
    await mongo.runLogs.deleteMany({});
  });

  afterAll(async () => {
    delete coreCommands[TEST_ECHO];
    delete coreCommands[TEST_FAIL_CMD];
    delete coreCommands[TEST_FAIL_INTERNAL];
    delete coreCommands[TEST_LARGE];
    await app.close();
  });

  // ── Collection ──────────────────────────────────────────────────────────────

  describe('log collection', () => {
    it('creates a log document on a successful prod DASHBOARD run', async () => {
      const { user, project, projectCtx } = await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'echo_action',
        [commandStep(TEST_ECHO, { value: 'hello' }, 'out')],
      );

      await actionsService.run(ctx, {}, 'DASHBOARD');

      const doc = await waitForLog(mongo, {
        projectId: project.id,
        actionId: ctx.actionId,
      });
      expect(doc).not.toBeNull();
      expect(doc!.status).toBe('success');
      expect(doc!.env).toBe('PROD');
      expect(doc!.source).toBe('DASHBOARD');
      expect(doc!.durationMs).toBeGreaterThanOrEqual(0);
      expect(doc!.startedAt).toBeInstanceOf(Date);
      expect(doc!.runId).toBeDefined();
    });

    it('records inputs in the log document', async () => {
      const { user, project, projectCtx } = await setupProject(dbManager);
      const action = await actionsService.create(projectCtx, {
        name: 'echo_with_input',
        inputs: [{ name: 'msg', type: 'TEXT' as const }],
        steps: [commandStep(TEST_ECHO, { value: 'ref.inputs.msg' }, 'out')],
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
        env: 'prod',
      };
      await actionsService.publish(ctx, user.id);

      await actionsService.run(ctx, { msg: 'world' }, 'DASHBOARD');

      const doc = await waitForLog(mongo, { projectId: project.id });
      expect(doc!.inputs).toEqual({ msg: 'world' });
    });

    it('records each step with status, ref, output, and duration', async () => {
      const { user, project, projectCtx } = await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'two_steps',
        [
          commandStep(TEST_ECHO, { value: 'first' }, 'step1'),
          commandStep(TEST_ECHO, { value: 'second' }, 'step2'),
        ],
      );

      await actionsService.run(ctx, {}, 'DASHBOARD');

      const doc = await waitForLog(mongo, { projectId: project.id });
      expect(doc!.steps).toHaveLength(2);
      expect(doc!.steps[0].status).toBe('success');
      expect(doc!.steps[0].ref).toBe(TEST_ECHO);
      expect(doc!.steps[0].index).toBe(0);
      expect(doc!.steps[0].error).toBeNull();
      expect(doc!.steps[0].durationMs).toBeGreaterThanOrEqual(0);
      expect(doc!.steps[1].status).toBe('success');
      expect(doc!.steps[1].index).toBe(1);
    });

    it('sets status consumer_error and marks the failing step on a CommandError', async () => {
      const { user, project, projectCtx } = await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'failing_action',
        [
          commandStep(TEST_ECHO, { value: 'before' }, 'pre'),
          commandStep(TEST_FAIL_CMD, {}, 'fail'),
        ],
      );

      await expect(
        actionsService.run(ctx, {}, 'DASHBOARD'),
      ).rejects.toMatchObject({ message: 'test command failure' });

      const doc = await waitForLog(mongo, { projectId: project.id });
      expect(doc!.status).toBe('consumer_error');
      expect(doc!.steps).toHaveLength(2);
      expect(doc!.steps[0].status).toBe('success');
      expect(doc!.steps[1].status).toBe('command_error');
      expect(doc!.steps[1].error?.code).toBe('VALIDATION_FAILED');
      expect(doc!.steps[1].error?.message).toBe('test command failure');
    });

    it('sets status internal_error on unexpected throws', async () => {
      const { user, project, projectCtx } = await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'internal_failing',
        [commandStep(TEST_FAIL_INTERNAL, {}, 'out')],
      );

      await expect(actionsService.run(ctx, {}, 'DASHBOARD')).rejects.toThrow();

      const doc = await waitForLog(mongo, { projectId: project.id });
      expect(doc!.status).toBe('internal_error');
      expect(doc!.steps[0].status).toBe('internal_error');
      expect(doc!.internalError?.message).toBe('raw internal error details');
    });

    it('truncates step output larger than the size limit', async () => {
      const { user, project, projectCtx } = await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'large_output',
        [commandStep(TEST_LARGE, {}, 'out')],
      );

      await actionsService.run(ctx, {}, 'DASHBOARD');

      const doc = await waitForLog(mongo, { projectId: project.id });
      expect(doc!.steps[0].truncated).toBe(true);
      const stored = JSON.stringify(doc!.steps[0].output);
      expect(stored.length).toBeLessThanOrEqual(STEP_OUTPUT_SIZE_LIMIT + 10);
    });

    it('logs API and MCP sources', async () => {
      const { user, project, projectCtx } = await setupProject(dbManager);
      const ctxApi = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'api_action',
        [commandStep(TEST_ECHO, { value: 'x' }, 'out')],
      );
      const ctxMcp = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'mcp_action',
        [commandStep(TEST_ECHO, { value: 'y' }, 'out')],
      );

      await actionsService.run(ctxApi, {}, 'API');
      await actionsService.run(ctxMcp, {}, 'MCP');

      const apiDoc = await waitForLog(mongo, {
        projectId: project.id,
        source: 'API',
      });
      const mcpDoc = await waitForLog(mongo, {
        projectId: project.id,
        source: 'MCP',
      });
      expect(apiDoc!.source).toBe('API');
      expect(mcpDoc!.source).toBe('MCP');
    });
  });

  // ── No-log cases ────────────────────────────────────────────────────────────

  describe('no-log cases', () => {
    it('does not log INTERNAL source runs', async () => {
      const { project, projectCtx } = await setupProject(dbManager);
      const action = await actionsService.create(projectCtx, {
        name: 'internal_echo',
        inputs: [],
        steps: [commandStep(TEST_ECHO, { value: 'x' }, 'out')],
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

      await actionsService.run(ctx, {}, 'INTERNAL');

      await assertNoLog(mongo, { projectId: project.id });
    });

    it('does not log staging runs', async () => {
      const { project, projectCtx } = await setupProject(dbManager);
      const action = await actionsService.create(projectCtx, {
        name: 'staging_echo',
        inputs: [],
        steps: [commandStep(TEST_ECHO, { value: 'x' }, 'out')],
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
        env: 'staging',
      };

      await actionsService.run(ctx, {}, 'DASHBOARD');

      await assertNoLog(mongo, { projectId: project.id });
    });
  });

  // ── API redaction ───────────────────────────────────────────────────────────

  describe('error detail redaction via API', () => {
    it('redacts internal error message in step response', async () => {
      const { user, token, project, projectCtx } =
        await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'internal_fail_api',
        [commandStep(TEST_FAIL_INTERNAL, {}, 'out')],
      );

      await expect(actionsService.run(ctx, {}, 'DASHBOARD')).rejects.toThrow();

      const doc = await waitForLog(mongo, { projectId: project.id });
      expect(doc).not.toBeNull();

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as RunLogListResponseDto;
      const step = body.items[0].steps[0];
      expect(step.status).toBe('internal_error');
      expect(step.error?.message).toBe('An internal error occurred');
      expect(step.error?.message).not.toContain('raw internal error details');
    });

    it('preserves command error details in step response', async () => {
      const { user, token, project, projectCtx } =
        await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'cmd_fail_api',
        [commandStep(TEST_FAIL_CMD, {}, 'out')],
      );

      await expect(actionsService.run(ctx, {}, 'DASHBOARD')).rejects.toThrow();

      await waitForLog(mongo, { projectId: project.id });

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as RunLogListResponseDto;
      const step = body.items[0].steps[0];
      expect(step.status).toBe('command_error');
      expect(step.error?.code).toBe('VALIDATION_FAILED');
      expect(step.error?.message).toBe('test command failure');
    });
  });

  // ── HTTP endpoint ───────────────────────────────────────────────────────────

  describe('GET /projects/:projectId/run-logs', () => {
    it('returns paginated list with correct structure', async () => {
      const { user, token, project, projectCtx } =
        await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'list_test',
        [commandStep(TEST_ECHO, { value: 'hi' }, 'out')],
      );

      await actionsService.run(ctx, {}, 'DASHBOARD');
      await waitForLog(mongo, { projectId: project.id });

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as RunLogListResponseDto;
      expect(body.total).toBe(1);
      expect(body.page).toBe(1);
      expect(body.pageSize).toBe(25);
      expect(body.items).toHaveLength(1);
      expect(body.items[0].status).toBe('success');
      expect(body.items[0].projectId).toBe(project.id);
      expect(body.items[0].actionId).toBe(ctx.actionId);
      expect(body.items[0].env).toBe('PROD');
      expect(body.items[0].inputs).toBeDefined();
      expect(body.items[0].steps).toBeDefined();
    });

    it('filters by actionId', async () => {
      const { user, token, project, projectCtx } =
        await setupProject(dbManager);
      const ctxA = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'action_a',
        [commandStep(TEST_ECHO, { value: 'a' }, 'out')],
      );
      const ctxB = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'action_b',
        [commandStep(TEST_ECHO, { value: 'b' }, 'out')],
      );

      await actionsService.run(ctxA, {}, 'DASHBOARD');
      await actionsService.run(ctxB, {}, 'DASHBOARD');
      await waitForLog(mongo, {
        projectId: project.id,
        actionId: ctxB.actionId,
      });

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs?actionId=${ctxA.actionId}`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as RunLogListResponseDto;
      expect(body.total).toBe(1);
      expect(body.items[0].actionId).toBe(ctxA.actionId);
    });

    it('filters by status', async () => {
      const { user, token, project, projectCtx } =
        await setupProject(dbManager);
      const ctxOk = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'ok_action',
        [commandStep(TEST_ECHO, { value: 'x' }, 'out')],
      );
      const ctxFail = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'fail_action',
        [commandStep(TEST_FAIL_CMD, {}, 'out')],
      );

      await actionsService.run(ctxOk, {}, 'DASHBOARD');
      await expect(
        actionsService.run(ctxFail, {}, 'DASHBOARD'),
      ).rejects.toThrow();

      await waitForLog(mongo, {
        projectId: project.id,
        status: 'consumer_error',
      });

      const successRes = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs?status=success`)
        .set(authAs(token))
        .expect(200);
      expect((successRes.body as RunLogListResponseDto).total).toBe(1);
      expect((successRes.body as RunLogListResponseDto).items[0].status).toBe(
        'success',
      );

      const errorRes = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs?status=consumer_error`)
        .set(authAs(token))
        .expect(200);
      expect((errorRes.body as RunLogListResponseDto).total).toBe(1);
      expect((errorRes.body as RunLogListResponseDto).items[0].status).toBe(
        'consumer_error',
      );
    });

    it('filters by source', async () => {
      const { user, token, project, projectCtx } =
        await setupProject(dbManager);
      const ctxA = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'src_dashboard',
        [commandStep(TEST_ECHO, { value: 'x' }, 'out')],
      );
      const ctxB = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'src_mcp',
        [commandStep(TEST_ECHO, { value: 'y' }, 'out')],
      );

      await actionsService.run(ctxA, {}, 'DASHBOARD');
      await actionsService.run(ctxB, {}, 'MCP');
      await waitForLog(mongo, { projectId: project.id, source: 'MCP' });

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs?source=DASHBOARD`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as RunLogListResponseDto;
      expect(body.total).toBe(1);
      expect(body.items[0].source).toBe('DASHBOARD');
    });

    it('paginates correctly', async () => {
      const { user, token, project, projectCtx } =
        await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'paged_action',
        [commandStep(TEST_ECHO, { value: 'x' }, 'out')],
      );

      await actionsService.run(ctx, {}, 'DASHBOARD');
      await actionsService.run(ctx, {}, 'DASHBOARD');
      await actionsService.run(ctx, {}, 'DASHBOARD');

      // wait for all 3 docs to appear
      let count = 0;
      const deadline = Date.now() + 3000;
      while (count < 3 && Date.now() < deadline) {
        count = await mongo.runLogs.countDocuments({ projectId: project.id });
        if (count < 3) await new Promise((r) => setTimeout(r, 50));
      }

      const page1 = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs?page=1&pageSize=2`)
        .set(authAs(token))
        .expect(200);
      const body1 = page1.body as RunLogListResponseDto;
      expect(body1.total).toBe(3);
      expect(body1.items).toHaveLength(2);

      const page2 = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs?page=2&pageSize=2`)
        .set(authAs(token))
        .expect(200);
      const body2 = page2.body as RunLogListResponseDto;
      expect(body2.total).toBe(3);
      expect(body2.items).toHaveLength(1);
    });

    it('returns 401 without token', async () => {
      const { project } = await setupProject(dbManager);
      await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs`)
        .expect(401);
    });

    it('returns 403 for non-member', async () => {
      const { project } = await setupProject(dbManager);
      const { token: otherToken } = await dbManager.createUser();

      await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs`)
        .set(authAs(otherToken))
        .expect(403);
    });

    it('does not include internalError field in response', async () => {
      const { user, token, project, projectCtx } =
        await setupProject(dbManager);
      const ctx = await createAndPublishAction(
        actionsService,
        projectCtx,
        user.id,
        'no_leak',
        [commandStep(TEST_FAIL_INTERNAL, {}, 'out')],
      );

      await expect(actionsService.run(ctx, {}, 'DASHBOARD')).rejects.toThrow();
      await waitForLog(mongo, { projectId: project.id });

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}/run-logs`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as RunLogListResponseDto;
      expect(body.items[0]).not.toHaveProperty('internalError');
      expect(body.items[0]).not.toHaveProperty('teamId');
    });
  });
});
