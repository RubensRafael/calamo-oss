/** Segment appended to `/:slug/api/` that returns the OpenAPI 3.1 spec JSON. */
export const DYNAMIC_API_OPENAPI_SEGMENT = 'openapi.json';

/** Segment appended to `/:slug/api/` that serves the Swagger UI docs page. */
export const DYNAMIC_API_DOCS_SEGMENT = '__docs';

/** Segment for end-user token management (create, list, revoke). */
export const DYNAMIC_API_TOKENS_SEGMENT = '_tokens';

/** Segments reserved by the platform — users cannot create route actions at these paths. */
export const DYNAMIC_API_RESERVED_SEGMENTS = [
  DYNAMIC_API_OPENAPI_SEGMENT,
  DYNAMIC_API_DOCS_SEGMENT,
  DYNAMIC_API_TOKENS_SEGMENT,
] as const;

/**
 * Reserved segments that require admin-level auth (API key or dashboard JWT).
 * End-user tokens are rejected with 403 on these paths.
 */
export const DYNAMIC_API_ADMIN_SEGMENTS = [
  DYNAMIC_API_TOKENS_SEGMENT,
] as const;
