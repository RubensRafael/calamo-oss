import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Role } from '@calamo/db';
import type {
  RecordUsageDto,
  TeamUsageDto,
  UsageSummaryDto,
  UsageTimelineDto,
} from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type {
  ProjectResourceContext,
  TeamResourceContext,
} from 'src/modules/auth/resource-resolvers';
import { UsageService } from './usage.service';

const DAY_MS = 24 * 60 * 60 * 1000;

const TimelineQuerySchema = z.object({
  granularity: z.enum(['minute', 'hour', 'day']).default('hour'),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

@Controller()
export class UsageController {
  constructor(private readonly usageService: UsageService) {}

  @Get('teams/:teamId/usage')
  @ResourceAuth('team', Role.MEMBER)
  getTeamSummary(
    @ResourceContext() ctx: TeamResourceContext,
  ): Promise<TeamUsageDto> {
    return this.usageService.getTeamSummary(ctx.teamId);
  }

  @Get('projects/:projectId/usage/timeline')
  @ResourceAuth('project', Role.MEMBER)
  getTimeline(
    @ResourceContext() ctx: ProjectResourceContext,
    @Query(new ZodValidationPipe(TimelineQuerySchema))
    query: z.infer<typeof TimelineQuerySchema>,
  ): Promise<UsageTimelineDto> {
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - DAY_MS);
    return this.usageService.getProjectTimeline(ctx.projectId, {
      granularity: query.granularity,
      from,
      to,
    });
  }

  @Get('projects/:projectId/usage')
  @ResourceAuth('project', Role.MEMBER)
  getSummary(
    @ResourceContext() ctx: ProjectResourceContext,
  ): Promise<UsageSummaryDto> {
    return this.usageService.getProjectSummary(ctx.projectId);
  }

  @Get('projects/:projectId/usage/records')
  @ResourceAuth('project', Role.MEMBER)
  getRecords(
    @ResourceContext() ctx: ProjectResourceContext,
  ): Promise<RecordUsageDto> {
    return this.usageService.getProjectRecordCount({
      id: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
    });
  }
}
