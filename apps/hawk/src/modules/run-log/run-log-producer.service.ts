import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  RUN_LOG_QUEUE,
  RUN_LOG_JOB,
  type RunLogJobData,
} from './run-log.types';

@Injectable()
export class RunLogProducerService {
  constructor(@InjectQueue(RUN_LOG_QUEUE) private readonly queue: Queue) {}

  async enqueue(data: RunLogJobData): Promise<void> {
    await this.queue.add(RUN_LOG_JOB, data, {
      removeOnComplete: 100,
      removeOnFail: 500,
    });
  }
}
