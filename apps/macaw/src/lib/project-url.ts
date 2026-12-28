/**
 * Builds the base URL for a project's public API using subdomain-based routing:
 * `https://{slug}.{NEXT_PUBLIC_API_BASE_DOMAIN}`.
 *
 * `NEXT_PUBLIC_API_BASE_DOMAIN` is validated at startup by the env schema
 * (see check-env), so it is guaranteed present here.
 */
function buildProjectBase(slug: string): string {
  const baseDomain = process.env.NEXT_PUBLIC_API_BASE_DOMAIN;
  const protocol = baseDomain.startsWith("localhost") ? "http" : "https";
  return `${protocol}://${slug}.${baseDomain}`;
}

/** Returns the full URL to the project's dynamic API root (no trailing slash). */
export function projectApiUrl(slug: string, path = ""): string {
  return `${buildProjectBase(slug)}/api${path}`;
}

/** Returns the URL to the project's MCP endpoint. */
export function projectMcpUrl(slug: string): string {
  return `${buildProjectBase(slug)}/mcp`;
}

/** Returns the OAuth well-known discovery URL for the project. */
export function projectWellKnownUrl(slug: string): string {
  return `${buildProjectBase(slug)}/.well-known/oauth-authorization-server`;
}
