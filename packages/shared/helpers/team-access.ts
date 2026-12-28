import type { SubscriptionStatus } from "@calamo/db";
import { assertNever } from "./assert-never";
import { TRIAL_DAYS } from "./plan-limits";

export type TeamAccessGrant = "ACTIVE" | "TRIAL";
export type TeamAccessBlock =
  | "TRIAL_EXPIRED"
  | "PAYMENT_OVERDUE"
  | "BILLING_UNSET"
  | "SUBSCRIPTION_INACTIVE";

export type TeamAccessResult =
  | { hasAccess: true; via: TeamAccessGrant }
  | { hasAccess: false; reason: TeamAccessBlock };

/**
 * Statuses with a live Stripe subscription manageable in the billing portal.
 * Drives the checkout anti-duplicate guard (backend) and the Manage-vs-Subscribe
 * choice (frontend). PAUSED is excluded — a paused subscription isn't managed in
 * the portal.
 */
/**
 * Statuses with a live Stripe subscription manageable in the billing portal.
 * PAUSED and plan-transition statuses are excluded — those are not resolved
 * via the portal.
 */
export const MANAGED_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  "ACTIVE",
  "PAST_DUE",
];

/**
 * Statuses where a live Stripe subscription exists. Used to block a second
 * checkout — superset of MANAGED, includes plan-transition states.
 */
export const LIVE_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  "ACTIVE",
  "PAST_DUE",
  "PENDING_MOVING_TO_PRO",
  "PENDING_MOVING_TO_BASE",
  "ERROR_MOVING_TO_PRO",
  "ERROR_MOVING_TO_BASE",
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Moment the trial lapses: trialStartedAt + TRIAL_DAYS. */
export function trialExpiresAt(trialStartedAt: Date): Date {
  return new Date(trialStartedAt.getTime() + TRIAL_DAYS * DAY_MS);
}

export function isTrialActive(
  trialStartedAt: Date,
  now: Date = new Date(),
): boolean {
  return now < trialExpiresAt(trialStartedAt);
}

/**
 * Decides whether a team may use the data-plane, from its subscription status
 * and trial window. Pure — the caller persists any TRIAL_EXPIRED transition and
 * throws the appropriate error. Shared so hawk (enforcement) and macaw (banners)
 * agree on one definition of "has access".
 */
export function checkTeamAccess(
  team: { subscriptionStatus: SubscriptionStatus; trialStartedAt: Date | null },
  now: Date = new Date(),
): TeamAccessResult {
  switch (team.subscriptionStatus) {
    case "ACTIVE":
      return { hasAccess: true, via: "ACTIVE" };
    case "TRIALING":
      if (team.trialStartedAt && isTrialActive(team.trialStartedAt, now)) {
        return { hasAccess: true, via: "TRIAL" };
      }
      return { hasAccess: false, reason: "TRIAL_EXPIRED" };
    case "TRIAL_EXPIRED":
      return { hasAccess: false, reason: "TRIAL_EXPIRED" };
    case "PAST_DUE":
      return { hasAccess: false, reason: "PAYMENT_OVERDUE" };
    case "BILLING_AND_TRIAL_UNSET":
      return { hasAccess: false, reason: "BILLING_UNSET" };
    case "PAUSED":
    case "CANCELED":
    case "UNPAID":
    case "INCOMPLETE":
    case "INCOMPLETE_EXPIRED":
      return { hasAccess: false, reason: "SUBSCRIPTION_INACTIVE" };
    case "PENDING_MOVING_TO_PRO":
    case "PENDING_MOVING_TO_BASE":
    case "ERROR_MOVING_TO_PRO":
    case "ERROR_MOVING_TO_BASE":
      return { hasAccess: true, via: "ACTIVE" };
    default:
      return assertNever(team.subscriptionStatus);
  }
}
