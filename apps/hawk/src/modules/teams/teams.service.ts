import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { NeonService } from 'src/modules/shared/neon.service';
import { Role, SubscriptionStatus } from '@calamo/db';
import {
  CreateTeamDto,
  isReservedSlug,
  TeamResponseDto,
  UpdateTeamDto,
} from '@calamo/shared';
import { FieldsErr } from 'src/errors/err';

@Injectable()
export class TeamsService {
  constructor(
    private prisma: PrismaService,
    private knex: KnexService,
    private neon: NeonService,
  ) {}

  async create(
    createTeamDto: CreateTeamDto,
    userId: string,
  ): Promise<TeamResponseDto> {
    await this.raiseIfIsSlugTaken(createTeamDto.slug);

    if (isReservedSlug(createTeamDto.slug)) {
      throw FieldsErr({ slug: 'This slug is reserved and cannot be used' });
    }

    // BASE starts a trial; PRO is created billing-unset and must complete
    // checkout before the data-plane unlocks.
    const isTrial = createTeamDto.plan === 'BASE';
    const team = await this.prisma.team.create({
      data: {
        ...createTeamDto,
        trialStartedAt: isTrial ? new Date() : null,
        subscriptionStatus: isTrial
          ? SubscriptionStatus.TRIALING
          : SubscriptionStatus.BILLING_AND_TRIAL_UNSET,
      },
    });

    await this.prisma.teamMember.create({
      data: {
        userId,
        teamId: team.id,
        role: Role.OWNER,
      },
    });

    return new TeamResponseDto(team);
  }

  async findOne(teamId: string): Promise<TeamResponseDto> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
    });

    if (!team) {
      throw new NotFoundException('Team not found');
    }

    return new TeamResponseDto(team);
  }

  async update(
    teamId: string,
    updateTeamDto: UpdateTeamDto,
  ): Promise<TeamResponseDto> {
    const team = await this.prisma.team.update({
      where: { id: teamId },
      data: updateTeamDto,
    });
    return new TeamResponseDto(team);
  }

  async remove(teamId: string): Promise<TeamResponseDto> {
    const teamDb = await this.prisma.team.findUniqueOrThrow({
      where: { id: teamId },
      select: { neonDatabaseId: true, neonDatabaseUrl: true },
    });
    const projects = await this.prisma.project.findMany({
      where: { teamId },
      select: { id: true, neonDatabaseId: true, neonDatabaseUrl: true },
    });

    for (const project of projects) {
      await this.knex.withProject(
        { ...project, teamNeonDatabaseUrl: teamDb.neonDatabaseUrl },
        async (db) => {
          for (const schemaName of db.schemaNames) {
            await db.knex.schema.dropSchemaIfExists(schemaName, true);
          }
        },
      );
    }

    if (teamDb.neonDatabaseId) {
      await this.neon.deleteDatabase(teamDb.neonDatabaseId);
    }

    const team = await this.prisma.team.delete({
      where: { id: teamId },
    });
    return new TeamResponseDto(team);
  }

  private async isSlugTaken(slug: string) {
    const existingTeam = await this.prisma.team.findUnique({
      where: { slug },
    });
    return !!existingTeam;
  }

  private async raiseIfIsSlugTaken(slug: string) {
    const existingTeam = await this.isSlugTaken(slug);
    if (existingTeam) {
      throw FieldsErr({ slug: 'Slug already in use' });
    }
  }
}
