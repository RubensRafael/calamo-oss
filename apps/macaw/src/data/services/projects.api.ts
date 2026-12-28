import { responseHandler } from "../helpers/responseHandler";
import { ProjectResponseDto, RunTokenResponseDto } from "@calamo/shared";

export async function listProjects(teamId: string) {
  return responseHandler<ProjectResponseDto[]>(`/teams/${teamId}/projects`, {
    method: "GET",
  });
}

export async function createProject(teamId: string, slug: string) {
  return responseHandler<ProjectResponseDto>(`/teams/${teamId}/projects`, {
    method: "POST",
    body: { slug },
  });
}

export async function setupProjectUsers(projectId: string) {
  return responseHandler<{ objectId: string }>(
    `/projects/${projectId}/setup-users`,
    { method: "POST" },
  );
}

/** Short-lived token for calling the project's dynamic API from the browser. */
export async function createRunToken(projectId: string) {
  return responseHandler<RunTokenResponseDto>(
    `/projects/${projectId}/run-token`,
    { method: "POST" },
  );
}
