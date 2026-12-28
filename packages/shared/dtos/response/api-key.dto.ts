import type { ApiKey } from "@calamo/db";

type ApiKeyRow = Pick<ApiKey, "id" | "label" | "prefix" | "createdAt" | "revokedAt">;

export class ApiKeyResponseDto {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  revokedAt: string | null;

  constructor(data: ApiKeyRow) {
    this.id = data.id;
    this.label = data.label;
    this.prefix = data.prefix;
    this.createdAt = data.createdAt.toISOString();
    this.revokedAt = data.revokedAt?.toISOString() ?? null;
  }
}

export class CreateApiKeyResponseDto extends ApiKeyResponseDto {
  /** Full token — returned only once at creation time. */
  token: string;

  constructor(data: ApiKeyRow, token: string) {
    super(data);
    this.token = token;
  }
}
