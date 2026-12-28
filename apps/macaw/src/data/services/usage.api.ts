import type {
  RecordUsageDto,
  TeamUsageDto,
  UsageGranularity,
  UsageSummaryDto,
  UsageTimelineDto,
} from "@calamo/shared";
import { responseHandler } from "../helpers/responseHandler";

export function getTeamUsage(teamId: string) {
  return responseHandler<TeamUsageDto>(`/teams/${teamId}/usage`, {
    method: "GET",
  });
}

export function getProjectUsage(projectId: string) {
  return responseHandler<UsageSummaryDto>(`/projects/${projectId}/usage`, {
    method: "GET",
  });
}

export function getProjectRecords(projectId: string) {
  return responseHandler<RecordUsageDto>(
    `/projects/${projectId}/usage/records`,
    { method: "GET" },
  );
}

export function getProjectTimeline(
  projectId: string,
  params?: { granularity?: UsageGranularity; from?: string; to?: string },
) {
  const query = new URLSearchParams();
  if (params?.granularity) query.set("granularity", params.granularity);
  if (params?.from) query.set("from", params.from);
  if (params?.to) query.set("to", params.to);
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return responseHandler<UsageTimelineDto>(
    `/projects/${projectId}/usage/timeline${suffix}`,
    { method: "GET" },
  );
}
