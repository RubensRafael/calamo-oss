import type { PlanTier } from "@calamo/db";

export interface PlanLimits {
  /** Per team. */
  maxProjects: number;
  /** Per project. */
  maxRecordsPerProject: number;
  /** Per project, per month — counts only consumer runs (API / END_USER / MCP). */
  maxRunsPerMonthPerProject: number;
  /** Per project, per month on the staging env — same for all tiers (guard, not a differentiator). */
  maxRunsPerMonthStaging: number;
  /** Per project, per minute — synchronous burst guard over all dynamic-API traffic. */
  maxRequestsPerMinute: number;
}

/**
 * Limits per tier. Placeholder values — calibrate at pricing time. A new tier
 * must add an entry here (the `Record<PlanTier, …>` makes omission a compile
 * error), keeping enforcement and the dashboard on one source of truth.
 */
export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  BASE: {
    maxProjects: 1,
    maxRecordsPerProject: 1_000,
    maxRunsPerMonthPerProject: 3_000,
    maxRunsPerMonthStaging: 1_000,
    maxRequestsPerMinute: 60,
  },
  PRO: {
    maxProjects: 2,
    maxRecordsPerProject: 100_000,
    maxRunsPerMonthPerProject: 20_000,
    maxRunsPerMonthStaging: 1_000,
    maxRequestsPerMinute: 300,
  },
};

export function planLimits(plan: PlanTier): PlanLimits {
  return PLAN_LIMITS[plan];
}

/** How often staging schemas are wiped. Used by the clear job and the UI tooltip. */
export const STAGING_RESET_DAYS = 7;

/** Duration of the BASE trial period in days. */
export const TRIAL_DAYS = 7;
