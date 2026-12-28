import { z } from 'zod';
import type { FieldType } from '@calamo/db';
import { assertNever } from '@calamo/shared';

/**
 * Maps a FieldDefinition.type to its primitive zod validator. Pass `enumValues`
 * so an ENUM validates membership (`z.enum`) instead of a bare string — the
 * single place that turns a field's type + enum values into a schema.
 */
export function fieldTypeZod(
  type: FieldType,
  opts?: { enumValues?: string[] },
): z.ZodTypeAny {
  switch (type) {
    case 'TEXT':
    case 'PASSWORD':
      return z.string();
    case 'ENUM':
      return opts?.enumValues && opts.enumValues.length > 0
        ? z.enum(opts.enumValues as [string, ...string[]])
        : z.string();
    case 'NUMBER':
      return z.number();
    case 'UUID':
      return z.uuid();
    case 'DATETIME':
      return z.iso.datetime({ offset: true });
    default:
      assertNever(type);
  }
}
