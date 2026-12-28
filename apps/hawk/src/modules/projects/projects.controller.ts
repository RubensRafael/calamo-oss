import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@calamo/db';
import { ProjectsService } from './projects.service';
import { ProjectUserSetupService } from './project-user-setup.service';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { CreateProjectSchema, ProjectResponseDto } from '@calamo/shared';
import type { CreateProjectDto } from '@calamo/shared';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { SubscriptionGuard } from 'src/modules/billing/subscription.guard';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';

@Controller()
export class ProjectsController {
  constructor(
    private projectsService: ProjectsService,
    private userSetup: ProjectUserSetupService,
  ) {}

  @Get('teams/:teamId/projects')
  @ResourceAuth('team', Role.MEMBER)
  async list(@Param('teamId') teamId: string): Promise<ProjectResponseDto[]> {
    const projects = await this.projectsService.listByTeam(teamId);
    return projects.map((p) => new ProjectResponseDto(p));
  }

  @Post('teams/:teamId/projects')
  @ResourceAuth('team', Role.OWNER)
  @UseGuards(SubscriptionGuard)
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Param('teamId') teamId: string,
    @Body(new ZodValidationPipe(CreateProjectSchema))
    dto: CreateProjectDto,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.create(teamId, dto.slug);
    return new ProjectResponseDto(project);
  }

  @Post('projects/:projectId/setup-users')
  @ResourceAuth('project', Role.OWNER)
  @HttpCode(HttpStatus.CREATED)
  setupUsers(@ResourceContext() ctx: ProjectResourceContext) {
    return this.userSetup.setup(ctx);
  }

  @Get('projects/:projectId')
  @ResourceAuth('project', Role.MEMBER)
  async findOne(
    @Param('projectId') projectId: string,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.findById(projectId);
    return new ProjectResponseDto(project);
  }

  @Delete('projects/:projectId')
  @ResourceAuth('project', Role.OWNER)
  @HttpCode(HttpStatus.OK)
  async remove(
    @Param('projectId') projectId: string,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsService.delete(projectId);
    return new ProjectResponseDto(project);
  }
}
