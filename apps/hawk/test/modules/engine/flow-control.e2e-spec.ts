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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const cmd = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'command', ref, args, output });

async function setup(
  dbManager: TestDatabaseManager,
  _actionsService: ActionsService,
) {
  const { user } = await dbManager.createUser();
  const team = await dbManager.createTeam(user.id, {
    slug: `flow-${Math.random().toString(36).slice(2, 8)}`,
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
  return { projectCtx };
}

async function createAndRun(
  actionsService: ActionsService,
  projectCtx: ProjectResourceContext,
  name: string,
  steps: StepDto[],
  inputs: Record<string, unknown> = {},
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
  return actionsService.run(ctx, inputs, 'INTERNAL');
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('IF_ELSE command (e2e)', () => {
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

  // ── Boolean primitives ────────────────────────────────────────────────────

  describe('BOOL_AND / BOOL_OR / BOOL_NOT', () => {
    it('BOOL_AND returns true only when all values are true', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'bool_and_all_true',
        [cmd('BOOL_AND', { values: [true, true, true] }, 'out')],
      );
      expect(result).toBe(true);
    });

    it('BOOL_AND returns false when any value is false', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'bool_and_one_false',
        [cmd('BOOL_AND', { values: [true, false, true] }, 'out')],
      );
      expect(result).toBe(false);
    });

    it('BOOL_OR returns true when at least one value is true', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'bool_or_one_true',
        [cmd('BOOL_OR', { values: [false, true, false] }, 'out')],
      );
      expect(result).toBe(true);
    });

    it('BOOL_OR returns false when all values are false', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'bool_or_all_false',
        [cmd('BOOL_OR', { values: [false, false] }, 'out')],
      );
      expect(result).toBe(false);
    });

    it('BOOL_NOT negates a boolean', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const r1 = await createAndRun(
        actionsService,
        projectCtx,
        'bool_not_true',
        [cmd('BOOL_NOT', { value: true }, 'out')],
      );
      expect(r1).toBe(false);

      const r2 = await createAndRun(
        actionsService,
        projectCtx,
        'bool_not_false',
        [cmd('BOOL_NOT', { value: false }, 'out')],
      );
      expect(r2).toBe(true);
    });
  });

  describe('IS_NULL / IS_NOT_NULL', () => {
    it('IS_NULL returns true for null', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'is_null_true',
        [cmd('IS_NULL', { value: null }, 'out')],
      );
      expect(result).toBe(true);
    });

    it('IS_NULL returns false for a real value', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'is_null_false',
        [cmd('IS_NULL', { value: 'hello' }, 'out')],
      );
      expect(result).toBe(false);
    });

    it('IS_NOT_NULL returns true for a real value', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'is_not_null',
        [cmd('IS_NOT_NULL', { value: 42 }, 'out')],
      );
      expect(result).toBe(true);
    });
  });

  // ── Numeric comparison ────────────────────────────────────────────────────

  describe('NUM_* comparison', () => {
    it.each([
      ['NUM_EQ', 5, 5, true],
      ['NUM_EQ', 5, 6, false],
      ['NUM_NEQ', 5, 6, true],
      ['NUM_NEQ', 5, 5, false],
      ['NUM_GT', 6, 5, true],
      ['NUM_GT', 5, 6, false],
      ['NUM_GTE', 5, 5, true],
      ['NUM_GTE', 4, 5, false],
      ['NUM_LT', 4, 5, true],
      ['NUM_LT', 5, 4, false],
      ['NUM_LTE', 5, 5, true],
      ['NUM_LTE', 6, 5, false],
    ] as [string, number, number, boolean][])(
      '%s(%d, %d) → %s',
      async (ref, left, right, expected) => {
        const { projectCtx } = await setup(dbManager, actionsService);
        const result = await createAndRun(
          actionsService,
          projectCtx,
          `num_${ref.toLowerCase()}_${left}_${right}`,
          [cmd(ref, { left, right }, 'out')],
        );
        expect(result).toBe(expected);
      },
    );
  });

  // ── String comparison ─────────────────────────────────────────────────────

  describe('STR_* comparison', () => {
    it.each([
      ['STR_EQ', 'foo', 'foo', true],
      ['STR_EQ', 'foo', 'bar', false],
      ['STR_NEQ', 'foo', 'bar', true],
      ['STR_NEQ', 'foo', 'foo', false],
      ['STR_CONTAINS', 'foobar', 'oba', true],
      ['STR_CONTAINS', 'foobar', 'xyz', false],
      ['STR_STARTS_WITH', 'foobar', 'foo', true],
      ['STR_STARTS_WITH', 'foobar', 'bar', false],
      ['STR_ENDS_WITH', 'foobar', 'bar', true],
      ['STR_ENDS_WITH', 'foobar', 'foo', false],
    ] as [string, string, string, boolean][])(
      '%s(%s, %s) → %s',
      async (ref, left, right, expected) => {
        const { projectCtx } = await setup(dbManager, actionsService);
        const result = await createAndRun(
          actionsService,
          projectCtx,
          `str_${ref.toLowerCase()}_${Math.random().toString(36).slice(2, 6)}`,
          [cmd(ref, { left, right }, 'out')],
        );
        expect(result).toBe(expected);
      },
    );
  });

  // ── IF_ELSE ───────────────────────────────────────────────────────────────

  describe('IF_ELSE', () => {
    it('runs then-branch when condition is true', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(actionsService, projectCtx, 'if_true', [
        {
          kind: 'command',
          ref: 'IF_ELSE',
          args: {
            condition: [cmd('BOOL_AND', { values: [true] }, 'cond_result')],
            then: [cmd('STR_CONCAT', { text1: 'yes', text2: '!' }, 'then_out')],
            else: [cmd('STR_CONCAT', { text1: 'no', text2: '.' }, 'else_out')],
          },
          output: 'branch_result',
        },
      ]);
      expect(result).toBe('yes!');
    });

    it('runs else-branch when condition is false', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'if_false',
        [
          {
            kind: 'command',
            ref: 'IF_ELSE',
            args: {
              condition: [cmd('BOOL_AND', { values: [false] }, 'cond_result')],
              then: [
                cmd('STR_CONCAT', { text1: 'yes', text2: '!' }, 'then_out'),
              ],
              else: [
                cmd('STR_CONCAT', { text1: 'no', text2: '.' }, 'else_out'),
              ],
            },
            output: 'branch_result',
          },
        ],
      );
      expect(result).toBe('no.');
    });

    it('returns undefined when else-branch is empty and condition is false', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'if_empty_else',
        [
          {
            kind: 'command',
            ref: 'IF_ELSE',
            args: {
              condition: [cmd('BOOL_NOT', { value: true }, 'cond_result')],
              then: [cmd('STR_UPPER', { value: 'hi' }, 'then_out')],
              else: [],
            },
            output: 'branch_result',
          },
        ],
      );
      expect(result).toBeUndefined();
    });

    it('resolves refs inside then-branch from condition outputs', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      // condition writes 'greeting' to outputs, then-branch reads it via ref
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'if_ref_cond_out',
        [
          cmd(
            'STR_CONCAT',
            { text1: 'Hello', text2: ' World', separator: '' },
            'greeting',
          ),
          {
            kind: 'command',
            ref: 'IF_ELSE',
            args: {
              condition: [
                cmd(
                  'STR_EQ',
                  { left: 'ref.outputs.greeting', right: 'Hello World' },
                  'cond_result',
                ),
              ],
              then: [
                cmd('STR_UPPER', { value: 'ref.outputs.greeting' }, 'then_out'),
              ],
              else: [cmd('STR_UPPER', { value: 'nope' }, 'else_out')],
            },
            output: 'final',
          },
        ],
      );
      expect(result).toBe('HELLO WORLD');
    });

    it('supports nested IF_ELSE', async () => {
      const { projectCtx } = await setup(dbManager, actionsService);
      // outer: true → inner: false → else "deep"
      const result = await createAndRun(
        actionsService,
        projectCtx,
        'nested_if',
        [
          {
            kind: 'command',
            ref: 'IF_ELSE',
            args: {
              condition: [cmd('BOOL_NOT', { value: false }, 'outer_cond')],
              then: [
                {
                  kind: 'command',
                  ref: 'IF_ELSE',
                  args: {
                    condition: [cmd('BOOL_NOT', { value: true }, 'inner_cond')],
                    then: [
                      cmd(
                        'STR_CONCAT',
                        { text1: 'inner_then', text2: '' },
                        'inner_then_out',
                      ),
                    ],
                    else: [
                      cmd(
                        'STR_CONCAT',
                        { text1: 'deep', text2: '' },
                        'inner_else_out',
                      ),
                    ],
                  },
                  output: 'inner_result',
                },
              ],
              else: [
                cmd(
                  'STR_CONCAT',
                  { text1: 'outer_else', text2: '' },
                  'outer_else_out',
                ),
              ],
            },
            output: 'final',
          },
        ],
      );
      expect(result).toBe('deep');
    });
  });
});

