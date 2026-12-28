import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { Role } from '@calamo/db';
import { z } from 'zod';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';
import { ApiKeysService } from './api-keys.service';

const CreateApiKeySchema = z.object({
  label: z.string().min(1).max(100),
});

@Controller()
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  @Post('projects/:projectId/api-keys')
  @ResourceAuth('project', Role.OWNER)
  create(
    @ResourceContext() ctx: ProjectResourceContext,
    @Body(new ZodValidationPipe(CreateApiKeySchema))
    body: z.infer<typeof CreateApiKeySchema>,
  ) {
    return this.apiKeysService.create(ctx, body.label);
  }

  @Get('projects/:projectId/api-keys')
  @ResourceAuth('project', Role.MEMBER)
  list(@ResourceContext() ctx: ProjectResourceContext) {
    return this.apiKeysService.list(ctx);
  }

  @Delete('projects/:projectId/api-keys/:keyId')
  @ResourceAuth('project', Role.OWNER)
  revoke(
    @ResourceContext() ctx: ProjectResourceContext,
    @Param('keyId') keyId: string,
  ) {
    return this.apiKeysService.revoke(ctx, keyId);
  }
}
