import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@calamo/db';
import { UpdateActionSchema } from '@calamo/shared';
import type {
  ActionResponseDto,
  ActionVersionResponseDto,
  CreateActionInput,
  UpdateActionDto,
} from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import { CurrentUserId } from 'src/modules/auth/current-user-id.decorator';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from 'src/modules/auth/resource-resolvers';
import { SubscriptionGuard } from 'src/modules/billing/subscription.guard';
import { ActionsService } from './actions.service';

@Controller()
export class ActionsController {
  constructor(private readonly actionsService: ActionsService) {}

  @Get('projects/:projectId/actions')
  @ResourceAuth('project', Role.MEMBER)
  list(
    @ResourceContext() ctx: ProjectResourceContext,
  ): Promise<ActionResponseDto[]> {
    return this.actionsService.listByProject(ctx);
  }

  @Post('projects/:projectId/actions')
  @ResourceAuth('project', Role.ADMIN)
  @UseGuards(SubscriptionGuard)
  create(
    @ResourceContext() ctx: ProjectResourceContext,
    @Body() dto: CreateActionInput,
  ): Promise<ActionResponseDto> {
    return this.actionsService.create(ctx, dto);
  }

  @Get('actions/:actionId')
  @ResourceAuth('action', Role.MEMBER)
  findOne(
    @ResourceContext() ctx: ActionResourceContext,
  ): Promise<ActionResponseDto> {
    return this.actionsService.findById(ctx);
  }

  @Patch('actions/:actionId')
  @ResourceAuth('action', Role.ADMIN)
  update(
    @ResourceContext() ctx: ActionResourceContext,
    @Body(new ZodValidationPipe(UpdateActionSchema)) dto: UpdateActionDto,
  ): Promise<ActionResponseDto> {
    return this.actionsService.update(ctx, dto);
  }

  @Delete('actions/:actionId')
  @ResourceAuth('action', Role.ADMIN)
  remove(
    @ResourceContext() ctx: ActionResourceContext,
  ): Promise<ActionResponseDto> {
    return this.actionsService.remove(ctx);
  }

  @Post('actions/:actionId/publish')
  @ResourceAuth('action', Role.ADMIN)
  publish(
    @ResourceContext() ctx: ActionResourceContext,
    @CurrentUserId() userId: string,
  ): Promise<ActionVersionResponseDto> {
    return this.actionsService.publish(ctx, userId);
  }

  @Get('actions/:actionId/versions')
  @ResourceAuth('action', Role.MEMBER)
  listVersions(
    @ResourceContext() ctx: ActionResourceContext,
  ): Promise<ActionVersionResponseDto[]> {
    return this.actionsService.listVersions(ctx);
  }

  @Post('actions/:actionId/rollback')
  @ResourceAuth('action', Role.ADMIN)
  rollback(
    @ResourceContext() ctx: ActionResourceContext,
    @Body('versionId') versionId: string,
  ): Promise<ActionVersionResponseDto> {
    return this.actionsService.rollback(ctx, versionId);
  }

  @Post('actions/:actionId/restore-draft')
  @ResourceAuth('action', Role.ADMIN)
  restoreDraft(
    @ResourceContext() ctx: ActionResourceContext,
    @Body('versionId') versionId: string,
  ): Promise<ActionResponseDto> {
    return this.actionsService.restoreDraft(ctx, versionId);
  }
}
