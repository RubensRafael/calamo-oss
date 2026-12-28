import type { PlanTier } from '@calamo/db';

/**
 * Metadata we attach to both the Checkout Session and the Subscription so
 * webhook handlers (which receive only the Stripe object) can map back to the
 * team and the plan that was purchased. Stripe stores all metadata values as
 * strings; `plan` is a `PlanTier` serialized as-is.
 */
export type BillingMetadata = {
  teamId: string;
  plan: PlanTier;
  // Index signature keeps the shape assignable to Stripe's MetadataParam.
  [key: string]: string;
};

/**
 * Reads our metadata off a Stripe object (session or subscription). Returns the
 * strict shape so callers use `.teamId`/`.plan` safely, or null when a required
 * key is absent (e.g. an object created outside our checkout flow).
 */
export function readBillingMetadata(
  raw: Record<string, string> | null,
): BillingMetadata | null {
  const teamId = raw?.teamId;
  const plan = raw?.plan as PlanTier | undefined;
  if (!teamId || !plan) return null;
  return { teamId, plan };
}
