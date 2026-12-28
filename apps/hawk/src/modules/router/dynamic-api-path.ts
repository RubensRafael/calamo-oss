/**
 * True for requests to a project's dynamic API (`/api` or `/api/...`), which
 * live at the root of the project's subdomain.
 */
export function isDynamicApiPath(path: string): boolean {
  return /^\/api(\/|$)/.test(path);
}
