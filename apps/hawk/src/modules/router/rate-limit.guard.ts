import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { PlanTier } from '@calamo/db';
import { planLimits } from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { RedisClientService } from 'src/modules/redis/redis.service';
import { CommandError } from 'src/modules/engine/command-error';
import type { ReqWithDynamicAuth } from './dynamic-api-auth.guard';

const WINDOW_SECONDS = 60;
const PLAN_CACHE_TTL_SECONDS = 600;

/**
 * Per-project, tier-aware burst guard over all dynamic-API traffic. Fixed window
 * per minute, backed by Redis (`INCR` + `EXPIRE`) so the count is shared across
 * instances. Runs after `DynamicApiAuthGuard`, so `req.projectId` is resolved.
 * Fails open if Redis is unreachable — rate limiting must never take the API down.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger('RateLimitGuard');

  constructor(
    private readonly redis: RedisClientService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<ReqWithDynamicAuth>();
    const { projectId } = req;
    if (!projectId) return true;

    const plan = await this.planFor(projectId);
    if (!plan) return true;
    const limit = planLimits(plan).maxRequestsPerMinute;

    let count: number;
    try {
      count = await this.redis.incr(`ratelimit:req:${projectId}`);
      // EXPIRE only on the first increment: INCR never resets the TTL, so we
      // set the window duration once when the key is created. Subsequent INCRs
      // within the same window leave the TTL untouched — the key expires
      // naturally at the end of the 60s window, and the next request starts fresh.
      if (count === 1) {
        await this.redis.expire(`ratelimit:req:${projectId}`, WINDOW_SECONDS);
      }
    } catch (error) {
      // Redis down → fail open. Don't take the API down over rate limiting.
      this.logger.warn(
        `Rate-limit check failed open: ${error instanceof Error ? error.message : String(error)}`,
      );
      return true;
    }

    if (count > limit) {
      throw new CommandError(
        'RATE_LIMITED',
        `Rate limit exceeded (${limit} requests/min).`,
        { details: { limit: 'requests_per_minute', max: limit } },
      );
    }
    return true;
  }

  private async planFor(projectId: string): Promise<PlanTier | null> {
    try {
      const cached = await this.redis.get(`plan:project:${projectId}`);
      if (cached) return cached;
    } catch {
      // Redis miss/down → fall back to the DB.
    }
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { team: { select: { plan: true } } },
    });
    if (!project) return null;
    const plan = project.team.plan;
    await this.redis
      .set(`plan:project:${projectId}`, plan, PLAN_CACHE_TTL_SECONDS)
      .catch(() => undefined);
    return plan;
  }
}
