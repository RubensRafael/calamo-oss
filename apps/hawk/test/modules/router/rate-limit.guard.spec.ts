// Stub the env so importing the guard (which pulls in PrismaService → appEnv)
// doesn't fail Zod validation in this Nest-free unit spec.
jest.mock('src/config/env', () => ({ appEnv: {} }));

import type { ExecutionContext } from '@nestjs/common';
import { PLAN_LIMITS } from '@calamo/shared';
import { RateLimitGuard } from '../../../src/modules/router/rate-limit.guard';
import type { RedisClientService } from '../../../src/modules/redis/redis.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

function ctxFor(projectId: string | undefined): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ projectId }) }),
  } as unknown as ExecutionContext;
}

function prismaWith(plan: 'BASE' | 'PRO' | null): PrismaService {
  return {
    project: {
      findUnique: () => Promise.resolve(plan ? { team: { plan } } : null),
    },
  } as unknown as PrismaService;
}

/** Map-backed Redis mock — `incr` simulates the window counter. */
function mockRedis(): RedisClientService {
  const counts = new Map<string, number>();
  return {
    incr: (key: string) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return Promise.resolve(next);
    },
    expire: () => Promise.resolve(1),
    get: () => Promise.resolve(null), // always miss → DB lookup
    set: () => Promise.resolve('OK'),
    getObject: () => Promise.resolve(null),
    setObject: () => Promise.resolve('OK'),
  } as unknown as RedisClientService;
}

/** A Redis whose commands reject — exercises the fail-open path. */
function brokenRedis(): RedisClientService {
  return {
    incr: () => Promise.reject(new Error('down')),
    expire: () => Promise.reject(new Error('down')),
    get: () => Promise.reject(new Error('down')),
    set: () => Promise.reject(new Error('down')),
    getObject: () => Promise.reject(new Error('down')),
    setObject: () => Promise.reject(new Error('down')),
  } as unknown as RedisClientService;
}

describe('RateLimitGuard', () => {
  it('allows up to the tier limit, then blocks with RATE_LIMITED', async () => {
    const guard = new RateLimitGuard(mockRedis(), prismaWith('BASE'));
    const ctx = ctxFor('p1');
    const limit = PLAN_LIMITS.BASE.maxRequestsPerMinute;

    for (let i = 0; i < limit; i++) {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    }
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
  });

  it('gives PRO a higher ceiling than BASE', async () => {
    const guard = new RateLimitGuard(mockRedis(), prismaWith('PRO'));
    const ctx = ctxFor('p1');
    const overBase = PLAN_LIMITS.BASE.maxRequestsPerMinute + 1;

    for (let i = 0; i < overBase; i++) {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    }
  });

  it('counts each project independently', async () => {
    const guard = new RateLimitGuard(mockRedis(), prismaWith('BASE'));
    const limit = PLAN_LIMITS.BASE.maxRequestsPerMinute;

    for (let i = 0; i < limit; i++) {
      await guard.canActivate(ctxFor('p1'));
    }
    await expect(guard.canActivate(ctxFor('p1'))).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    await expect(guard.canActivate(ctxFor('p2'))).resolves.toBe(true);
  });

  it('fails open when Redis is unreachable', async () => {
    const guard = new RateLimitGuard(brokenRedis(), prismaWith('BASE'));
    const ctx = ctxFor('p1');
    // Far past the limit — still allowed because the count can't be read.
    for (let i = 0; i < PLAN_LIMITS.BASE.maxRequestsPerMinute + 5; i++) {
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    }
  });

  it('allows when no project is resolved', async () => {
    const guard = new RateLimitGuard(mockRedis(), prismaWith(null));
    await expect(guard.canActivate(ctxFor(undefined))).resolves.toBe(true);
  });
});
