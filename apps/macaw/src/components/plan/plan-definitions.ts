import type { PlanTier } from "@calamo/db";

export interface PlanDefinition {
  plan: PlanTier;
  name: string;
  price: string;
  blurb: string;
  features: string[];
  /** Short note shown below the CTA on the landing page hero. Only set for plans with a trial. */
  heroNote?: string;
}

export const PLAN_DEFINITIONS: PlanDefinition[] = [
  {
    plan: "BASE",
    name: "Base",
    price: "$19/mo",
    blurb: "7-day free trial. For getting started.",
    heroNote: "No credit card required. BASE plan, 7-day trial.",
    features: [
      "1 project",
      "3,000 runs / month",
      "1,000 rows",
      "60 requests / minute",
      "MCP server + AI assistant",
    ],
  },
  {
    plan: "PRO",
    name: "Pro",
    price: "$49/mo",
    blurb: "For production workloads with dedicated databases.",
    features: [
      "2 projects (+$25/mo each extra)",
      "20,000 runs / month (+$0.005 each extra)",
      "100,000 rows (+$0.0002 each extra)",
      "300 requests / minute",
      "Dedicated database",
      "Run logs (30 days)",
    ],
  },
];

export const PLAN_DEFINITION_MAP: Record<PlanTier, PlanDefinition> =
  Object.fromEntries(PLAN_DEFINITIONS.map((def) => [def.plan, def])) as Record<
    PlanTier,
    PlanDefinition
  >;

export const EXTRA_PROJECT_NOTE = "+$25/mo each extra project";

// Ordered lowest → highest. Add new tiers here to keep upgrade/downgrade detection generic.
const PLAN_RANK: Record<PlanTier, number> = { BASE: 0, PRO: 1 };

export function isDowngrade(from: PlanTier, to: PlanTier): boolean {
  return PLAN_RANK[to] < PLAN_RANK[from];
}
