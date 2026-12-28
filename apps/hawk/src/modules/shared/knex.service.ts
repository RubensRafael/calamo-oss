import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import knex, { Knex } from 'knex';
import { appEnv } from 'src/config/env';
import { ENGINE_LIMITS } from 'src/constants/engine-limits';
import { createRecordCounter } from './helpers/knex-record-counter';

export interface ProjectDb {
  knex: Knex;
  prodSchemaName: string;
  stagingSchemaName: string;
  /** Both schema names — DDL runs on each of them. */
  schemaNames: [string, string];
}

@Injectable()
export class KnexService implements OnModuleInit, OnModuleDestroy {
  /** Knex instance used only in test environment. To setup data and do special operations. */
  private _testOnlyKnex!: Knex;

  private static readonly STAGING_SUFFIX = '_staging';
  private static readonly NEON_PROD_SCHEMA = 'public';
  private static readonly NEON_STAGING_SCHEMA = `public${KnexService.STAGING_SUFFIX}`;

  /** Generous timeouts so a cold Neon compute has time to wake before the pool gives up. */
  private static readonly NEON_POOL: Knex.PoolConfig = {
    min: 0,
    max: 1,
    createTimeoutMillis: 30_000,
    acquireTimeoutMillis: 60_000,
  };

  /**
   * Engine connection pool: same timeouts as {@link NEON_POOL} plus a
   * per-connection `statement_timeout`, so a single pathological query can never
   * hold a connection longer than the engine safety ceiling.
   */
  private static readonly ENGINE_POOL: Knex.PoolConfig = {
    ...KnexService.NEON_POOL,
    afterCreate: (
      conn: { query: (sql: string, cb: (err: Error | null) => void) => void },
      done: (err: Error | null, conn: unknown) => void,
    ) => {
      conn.query(
        `SET statement_timeout = ${ENGINE_LIMITS.statementTimeoutMs}`,
        (err) => done(err, conn),
      );
    },
  };

  /** Knex instance used only in test environment. To setup data and do special operations. */
  get testOnlyKnex(): Knex {
    return this._testOnlyKnex;
  }

  onModuleInit() {
    this._testOnlyKnex =
      appEnv.NODE_ENV === 'test'
        ? knex({
            client: 'pg',
            connection: appEnv.DATABASE_URL,
            pool: { min: 0, max: 5 },
          })
        : (null as unknown as Knex);
  }

  async onModuleDestroy() {
    if (this._testOnlyKnex) {
      await this._testOnlyKnex.destroy();
    }
  }

  static prodSchemaNameFor(
    projectId: string,
    neonDatabaseUrl?: string | null,
  ): string {
    return neonDatabaseUrl
      ? KnexService.NEON_PROD_SCHEMA
      : `project_${projectId}`;
  }

  static stagingSchemaNameFor(projectId: string): string {
    return `project_${projectId}${KnexService.STAGING_SUFFIX}`;
  }

  static isStagingSchema(schemaName: string): boolean {
    return schemaName.endsWith(KnexService.STAGING_SUFFIX);
  }

  async withProject<T>(
    project: {
      id: string;
      neonDatabaseUrl: string | null;
      teamNeonDatabaseUrl?: string | null;
    },
    fn: (db: ProjectDb) => Promise<T>,
  ): Promise<T> {
    const url =
      project.neonDatabaseUrl ??
      project.teamNeonDatabaseUrl ??
      appEnv.BASE_PLAN_SHARED_DATABASE_URL;

    // Only a project-dedicated Neon (SCALE tier) owns the full database —
    // use the well-known public schema. Team Neon and shared Postgres both
    // host multiple projects, so each project gets its own named schema.
    const isDedicatedNeon = !!project.neonDatabaseUrl;
    const prodSchemaName = isDedicatedNeon
      ? KnexService.NEON_PROD_SCHEMA
      : `project_${project.id}`;
    const stagingSchemaName = isDedicatedNeon
      ? KnexService.NEON_STAGING_SCHEMA
      : `project_${project.id}${KnexService.STAGING_SUFFIX}`;

    const projectKnex = knex({
      client: 'pg',
      connection: url,
      pool: KnexService.ENGINE_POOL,
    });
    try {
      return await fn({
        knex: projectKnex,
        prodSchemaName,
        stagingSchemaName,
        schemaNames: [prodSchemaName, stagingSchemaName],
      });
    } finally {
      await projectKnex.destroy();
    }
  }

  private async createSchema(
    knexInstance: Knex,
    schemaName: string,
  ): Promise<void> {
    await knexInstance.schema.createSchemaIfNotExists(schemaName);
  }

  /**
   * Provisions a project's schemas (prod + staging) and the per-schema record
   * counter. Single source for project bootstrap, shared by ProjectsService and
   * the test harness so the `_usage` table is always present.
   */
  async bootstrapProjectSchemas(project: {
    id: string;
    neonDatabaseUrl: string | null;
    teamNeonDatabaseUrl?: string | null;
  }): Promise<void> {
    await this.withProject(project, async (db) => {
      for (const schemaName of db.schemaNames) {
        await this.createSchema(db.knex, schemaName);
        await createRecordCounter(db.knex, schemaName);
      }
    });
  }
}
