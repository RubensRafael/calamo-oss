import { Injectable } from '@nestjs/common';
import { FieldType, type OnDeleteBehavior } from '@calamo/db';
import knex, { type Knex } from 'knex';
import { assertNever } from '@calamo/shared';
import { type ProjectDb } from 'src/modules/shared/knex.service';

/**
 * NUMERIC(precision, scale) fixed for every NUMBER field.
 * High enough to cover financial values / quantities / coefficients without
 * storage-level truncation. Per-field display formatting is controlled by
 * `FieldDefinition.numberDisplayPrecision` (metadata, no DDL impact).
 */
const NUMBER_PRECISION = 38;
const NUMBER_SCALE = 10;

function uniqueConstraintName(tableName: string, fieldName: string): string {
  return `${tableName}_${fieldName}_unique`;
}

function enumConstraintName(tableName: string, fieldName: string): string {
  return `${tableName}_${fieldName}_enum_check`;
}

function escapeEnumValues(values: string[]): string {
  return values.map((v) => `'${v.replace(/'/g, "''")}'`).join(', ');
}

function fkConstraintName(tableName: string, fieldName: string): string {
  return `${tableName}_${fieldName}_foreign`;
}

function onDeleteClause(behavior: OnDeleteBehavior): string {
  switch (behavior) {
    case 'RESTRICT':
      return 'RESTRICT';
    case 'SET_NULL':
      return 'SET NULL';
    case 'CASCADE':
      return 'CASCADE';
    default:
      assertNever(behavior);
  }
}

export interface FieldDdlSpec {
  name: string;
  type: FieldType;
  isNullable: boolean;
  isUnique?: boolean;
  /** Target table name for a FK constraint. */
  relatesTo?: string;
  /** ON DELETE behavior for the FK constraint. Defaults to RESTRICT. */
  onDelete?: OnDeleteBehavior;
  /** Allowed values when `type === "ENUM"`. Used to build a CHECK constraint. */
  enumValues?: string[];
}

@Injectable()
export class ObjectsDdlService {
  /**
   * A Knex instance configured for PostgreSQL with **no connection string**.
   * It is intentionally never connected to any database — it exists solely to
   * drive Knex's SQL builder API (`.schema.withSchema().createTable().toString()`
   * and friends). Any PG Knex builder produces identical DDL SQL regardless of
   * which database it points at, so this static builder is safe to share across
   * all toSql* calls without creating or destroying real connections.
   * Since this SQL is not executed directly.
   */
  private static readonly SQL_BUILDER = knex({ client: 'pg' });

  constructor() {}

  // Applies column definitions to an alter-table builder.
  // Used by both addColumns (execute) and toSqlAddColumns (dry-run).
  private applyColumns(
    t: Knex.AlterTableBuilder,
    tableName: string,
    fields: FieldDdlSpec[],
    schemaName: string,
  ): void {
    for (const field of fields) {
      let col;
      switch (field.type) {
        case 'TEXT':
          col = t.text(field.name);
          break;
        case 'NUMBER':
          col = t.decimal(field.name, NUMBER_PRECISION, NUMBER_SCALE);
          break;
        case 'UUID':
          col = t.uuid(field.name);
          break;
        case 'DATETIME':
          col = t.timestamp(field.name, { useTz: true, precision: 3 });
          break;
        case 'ENUM':
        case 'PASSWORD':
          col = t.text(field.name);
          break;
        default:
          assertNever(field.type);
      }
      if (field.isNullable) col.nullable();
      else col.notNullable();
      if (field.isUnique) {
        t.unique([field.name], {
          indexName: uniqueConstraintName(tableName, field.name),
        });
      }
      if (field.relatesTo) {
        t.foreign(field.name, fkConstraintName(tableName, field.name))
          .references('id')
          .inTable(`${schemaName}.${field.relatesTo}`)
          .onDelete(onDeleteClause(field.onDelete ?? 'RESTRICT'));
      }
    }
  }

  // Generates the raw SQL to add a CHECK constraint for an ENUM field.
  // Returns null for non-ENUM fields or ENUM fields with no values.
  private enumConstraintSql(
    schemaName: string,
    tableName: string,
    field: FieldDdlSpec,
  ): string | null {
    if (field.type !== 'ENUM' || !field.enumValues?.length) return null;
    const cname = enumConstraintName(tableName, field.name);
    return (
      `ALTER TABLE "${schemaName}"."${tableName}" ` +
      `ADD CONSTRAINT "${cname}" ` +
      `CHECK ("${field.name}" IN (${escapeEnumValues(field.enumValues)}))`
    );
  }

