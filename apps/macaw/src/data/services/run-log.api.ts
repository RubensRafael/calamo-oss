import type { RunLogListResponseDto, RunLogQueryDto } from "@calamo/shared";
import { responseHandler } from "../helpers/responseHandler";

export function getProjectRunLogs(
  projectId: string,
  params: Partial<RunLogQueryDto>,
) {
  const query = new URLSearchParams();
  if (params.actionId) query.set("actionId", params.actionId);
  if (params.status) query.set("status", params.status);
  if (params.source) query.set("source", params.source);
  if (params.from) query.set("from", params.from.toISOString());
  if (params.to) query.set("to", params.to.toISOString());
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("pageSize", String(params.pageSize));
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return responseHandler<RunLogListResponseDto>(
    `/projects/${projectId}/run-logs${suffix}`,
    { method: "GET" },
  );
}
