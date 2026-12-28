import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import type { StepDto } from '@calamo/shared';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import { ENGINE_LIMITS } from 'src/constants/engine-limits';

const cmd = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'command', ref, args, output });

// `as const` only makes ENGINE_LIMITS readonly at compile time — it does NOT
// freeze the object at runtime. Re-viewing it through a mutable type lets a test
// shrink a ceiling to hit a boundary cheaply (instead of generating 50k steps),
// and since the engine reads ENGINE_LIMITS live it sees the change. `afterEach`
// restores the originals so it never bleeds; safe because the e2e runner is serial.
const mutableLimits = ENGINE_LIMITS as {
  runTimeoutMs: number;
  maxCommandsPerRun: number;
  forEachMaxItems: number;
};
const realLimits = { ...ENGINE_LIMITS };

describe('Engine safety limits (e2e)', () => {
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

  afterEach(() => {
    Object.assign(mutableLimits, realLimits);
  });

  afterAll(async () => {
    await app.close();
  });

  async function setup(): Promise<ProjectResourceContext> {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `lim-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return {
      type: 'project',
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
  }

  async function run(
    projectCtx: ProjectResourceContext,
    name: string,
    steps: StepDto[],
  ): Promise<unknown> {
    const action = await actionsService.create(projectCtx, {
      name,
      inputs: [],
      steps,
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
    return actionsService.run(ctx, {}, 'INTERNAL');
  }

  const noop = (index: number): StepDto =>
    cmd('BOOL_NOT', { value: true }, `out_${index}`);

  it('runs a normal action within the real limits', async () => {
    const projectCtx = await setup();
    const result = await run(projectCtx, 'within_limits', [noop(0), noop(1)]);
    expect(result).toBe(false);
  });

  describe('per-run command cap', () => {
    it('aborts once the command count exceeds the cap', async () => {
      mutableLimits.maxCommandsPerRun = 3;
      const projectCtx = await setup();
      await expect(
        run(projectCtx, 'over_command_cap', [
          noop(0),
          noop(1),
          noop(2),
          noop(3),
        ]),
      ).rejects.toMatchObject({
        code: 'RUN_LIMIT_EXCEEDED',
        publicDetails: { kind: 'commands' },
      });
    });

    it('allows a run that exactly hits the cap', async () => {
      mutableLimits.maxCommandsPerRun = 3;
      const projectCtx = await setup();
      const result = await run(projectCtx, 'at_command_cap', [
        noop(0),
        noop(1),
        noop(2),
      ]);
      expect(result).toBe(false);
    });
  });

  describe('per-run timeout', () => {
    it('aborts between steps once the deadline has passed', async () => {
      // A non-positive budget puts the deadline in the past, so the first
      // between-steps check trips deterministically without sleeping.
      mutableLimits.runTimeoutMs = -1;
      const projectCtx = await setup();
      await expect(
        run(projectCtx, 'past_deadline', [noop(0)]),
      ).rejects.toMatchObject({
        code: 'RUN_LIMIT_EXCEEDED',
        publicDetails: { kind: 'timeout' },
      });
    });
  });

  describe('FOR_EACH iterable cap', () => {
    it('rejects an iterable larger than the cap before iterating', async () => {
      const projectCtx = await setup();
      const oversized = Array.from(
        { length: ENGINE_LIMITS.forEachMaxItems + 1 },
        () => 1,
      );
      await expect(
        run(projectCtx, 'for_each_oversized', [
          cmd(
            'FOR_EACH',
            { iterable: oversized, iteratorVar: 'item', body: [noop(0)] },
            'results',
          ),
        ]),
      ).rejects.toMatchObject({
        code: 'RUN_LIMIT_EXCEEDED',
        publicDetails: { kind: 'for_each' },
      });
    });

    it('allows an iterable at the cap', async () => {
      mutableLimits.forEachMaxItems = 3;
      const projectCtx = await setup();
      const result = await run(projectCtx, 'for_each_at_cap', [
        cmd(
          'FOR_EACH',
          { iterable: [1, 2, 3], iteratorVar: 'item', body: [noop(0)] },
          'results',
        ),
      ]);
      expect(result).toEqual([false, false, false]);
    });
  });
});
