import type { INestApplication } from '@nestjs/common';
import type knex from 'knex';
import type { App } from 'supertest/types';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { KnexService } from '../../../src/modules/shared/knex.service';

// Uses the test DATABASE_URL as a stand-in for a Neon project URL.
// Exercises the Neon code path (separate Knex instance + destroy lifecycle)
// without requiring a real Neon account.
const NEON_PROD = 'public';
const NEON_STAGING = 'public_staging';

describe('KnexService.withProject', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let svc: KnexService;
  let neonUrl: string;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    svc = ctx.knex;
    neonUrl = ctx.databaseUrl;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('shared DB path (neonDatabaseUrl: null)', () => {
    it('uses project-prefixed schema names', async () => {
      await svc.withProject({ id: 'proj-1', neonDatabaseUrl: null }, (db) => {
        expect(db.prodSchemaName).toBe('project_proj-1');
        expect(db.stagingSchemaName).toBe('project_proj-1_staging');
        expect(db.schemaNames).toEqual([
          'project_proj-1',
          'project_proj-1_staging',
        ]);
        return Promise.resolve();
      });
    });

    it('can execute queries', async () => {
      await svc.withProject(
        { id: 'proj-1', neonDatabaseUrl: null },
        async (db) => {
          const result = await db.knex.raw<{ rows: { ok: number }[] }>(
            'SELECT 1 AS ok',
          );
          expect(result.rows[0].ok).toBe(1);
        },
      );
    });

    it('destroys the connection after the callback', async () => {
      let capturedKnex: ReturnType<typeof knex> | undefined;

      await svc.withProject({ id: 'proj-1', neonDatabaseUrl: null }, (db) => {
        capturedKnex = db.knex;
        return Promise.resolve();
      });

      await expect(capturedKnex!.raw('SELECT 1')).rejects.toThrow();
    });

    it('destroys the connection even when callback throws', async () => {
      let capturedKnex: ReturnType<typeof knex> | undefined;

      await expect(
        svc.withProject({ id: 'proj-1', neonDatabaseUrl: null }, (db) => {
          capturedKnex = db.knex;
          throw new Error('intentional error');
        }),
      ).rejects.toThrow('intentional error');

      await expect(capturedKnex!.raw('SELECT 1')).rejects.toThrow();
    });
  });

  describe('Neon path (neonDatabaseUrl set to test DB URL)', () => {
    it('uses public/public_staging schema names', async () => {
      await svc.withProject(
        { id: 'proj-neon', neonDatabaseUrl: neonUrl },
        (db) => {
          expect(db.prodSchemaName).toBe(NEON_PROD);
          expect(db.stagingSchemaName).toBe(NEON_STAGING);
          expect(db.schemaNames).toEqual([NEON_PROD, NEON_STAGING]);
          return Promise.resolve();
        },
      );
    });

    it('can execute queries', async () => {
      await svc.withProject(
        { id: 'proj-neon', neonDatabaseUrl: neonUrl },
        async (db) => {
          const result = await db.knex.raw<{ rows: { ok: number }[] }>(
            'SELECT 1 AS ok',
          );
          expect(result.rows[0].ok).toBe(1);
        },
      );
    });

    it('destroys the connection after the callback', async () => {
      let capturedKnex: ReturnType<typeof knex> | undefined;

      await svc.withProject(
        { id: 'proj-neon', neonDatabaseUrl: neonUrl },
        (db) => {
          capturedKnex = db.knex;
          return Promise.resolve();
        },
      );

      await expect(capturedKnex!.raw('SELECT 1')).rejects.toThrow();
    });

    it('destroys the connection even when callback throws', async () => {
      let capturedKnex: ReturnType<typeof knex> | undefined;

      await expect(
        svc.withProject({ id: 'proj-neon', neonDatabaseUrl: neonUrl }, (db) => {
          capturedKnex = db.knex;
          throw new Error('intentional error');
        }),
      ).rejects.toThrow('intentional error');

      await expect(capturedKnex!.raw('SELECT 1')).rejects.toThrow();
    });

    it('returns the callback return value', async () => {
      const result = await svc.withProject(
        { id: 'proj-neon', neonDatabaseUrl: neonUrl },
        async (db) => {
          const r = await db.knex.raw<{ rows: { val: number }[] }>(
            'SELECT 42 AS val',
          );
          return r.rows[0].val;
        },
      );
      expect(result).toBe(42);
    });
  });
});
