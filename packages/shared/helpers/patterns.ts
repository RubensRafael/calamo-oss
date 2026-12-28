// Central place for regex patterns used across DTOs, services, and helpers.
// Prevents quiet drift when the same shape is expressed twice.

// snake_case identifier. Starts with a lowercase letter, then lowercase,
// digits, or underscores. Used for: field names, input names, step outputs,
// object names, action names.
export const SNAKE_CASE_PATTERN = /^[a-z][a-z0-9_]*$/;

// Either `object:<snake>` or `partial:<snake>`. The prefix distinguishes
// strict vs. patch semantics on object-shaped action inputs.
export const OBJECT_SHAPED_INPUT_PATTERN =
  /^(object|partial):[a-z][a-z0-9_]*$/;

// HTTP path for dynamic routes. Must be `/<segment>` repeated at least once;
// each segment is either a snake_case literal or `:<snake_case>` param.
// Accepts: `/customers`, `/customers/:id`, `/api/v1/:widget_id/items/:item_id`.
// Rejects: empty, `/`, `/Customers` (capital), `//foo` (double slash).
export const HTTP_PATH_PATTERN =
  /^(?:\/(?:[a-z][a-z0-9_]*|:[a-z][a-z0-9_]*))+$/;

// Matches `:<param_name>` occurrences inside a path. Global flag so callers
// can iterate over all params in a path via `matchAll`.
export const PATH_PARAM_PATTERN = /:([a-z_][a-z0-9_]*)/g;
