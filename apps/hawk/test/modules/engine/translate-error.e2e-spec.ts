import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { z } from 'zod';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { KnexService } from '../../../src/modules/shared/knex.service';
import { CommandError } from '../../../src/modules/engine/command-error';
import { translateEngineError } from '../../../src/modules/engine/translate-error';
import { ENGINE_LIMITS } from 'src/constants/engine-limits';

// See safety-limits.e2e-spec.ts for why mutating ENGINE_LIMITS at runtime works.
const mutableLimits = ENGINE_LIMITS as { statementTimeoutMs: number };
const realLimits = { ...ENGINE_LIMITS };

describe('translateEngineError (real Postgres errors)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let knexService: KnexService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    knexService = ctx.knex;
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

  async function makeProject(): Promise<{
    id: string;
    neonDatabaseUrl: string | null;
  }> {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `te-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return { id: project.id, neonDatabaseUrl: null };
  }

  /** Drives `error` through the engine boundary and returns the resulting CommandError. */
  function translate(error: unknown): CommandError {
    try {
      translateEngineError(error, { stage: 'execute', ref: 'raw' });
    } catch (translated) {
      return translated as CommandError;
    }
    throw new Error('expected translateEngineError to throw');
  }

  it('maps a real unique-violation (23505) to DUPLICATE_KEY', async () => {
    const project = await makeProject();
    let caught: unknown;
    await knexService.withProject(project, async (db) => {
      await db.knex.raw('CREATE TEMP TABLE dup_t (id int PRIMARY KEY)');
      await db.knex.raw('INSERT INTO dup_t (id) VALUES (1)');
      try {
        await db.knex.raw('INSERT INTO dup_t (id) VALUES (1)');
      } catch (error) {
        caught = error;
      }
    });

    expect((caught as { code?: string }).code).toBe('23505');
    expect(translate(caught)).toBeInstanceOf(CommandError);
    expect(translate(caught).code).toBe('DUPLICATE_KEY');
  });

  it('maps a real foreign-key violation (23503) to FK_VIOLATION', async () => {
    const project = await makeProject();
    let caught: unknown;
    await knexService.withProject(project, async (db) => {
      await db.knex.raw('CREATE TEMP TABLE fk_parent (id int PRIMARY KEY)');
      await db.knex.raw(
        'CREATE TEMP TABLE fk_child (pid int REFERENCES fk_parent(id))',
      );
      try {
        await db.knex.raw('INSERT INTO fk_child (pid) VALUES (999)');
      } catch (error) {
        caught = error;
      }
    });

    expect((caught as { code?: string }).code).toBe('23503');
    expect(translate(caught).code).toBe('FK_VIOLATION');
  });

  it('maps a real statement-timeout cancellation (57014) to RUN_LIMIT_EXCEEDED', async () => {
    // 100ms ceiling so pg_sleep(1) is cancelled fast instead of waiting 25s.
    mutableLimits.statementTimeoutMs = 100;
    const project = await makeProject();
    let caught: unknown;
    await knexService.withProject(project, async (db) => {
      try {
        await db.knex.raw('SELECT pg_sleep(1)');
      } catch (error) {
        caught = error;
      }
    });

    expect((caught as { code?: string }).code).toBe('57014');
    const translated = translate(caught);
    expect(translated.code).toBe('RUN_LIMIT_EXCEEDED');
    expect(translated.publicDetails).toMatchObject({
      kind: 'statement_timeout',
    });
  });

  it('maps a real ZodError to VALIDATION_FAILED with per-field messages', () => {
    let caught: unknown;
    try {
      z.object({ name: z.string() }).parse({ name: 123 });
    } catch (error) {
      caught = error;
    }

    const translated = translate(caught);
    expect(translated.code).toBe('VALIDATION_FAILED');
    const fields = translated.publicFields ?? {};
    expect(Object.keys(fields)).toContain('name');
    expect(Array.isArray(fields.name)).toBe(true);
  });

  it('passes an existing CommandError through unchanged', () => {
    const original = new CommandError('ROW_NOT_FOUND', 'nope');
    expect(() =>
      translateEngineError(original, { stage: 'execute', ref: 'raw' }),
    ).toThrow(original);
  });

  it('re-throws an unrecognized error unchanged', () => {
    const original = new Error('boom');
    expect(() =>
      translateEngineError(original, { stage: 'execute', ref: 'raw' }),
    ).toThrow(original);
  });
});