  async createTable(db: ProjectDb, tableName: string): Promise<void> {
    for (const schemaName of db.schemaNames) {
      await db.knex.transaction(async (trx) => {
        await trx.schema.withSchema(schemaName).createTable(tableName, (t) => {
          t.uuid('id').primary();
          t.timestamps(true, true);
        });
      });
    }
  }

  async dropTable(db: ProjectDb, tableName: string): Promise<void> {
    for (const schemaName of db.schemaNames) {
      await db.knex.transaction(async (trx) => {
        await trx.schema.withSchema(schemaName).dropTableIfExists(tableName);
      });
    }
  }

  async addColumns(
    db: ProjectDb,
    tableName: string,
    fields: FieldDdlSpec[],
  ): Promise<void> {
    if (fields.length === 0) return;
    for (const schemaName of db.schemaNames) {
      await db.knex.transaction(async (trx) => {
        await trx.schema
          .withSchema(schemaName)
          .alterTable(tableName, (t) =>
            this.applyColumns(t, tableName, fields, schemaName),
          );
        for (const field of fields) {
          const sql = this.enumConstraintSql(schemaName, tableName, field);
          if (sql) await trx.raw(sql);
        }
      });
    }
  }

  async dropColumns(
    db: ProjectDb,
    tableName: string,
    fieldNames: string[],
  ): Promise<void> {
    if (fieldNames.length === 0) return;
    for (const schemaName of db.schemaNames) {
      await db.knex.transaction(async (trx) => {
        await trx.schema.withSchema(schemaName).alterTable(tableName, (t) => {
          for (const name of fieldNames) {
            t.dropColumn(name);
          }
        });
      });
    }
  }

  /** Adds or drops a UNIQUE constraint on a column across both schemas. */
  async alterUniqueConstraint(
    db: ProjectDb,
    tableName: string,
    fieldName: string,
    add: boolean,
  ): Promise<void> {
    const cname = uniqueConstraintName(tableName, fieldName);
    for (const schemaName of db.schemaNames) {
      await db.knex.schema.withSchema(schemaName).alterTable(tableName, (t) => {
        if (add) t.unique([fieldName], { indexName: cname });
        else t.dropUnique([fieldName], cname);
      });
    }
  }

  /**
   * Replaces the CHECK constraint for an ENUM column across both schemas.
   * Drops the existing constraint then adds a new one with the updated values.
   */
  async alterEnumConstraint(
    db: ProjectDb,
    tableName: string,
    fieldName: string,
    values: string[],
  ): Promise<void> {
    const cname = enumConstraintName(tableName, fieldName);
    for (const schemaName of db.schemaNames) {
      await db.knex.raw(
        `ALTER TABLE "${schemaName}"."${tableName}" ` +
          `DROP CONSTRAINT IF EXISTS "${cname}"`,
      );
      await db.knex.raw(
        `ALTER TABLE "${schemaName}"."${tableName}" ` +
          `ADD CONSTRAINT "${cname}" ` +
          `CHECK ("${fieldName}" IN (${escapeEnumValues(values)}))`,
      );
    }
  }

  /**
   * Toggles a column's NOT NULL constraint on both schemas. `SET NOT NULL`
   * requires every existing row to be non-null — the caller backfills or guards
   * before calling. Not recorded in SchemaMigration yet (tracked in CALAMO-213).
   *
   * Raw SQL on purpose: knex's `.alter()` redefines the whole column (type,
   * default, …) and would reset attributes we don't respecify. A targeted
   * `ALTER COLUMN SET/DROP NOT NULL` only touches nullability.
   */
  async alterColumnNullability(
    db: ProjectDb,
    tableName: string,
    fieldName: string,
    isNullable: boolean,
  ): Promise<void> {
    const action = isNullable ? 'DROP NOT NULL' : 'SET NOT NULL';
    for (const schemaName of db.schemaNames) {
      await db.knex.raw(
        `ALTER TABLE "${schemaName}"."${tableName}" ` +
          `ALTER COLUMN "${fieldName}" ${action}`,
      );
    }
  }

  /** Sets `value` on every NULL row of a column, on both schemas. */
  async backfillNulls(
    db: ProjectDb,
    tableName: string,
    fieldName: string,
    value: string | number,
  ): Promise<void> {
    for (const schemaName of db.schemaNames) {
      await db
        .knex(`${schemaName}.${tableName}`)
        .whereNull(fieldName)
        .update({ [fieldName]: value });
    }
  }

