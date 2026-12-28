import { z } from 'zod';

export const PAGINATION_LIMIT_DEFAULT = 50;
export const PAGINATION_LIMIT_MAX = 500;

/** Bounded limit with required default — used by top-level list reads. */
export const requiredLimitSchema = z
  .number()
  .int()
  .min(1)
  .max(PAGINATION_LIMIT_MAX)
  .default(PAGINATION_LIMIT_DEFAULT);

/** Bounded limit, optional — used by sub-args like include's per-entry cap. */
export const optionalLimitSchema = z
  .number()
  .int()
  .min(1)
  .max(PAGINATION_LIMIT_MAX)
  .optional();

/** Offset with default 0 — meaningful only for top-level list pagination. */
export const offsetSchema = z.number().int().min(0).default(0);
