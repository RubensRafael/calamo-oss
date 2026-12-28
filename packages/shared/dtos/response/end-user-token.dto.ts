import type { Prisma } from "@calamo/db";

export type EndUserTokenWithProject = Prisma.EndUserTokenGetPayload<
  Record<string, never>
>;

export class EndUserTokenDto {
  id: string;
  name: string;
  prefix: string;
  scopeGroupSlugs: string[];
  metadata: unknown;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;

  constructor(data: EndUserTokenWithProject) {
    this.id = data.id;
    this.name = data.name;
    this.prefix = data.prefix;
    this.scopeGroupSlugs = data.scopeGroupSlugs;
    this.metadata = data.metadata;
    this.expiresAt = data.expiresAt?.toISOString() ?? null;
    this.revokedAt = data.revokedAt?.toISOString() ?? null;
    this.createdAt = data.createdAt.toISOString();
    this.lastUsedAt = data.lastUsedAt?.toISOString() ?? null;
  }
}

export class CreateEndUserTokenResponseDto extends EndUserTokenDto {
  /** Full token — returned only once at creation time. */
  token: string;

  constructor(data: EndUserTokenWithProject, token: string) {
    super(data);
    this.token = token;
  }
}
