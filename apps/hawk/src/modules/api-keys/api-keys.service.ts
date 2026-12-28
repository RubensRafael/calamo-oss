import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { ApiKeyResponseDto, CreateApiKeyResponseDto } from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    ctx: ProjectResourceContext,
    label: string,
  ): Promise<CreateApiKeyResponseDto> {
    const raw = randomBytes(32).toString('hex');
    const prefix = raw.slice(0, 8);
    const keyHash = hashToken(raw);

    const key = await this.prisma.apiKey.create({
      data: {
        projectId: ctx.projectId,
        label,
        keyHash,
        prefix,
      },
    });

    return new CreateApiKeyResponseDto(key, raw);
  }

  async list(ctx: ProjectResourceContext): Promise<ApiKeyResponseDto[]> {
    const keys = await this.prisma.apiKey.findMany({
      where: { projectId: ctx.projectId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        label: true,
        prefix: true,
        createdAt: true,
        revokedAt: true,
      },
    });
    return keys.map((key) => new ApiKeyResponseDto(key));
  }

  async revoke(ctx: ProjectResourceContext, keyId: string): Promise<void> {
    const key = await this.prisma.apiKey.findFirst({
      where: { id: keyId, projectId: ctx.projectId },
      select: { id: true, revokedAt: true },
    });
    if (!key) throw new NotFoundException('API key not found');
    if (key.revokedAt)
      throw new ConflictException('API key is already revoked');

    await this.prisma.apiKey.update({
      where: { id: keyId },
      data: { revokedAt: new Date() },
    });
  }
}
