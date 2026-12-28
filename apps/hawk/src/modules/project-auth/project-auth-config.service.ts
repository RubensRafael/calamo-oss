import { Injectable } from '@nestjs/common';
import type { UpsertProjectAuthConfigDto } from '@calamo/shared';
import { ProjectAuthConfigDto } from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';

@Injectable()
export class ProjectAuthConfigService {
  constructor(private readonly prisma: PrismaService) {}

  async get(ctx: ProjectResourceContext): Promise<ProjectAuthConfigDto> {
    const config = await this.prisma.projectAuthConfig.findUnique({
      where: { projectId: ctx.projectId },
      select: { logoUrl: true, primaryColor: true, instructionText: true },
    });
    return new ProjectAuthConfigDto(
      config ?? { logoUrl: null, primaryColor: null, instructionText: null },
    );
  }

  async upsert(
    ctx: ProjectResourceContext,
    dto: UpsertProjectAuthConfigDto,
  ): Promise<ProjectAuthConfigDto> {
    const result = await this.prisma.projectAuthConfig.upsert({
      where: { projectId: ctx.projectId },
      create: {
        projectId: ctx.projectId,
        logoUrl: dto.logoUrl ?? null,
        primaryColor: dto.primaryColor ?? null,
        instructionText: dto.instructionText ?? null,
      },
      update: {
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
        ...(dto.primaryColor !== undefined && {
          primaryColor: dto.primaryColor,
        }),
        ...(dto.instructionText !== undefined && {
          instructionText: dto.instructionText,
        }),
      },
      select: { logoUrl: true, primaryColor: true, instructionText: true },
    });
    return new ProjectAuthConfigDto(result);
  }
}
