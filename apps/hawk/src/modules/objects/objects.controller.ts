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
import { UpdateObjectSchema } from '@calamo/shared';
import type {
  CreateObjectInput,
  ObjectResponseDto,
  UpdateObjectDto,
} from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type {
  ObjectResourceContext,
  ProjectResourceContext,
} from 'src/modules/auth/resource-resolvers';
import { SubscriptionGuard } from 'src/modules/billing/subscription.guard';
import { ObjectsService } from './objects.service';

@Controller()
export class ObjectsController {
  constructor(private readonly objectsService: ObjectsService) {}

  @Get('projects/:projectId/objects')
  @ResourceAuth('project', Role.MEMBER)
  list(
    @ResourceContext() ctx: ProjectResourceContext,
  ): Promise<ObjectResponseDto[]> {
    return this.objectsService.listByProject(ctx);
  }

  @Post('projects/:projectId/objects')
  @ResourceAuth('project', Role.ADMIN)
  @UseGuards(SubscriptionGuard)
  create(
    @ResourceContext() ctx: ProjectResourceContext,
    @Body() dto: CreateObjectInput,
  ): Promise<ObjectResponseDto> {
    return this.objectsService.create(ctx, dto);
  }

  @Get('objects/:objectId')
  @ResourceAuth('object', Role.MEMBER)
  findOne(
    @ResourceContext() ctx: ObjectResourceContext,
  ): Promise<ObjectResponseDto> {
    return this.objectsService.findById(ctx);
  }

  @Patch('objects/:objectId')
  @ResourceAuth('object', Role.ADMIN)
  update(
    @ResourceContext() ctx: ObjectResourceContext,
    @Body(new ZodValidationPipe(UpdateObjectSchema)) dto: UpdateObjectDto,
  ): Promise<ObjectResponseDto> {
    return this.objectsService.update(ctx, dto);
  }

  @Delete('objects/:objectId')
  @ResourceAuth('object', Role.ADMIN)
  remove(
    @ResourceContext() ctx: ObjectResourceContext,
  ): Promise<ObjectResponseDto> {
    return this.objectsService.remove(ctx);
  }
}
