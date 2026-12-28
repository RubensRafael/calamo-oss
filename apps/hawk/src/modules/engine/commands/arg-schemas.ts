/**
 * Canonical zod schemas for each CommandArgType. Mirrors the role of
 * `primitiveInputZod` in the action-runner — single source of truth so
 * every handler uses the same base types instead of re-declaring
 * `z.string()` / `z.number()` etc individually.
 *
 * Handlers compose these into their own `z.object({...})` shapes and may
 * add `.optional()`, `.min()`, or other refinements as needed.
 */
import { z } from 'zod';

/** TEXT arg — accepts a plain string. */
export const zText = z.string();

/** NUMBER arg — accepts a JS number. */
export const zNumber = z.number();

/** BOOLEAN arg — accepts a strict boolean. */
export const zBoolean = z.boolean();

/** UUID arg — accepts a valid UUID v4 string. */
export const zUuid = z.string().uuid();

/**
 * ANY arg — accepts any value, including null/undefined.
 * Used by commands like IS_NULL / IS_NOT_NULL whose arg has no type constraint.
 */
export const zAny = z.unknown();

/**
 * LIST_OF_ANY arg — accepts an array of at least one element.
 * The element type is intentionally unconstrained here; each command's own
 * argsSchema narrows it further (e.g. z.array(zBoolean) for BOOL_AND/OR).
 */
export const zListOfAny = z.array(z.unknown());

/**
 * Builds a string schema that accepts only the provided values.
 * Used by ENUM args and options so every handler avoids manual
 * membership checks or `as unknown` casts.
 */
export function zodEnumFromValues(values: readonly string[]): z.ZodTypeAny {
  return z.string().refine((v) => values.includes(v), {
    message: `Must be one of: ${values.join(', ')}`,
  });
}
