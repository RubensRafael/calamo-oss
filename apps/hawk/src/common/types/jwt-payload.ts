import type { RUN_TOKEN_PURPOSE } from 'src/modules/auth/run-token';

/** Claims of a dashboard session JWT. It has no `purpose`. */
export type SessionJwtPayload = {
  id: string;
  isSuperUser: boolean;
  purpose?: undefined;
};

/** Claims of the short-lived token the run panel uses against one project's dynamic API. */
export type RunJwtPayload = {
  id: string;
  purpose: typeof RUN_TOKEN_PURPOSE;
  projectId: string;
};

export type JwtPayload = SessionJwtPayload | RunJwtPayload;
