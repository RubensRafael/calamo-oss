import type { ApiKeyResponseDto, CreateApiKeyResponseDto } from "@calamo/shared";
import { responseHandler } from "../helpers/responseHandler";

export function listApiKeys(projectId: string) {
  return responseHandler<ApiKeyResponseDto[]>(`/projects/${projectId}/api-keys`, {
    method: "GET",
  });
}

export function createApiKey(projectId: string, label: string) {
  return responseHandler<CreateApiKeyResponseDto>(`/projects/${projectId}/api-keys`, {
    method: "POST",
    body: { label },
  });
}

export function revokeApiKey(projectId: string, keyId: string) {
  return responseHandler<void>(`/projects/${projectId}/api-keys/${keyId}`, {
    method: "DELETE",
  });
}
