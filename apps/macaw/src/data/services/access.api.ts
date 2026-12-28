import type {
  ScopeGroupDto,
  CreateScopeGroupDto,
  UpdateScopeGroupDto,
  ConfirmableResponseDto,
} from "@calamo/shared";
import { responseHandler } from "../helpers/responseHandler";

export function listScopeGroups(projectId: string) {
  return responseHandler<ScopeGroupDto[]>(
    `/projects/${projectId}/scope-groups`,
    { method: "GET" },
  );
}

export function createScopeGroup(projectId: string, dto: CreateScopeGroupDto) {
  return responseHandler<ScopeGroupDto>(`/projects/${projectId}/scope-groups`, {
    method: "POST",
    body: dto,
  });
}

export function updateScopeGroup(
  projectId: string,
  id: string,
  dto: UpdateScopeGroupDto,
) {
  return responseHandler<ScopeGroupDto>(
    `/projects/${projectId}/scope-groups/${id}`,
    { method: "PATCH", body: dto },
  );
}

export function deleteScopeGroup(
  projectId: string,
  id: string,
  confirmToken?: string,
) {
  const qs = confirmToken ? `?confirmToken=${confirmToken}` : "";
  return responseHandler<ConfirmableResponseDto<ScopeGroupDto>>(
    `/projects/${projectId}/scope-groups/${id}${qs}`,
    { method: "DELETE" },
  );
}
