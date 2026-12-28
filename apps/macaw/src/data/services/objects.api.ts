import { responseHandler, type ApiResponse } from "../helpers/responseHandler";
import { DDL_CONFIRM_HEADER } from "@calamo/shared";
import type { RecordRow } from "./dynamic-api";
import type {
  ConfirmableResponseDto,
  CreateFieldDto,
  CreateObjectDto,
  FieldResponseDto,
  IncomingRelationDto,
  ObjectResponseDto,
  UpdateFieldDto,
  UpdateObjectDto,
} from "@calamo/shared";

export async function listObjects(projectId: string) {
  return responseHandler<ObjectResponseDto[]>(
    `/projects/${projectId}/objects`,
    { method: "GET" },
  );
}

export async function getObject(objectId: string) {
  return responseHandler<ObjectResponseDto>(`/objects/${objectId}`, {
    method: "GET",
  });
}

export async function createObject(projectId: string, dto: CreateObjectDto) {
  return responseHandler<ObjectResponseDto>(`/projects/${projectId}/objects`, {
    method: "POST",
    body: dto,
  });
}

export async function updateObject(objectId: string, dto: UpdateObjectDto) {
  return responseHandler<ObjectResponseDto>(`/objects/${objectId}`, {
    method: "PATCH",
    body: dto,
  });
}

export async function deleteObject(objectId: string) {
  return responseHandler<ObjectResponseDto>(`/objects/${objectId}`, {
    method: "DELETE",
  });
}

export async function listIncomingRelations(objectId: string) {
  return responseHandler<IncomingRelationDto[]>(
    `/objects/${objectId}/relations`,
    { method: "GET" },
  );
}

export async function listFields(objectId: string) {
  return responseHandler<FieldResponseDto[]>(`/objects/${objectId}/fields`, {
    method: "GET",
  });
}

export async function listObjectFields(projectId: string) {
  return responseHandler<Record<string, FieldResponseDto[]>>(
    `/projects/${projectId}/object-fields`,
    { method: "GET" },
  );
}

export async function createField(objectId: string, dto: CreateFieldDto) {
  return responseHandler<FieldResponseDto>(`/objects/${objectId}/fields`, {
    method: "POST",
    body: dto,
  });
}

export async function getField(fieldId: string) {
  return responseHandler<FieldResponseDto>(`/fields/${fieldId}`, {
    method: "GET",
  });
}

export async function updateField(fieldId: string, dto: UpdateFieldDto) {
  return responseHandler<FieldResponseDto>(`/fields/${fieldId}`, {
    method: "PATCH",
    body: dto,
  });
}

export async function deleteField(fieldId: string, confirmToken?: string) {
  return responseHandler<ConfirmableResponseDto<FieldResponseDto>>(
    `/fields/${fieldId}`,
    {
      method: "DELETE",
      headers: confirmToken
        ? { [DDL_CONFIRM_HEADER]: confirmToken }
        : undefined,
    },
  );
}

export function listMetaRecords(
  objectId: string,
  opts?: {
    limit?: number;
    offset?: number;
    where?: Record<string, unknown>;
  },
): Promise<ApiResponse<{ rows: RecordRow[]; total: number }>> {
  const params = new URLSearchParams();
  if (opts?.limit != null) params.set("limit", String(opts.limit));
  if (opts?.offset != null) params.set("offset", String(opts.offset));
  if (opts?.where && Object.keys(opts.where).length > 0)
    params.set("where", JSON.stringify(opts.where));
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return responseHandler<{ rows: RecordRow[]; total: number }>(
    `/objects/${objectId}/records${query}`,
  );
}

export function createMetaRecord(
  objectId: string,
  data: Record<string, unknown>,
): Promise<ApiResponse<RecordRow>> {
  return responseHandler<RecordRow>(`/objects/${objectId}/records`, {
    method: "POST",
    body: { data },
  });
}

export function updateMetaRecord(
  objectId: string,
  recordId: string,
  data: Record<string, unknown>,
): Promise<ApiResponse<RecordRow>> {
  return responseHandler<RecordRow>(
    `/objects/${objectId}/records/${recordId}`,
    { method: "PATCH", body: { data } },
  );
}

export function deleteMetaRecord(
  objectId: string,
  recordId: string,
): Promise<ApiResponse<null>> {
  return responseHandler<null>(`/objects/${objectId}/records/${recordId}`, {
    method: "DELETE",
  });
}
