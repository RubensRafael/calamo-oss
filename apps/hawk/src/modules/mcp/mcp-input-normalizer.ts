export const CLEAR_FLAG_PREFIX = 'clear_';

/**
 * Converts all null values in an inputs map to undefined.
 * Applied at the MCP boundary before dispatch so the engine never receives
 * a null where it expects absence. Nullable fields use explicit clear_* flags.
 */
export function normalizeInputs(
  inputs: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(inputs)) {
    if (value !== null) result[key] = value;
  }
  return result;
}

/**
 * Processes clear_<field>=true flags on a partial: object input.
 * Fields with a true flag become explicit null (SET field = NULL).
 * Other null values are dropped (nullsToUndefined).
 * All clear_* keys are stripped before the object reaches the runner.
 */
export function applyClearFlags(
  obj: Record<string, unknown>,
  nullableFields: Set<string>,
): Record<string, unknown> {
  const explicitNulls = new Set<string>();
  for (const field of nullableFields) {
    if (obj[`${CLEAR_FLAG_PREFIX}${field}`] === true) {
      explicitNulls.add(field);
    }
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (key.startsWith(CLEAR_FLAG_PREFIX)) continue;
    if (value === null && !explicitNulls.has(key)) continue;
    result[key] = value;
  }
  return result;
}