// ---------------------------------------------------------------------------
// FOR_EACH
// ---------------------------------------------------------------------------

describe('FOR_EACH command (e2e)', () => {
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

  it('returns an empty array when iterable is empty', async () => {
    const { projectCtx } = await setup(dbManager, actionsService);
    const result = await createAndRun(
      actionsService,
      projectCtx,
      'for_each_empty',
      [
        cmd(
          'FOR_EACH',
          {
            iterable: [],
            iteratorVar: 'item',
            body: [cmd('STR_UPPER', { value: 'ref.outputs.item' }, 'upper')],
          },
          'results',
        ),
      ],
    );
    expect(result).toEqual([]);
  });

  it('returns an empty array when body is empty', async () => {
    const { projectCtx } = await setup(dbManager, actionsService);
    const result = await createAndRun(
      actionsService,
      projectCtx,
      'for_each_empty_body',
      [
        cmd(
          'FOR_EACH',
          { iterable: ['a', 'b'], iteratorVar: 'item', body: [] },
          'results',
        ),
      ],
    );
    expect(result).toEqual([]);
  });

  it('maps each item through a body step and collects results', async () => {
    const { projectCtx } = await setup(dbManager, actionsService);
    const result = await createAndRun(
      actionsService,
      projectCtx,
      'for_each_upper',
      [
        cmd(
          'FOR_EACH',
          {
            iterable: ['hello', 'world', 'calamo'],
            iteratorVar: 'word',
            body: [cmd('STR_UPPER', { value: 'ref.outputs.word' }, 'upper')],
          },
          'results',
        ),
      ],
    );
    expect(result).toEqual(['HELLO', 'WORLD', 'CALAMO']);
  });

  it('body can reference outer step outputs via ref.outputs', async () => {
    const { projectCtx } = await setup(dbManager, actionsService);
    const result = await createAndRun(
      actionsService,
      projectCtx,
      'for_each_ref_outer',
      [
        cmd('STR_CONCAT', { text1: 'prefix_', text2: '' }, 'pre'),
        cmd(
          'FOR_EACH',
          {
            iterable: ['a', 'b'],
            iteratorVar: 'item',
            body: [
              cmd(
                'STR_CONCAT',
                { text1: 'ref.outputs.pre', text2: 'ref.outputs.item' },
                'tagged',
              ),
            ],
          },
          'results',
        ),
      ],
    );
    expect(result).toEqual(['prefix_a', 'prefix_b']);
  });

  it('body can use multiple steps — only the last output is collected', async () => {
    const { projectCtx } = await setup(dbManager, actionsService);
    const result = await createAndRun(
      actionsService,
      projectCtx,
      'for_each_multi_step_body',
      [
        cmd(
          'FOR_EACH',
          {
            iterable: ['hello'],
            iteratorVar: 'item',
            body: [
              cmd('STR_UPPER', { value: 'ref.outputs.item' }, 'uppercased'),
              cmd(
                'STR_CONCAT',
                { text1: 'ref.outputs.uppercased', text2: '!' },
                'exclaimed',
              ),
            ],
          },
          'results',
        ),
      ],
    );
    expect(result).toEqual(['HELLO!']);
  });

  it('iteratorVar shadows an outer output of the same name without breaking the outer scope', async () => {
    const { projectCtx } = await setup(dbManager, actionsService);
    // outer 'item' = 'outer'; inside the loop iteratorVar 'item' = each element
    const result = await createAndRun(
      actionsService,
      projectCtx,
      'for_each_shadow',
      [
        cmd('STR_UPPER', { value: 'outer' }, 'item'),
        cmd(
          'FOR_EACH',
          {
            iterable: ['inner_a', 'inner_b'],
            iteratorVar: 'item',
            body: [cmd('STR_UPPER', { value: 'ref.outputs.item' }, 'up')],
          },
          'loop_results',
        ),
        // outer 'item' should still be 'OUTER' after the loop
        cmd('STR_CONCAT', { text1: 'ref.outputs.item', text2: '' }, 'after'),
      ],
    );
    expect(result).toBe('OUTER');
  });

  it('supports FOR_EACH inside IF_ELSE then-branch', async () => {
    const { projectCtx } = await setup(dbManager, actionsService);
    const result = await createAndRun(
      actionsService,
      projectCtx,
      'for_each_in_if',
      [
        {
          kind: 'command',
          ref: 'IF_ELSE',
          args: {
            condition: [cmd('BOOL_NOT', { value: false }, 'cond')],
            then: [
              cmd(
                'FOR_EACH',
                {
                  iterable: [1, 2, 3],
                  iteratorVar: 'num',
                  body: [
                    cmd(
                      'NUM_EQ',
                      { left: 'ref.outputs.num', right: 2 },
                      'is_two',
                    ),
                  ],
                },
                'mapped',
              ),
            ],
            else: [],
          },
          output: 'result',
        },
      ],
    );
    expect(result).toEqual([false, true, false]);
  });
});
