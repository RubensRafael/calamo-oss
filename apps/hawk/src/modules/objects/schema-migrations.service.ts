import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@calamo/db';
import type { FieldDefinition, OnDeleteBehavior } from '@calamo/db';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService, type ProjectDb } from 'src/modules/shared/knex.service';
import { ConfirmationTokenService } from 'src/modules/shared/confirmation-token.service';
import {
  ConfirmableResponseDto,
  SchemaMigrationResponseDto,
} from '@calamo/shared';
import { ObjectsDdlService, FieldDdlSpec } from './objects-ddl.service';
import { DdlGuardService } from './objects-ddl-guard.service';

/** Serializable snapshot of a FieldDefinition used to restore it on rollback. */
export type FieldRestoreSpec = Omit<
  FieldDefinition,
  'id' | 'objectId' | 'createdAt' | 'updatedAt'
>;

export type MigrationOp =
  | {
      kind: 'createTable';
      projectId: string;
      neonDatabaseUrl: string | null;
      tableName: string;
    }
  | {
      kind: 'dropTable';
      projectId: string;
      neonDatabaseUrl: string | null;
      tableName: string;
    }
  | {
      kind: 'addColumns';
      projectId: string;
      neonDatabaseUrl: string | null;
      tableName: string;
      fields: FieldDdlSpec[];
    }
  | {
      kind: 'dropColumns';
      projectId: string;
      neonDatabaseUrl: string | null;
      tableName: string;
      fields: FieldRestoreSpec[];
    }
  | {
      kind: 'alterNullability';
      projectId: string;
      neonDatabaseUrl: string | null;
      tableName: string;
      fieldName: string;
      fromNullable: boolean;
      toNullable: boolean;
    }
  | {
      kind: 'alterUnique';
      projectId: string;
      neonDatabaseUrl: string | null;
      tableName: string;
      fieldName: string;
      toUnique: boolean;
    }
  | {
      kind: 'alterEnumValues';
      projectId: string;
      neonDatabaseUrl: string | null;
      tableName: string;
      fieldName: string;
      fromValues: string[];
      toValues: string[];
    }
  | {
      kind: 'alterFkOnDelete';
      projectId: string;
      neonDatabaseUrl: string | null;
      tableName: string;
      fieldName: string;
      relatesTo: string;
      fromBehavior: OnDeleteBehavior;
      toBehavior: OnDeleteBehavior;
    };

function buildDescription(op: MigrationOp): string {
  switch (op.kind) {
    case 'createTable':
      return `Created table ${op.tableName}`;
    case 'dropTable':
      return `Dropped table ${op.tableName}`;
    case 'addColumns': {
      const names = op.fields.map((f) => f.name).join(', ');
      return `Added column${op.fields.length > 1 ? 's' : ''} ${names} to ${op.tableName}`;
    }
    case 'dropColumns': {
      const names = op.fields.map((f) => f.name).join(', ');
      return `Dropped column${op.fields.length > 1 ? 's' : ''} ${names} from ${op.tableName}`;
    }
    case 'alterNullability':
      return op.toNullable
        ? `Made ${op.tableName}.${op.fieldName} nullable`
        : `Set ${op.tableName}.${op.fieldName} NOT NULL`;
    case 'alterUnique':
      return op.toUnique
        ? `Added UNIQUE constraint to ${op.tableName}.${op.fieldName}`
        : `Removed UNIQUE constraint from ${op.tableName}.${op.fieldName}`;
    case 'alterEnumValues':
      return `Updated enum values for ${op.tableName}.${op.fieldName}`;
    case 'alterFkOnDelete':
      return `Changed ON DELETE for ${op.tableName}.${op.fieldName}: ${op.fromBehavior} → ${op.toBehavior}`;
  }
}

type RollbackPayload = {
  tableName: string;
  fields?: FieldRestoreSpec[];
  fieldName?: string;
  fromNullable?: boolean;
  toNullable?: boolean;
};

