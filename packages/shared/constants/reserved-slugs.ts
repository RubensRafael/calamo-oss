/**
 * Subdomains reserved for platform use under *.calamo.dev.
 * These slugs cannot be used as team or project slugs because nginx
 * serves them via explicit server_name blocks before the wildcard catch-all.
 *
 * Criteria for adding an entry:
 *  - Any subdomain with its own server block in the reverse proxy.
 *  - Any subdomain planned for platform features (e.g. dashboard, status page).
 *  - Common squatting targets (www, mail, ftp, cdn) to avoid confusion.
 */
export const RESERVED_SLUGS: readonly string[] = [
  'api',
  'app',
  'www',
  'stg',
  'stg-api',
  'admin',
  'dashboard',
  'mail',
  'smtp',
  'ftp',
  'dev',
  'staging',
  'cdn',
  'static',
  'assets',
  'docs',
  'status',
  'support',
  'help',
  'blog',
  'oauth',
  'auth',
  'login',
  'register',
  'billing',
  'shop',
  'store',
  'pay',
  'checkout',
  'portal',
];

/**
 * Brand words that may not appear anywhere in a slug (substring match), to
 * avoid impersonating the platform under *.calamo.dev.
 */
const RESERVED_SUBSTRINGS: readonly string[] = ['calamo'];

export function isReservedSlug(slug: string): boolean {
  if (RESERVED_SLUGS.includes(slug)) return true;
  return RESERVED_SUBSTRINGS.some((word) => slug.includes(word));
}
