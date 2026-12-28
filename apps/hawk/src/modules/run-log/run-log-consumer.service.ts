import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { createId } from '@paralleldrive/cuid2';
import { MongoService } from 'src/modules/mongo/mongo.service';
import { RUN_LOG_QUEUE, type RunLogJobData } from './run-log.types';

@Processor(RUN_LOG_QUEUE, { concurrency: 5 })
export class RunLogConsumerService extends WorkerHost {
  private readonly logger = new Logger(RunLogConsumerService.name);

  constructor(private readonly mongo: MongoService) {
    super();
  }

  async process(job: Job<RunLogJobData>): Promise<void> {
    const data = job.data;
    await this.mongo.runLogs.insertOne({
      _id: createId(),
      runId: data.runId,
      teamId: data.teamId,
      projectId: data.projectId,
      actionId: data.actionId,
      source: data.source,
      env: data.env,
      status: data.status,
      startedAt: new Date(data.startedAt),
      durationMs: data.durationMs,
      inputs: data.inputs,
      steps: data.steps,
      consumerError: data.consumerError,
      internalError: data.internalError,
    });
  }
}
