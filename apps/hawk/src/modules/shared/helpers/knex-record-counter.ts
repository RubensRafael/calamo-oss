import type { Knex } from 'knex';

/**
 * Per-schema single-row counter of live records, maintained transactionally on
 * `DB_INSERT` / `DB_DELETE`. Lives inside the project DB (not metadata) so the
 * adjustment is atomic with the row write. Read only from the prod schema.
 */
export const RECORD_COUNTER_TABLE = '_usage';
export const ROW_COUNT_COLUMN = 'row_count';

/** Creates the record counter table (seeded at 0) in a schema. Idempotent. */
export async function createRecordCounter(
  knexInstance: Knex,
  schemaName: string,
): Promise<void> {
  const exists = await knexInstance.schema
    .withSchema(schemaName)
    .hasTable(RECORD_COUNTER_TABLE);
  if (exists) return;
  await knexInstance.schema
    .withSchema(schemaName)
    .createTable(RECORD_COUNTER_TABLE, (table) => {
      table.bigInteger(ROW_COUNT_COLUMN).notNullable().defaultTo(0);
    });
  await knexInstance(`${schemaName}.${RECORD_COUNTER_TABLE}`).insert({
    [ROW_COUNT_COLUMN]: 0,
  });
}

/** Adjusts the counter within an existing transaction, atomic with the write. */
export async function adjustRecordCount(
  trx: Knex.Transaction,
  schemaName: string,
  delta: 1 | -1,
): Promise<void> {
  const counter = trx(`${schemaName}.${RECORD_COUNTER_TABLE}`);
  if (delta > 0) await counter.increment(ROW_COUNT_COLUMN, 1);
  else await counter.decrement(ROW_COUNT_COLUMN, 1);
}

/** Reads the live record count from a schema's counter table (0 if absent). */
export async function readRecordCount(
  knexInstance: Knex,
  schemaName: string,
): Promise<number> {
  const row = await knexInstance(`${schemaName}.${RECORD_COUNTER_TABLE}`)
    .select(ROW_COUNT_COLUMN)
    .first<Record<typeof ROW_COUNT_COLUMN, string | number> | undefined>();
  return row ? Number(row[ROW_COUNT_COLUMN]) : 0;
}
