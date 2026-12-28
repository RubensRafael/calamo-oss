import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { TeamAccessBlock } from '@calamo/shared';
import { ReqWithAuthUser } from 'src/common/types/request';
import { TeamAccessService } from './team-access.service';

const BLOCK_MESSAGE: Record<TeamAccessBlock, string> = {
  TRIAL_EXPIRED: 'Your trial has ended. Subscribe to continue.',
  PAYMENT_OVERDUE: 'Your payment is overdue. Update your card to continue.',
  BILLING_UNSET: 'Complete checkout to activate your plan.',
  SUBSCRIPTION_INACTIVE: 'Your subscription is inactive.',
};

/**
 * Blocks data-plane writes (resource creation) when the team has no active
 * access. Runs after the global AuthGuard, which has already set
 * `resourceContext.teamId` for `@ResourceAuth` routes.
 */
@Injectable()
export class SubscriptionGuard implements CanActivate {
  constructor(private readonly teamAccess: TeamAccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<ReqWithAuthUser>();
    const teamId = req.resourceContext?.teamId;
    if (!teamId) return true;

    const result = await this.teamAccess.evaluate(teamId);
    if (!result.hasAccess) {
      throw new ForbiddenException({
        code: result.reason,
        message: BLOCK_MESSAGE[result.reason],
      });
    }
    return true;
  }
}
