import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Role } from '@calamo/db';
import {
  ConfirmableResponseDto,
  DDL_CONFIRM_HEADER,
  SchemaMigrationResponseDto,
} from '@calamo/shared';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';
import { SchemaMigrationsService } from './schema-migrations.service';

@Controller()
export class SchemaMigrationsController {
  constructor(private readonly migrations: SchemaMigrationsService) {}

  @Get('projects/:projectId/schema-migrations')
  @ResourceAuth('project', Role.MEMBER)
  list(
    @ResourceContext() ctx: ProjectResourceContext,
  ): Promise<SchemaMigrationResponseDto[]> {
    return this.migrations.list(ctx.projectId);
  }

  @Post('projects/:projectId/schema-migrations/rollback')
  @HttpCode(HttpStatus.OK)
  @ResourceAuth('project', Role.ADMIN)
  rollback(
    @ResourceContext() ctx: ProjectResourceContext,
    @Headers(DDL_CONFIRM_HEADER) confirmToken: string | undefined,
  ): Promise<ConfirmableResponseDto<SchemaMigrationResponseDto>> {
    return this.migrations.rollbackLatest(ctx.projectId, confirmToken);
  }
}
