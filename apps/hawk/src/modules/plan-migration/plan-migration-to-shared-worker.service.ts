import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { PlanMigrationService } from './plan-migration.service';
import { TO_SHARED_QUEUE, type MigrationJobData } from './plan-migration.types';

@Processor(TO_SHARED_QUEUE, { concurrency: 1 })
export class PlanMigrationToSharedWorkerService extends WorkerHost {
  private readonly logger = new Logger(PlanMigrationToSharedWorkerService.name);

  constructor(private readonly migration: PlanMigrationService) {
    super();
  }

  async process(job: Job<MigrationJobData>): Promise<void> {
    const { teamId } = job.data;
    this.logger.log(`Starting PRO→BASE migration for team ${teamId}`);
    await this.migration.migrateToShared(teamId);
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
