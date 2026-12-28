import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseFilters,
} from '@nestjs/common';
import { z } from 'zod';
import { Role } from '@calamo/db';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type { ObjectResourceContext } from 'src/modules/auth/resource-resolvers';
import {
  PAGINATION_LIMIT_DEFAULT,
  PAGINATION_LIMIT_MAX,
} from 'src/modules/engine/pagination-schema';
import { MetaActionsExceptionFilter } from './meta-actions.exception-filter';
import { MetaActionsService } from './meta-actions.service';

const MutateBodySchema = z.object({
  data: z.record(z.string(), z.unknown()),
});
type MutateBodyDto = z.infer<typeof MutateBodySchema>;

@Controller()
@UseFilters(MetaActionsExceptionFilter)
export class MetaActionsController {
  constructor(private readonly service: MetaActionsService) {}

  @Get('objects/:objectId/records')
  @ResourceAuth('object', Role.MEMBER)
  async list(
    @ResourceContext() ctx: ObjectResourceContext,
    @Query(
      'limit',
      new DefaultValuePipe(PAGINATION_LIMIT_DEFAULT),
      ParseIntPipe,
    )
    limit: number,
    @Query('offset', new DefaultValuePipe(0), ParseIntPipe) offset: number,
    @Query('where') rawWhere?: string,
  ): Promise<{ rows: Record<string, unknown>[]; total: number }> {
    let where: Record<string, unknown> | undefined;
    if (rawWhere) {
      try {
        where = JSON.parse(rawWhere) as Record<string, unknown>;
      } catch {
        where = undefined;
      }
    }
    return this.service.queryRecords(ctx, {
      limit: Math.min(limit, PAGINATION_LIMIT_MAX),
      offset,
      where,
    });
  }

  @Post('objects/:objectId/records')
  @ResourceAuth('object', Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(
    @ResourceContext() ctx: ObjectResourceContext,
    @Body(new ZodValidationPipe(MutateBodySchema)) dto: MutateBodyDto,
  ): Promise<Record<string, unknown> | null> {
    return this.service.insertRecord(ctx, dto.data);
  }

  @Patch('objects/:objectId/records/:recordId')
  @ResourceAuth('object', Role.ADMIN)
  update(
    @ResourceContext() ctx: ObjectResourceContext,
    @Param('recordId') recordId: string,
    @Body(new ZodValidationPipe(MutateBodySchema)) dto: MutateBodyDto,
  ): Promise<Record<string, unknown>> {
    return this.service.updateRecord(ctx, recordId, dto.data);
  }

  @Delete('objects/:objectId/records/:recordId')
  @ResourceAuth('object', Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @ResourceContext() ctx: ObjectResourceContext,
    @Param('recordId') recordId: string,
  ): Promise<Record<string, unknown>> {
    return this.service.deleteRecord(ctx, recordId);
  }
}
