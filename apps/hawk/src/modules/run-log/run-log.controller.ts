import { Controller, Get, Query } from '@nestjs/common';
import { Role } from '@calamo/db';
import { RunLogQuerySchema, type RunLogListResponseDto } from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';
import { RunLogService } from './run-log.service';

@Controller()
export class RunLogController {
  constructor(private readonly runLogService: RunLogService) {}

  @Get('projects/:projectId/run-logs')
  @ResourceAuth('project', Role.MEMBER)
  list(
    @ResourceContext() ctx: ProjectResourceContext,
    @Query(new ZodValidationPipe(RunLogQuerySchema))
    query: ReturnType<typeof RunLogQuerySchema.parse>,
  ): Promise<RunLogListResponseDto> {
    return this.runLogService.listForProject(ctx.projectId, query);
  }
}
