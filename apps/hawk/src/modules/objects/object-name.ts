import { SNAKE_CASE_PATTERN } from '@calamo/shared';
import { FieldsErr } from 'src/errors/err';

const RESERVED_NAMES = new Set<string>([
  // Internal / implicit columns
  'id',
  'created_at',
  'updated_at',
  // Common Postgres reserved words worth blocking
  'all',
  'and',
  'as',
  'asc',
  'between',
  'by',
  'case',
  'check',
  'column',
  'constraint',
  'create',
  'default',
  'delete',
  'desc',
  'distinct',
  'drop',
  'else',
  'end',
  'false',
  'foreign',
  'from',
  'full',
  'group',
  'having',
  'in',
  'index',
  'inner',
  'insert',
  'into',
  'is',
  'join',
  'left',
  'limit',
  'not',
  'null',
  'on',
  'or',
  'order',
  'outer',
  'primary',
  'references',
  'right',
  'select',
  'set',
  'table',
  'then',
  'true',
  'union',
  'unique',
  'update',
  'user',
  'values',
  'when',
  'where',
]);

/**
 * Normalizes a user-provided identifier to a canonical SQL-safe form and
 * validates it. Always lowercases input; only accepts unaccented letters,
 * digits and underscores, and must start with a letter. Rejects reserved
 * words. Returns the normalized value; throws `FieldsErr` on failure.
 */
export function sanitizeRealName(raw: string, field = 'name'): string {
  const normalized = raw.toLowerCase();
  if (!SNAKE_CASE_PATTERN.test(normalized)) {
    throw FieldsErr({
      [field]:
        'Must be snake_case: start with a lowercase letter, then only lowercase letters, digits and underscores (e.g. email_address)',
    });
  }
  if (RESERVED_NAMES.has(normalized)) {
    throw FieldsErr({ [field]: `"${normalized}" is a reserved name` });
  }
  return normalized;
}
