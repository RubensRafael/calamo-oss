import type { PlanTier, SubscriptionStatus, Team, TeamMigrationStatus } from "@calamo/db";

export class TeamResponseDto {
  id: string;
  name: string;
  slug: string;
  plan: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  migrationStatus: TeamMigrationStatus;
  /** Null for plans created without a trial (PRO before checkout). */
  trialStartedAt: string | null;
  createdAt: string;
  updatedAt: string;

  constructor(team: Team) {
    this.id = team.id;
    this.name = team.name;
    this.slug = team.slug;
    this.plan = team.plan;
    this.subscriptionStatus = team.subscriptionStatus;
    this.migrationStatus = team.migrationStatus;
    this.trialStartedAt = team.trialStartedAt?.toISOString() ?? null;
    this.createdAt = team.createdAt.toISOString();
    this.updatedAt = team.updatedAt.toISOString();
  }
}
