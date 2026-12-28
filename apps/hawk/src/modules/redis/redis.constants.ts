import type { PlanTier } from '@calamo/db';

export const REDIS_CLIENT = 'REDIS_CLIENT';

type RateLimitKey = `ratelimit:req:${string}`;
type PlanCacheKey = `plan:project:${string}`;

export type RedisKey = RateLimitKey | PlanCacheKey;

/** Maps each key pattern to its value type — drives get/set/getObject/setObject generics. */
export type RedisValueMap = {
  [K in RedisKey]: K extends RateLimitKey
    ? number
    : K extends PlanCacheKey
      ? PlanTier
      : never;
};
