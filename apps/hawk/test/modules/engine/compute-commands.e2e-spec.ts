import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { StepDto } from '@calamo/shared';

const commandStep = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'command', ref, args, output });

async function setup(
  dbManager: TestDatabaseManager,
  actionsService: ActionsService,
) {
  const { user } = await dbManager.createUser();
  const team = await dbManager.createTeam(user.id, {
    slug: `cmp-${Math.random().toString(36).slice(2, 8)}`,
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
  return { projectCtx, actionsService };
}

async function createActionCtx(
  actionsService: ActionsService,
  projectCtx: ProjectResourceContext,
  name: string,
  steps: StepDto[],
): Promise<ActionResourceContext> {
  const action = await actionsService.create(projectCtx, {
    name,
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

describe('Compute commands (STR_*, NUM_*)', () => {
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

  describe('STR_CONCAT', () => {
    it('concatenates two strings with a separator', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const actionCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'concat_action',
        [
          commandStep(
            'STR_CONCAT',
            { text1: 'Hello', text2: 'World', separator: ', ' },
            'out',
          ),
        ],
      );
      const result = await actionsService.run(actionCtx, {}, 'INTERNAL');
      expect(result).toBe('Hello, World');
    });

    it('concatenates with empty separator by default', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const actionCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'concat_default',
        [commandStep('STR_CONCAT', { text1: 'foo', text2: 'bar' }, 'out')],
      );
      const result = await actionsService.run(actionCtx, {}, 'INTERNAL');
      expect(result).toBe('foobar');
    });
  });

  describe('STR_UPPER', () => {
    it('uppercases a string', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const actionCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'upper_action',
        [commandStep('STR_UPPER', { value: 'alice' }, 'loud')],
      );
      const result = await actionsService.run(actionCtx, {}, 'INTERNAL');
      expect(result).toBe('ALICE');
    });

    it('chains STR_UPPER with STR_CONCAT via refs', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const action = await actionsService.create(projectCtx, {
        name: 'loud_greeting',
        inputs: [{ name: 'who', type: 'TEXT' }],
        steps: [
          commandStep('STR_UPPER', { value: 'ref.inputs.who' }, 'loud'),
          commandStep(
            'STR_CONCAT',
            { text1: 'Hello, ', text2: 'ref.outputs.loud' },
            'greeting',
          ),
        ],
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
      const result = await actionsService.run(
        ctx,
        { who: 'alice' },
        'INTERNAL',
      );
      expect(result).toBe('Hello, ALICE');
    });
  });

  describe('STR_COMPARE', () => {
    async function runCmp(
      projectCtx: ProjectResourceContext,
      cmd: string,
      left: string,
      right: string,
    ): Promise<unknown> {
      const ctx = await createActionCtx(actionsService, projectCtx, 'cmp', [
        commandStep(cmd, { left, right }, 'result'),
      ]);
      return actionsService.run(ctx, {}, 'INTERNAL');
    }

    it('STR_EQ returns true when equal', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'STR_EQ', 'foo', 'foo')).toBe(true);
    });

    it('STR_EQ returns false when different', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'STR_EQ', 'foo', 'bar')).toBe(false);
    });

    it('STR_NEQ returns true when different', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'STR_NEQ', 'foo', 'bar')).toBe(true);
    });

    it('STR_CONTAINS returns true when substring found', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'STR_CONTAINS', 'foobar', 'oba')).toBe(
        true,
      );
    });

    it('STR_CONTAINS returns false when not found', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'STR_CONTAINS', 'foobar', 'xyz')).toBe(
        false,
      );
    });

    it('STR_STARTS_WITH returns true when prefix matches', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(
        await runCmp(projectCtx, 'STR_STARTS_WITH', 'hello world', 'hello'),
      ).toBe(true);
    });

    it('STR_STARTS_WITH returns false when prefix does not match', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(
        await runCmp(projectCtx, 'STR_STARTS_WITH', 'hello world', 'world'),
      ).toBe(false);
    });

    it('STR_ENDS_WITH returns true when suffix matches', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(
        await runCmp(projectCtx, 'STR_ENDS_WITH', 'hello world', 'world'),
      ).toBe(true);
    });

    it('STR_ENDS_WITH returns false when suffix does not match', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(
        await runCmp(projectCtx, 'STR_ENDS_WITH', 'hello world', 'hello'),
      ).toBe(false);
    });
  });

  describe('NUM_COMPARE', () => {
    async function runCmp(
      projectCtx: ProjectResourceContext,
      cmd: string,
      left: number,
      right: number,
    ): Promise<unknown> {
      const ctx = await createActionCtx(actionsService, projectCtx, 'cmp', [
        commandStep(cmd, { left, right }, 'result'),
      ]);
      return actionsService.run(ctx, {}, 'INTERNAL');
    }

    it('NUM_EQ returns true when equal', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_EQ', 5, 5)).toBe(true);
    });

    it('NUM_EQ returns false when different', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_EQ', 5, 6)).toBe(false);
    });

    it('NUM_NEQ returns true when different', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_NEQ', 5, 6)).toBe(true);
    });

    it('NUM_GT returns true when left > right', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_GT', 6, 5)).toBe(true);
    });

    it('NUM_GT returns false when left <= right', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_GT', 5, 5)).toBe(false);
    });

    it('NUM_GTE returns true when left >= right', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_GTE', 5, 5)).toBe(true);
    });

    it('NUM_LT returns true when left < right', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_LT', 4, 5)).toBe(true);
    });

    it('NUM_LT returns false when left >= right', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_LT', 5, 5)).toBe(false);
    });

    it('NUM_LTE returns true when left <= right', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await runCmp(projectCtx, 'NUM_LTE', 5, 5)).toBe(true);
    });
  });

  describe('NUM_ARITHMETIC', () => {
    async function run(
      projectCtx: ProjectResourceContext,
      cmd: string,
      args: Record<string, unknown>,
    ): Promise<unknown> {
      const ctx = await createActionCtx(actionsService, projectCtx, 'arith', [
        commandStep(cmd, args, 'result'),
      ]);
      return actionsService.run(ctx, {}, 'INTERNAL');
    }

    it('NUM_ADD returns sum', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_ADD', { left: 3, right: 4 })).toBe(7);
    });

    it('NUM_SUB returns difference', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_SUB', { left: 10, right: 3 })).toBe(7);
    });

    it('NUM_MUL returns product', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_MUL', { left: 4, right: 5 })).toBe(20);
    });

    it('NUM_DIV returns quotient', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_DIV', { left: 10, right: 4 })).toBe(
        2.5,
      );
    });

    it('NUM_DIV throws on divide by zero', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      await expect(
        run(projectCtx, 'NUM_DIV', { left: 5, right: 0 }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('NUM_MOD returns remainder', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_MOD', { left: 10, right: 3 })).toBe(1);
    });

    it('NUM_ABS returns absolute value', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_ABS', { value: -7 })).toBe(7);
    });

    it('NUM_ROUND rounds to nearest integer by default', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_ROUND', { value: 2.6 })).toBe(3);
    });

    it('NUM_ROUND rounds to given precision', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(
        await run(projectCtx, 'NUM_ROUND', { value: 2.567, precision: 2 }),
      ).toBe(2.57);
    });

    it('NUM_FLOOR rounds down', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_FLOOR', { value: 2.9 })).toBe(2);
    });

    it('NUM_CEIL rounds up', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_CEIL', { value: 2.1 })).toBe(3);
    });

    it('NUM_MIN returns the smaller value', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_MIN', { left: 3, right: 7 })).toBe(3);
    });

    it('NUM_MAX returns the larger value', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_MAX', { left: 3, right: 7 })).toBe(7);
    });

    it('NUM_TO_STR converts number to string', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'NUM_TO_STR', { value: 42 })).toBe('42');
    });
  });

  describe('STR_UTIL', () => {
    async function run(
      projectCtx: ProjectResourceContext,
      cmd: string,
      args: Record<string, unknown>,
    ): Promise<unknown> {
      const ctx = await createActionCtx(actionsService, projectCtx, 'util', [
        commandStep(cmd, args, 'result'),
      ]);
      return actionsService.run(ctx, {}, 'INTERNAL');
    }

    it('STR_LOWER lowercases a string', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'STR_LOWER', { value: 'HELLO' })).toBe(
        'hello',
      );
    });

    it('STR_TRIM removes surrounding whitespace', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'STR_TRIM', { value: '  hello  ' })).toBe(
        'hello',
      );
    });

    it('STR_LENGTH returns character count', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(await run(projectCtx, 'STR_LENGTH', { value: 'hello' })).toBe(5);
    });

    it('STR_SLICE extracts a substring', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(
        await run(projectCtx, 'STR_SLICE', { value: 'hello world', start: 6 }),
      ).toBe('world');
    });

    it('STR_SLICE with end index', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(
        await run(projectCtx, 'STR_SLICE', {
          value: 'hello world',
          start: 0,
          end: 5,
        }),
      ).toBe('hello');
    });

    it('STR_SLICE with negative start', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      expect(
        await run(projectCtx, 'STR_SLICE', { value: 'hello world', start: -5 }),
      ).toBe('world');
    });
  });
});
