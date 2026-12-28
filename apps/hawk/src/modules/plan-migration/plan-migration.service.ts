import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { NeonService } from 'src/modules/shared/neon.service';
import { ObjectsDdlService } from 'src/modules/objects/objects-ddl.service';
import {
  createRecordCounter,
  readRecordCount,
  RECORD_COUNTER_TABLE,
  ROW_COUNT_COLUMN,
} from 'src/modules/shared/helpers/knex-record-counter';

const BATCH_SIZE = 1_000;

/** Signals a known, unrecoverable migration failure — sets the project STUCK instead of retrying. */
class PlanMigrationError extends Error {
  readonly data: Record<string, unknown>;
  constructor(message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.name = 'PlanMigrationError';
    this.data = data;
  }
}

type ProjectLocator = {
  id: string;
  neonDatabaseUrl: string | null;
  teamNeonDatabaseUrl: string | null;
};

@Injectable()
export class PlanMigrationService {
  private readonly logger = new Logger(PlanMigrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly knex: KnexService,
    private readonly neon: NeonService,
    private readonly ddl: ObjectsDdlService,
  ) {}

  /** Migrate all projects in a team from shared Postgres to Neon (BASE→PRO). */
  async migrateToNeon(teamId: string): Promise<void> {
    const team = await this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      select: { neonDatabaseUrl: true, neonDatabaseId: true },
    });

    const projects = await this.prisma.project.findMany({
      where: { teamId },
      select: { id: true },
    });

    // Lock all projects. Team is already MIGRATING from the billing service atomic guard.
    await this.prisma.project.updateMany({
      where: { teamId },
      data: { migrationStatus: 'MIGRATING' },
    });

    if (!team.neonDatabaseUrl) {
      await this.setTeamStuck(
        teamId,
        new PlanMigrationError('Team has no Neon database URL', { teamId }),
      );
      return;
    }

    for (const project of projects) {
      const source: ProjectLocator = {
        id: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
      };
      const target: ProjectLocator = {
        id: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: team.neonDatabaseUrl,
      };
      try {
        await this.copyProjectData(source, target, project.id);
      } catch (err) {
        if (err instanceof PlanMigrationError) {
          await this.setProjectStuck(project.id, teamId, err);
          return;
        }
        throw err;
      }
    }

    // Drop source schemas on shared Postgres now that all projects are on Neon.
    for (const project of projects) {
      await this.knex.withProject(
        { id: project.id, neonDatabaseUrl: null, teamNeonDatabaseUrl: null },
        async (db) => {
          await db.knex.raw(
            `DROP SCHEMA IF EXISTS "${db.prodSchemaName}" CASCADE`,
          );
          await db.knex.raw(
            `DROP SCHEMA IF EXISTS "${db.stagingSchemaName}" CASCADE`,
          );
        },
      );
    }

    await this.prisma.$transaction([
      this.prisma.team.update({
        where: { id: teamId },
        data: { migrationStatus: 'IDLE' },
      }),
      this.prisma.project.updateMany({
        where: { teamId },
        data: { migrationStatus: 'IDLE' },
      }),
    ]);

    this.logger.log(
      `Team ${teamId} completed BASE→PRO migration — shared schemas dropped`,
    );
  }

  /** Migrate all projects in a team from Neon back to shared Postgres (PRO→BASE). */
  async migrateToShared(teamId: string): Promise<void> {
    const team = await this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      select: { neonDatabaseUrl: true, neonDatabaseId: true },
    });

    const projects = await this.prisma.project.findMany({
      where: { teamId },
      select: { id: true },
    });

    await this.prisma.project.updateMany({
      where: { teamId },
      data: { migrationStatus: 'MIGRATING' },
    });

    if (!team.neonDatabaseUrl) {
      await this.setTeamStuck(
        teamId,
        new PlanMigrationError(
          'Team has no Neon database URL to migrate from',
          { teamId },
        ),
      );
      return;
    }

    for (const project of projects) {
      const source: ProjectLocator = {
        id: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: team.neonDatabaseUrl,
      };
      const target: ProjectLocator = {
        id: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
      };
      try {
        await this.copyProjectData(source, target, project.id);
      } catch (err) {
        if (err instanceof PlanMigrationError) {
          await this.setProjectStuck(project.id, teamId, err);
          return;
        }
        throw err;
      }
    }

    if (team.neonDatabaseId) {
      try {
        await this.neon.deleteDatabase(team.neonDatabaseId);
      } catch (err) {
        // Log but don't fail — data is safely on shared Postgres already.
        this.logger.error(
          `Failed to delete Neon DB ${team.neonDatabaseId} for team ${teamId}`,
          err,
        );
      }
    }

    await this.prisma.$transaction([
      this.prisma.team.update({
        where: { id: teamId },
        data: {
          migrationStatus: 'IDLE',
          neonDatabaseId: null,
          neonDatabaseUrl: null,
        },
      }),
      this.prisma.project.updateMany({
        where: { teamId },
        data: { migrationStatus: 'IDLE' },
      }),
    ]);

    this.logger.log(
      `Team ${teamId} completed PRO→BASE migration — Neon DB archived`,
    );
  }

  /** Called by workers when all BullMQ retry attempts are exhausted. */
  async setTeamAndProjectsStuck(teamId: string, err: Error): Promise<void> {
    this.logger.error(
      `All retries exhausted for team ${teamId}: ${err.message}`,
      err.stack,
    );
    await this.prisma.$transaction([
      this.prisma.team.updateMany({
        where: { id: teamId },
        data: {
          migrationStatus: 'STUCK',
          migrationError: { message: err.message },
        },
      }),
      this.prisma.project.updateMany({
        where: { teamId, migrationStatus: 'MIGRATING' },
        data: { migrationStatus: 'STUCK' },
      }),
    ]);
  }

  private async setTeamStuck(
    teamId: string,
    err: PlanMigrationError,
  ): Promise<void> {
    this.logger.error(
      `Migration stuck for team ${teamId}: ${err.message}`,
      err.data,
    );
    await this.prisma.team.updateMany({
      where: { id: teamId },
      data: {
        migrationStatus: 'STUCK',
        migrationError: { message: err.message, ...err.data },
      },
    });
  }

  private async setProjectStuck(
    projectId: string,
    teamId: string,
    err: PlanMigrationError,
  ): Promise<void> {
    this.logger.error(
      `Migration stuck for project ${projectId}: ${err.message}`,
      err.data,
    );
    await this.prisma.$transaction([
      this.prisma.team.update({
        where: { id: teamId },
        data: { migrationStatus: 'STUCK' },
      }),
      this.prisma.project.update({
        where: { id: projectId },
        data: {
          migrationStatus: 'STUCK',
          migrationError: { message: err.message, ...err.data },
        },
      }),
    ]);
  }

  private async copyProjectData(
    source: ProjectLocator,
    target: ProjectLocator,
    projectId: string,
  ): Promise<void> {
    const objects = await this.prisma.objectDefinition.findMany({
      where: { projectId },
      select: {
        pluralName: true,
        fields: {
          orderBy: { createdAt: 'asc' },
          select: {
            name: true,
            type: true,
            isNullable: true,
            isUnique: true,
            isOneToOne: true,
            relatesTo: true,
            enumValues: true,
          },
        },
      },
    });

    await this.knex.withProject(source, async (sourceDb) => {
      await this.knex.withProject(target, async (targetDb) => {
        // Drop and recreate target schemas so retries start clean.
        await targetDb.knex.raw(
          `DROP SCHEMA IF EXISTS "${targetDb.prodSchemaName}" CASCADE`,
        );
        await targetDb.knex.raw(
          `DROP SCHEMA IF EXISTS "${targetDb.stagingSchemaName}" CASCADE`,
        );
        await targetDb.knex.schema.createSchemaIfNotExists(
          targetDb.prodSchemaName,
        );
        await targetDb.knex.schema.createSchemaIfNotExists(
          targetDb.stagingSchemaName,
        );
        await createRecordCounter(targetDb.knex, targetDb.prodSchemaName);
        await createRecordCounter(targetDb.knex, targetDb.stagingSchemaName);

        // Pass 1: create all tables (id + timestamps only). All tables must
        // exist before adding FK columns in pass 2.
        for (const object of objects) {
          await this.ddl.createTable(targetDb, object.pluralName);
        }

        // Pass 2: add all columns per object, including FK constraints.
        // All tables exist from pass 1, so FK references always resolve.
        for (const object of objects) {
          if (object.fields.length === 0) continue;
          await this.ddl.addColumns(
            targetDb,
            object.pluralName,
            object.fields.map((field) => ({
              name: field.name,
              type: field.type,
              isNullable: field.isNullable,
              // isOneToOne implies UNIQUE on the FK column, same as fields.service.
              isUnique: field.isUnique || field.isOneToOne,
              relatesTo: field.relatesTo ?? undefined,
              enumValues: field.enumValues,
            })),
          );
        }

        // Copy prod rows per object in batches.
        for (const object of objects) {
          let offset = 0;
          while (true) {
            const rows = (await sourceDb.knex
              .from(`${sourceDb.prodSchemaName}.${object.pluralName}`)
              .select('*')
              .orderBy('id')
              .limit(BATCH_SIZE)
              .offset(offset)) as Record<string, unknown>[];

            if (rows.length === 0) break;

            await targetDb
              .knex(`${targetDb.prodSchemaName}.${object.pluralName}`)
              .insert(rows);
            offset += rows.length;
            if (rows.length < BATCH_SIZE) break;
          }
        }

        // Sync the record counter from the source so usage reporting is correct.
        const sourceCount = await readRecordCount(
          sourceDb.knex,
          sourceDb.prodSchemaName,
        );
        await targetDb
          .knex(`${targetDb.prodSchemaName}.${RECORD_COUNTER_TABLE}`)
          .update({ [ROW_COUNT_COLUMN]: sourceCount });

        // Verify row counts match before proceeding.
        const targetCount = await readRecordCount(
          targetDb.knex,
          targetDb.prodSchemaName,
        );
        if (sourceCount !== targetCount) {
          throw new PlanMigrationError(
            `Migration verification failed: source=${sourceCount} target=${targetCount}`,
            { projectId, sourceCount, targetCount },
          );
        }

        this.logger.log(
          `Copied ${sourceCount} records for project ${projectId} ` +
            `(${sourceDb.prodSchemaName} → ${targetDb.prodSchemaName})`,
        );
      });
    });
  }
}
