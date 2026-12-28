import type { PlanTier } from "@calamo/db";

export class CheckoutSessionResponseDto {
  /** Stripe hosted checkout URL to redirect the user to. */
  url: string;

  constructor(url: string) {
    this.url = url;
  }
}

export class PortalSessionResponseDto {
  /** Stripe billing portal URL to redirect the user to. */
  url: string;

  constructor(url: string) {
    this.url = url;
  }
}

export class FulfillCheckoutResponseDto {
  /** `fulfilled` once the subscription is active; `pending` while payment settles. */
  status: "fulfilled" | "pending";
  /** The plan now active on the team, or null if not yet fulfilled. */
  plan: PlanTier | null;
  /** The team this checkout belongs to. */
  teamId: string;

  constructor(status: "fulfilled" | "pending", plan: PlanTier | null, teamId: string) {
    this.status = status;
    this.plan = plan;
    this.teamId = teamId;
  }
}

export class ChangePlanResponseDto {
  /**
   * The plan being switched to. The DB update happens asynchronously via
   * `customer.subscription.updated` — this value is what was requested.
   */
  plan: PlanTier;

  constructor(plan: PlanTier) {
    this.plan = plan;
  }
}
