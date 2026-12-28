import { responseHandler } from "../helpers/responseHandler";
import type {
  ActionResponseDto,
  ActionVersionResponseDto,
  CommandCatalogItemDto,
  CreateActionDto,
  UpdateActionDto,
} from "@calamo/shared";

export async function listActions(projectId: string) {
  return responseHandler<ActionResponseDto[]>(
    `/projects/${projectId}/actions`,
    { method: "GET" }
  );
}

export async function getAction(actionId: string) {
  return responseHandler<ActionResponseDto>(`/actions/${actionId}`, {
    method: "GET",
  });
}

export async function createAction(projectId: string, dto: CreateActionDto) {
  return responseHandler<ActionResponseDto>(
    `/projects/${projectId}/actions`,
    { method: "POST", body: dto }
  );
}

export async function updateAction(actionId: string, dto: UpdateActionDto) {
  return responseHandler<ActionResponseDto>(`/actions/${actionId}`, {
    method: "PATCH",
    body: dto,
  });
}

export async function deleteAction(actionId: string) {
  return responseHandler<ActionResponseDto>(`/actions/${actionId}`, {
    method: "DELETE",
  });
}

export async function listActionVersions(actionId: string) {
  return responseHandler<ActionVersionResponseDto[]>(
    `/actions/${actionId}/versions`,
    { method: "GET" },
  );
}

export async function rollbackAction(actionId: string, versionId: string) {
  return responseHandler<ActionVersionResponseDto>(
    `/actions/${actionId}/rollback`,
    { method: "POST", body: { versionId } },
  );
}

export async function restoreDraftAction(actionId: string, versionId: string) {
  return responseHandler<ActionResponseDto>(
    `/actions/${actionId}/restore-draft`,
    { method: "POST", body: { versionId } },
  );
}

export async function publishAction(actionId: string) {
  return responseHandler<ActionVersionResponseDto>(`/actions/${actionId}/publish`, {
    method: "POST",
  });
}

export async function listCommands() {
  return responseHandler<CommandCatalogItemDto[]>(`/commands`, {
    method: "GET",
  });
}
