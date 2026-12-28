import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Request,
  Delete,
} from '@nestjs/common';
import { Role } from '@calamo/db';
import {
  CreateTeamDtoSchema,
  TeamResponseDto,
  UpdateTeamDtoSchema,
} from '@calamo/shared';
import type { CreateTeamDto, UpdateTeamDto } from '@calamo/shared';
import { TeamsService } from './teams.service';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import type { ReqWithAuthUser } from 'src/common/types/request';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';

@Controller('teams')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Post()
  create(
    @Body(new ZodValidationPipe(CreateTeamDtoSchema))
    createTeamDto: CreateTeamDto,
    @Request() req: ReqWithAuthUser,
  ): Promise<TeamResponseDto> {
    return this.teamsService.create(createTeamDto, req.user.id);
  }

  @Get(':teamId')
  @ResourceAuth('team', Role.MEMBER)
  findOne(@Param('teamId') teamId: string): Promise<TeamResponseDto> {
    return this.teamsService.findOne(teamId);
  }

  @Patch(':teamId')
  @ResourceAuth('team', Role.ADMIN)
  update(
    @Param('teamId') teamId: string,
    @Body(new ZodValidationPipe(UpdateTeamDtoSchema))
    updateTeamDto: UpdateTeamDto,
  ): Promise<TeamResponseDto> {
    return this.teamsService.update(teamId, updateTeamDto);
  }

  @Delete(':teamId')
  @ResourceAuth('team', Role.OWNER)
  remove(@Param('teamId') teamId: string): Promise<TeamResponseDto> {
    return this.teamsService.remove(teamId);
  }
}
