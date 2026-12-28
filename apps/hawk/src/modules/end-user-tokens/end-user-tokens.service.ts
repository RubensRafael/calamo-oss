import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import type { CreateEndUserTokenInputDto } from '@calamo/shared';
import { EndUserTokenDto, CreateEndUserTokenResponseDto } from '@calamo/shared';
import { Prisma } from '@calamo/db';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { hashToken } from 'src/modules/api-keys/api-keys.service';

@Injectable()
export class EndUserTokensService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    projectId: string,
    input: CreateEndUserTokenInputDto,
    source: 'api' | 'command' | 'oauth',
  ): Promise<CreateEndUserTokenResponseDto> {
    const scopeGroupSlugs = input.scopeGroups ?? [];

    if (scopeGroupSlugs.length > 0) {
      const found = await this.prisma.scopeGroup.findMany({
        where: { projectId, slug: { in: scopeGroupSlugs } },
        select: { slug: true },
      });
      const foundSlugs = new Set(found.map((g) => g.slug));
      const missing = scopeGroupSlugs.filter((s) => !foundSlugs.has(s));
      if (missing.length > 0) {
        throw new UnprocessableEntityException(
          `Scope group${missing.length > 1 ? 's' : ''} not found: ${missing.join(', ')}`,
        );
      }
    }

    const raw = randomBytes(32).toString('hex');
    const prefix = raw.slice(0, 8);
    const tokenHash = hashToken(raw);

    const token = await this.prisma.endUserToken.create({
      data: {
        projectId,
        tokenHash,
        prefix,
        name: input.name,
        expiresAt: input.expiresAt,
        scopeGroupSlugs,
        source,
        ...(input.metadata !== undefined && {
          metadata: input.metadata as Prisma.InputJsonValue,
        }),
      },
    });

    return new CreateEndUserTokenResponseDto(token, raw);
  }

  async list(projectId: string): Promise<EndUserTokenDto[]> {
    const tokens = await this.prisma.endUserToken.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });
    return tokens.map((token) => new EndUserTokenDto(token));
  }

  async revoke(projectId: string, rawToken: string): Promise<EndUserTokenDto> {
    const tokenHash = hashToken(rawToken);
    const token = await this.prisma.endUserToken.findFirst({
      where: { tokenHash, projectId },
    });
    if (!token) throw new NotFoundException('Token not found');
    if (token.revokedAt) throw new NotFoundException('Token already revoked');

    const revoked = await this.prisma.endUserToken.update({
      where: { id: token.id },
      data: { revokedAt: new Date() },
    });
    return new EndUserTokenDto(revoked);
  }

  /** Resolves a raw token and returns its auth info, or null if invalid/expired/revoked. */
  async resolveToken(
    projectId: string,
    rawToken: string,
  ): Promise<{
    tokenId: string;
    scopeGroupActionIds: string[] | null;
    metadata: unknown;
  } | null> {
    const tokenHash = hashToken(rawToken);
    const token = await this.prisma.endUserToken.findUnique({
      where: { tokenHash },
    });
    if (!token) return null;
    if (token.projectId !== projectId) return null;
    if (token.revokedAt) return null;
    if (token.expiresAt && token.expiresAt < new Date()) return null;

    await this.prisma.endUserToken.update({
      where: { id: token.id },
      data: { lastUsedAt: new Date() },
    });

    // No scope groups = full access.
    if (token.scopeGroupSlugs.length === 0) {
      return {
        tokenId: token.id,
        scopeGroupActionIds: null,
        metadata: token.metadata,
      };
    }

    // Load all scope groups in one query and union their actionIds.
    const groups = await this.prisma.scopeGroup.findMany({
      where: { projectId, slug: { in: token.scopeGroupSlugs } },
      select: { actionIds: true },
    });
    const unionedActionIds = [...new Set(groups.flatMap((g) => g.actionIds))];

    return {
      tokenId: token.id,
      scopeGroupActionIds: unionedActionIds,
      metadata: token.metadata,
    };
  }
}
