import { responseHandler } from "../helpers/responseHandler";
import type {
  ConfirmableResponseDto,
  SchemaMigrationResponseDto,
} from "@calamo/shared";
import { DDL_CONFIRM_HEADER } from "@calamo/shared";

export async function listSchemaMigrations(projectId: string) {
  return responseHandler<SchemaMigrationResponseDto[]>(
    `/projects/${projectId}/schema-migrations`,
    { method: "GET" },
  );
}

export async function rollbackLatest(projectId: string, confirmToken?: string) {
  return responseHandler<ConfirmableResponseDto<SchemaMigrationResponseDto>>(
    `/projects/${projectId}/schema-migrations/rollback`,
    {
      method: "POST",
      headers: confirmToken
        ? { [DDL_CONFIRM_HEADER]: confirmToken }
        : undefined,
    },
  );
}
