/**
 * Bridges the engine's `where` shape (`{ field: { op: value } }`) and the
 * flat row list the editor renders. Multiple operators on the same field
 * become multiple rows; serializing back collapses them into one nested
 * field key. Round-trip (parse → serialize → parse) is idempotent.
 */

export interface WhereRow {
  /** Stable client-side id so React keys survive reorder. */
  id: string;
  field: string;
  operator: string;
  value: unknown;
}

let nextId = 0;
const rowId = () => `wr_${nextId++}`;

/** Engine shape → flat row list. */
export function parseWhereForUI(where: unknown): WhereRow[] {
  if (!where || typeof where !== "object" || Array.isArray(where)) return [];
  const rows: WhereRow[] = [];
  for (const [field, opObject] of Object.entries(
    where as Record<string, unknown>,
  )) {
    if (!opObject || typeof opObject !== "object" || Array.isArray(opObject)) {
      continue;
    }
    for (const [operator, value] of Object.entries(
      opObject as Record<string, unknown>,
    )) {
      rows.push({ id: rowId(), field, operator, value });
    }
  }
  return rows;
}

/** Flat row list → engine shape. Empty rows (no field) are dropped. */
export function serializeWhereFromUI(
  rows: WhereRow[],
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const row of rows) {
    if (!row.field || !row.operator) continue;
    out[row.field] ??= {};
    out[row.field][row.operator] = row.value;
  }
  return out;
}
