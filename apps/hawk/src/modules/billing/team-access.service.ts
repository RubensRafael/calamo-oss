import { Injectable } from '@nestjs/common';
import { SubscriptionStatus } from '@calamo/db';
import { checkTeamAccess, type TeamAccessResult } from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';

@Injectable()
export class TeamAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Evaluates data-plane access for a team and lazily persists the
   * TRIALING → TRIAL_EXPIRED transition (a single write, only the moment the
   * trial lapses). Returns the result; callers throw the error their surface
   * expects (CommandError for the dynamic API, ForbiddenException for the UI).
   */
  async evaluate(teamId: string): Promise<TeamAccessResult> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { subscriptionStatus: true, trialStartedAt: true },
    });
    if (!team) {
      return { hasAccess: false, reason: 'SUBSCRIPTION_INACTIVE' };
    }

    const result = checkTeamAccess(team);

    if (
      !result.hasAccess &&
      result.reason === 'TRIAL_EXPIRED' &&
      team.subscriptionStatus === SubscriptionStatus.TRIALING
    ) {
      await this.prisma.team.update({
        where: { id: teamId },
        data: { subscriptionStatus: SubscriptionStatus.TRIAL_EXPIRED },
      });
    }

    return result;
  }
}
