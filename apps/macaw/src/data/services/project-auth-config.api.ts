import { responseHandler } from "../helpers/responseHandler";
import type { ProjectAuthConfigDto } from "@calamo/shared";

export function getAuthConfig(projectId: string) {
  return responseHandler<ProjectAuthConfigDto>(
    `/projects/${projectId}/auth-config`,
  );
}

export function upsertAuthConfig(
  projectId: string,
  body: {
    logoUrl?: string | null;
    primaryColor?: string | null;
    instructionText?: string | null;
  },
) {
  return responseHandler<ProjectAuthConfigDto>(
    `/projects/${projectId}/auth-config`,
    { method: "PATCH", body },
  );
}
