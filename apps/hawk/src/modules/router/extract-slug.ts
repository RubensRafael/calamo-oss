import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { appEnv, getHawkPublicUrl } from 'src/config/env';

/**
 * Extracts the project slug from a subdomain hostname.
 *
 * For `{slug}.calamo.dev` returns `slug`.
 * For `{slug}.localhost` or `{slug}.localhost:PORT` returns `slug`.
 * Returns `null` for bare `localhost`, bare IPs, or any hostname with only one
 * label and no dot (i.e. no subdomain prefix).
 *
 * Note: assumes a two-part base domain (e.g. `calamo.dev`). Hostnames with
 * multi-part TLDs such as `.co.uk` are not supported — those would require
 * a PSL lookup. This is acceptable for the calamo.dev deployment target.
 */
function extractSlugFromHostname(hostname: string): string | null {
  if (
    !hostname ||
    // IPv4 or IPv6 literal
    /^\d+\.\d+\.\d+\.\d+$/.test(hostname) ||
    hostname.startsWith('[')
  ) {
    return null;
  }
  // Strip port if present (e.g. "slug.localhost:3001" → "slug.localhost")
  const host = hostname.split(':')[0];
  const parts = host.split('.');
  // Need at least two labels: slug + something (e.g. "foo.localhost" or "foo.calamo.dev")
  if (parts.length < 2) return null;
  const slug = parts[0];
  // Guard against leading dots producing an empty first part
  return slug || null;
}

/**
 * Resolves the project slug from an incoming request.
 *
 * Production/staging trust ONLY the PROJECT_SLUG_HEADER, which nginx injects
 * from the matched wildcard `server_name` and overwrites so clients can't set
 * it. The raw Host is never trusted there.
 *
 * Local dev has no nginx, so as a fallback it parses the `*.localhost`
 * subdomain — enabled only when NODE_ENV is `development`.
 *
 * Returns `null` when no slug can be determined.
 */
export function resolveSlugFromRequest(
  hostname: string,
  headers: Record<string, string | string[] | undefined>,
): string | null {
  const header = headers[PROJECT_SLUG_HEADER];
  const headerSlug = Array.isArray(header) ? header[0] : header;
  if (headerSlug) return headerSlug;

  if (appEnv.NODE_ENV === 'development') {
    return extractSlugFromHostname(hostname);
  }
  return null;
}

/**
 * Builds the canonical base URL for a project from HAWK_PUBLIC_URL.
 *
 * Always uses subdomain-based routing: prepends the project slug as a
 * subdomain, stripping any existing leading subdomain from the hawk URL.
 *
 * Examples:
 *   `HAWK_PUBLIC_URL=https://api.calamo.dev`, slug=`myteam-myproject`
 *   → `https://myteam-myproject.calamo.dev`
 *
 *   `HAWK_PUBLIC_URL=http://localhost:3001`, slug=`myteam-myproject`
 *   → `http://myteam-myproject.localhost:3001`
 *
 * Note: same two-part TLD assumption as `extractSlugFromHostname` — adequate
 * for the calamo.dev deployment target.
 */
export function buildProjectBaseUrl(slug: string): string {
  const base = new URL(getHawkPublicUrl());
  const parts = base.hostname.split('.');
  if (parts.length >= 3) {
    // Has a leading subdomain (e.g. "api.calamo.dev"): strip it and replace with slug
    const domain = parts.slice(1).join('.');
    return `${base.protocol}//${slug}.${domain}`;
  }
  // Single or two-label hostname (e.g. "localhost" or "calamo.dev"):
  // prepend slug as a subdomain directly, preserving any port
  return `${base.protocol}//${slug}.${base.host}`;
}
