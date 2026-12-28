import { Inject, Injectable } from '@nestjs/common';
import type { Collection, MongoClient } from 'mongodb';
import type {
  StepLogEntry,
  RunStatus,
} from 'src/modules/run-log/run-log.types';
import {
  MONGO_CLIENT,
  MONGO_DB_NAME,
  RUN_LOGS_COLLECTION,
} from './mongo.constants';

export interface RunLogDocument {
  _id: string;
  runId: string;
  teamId: string;
  projectId: string;
  actionId: string;
  source: string;
  env: string;
  status: RunStatus;
  startedAt: Date;
  durationMs: number;
  inputs: Record<string, unknown>;
  steps: StepLogEntry[];
  consumerError: { code: string; message: string } | null;
  internalError: { code: string; message: string; stack?: string } | null;
}

@Injectable()
export class MongoService {
  constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient) {}

  get runLogs(): Collection<RunLogDocument> {
    return this.client
      .db(MONGO_DB_NAME)
      .collection<RunLogDocument>(RUN_LOGS_COLLECTION);
  }
}
