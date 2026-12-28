import type { ErrorCode } from '@calamo/shared';

/**
 * Domain failure raised by command handlers (validation, not-found, business
 * rule violation). The `DynamicApiExceptionFilter` is the only thing that
 * should translate it for the wire — engine code re-throws it as-is.
 *
 * `publicDetails` / `publicFields` are the only payload that crosses the
 * boundary. Anything sensitive (stack, SQL, prisma codes) stays in logs.
 */
export class CommandError extends Error {
  code: ErrorCode;
  publicDetails?: Record<string, unknown>;
  publicFields?: Record<string, string[]>;

  constructor(
    code: ErrorCode,
    message: string,
    options?: {
      details?: Record<string, unknown>;
      fields?: Record<string, string[]>;
    },
  ) {
    super(message);
    this.name = 'CommandError';
    this.code = code;
    this.publicDetails = options?.details;
    this.publicFields = options?.fields;
  }
}
