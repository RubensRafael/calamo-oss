import type { PlanTier, RunEnv, RunSource } from "@calamo/db";

/** One aggregated bucket of runs (a source/env pair with its count). */
export interface UsageGroupCount {
  source: RunSource;
  env: RunEnv;
  count: number;
}

export class UsageSummaryDto {
  /** ISO timestamp — start of the counted period (UTC). */
  periodStart: string;
  /** ISO timestamp — end of the counted period (UTC). Null for teams without a live subscription. */
  periodEnd: string | null;
  /** Total billable runs recorded in the project this period. */
  totalRuns: number;
  /** Run counts split by caller. Every RunSource key is present (zero-filled). */
  bySource: Record<RunSource, number>;
  /** Run counts split by touched schema. Every RunEnv key is present. */
  byEnv: Record<RunEnv, number>;
  /** Plan limit: consumer runs per month per project (compare against the
   *  API/END_USER/MCP slice of `bySource`). */
  maxRunsPerMonth: number;

  constructor(
    periodStart: Date,
    groups: UsageGroupCount[],
    maxRunsPerMonth: number,
    periodEnd: Date | null = null,
  ) {
    this.periodStart = periodStart.toISOString();
    this.periodEnd = periodEnd ? periodEnd.toISOString() : null;
    this.bySource = { DASHBOARD: 0, API: 0, END_USER: 0, MCP: 0, INTERNAL: 0 };
    this.byEnv = { STAGING: 0, PROD: 0 };
    this.totalRuns = 0;
    this.maxRunsPerMonth = maxRunsPerMonth;
    for (const group of groups) {
      this.totalRuns += group.count;
      this.bySource[group.source] += group.count;
      this.byEnv[group.env] += group.count;
    }
  }
}

export class RecordUsageDto {
  /** Live record count across the project's prod object tables. */
  rowCount: number;
  /** Plan limit: records per project. */
  maxRecords: number;

  constructor(rowCount: number, maxRecords: number) {
    this.rowCount = rowCount;
    this.maxRecords = maxRecords;
  }
}

export class TeamUsageDto {
  /** Number of projects the team currently owns. */
  projectCount: number;
  /** The team's plan and its project limit. */
  plan: PlanTier;
  maxProjects: number;

  constructor(projectCount: number, plan: PlanTier, maxProjects: number) {
    this.projectCount = projectCount;
    this.plan = plan;
    this.maxProjects = maxProjects;
  }
}

export type UsageGranularity = "minute" | "hour" | "day";

export interface UsageTimelineBucket {
  /** ISO timestamp — start of the bucket (UTC). */
  bucket: string;
  count: number;
}

/** Run volume over time for a project — the data behind a traffic chart. */
export class UsageTimelineDto {
  granularity: UsageGranularity;
  from: string;
  to: string;
  /** Only non-empty buckets, ascending. Zero-fill is a frontend concern. */
  buckets: UsageTimelineBucket[];

  constructor(
    granularity: UsageGranularity,
    from: Date,
    to: Date,
    buckets: UsageTimelineBucket[],
  ) {
    this.granularity = granularity;
    this.from = from.toISOString();
    this.to = to.toISOString();
    this.buckets = buckets;
  }
}
