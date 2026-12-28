/**
 * Public error shape for the dynamic API (`/t/:teamId/api/*`). Internal hawk
 * routes keep their own shape — these two universes intentionally do not mix.
 */
export const ERROR_CODES = [
  "VALIDATION_FAILED",
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "ROW_NOT_FOUND",
  "ROUTE_NOT_FOUND",
  "DUPLICATE_KEY",
  "FK_VIOLATION",
  "RUN_LIMIT_EXCEEDED",
  "PLAN_LIMIT_EXCEEDED",
  "SUBSCRIPTION_INACTIVE",
  "PROJECT_MIGRATING",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    /** Per-field messages (validation-style errors). */
    fields?: Record<string, string[]>;
    /** Safe context (object name, id, etc.). Stack/SQL never go here. */
    details?: Record<string, unknown>;
  };
}

export const ERROR_CODE_TO_HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  ROW_NOT_FOUND: 404,
  ROUTE_NOT_FOUND: 404,
  DUPLICATE_KEY: 409,
  FK_VIOLATION: 409,
  RUN_LIMIT_EXCEEDED: 400,
  PLAN_LIMIT_EXCEEDED: 403,
  SUBSCRIPTION_INACTIVE: 403,
  PROJECT_MIGRATING: 503,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};
