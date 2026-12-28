import type { ErrorCode } from '@calamo/shared';

/**
 * Raised when the dynamic router can't fulfil a request before the engine
 * runs (no matching route, etc.). Sibling of `CommandError`; both are the
 * only exception types allowed to surface from `/t/:teamId/api/*`.
 */
export class RouterError extends Error {
  code: ErrorCode;

  constructor(message: string, code: ErrorCode = 'ROUTE_NOT_FOUND') {
    super(message);
    this.name = 'RouterError';
    this.code = code;
  }
}
