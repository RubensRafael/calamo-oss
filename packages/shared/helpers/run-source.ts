import type { RunSource } from "@calamo/db";

/**
 * Sources that represent the customer's end-user / integration traffic. Derived
 * from `RunSource` so renaming a value there breaks here; a brand-new source is
 * non-consumer by default (allowlist) until added explicitly.
 */
export type ConsumerRunSource = Extract<RunSource, "API" | "END_USER" | "MCP">;

/**
 * Consumer traffic = runs the customer's end-users / integrations drive through
 * the dynamic API. This is what the plan run-limit and the Stripe overage meter
 * count — `DASHBOARD` (owner testing in the UI) and `INTERNAL` (nested/engine
 * calls) are not billable usage.
 */
export function isConsumerSource(
  source: RunSource,
): source is ConsumerRunSource {
  return source === "API" || source === "END_USER" || source === "MCP";
}
