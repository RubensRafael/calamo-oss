import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateScopeGroupDto, UpdateScopeGroupDto } from '@calamo/shared';
import { ScopeGroupDto, ConfirmableResponseDto } from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { ConfirmationTokenService } from 'src/modules/shared/confirmation-token.service';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';

@Injectable()
export class ScopeGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly confirmationToken: ConfirmationTokenService,
  ) {}

  async list(ctx: ProjectResourceContext): Promise<ScopeGroupDto[]> {
    const groups = await this.prisma.scopeGroup.findMany({
      where: { projectId: ctx.projectId },
      orderBy: { createdAt: 'asc' },
    });
    return groups.map((g) => new ScopeGroupDto(g));
  }

  async create(
    ctx: ProjectResourceContext,
    input: CreateScopeGroupDto,
  ): Promise<ScopeGroupDto> {
    const existing = await this.prisma.scopeGroup.findUnique({
      where: { projectId_slug: { projectId: ctx.projectId, slug: input.slug } },
    });
    if (existing) {
      throw new ConflictException(
        `Scope group slug '${input.slug}' is already in use`,
      );
    }
    const group = await this.prisma.scopeGroup.create({
      data: {
        projectId: ctx.projectId,
        name: input.name,
        slug: input.slug,
        actionIds: input.actionIds,
      },
    });
    return new ScopeGroupDto(group);
  }

  async update(
    ctx: ProjectResourceContext,
    id: string,
    input: UpdateScopeGroupDto,
  ): Promise<ScopeGroupDto> {
    const group = await this.prisma.scopeGroup.findFirst({
      where: { id, projectId: ctx.projectId },
    });
    if (!group) throw new NotFoundException('Scope group not found');
    const updated = await this.prisma.scopeGroup.update({
      where: { id },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.actionIds !== undefined && { actionIds: input.actionIds }),
      },
    });
    return new ScopeGroupDto(updated);
  }

  async delete(
    ctx: ProjectResourceContext,
    id: string,
    confirmToken?: string,
  ): Promise<ConfirmableResponseDto<ScopeGroupDto>> {
    const group = await this.prisma.scopeGroup.findFirst({
      where: { id, projectId: ctx.projectId },
    });
    if (!group) throw new NotFoundException('Scope group not found');

    if (confirmToken) {
      const op = this.confirmationToken.verify(confirmToken);
      if (op.kind !== 'REVOKE_SCOPE_GROUP' || op.scopeGroupId !== group.id) {
        throw new NotFoundException('Scope group not found');
      }
    } else {
      const now = new Date();
      const activeCount = await this.prisma.endUserToken.count({
        where: {
          projectId: ctx.projectId,
          scopeGroupSlugs: { has: group.slug },
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      });
      if (activeCount > 0) {
        const token = this.confirmationToken.sign({
          kind: 'REVOKE_SCOPE_GROUP',
          scopeGroupId: group.id,
        });
        return ConfirmableResponseDto.confirm(token, [
          `${activeCount} active token${activeCount === 1 ? '' : 's'} will be revoked`,
        ]);
      }
    }

    // Revoke active tokens that include this scope group.
    const now = new Date();
    await this.prisma.endUserToken.updateMany({
      where: {
        projectId: ctx.projectId,
        scopeGroupSlugs: { has: group.slug },
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { revokedAt: now },
    });
    await this.prisma.scopeGroup.delete({ where: { id: group.id } });

    return ConfirmableResponseDto.ok(new ScopeGroupDto(group));
  }

  async findBySlug(
    projectId: string,
    slug: string,
  ): Promise<{ id: string; actionIds: string[] } | null> {
    return this.prisma.scopeGroup.findUnique({
      where: { projectId_slug: { projectId, slug } },
      select: { id: true, actionIds: true },
    });
  }
}
