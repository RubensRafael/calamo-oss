import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@calamo/db';
import { DDL_CONFIRM_HEADER, UpdateFieldSchema } from '@calamo/shared';
import type {
  ConfirmableResponseDto,
  CreateFieldInput,
  FieldResponseDto,
  IncomingRelationDto,
  UpdateFieldDto,
} from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type {
  FieldResourceContext,
  ObjectResourceContext,
  ProjectResourceContext,
} from 'src/modules/auth/resource-resolvers';
import { SubscriptionGuard } from 'src/modules/billing/subscription.guard';
import { FieldsService } from './fields.service';

@Controller()
export class FieldsController {
  constructor(private readonly fieldsService: FieldsService) {}

  @Get('objects/:objectId/fields')
  @ResourceAuth('object', Role.MEMBER)
  list(
    @ResourceContext() ctx: ObjectResourceContext,
  ): Promise<FieldResponseDto[]> {
    return this.fieldsService.listByObject(ctx);
  }

  /** Project-wide field map keyed by plural — single fetch for the action editor. */
  @Get('projects/:projectId/object-fields')
  @ResourceAuth('project', Role.MEMBER)
  listByProject(
    @ResourceContext() ctx: ProjectResourceContext,
  ): Promise<Record<string, FieldResponseDto[]>> {
    return this.fieldsService.listByProject(ctx);
  }

  @Get('objects/:objectId/relations')
  @ResourceAuth('object', Role.MEMBER)
  listIncomingRelations(
    @ResourceContext() ctx: ObjectResourceContext,
  ): Promise<IncomingRelationDto[]> {
    return this.fieldsService.listIncomingRelations(ctx);
  }

  @Post('objects/:objectId/fields')
  @ResourceAuth('object', Role.ADMIN)
  @UseGuards(SubscriptionGuard)
  create(
    @ResourceContext() ctx: ObjectResourceContext,
    @Body() dto: CreateFieldInput,
  ): Promise<FieldResponseDto> {
    return this.fieldsService.create(ctx, dto);
  }

  @Get('fields/:fieldId')
  @ResourceAuth('field', Role.MEMBER)
  findOne(
    @ResourceContext() ctx: FieldResourceContext,
  ): Promise<FieldResponseDto> {
    return this.fieldsService.findById(ctx);
  }

  @Patch('fields/:fieldId')
  @ResourceAuth('field', Role.ADMIN)
  update(
    @ResourceContext() ctx: FieldResourceContext,
    @Body(new ZodValidationPipe(UpdateFieldSchema)) dto: UpdateFieldDto,
  ): Promise<FieldResponseDto> {
    return this.fieldsService.update(ctx, dto);
  }

  @Delete('fields/:fieldId')
  @HttpCode(HttpStatus.OK)
  @ResourceAuth('field', Role.ADMIN)
  remove(
    @ResourceContext() ctx: FieldResourceContext,
    @Headers(DDL_CONFIRM_HEADER) confirmToken: string | undefined,
  ): Promise<ConfirmableResponseDto<FieldResponseDto>> {
    return this.fieldsService.remove(ctx, confirmToken);
  }
}
