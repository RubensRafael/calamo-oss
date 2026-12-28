import type { CookieOptions, Request } from 'express';
import { appEnv } from 'src/config/env';

export const SESSION_COOKIE = 'calamo_session';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const isSecureEnv =
  appEnv.NODE_ENV === 'production' || appEnv.NODE_ENV === 'staging';

/** Host-only (no Domain), so the cookie is sent to Hawk and never to project subdomains. */
export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isSecureEnv,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_MS,
  };
}

export function clearSessionCookieOptions(): CookieOptions {
  const { maxAge: _maxAge, ...options } = sessionCookieOptions();
  return options;
}

export function readSessionCookie(request: Request): string | undefined {
  for (const part of request.headers.cookie?.split(';') ?? []) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === SESSION_COOKIE) {
      return part.slice(separator + 1).trim();
    }
  }
  return undefined;
}
