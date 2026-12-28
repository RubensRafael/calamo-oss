import type { Project, TeamMigrationStatus } from "@calamo/db";

export class ProjectResponseDto {
  id: string;
  slug: string;
  teamId: string;
  migrationStatus: TeamMigrationStatus;
  createdAt: string;
  updatedAt: string;

  constructor(data: Project) {
    this.id = data.id;
    this.slug = data.slug;
    this.teamId = data.teamId;
    this.migrationStatus = data.migrationStatus;
    this.createdAt = data.createdAt.toISOString();
    this.updatedAt = data.updatedAt.toISOString();
  }
}