  // --- SQL-only (no execution) — used for audit log in SchemaMigrationsService ---

  toSqlCreateTable(schemaName: string, tableName: string): string {
    return ObjectsDdlService.SQL_BUILDER.schema
      .withSchema(schemaName)
      .createTable(tableName, (t) => {
        t.uuid('id').primary();
        t.timestamps(true, true);
      })
      .toString();
  }

  toSqlDropTable(schemaName: string, tableName: string): string {
    return ObjectsDdlService.SQL_BUILDER.schema
      .withSchema(schemaName)
      .dropTableIfExists(tableName)
      .toString();
  }

  toSqlAddColumns(
    schemaName: string,
    tableName: string,
    fields: FieldDdlSpec[],
  ): string {
    const parts: string[] = [
      ObjectsDdlService.SQL_BUILDER.schema
        .withSchema(schemaName)
        .alterTable(tableName, (t) =>
          this.applyColumns(t, tableName, fields, schemaName),
        )
        .toString(),
      ...fields
        .map((f) => this.enumConstraintSql(schemaName, tableName, f))
        .filter((sql): sql is string => sql !== null),
    ];
    return parts.join(';\n');
  }

  toSqlDropColumns(
    schemaName: string,
    tableName: string,
    fieldNames: string[],
  ): string {
    return ObjectsDdlService.SQL_BUILDER.schema
      .withSchema(schemaName)
      .alterTable(tableName, (t) => {
        for (const name of fieldNames) {
          t.dropColumn(name);
        }
      })
      .toString();
  }

  toSqlAlterNullability(
    schemaName: string,
    tableName: string,
    fieldName: string,
    isNullable: boolean,
  ): string {
    const action = isNullable ? 'DROP NOT NULL' : 'SET NOT NULL';
    return (
      `ALTER TABLE "${schemaName}"."${tableName}" ` +
      `ALTER COLUMN "${fieldName}" ${action}`
    );
  }

  toSqlAlterUniqueConstraint(
    schemaName: string,
    tableName: string,
    fieldName: string,
    add: boolean,
  ): string {
    const cname = uniqueConstraintName(tableName, fieldName);
    return ObjectsDdlService.SQL_BUILDER.schema
      .withSchema(schemaName)
      .alterTable(tableName, (t) => {
        if (add) t.unique([fieldName], { indexName: cname });
        else t.dropUnique([fieldName], cname);
      })
      .toString();
  }

  toSqlAlterEnumConstraint(
    schemaName: string,
    tableName: string,
    fieldName: string,
    values: string[],
  ): string {
    const cname = enumConstraintName(tableName, fieldName);
    return (
      `ALTER TABLE "${schemaName}"."${tableName}" DROP CONSTRAINT IF EXISTS "${cname}";\n` +
      `ALTER TABLE "${schemaName}"."${tableName}" ADD CONSTRAINT "${cname}" CHECK ("${fieldName}" IN (${escapeEnumValues(values)}))`
    );
  }

  /**
   * Drops and re-adds the FK constraint with a new ON DELETE behavior across
   * both schemas. `relatesTo` is the target table (plural name).
   */
  async alterFkOnDelete(
    db: ProjectDb,
    tableName: string,
    fieldName: string,
    relatesTo: string,
    behavior: OnDeleteBehavior,
  ): Promise<void> {
    const cname = fkConstraintName(tableName, fieldName);
    for (const schemaName of db.schemaNames) {
      await db.knex.schema.withSchema(schemaName).alterTable(tableName, (t) => {
        t.dropForeign(fieldName, cname);
        t.foreign(fieldName, cname)
          .references('id')
          .inTable(`${schemaName}.${relatesTo}`)
          .onDelete(onDeleteClause(behavior));
      });
    }
  }

  toSqlAlterFkOnDelete(
    schemaName: string,
    tableName: string,
    fieldName: string,
    relatesTo: string,
    behavior: OnDeleteBehavior,
  ): string {
    const cname = fkConstraintName(tableName, fieldName);
    return ObjectsDdlService.SQL_BUILDER.schema
      .withSchema(schemaName)
      .alterTable(tableName, (t) => {
        t.dropForeign(fieldName, cname);
        t.foreign(fieldName, cname)
          .references('id')
          .inTable(`${schemaName}.${relatesTo}`)
          .onDelete(onDeleteClause(behavior));
      })
      .toString();
  }
}
