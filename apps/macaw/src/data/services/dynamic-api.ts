import { responseHandler, type ApiResponse } from "../helpers/responseHandler";
import { projectApiUrl } from "@/lib/project-url";

export type RecordRow = Record<string, unknown> & { id: string };

function path(projectSlug: string, pluralName: string, id?: string) {
  const base = projectApiUrl(projectSlug, `/${pluralName}`);
  return id ? `${base}/${id}` : base;
}

/** Dynamic API responses are wrapped in { data: T }. Unwrap transparently. */
async function dynamicApi<T>(
  p: string,
  options?: Parameters<typeof responseHandler>[1],
): Promise<ApiResponse<T>> {
  const res = await responseHandler<{ data: T }>(p, options);
  if (res.data !== null && res.data !== undefined) {
    return { ...res, data: res.data.data };
  }
  return { ...res, data: null };
}

export function listRecords(
  projectSlug: string,
  pluralName: string,
): Promise<ApiResponse<RecordRow[]>> {
  return dynamicApi<RecordRow[]>(path(projectSlug, pluralName));
}

export function getRecord(
  projectSlug: string,
  pluralName: string,
  id: string,
): Promise<ApiResponse<RecordRow>> {
  return dynamicApi<RecordRow>(path(projectSlug, pluralName, id));
}

export function createRecord(
  projectSlug: string,
  pluralName: string,
  body: Record<string, unknown>,
): Promise<ApiResponse<RecordRow>> {
  return dynamicApi<RecordRow>(path(projectSlug, pluralName), {
    method: "POST",
    body,
  });
}

export function updateRecord(
  projectSlug: string,
  pluralName: string,
  id: string,
  body: Record<string, unknown>,
): Promise<ApiResponse<RecordRow>> {
  return dynamicApi<RecordRow>(path(projectSlug, pluralName, id), {
    method: "PATCH",
    body,
  });
}

export function deleteRecord(
  projectSlug: string,
  pluralName: string,
  id: string,
): Promise<ApiResponse<RecordRow>> {
  return dynamicApi<RecordRow>(path(projectSlug, pluralName, id), {
    method: "DELETE",
  });
}
