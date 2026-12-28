import { ZodError } from 'zod';
import { CommandError } from './command-error';

interface PgLikeError {
  code: string;
  detail?: string;
}

function isPgLikeError(value: unknown): value is PgLikeError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string'
  );
}

function zodErrorToCommand(error: ZodError, message: string): CommandError {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const path = issue.path.join('.');
    const key = path || '_';
    (fields[key] ??= []).push(issue.message);
  }
  return new CommandError('VALIDATION_FAILED', message, { fields });
}

/**
 * Single chokepoint at the engine boundary: anything that isn't already a
 * `CommandError` gets translated. Prisma/knex-level errors map to their
 * coded equivalents; everything else escapes as `INTERNAL_ERROR` after the
 * filter logs it.
 */
export function translateEngineError(
  error: unknown,
  context: { stage: 'input' | 'args' | 'execute' | 'options'; ref?: string },
): never {
  if (error instanceof CommandError) throw error;
  if (error instanceof ZodError) {
    const message =
      context.stage === 'input'
        ? 'Request payload failed validation'
        : `Arguments for '${context.ref}' failed validation`;
    throw zodErrorToCommand(error, message);
  }
  if (isPgLikeError(error)) {
    if (error.code === '23505') {
      throw new CommandError('DUPLICATE_KEY', 'Unique constraint violation');
    }
    if (error.code === '23503') {
      throw new CommandError(
        'FK_VIOLATION',
        'Foreign key constraint violation',
      );
    }
    // `invalid_text_representation` — e.g. a non-UUID string reaching a UUID
    // column. Without this it escapes the dynamic API boundary as a raw 500.
    if (error.code === '22P02') {
      throw new CommandError(
        'VALIDATION_FAILED',
        'Invalid input syntax for one or more fields',
      );
    }
    if (error.code === '57014') {
      throw new CommandError(
        'RUN_LIMIT_EXCEEDED',
        'Query exceeded the statement timeout',
        { details: { kind: 'statement_timeout' } },
      );
    }
  }
  throw error;
}
