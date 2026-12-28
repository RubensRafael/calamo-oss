import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { PlanMigrationService } from './plan-migration.service';
import { TO_NEON_QUEUE, type MigrationJobData } from './plan-migration.types';

@Processor(TO_NEON_QUEUE, { concurrency: 3 })
export class PlanMigrationToNeonWorkerService extends WorkerHost {
  private readonly logger = new Logger(PlanMigrationToNeonWorkerService.name);

  constructor(private readonly migration: PlanMigrationService) {
    super();
  }

  async process(job: Job<MigrationJobData>): Promise<void> {
    const { teamId } = job.data;
    this.logger.log(`Starting BASE→PRO migration for team ${teamId}`);
    await this.migration.migrateToNeon(teamId);
  }

  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<MigrationJobData> | undefined,
    err: Error,
  ): Promise<void> {
    if (!job) return;
    const isLastAttempt = job.attemptsMade >= (job.opts.attempts ?? 1);
    if (!isLastAttempt) return;
    await this.migration.setTeamAndProjectsStuck(job.data.teamId, err);
  }
}
