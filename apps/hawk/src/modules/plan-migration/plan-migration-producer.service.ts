import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  MIGRATION_JOB,
  TO_NEON_QUEUE,
  TO_SHARED_QUEUE,
  type MigrationJobData,
} from './plan-migration.types';

@Injectable()
export class PlanMigrationProducerService {
  constructor(
    @InjectQueue(TO_NEON_QUEUE) private readonly toNeonQueue: Queue,
    @InjectQueue(TO_SHARED_QUEUE) private readonly toSharedQueue: Queue,
  ) {}

  async enqueueMigrateToNeon(data: MigrationJobData): Promise<void> {
    await this.toNeonQueue.add(MIGRATION_JOB, data, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 10_000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
  }

  async enqueueMigrateToShared(data: MigrationJobData): Promise<void> {
    await this.toSharedQueue.add(MIGRATION_JOB, data, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 10_000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
  }
}