@Injectable()
export class SchemaMigrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knex: KnexService,
    private readonly ddl: ObjectsDdlService,
    private readonly guard: DdlGuardService,
    private readonly confirmationToken: ConfirmationTokenService,
  ) {}

  private toSql(op: MigrationOp, schemaName: string): string {
    switch (op.kind) {
      case 'createTable':
        return this.ddl.toSqlCreateTable(schemaName, op.tableName);
      case 'dropTable':
        return this.ddl.toSqlDropTable(schemaName, op.tableName);
      case 'addColumns':
        return this.ddl.toSqlAddColumns(schemaName, op.tableName, op.fields);
      case 'dropColumns':
        return this.ddl.toSqlDropColumns(
          schemaName,
          op.tableName,
          op.fields.map((f) => f.name),
        );
      case 'alterNullability':
        return this.ddl.toSqlAlterNullability(
          schemaName,
          op.tableName,
          op.fieldName,
          op.toNullable,
        );
      case 'alterUnique':
        return this.ddl.toSqlAlterUniqueConstraint(
          schemaName,
          op.tableName,
          op.fieldName,
          op.toUnique,
        );
      case 'alterEnumValues':
        return this.ddl.toSqlAlterEnumConstraint(
          schemaName,
          op.tableName,
          op.fieldName,
          op.toValues,
        );
      case 'alterFkOnDelete':
        return this.ddl.toSqlAlterFkOnDelete(
          schemaName,
          op.tableName,
          op.fieldName,
          op.relatesTo,
          op.toBehavior,
        );
    }
  }

  async record(op: MigrationOp): Promise<void> {
    const { projectId } = op;
    const schemaName = KnexService.prodSchemaNameFor(
      projectId,
      op.neonDatabaseUrl,
    );
    const description = buildDescription(op);
    const sql = this.toSql(op, schemaName);
    const payload = {
      tableName: op.tableName,
      ...('fields' in op ? { fields: op.fields } : {}),
      ...(op.kind === 'alterNullability'
        ? {
            fieldName: op.fieldName,
            fromNullable: op.fromNullable,
            toNullable: op.toNullable,
          }
        : {}),
      ...(op.kind === 'alterUnique'
        ? { fieldName: op.fieldName, toUnique: op.toUnique }
        : {}),
      ...(op.kind === 'alterEnumValues'
        ? {
            fieldName: op.fieldName,
            fromValues: op.fromValues,
            toValues: op.toValues,
          }
        : {}),
      ...(op.kind === 'alterFkOnDelete'
        ? {
            fieldName: op.fieldName,
            relatesTo: op.relatesTo,
            fromBehavior: op.fromBehavior,
            toBehavior: op.toBehavior,
          }
        : {}),
    };

    await this.prisma.$transaction(async (tx) => {
      const agg = await tx.schemaMigration.aggregate({
        where: { projectId },
        _max: { seq: true },
      });
      const seq = (agg._max.seq ?? 0) + 1;
      await tx.schemaMigration.create({
        data: {
          projectId,
          seq,
          description,
          sql,
          operation: op.kind,
          payload: payload as unknown as Prisma.InputJsonValue,
        },
      });
    });
  }

  async list(projectId: string): Promise<SchemaMigrationResponseDto[]> {
    const rows = await this.prisma.schemaMigration.findMany({
      where: { projectId },
      orderBy: { seq: 'desc' },
    });
    return rows.map((r) => new SchemaMigrationResponseDto(r));
  }

  async rollbackLatest(
    projectId: string,
    confirmToken?: string,
  ): Promise<ConfirmableResponseDto<SchemaMigrationResponseDto>> {
    const migration = await this.prisma.schemaMigration.findFirst({
      where: { projectId, rolledBackAt: null },
      orderBy: { seq: 'desc' },
    });

    if (!migration) {
      throw new BadRequestException('No active migration to roll back');
    }

    const project = await this.prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: {
        id: true,
        neonDatabaseUrl: true,
        team: { select: { neonDatabaseUrl: true } },
      },
    });
    const projectWithTeam = {
      ...project,
      teamNeonDatabaseUrl: project.team.neonDatabaseUrl,
    };

    const payload = migration.payload as unknown as RollbackPayload;

    const blocked = await this.knex.withProject(projectWithTeam, async (db) => {
      switch (migration.operation) {
        case 'addColumns':
          return this.rollbackAddColumns(
            migration.id,
            payload,
            db,
            projectId,
            confirmToken,
          );
        case 'dropColumns':
          await this.rollbackDropColumns(projectId, payload, db);
          return null;
        case 'alterNullability':
          await this.rollbackAlterNullability(projectId, payload, db);
          return null;
        default:
          throw new BadRequestException(
            `Migration #${migration.seq} (${migration.operation}) is not reversible`,
          );
      }
    });

    if (blocked) return blocked;

    const rolled = await this.prisma.schemaMigration.update({
      where: { id: migration.id },
      data: { rolledBackAt: new Date() },
    });

    return ConfirmableResponseDto.ok(new SchemaMigrationResponseDto(rolled));
  }

  // Returns a ConfirmableResponseDto.confirm if the guard blocks, null if clear to proceed.
  private async rollbackAddColumns(
    migrationId: string,
    payload: RollbackPayload,
    db: ProjectDb,
    projectId: string,
    confirmToken?: string,
  ): Promise<ConfirmableResponseDto<SchemaMigrationResponseDto> | null> {
    const fields = payload.fields ?? [];

    if (confirmToken) {
      const op = this.confirmationToken.verify(confirmToken);
      if (op.kind !== 'ROLLBACK_MIGRATION' || op.migrationId !== migrationId) {
        throw new BadRequestException(
          'Invalid confirmation token for this rollback',
        );
      }
    } else {
      // Stop at the first column with data — one warning prompt is enough.
      for (const field of fields) {
        const result = await this.guard.guardDropColumn(
          db,
          projectId,
          payload.tableName,
          field.name,
        );
        if (result) {
          const token = this.confirmationToken.sign({
            kind: 'ROLLBACK_MIGRATION',
            migrationId,
          });
          return ConfirmableResponseDto.confirm(token, result.warnings);
        }
      }
    }

    await this.ddl.dropColumns(
      db,
      payload.tableName,
      fields.map((f) => f.name),
    );

    const objectDef = await this.prisma.objectDefinition.findFirst({
      where: { projectId, pluralName: payload.tableName },
    });
    if (objectDef) {
      await this.prisma.fieldDefinition.deleteMany({
        where: {
          objectId: objectDef.id,
          name: { in: fields.map((f) => f.name) },
        },
      });
    }

    return null;
  }

  private async rollbackDropColumns(
    projectId: string,
    payload: RollbackPayload,
    db: ProjectDb,
  ): Promise<void> {
    const fields = payload.fields ?? [];
    const ddlFields = fields.map((f) => ({
      ...f,
      relatesTo: f.relatesTo ?? undefined,
    }));
    await this.ddl.addColumns(db, payload.tableName, ddlFields);

    const objectDef = await this.prisma.objectDefinition.findFirst({
      where: { projectId, pluralName: payload.tableName },
    });
    if (objectDef && fields.length > 0) {
      await this.prisma.fieldDefinition.createMany({
        data: fields.map((f) => ({
          objectId: objectDef.id,
          name: f.name,
          label: f.label,
          type: f.type,
          isNullable: f.isNullable,
          isUnique: f.isUnique ?? false,
          isOneToOne: f.isOneToOne,
          isAuthTokenMetadata: f.isAuthTokenMetadata,
          isVisible: f.isVisible,
          isCreatable: f.isCreatable,
          isUpdatable: f.isUpdatable,
          isRequired: f.isRequired,
          numberDisplayPrecision: f.numberDisplayPrecision,
          relatesTo: f.relatesTo ?? null,
          enumValues: f.enumValues,
          defaultValue: (f.defaultValue ??
            Prisma.DbNull) as Prisma.InputJsonValue,
          validations: (f.validations ??
            Prisma.JsonNull) as Prisma.InputJsonValue,
        })),
      });
    }
  }

  private async rollbackAlterNullability(
    projectId: string,
    payload: RollbackPayload,
    db: ProjectDb,
  ): Promise<void> {
    const { tableName, fieldName, fromNullable } = payload;
    if (fieldName === undefined || fromNullable === undefined) {
      throw new BadRequestException(
        'Malformed alterNullability migration payload',
      );
    }

    const objectDef = await this.prisma.objectDefinition.findFirst({
      where: { projectId, pluralName: tableName },
      select: { id: true },
    });
    const field = objectDef
      ? await this.prisma.fieldDefinition.findFirst({
          where: { objectId: objectDef.id, name: fieldName },
          select: { id: true, defaultValue: true },
        })
      : null;

    // Reverting to NOT NULL needs every row non-null: backfill from the field's
    // current default, else hard-block when nulls remain (no default to fill).
    if (!fromNullable) {
      const fallback = (field?.defaultValue ?? null) as string | number | null;
      if (fallback !== null) {
        await this.ddl.backfillNulls(db, tableName, fieldName, fallback);
      } else {
        const nulls = await this.guard.countNullColumn(
          db,
          tableName,
          fieldName,
        );
        if (nulls > 0) {
          throw new BadRequestException(
            `Cannot roll back: ${nulls} null rows in ${tableName}.${fieldName} with no default to backfill.`,
          );
        }
      }
    }

    await this.ddl.alterColumnNullability(
      db,
      tableName,
      fieldName,
      fromNullable,
    );

    if (field) {
      await this.prisma.fieldDefinition.update({
        where: { id: field.id },
        data: { isNullable: fromNullable },
      });
    }
  }
}
