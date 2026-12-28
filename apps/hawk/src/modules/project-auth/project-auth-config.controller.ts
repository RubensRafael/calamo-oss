import { z } from 'zod';
import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Role } from '@calamo/db';
import { UpsertProjectAuthConfigSchema } from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';
import { ProjectAuthConfigService } from './project-auth-config.service';

@Controller()
export class ProjectAuthConfigController {
  constructor(private readonly configService: ProjectAuthConfigService) {}

  @Get('projects/:projectId/auth-config')
  @ResourceAuth('project', Role.MEMBER)
  get(@ResourceContext() ctx: ProjectResourceContext) {
    return this.configService.get(ctx);
  }

  @Patch('projects/:projectId/auth-config')
  @ResourceAuth('project', Role.OWNER)
  upsert(
    @ResourceContext() ctx: ProjectResourceContext,
    @Body(new ZodValidationPipe(UpsertProjectAuthConfigSchema))
    body: z.infer<typeof UpsertProjectAuthConfigSchema>,
  ) {
    return this.configService.upsert(ctx, body);
  }
}
