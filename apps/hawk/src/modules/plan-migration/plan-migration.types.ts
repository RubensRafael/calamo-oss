import type { TeamMigrationStatus } from '@calamo/db';

export const TO_NEON_QUEUE = 'migrations-to-neon';
export const TO_SHARED_QUEUE = 'migrations-to-shared';
export const MIGRATION_JOB = 'migrate-project';

export interface MigrationJobData {
  teamId: string;
}

/** Returns true when the project is in a blocking migration state (MIGRATING or STUCK). */
export function isProjectMigrating(
  status: TeamMigrationStatus | null | undefined,
): status is Exclude<TeamMigrationStatus, 'IDLE'> {
  return status != null && status !== 'IDLE';
}
