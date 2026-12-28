import { z } from 'zod';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Role } from '@calamo/db';
import { CreateScopeGroupSchema, UpdateScopeGroupSchema } from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';
import { ScopeGroupsService } from './scope-groups.service';

@Controller()
export class ScopeGroupsController {
  constructor(private readonly scopeGroupsService: ScopeGroupsService) {}

  @Get('projects/:projectId/scope-groups')
  @ResourceAuth('project', Role.MEMBER)
  list(@ResourceContext() ctx: ProjectResourceContext) {
    return this.scopeGroupsService.list(ctx);
  }

  @Post('projects/:projectId/scope-groups')
  @ResourceAuth('project', Role.OWNER)
  create(
    @ResourceContext() ctx: ProjectResourceContext,
    @Body(new ZodValidationPipe(CreateScopeGroupSchema))
    body: z.infer<typeof CreateScopeGroupSchema>,
  ) {
    return this.scopeGroupsService.create(ctx, body);
  }

  @Patch('projects/:projectId/scope-groups/:id')
  @ResourceAuth('project', Role.OWNER)
  update(
    @ResourceContext() ctx: ProjectResourceContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateScopeGroupSchema))
    body: z.infer<typeof UpdateScopeGroupSchema>,
  ) {
    return this.scopeGroupsService.update(ctx, id, body);
  }

  @Delete('projects/:projectId/scope-groups/:id')
  @ResourceAuth('project', Role.OWNER)
  delete(
    @ResourceContext() ctx: ProjectResourceContext,
    @Param('id') id: string,
    @Query('confirmToken') confirmToken?: string,
  ) {
    return this.scopeGroupsService.delete(ctx, id, confirmToken);
  }
}
