export type StepStatus = 'success' | 'command_error' | 'internal_error';

export interface StepLogEntry {
  index: number;
  kind: string;
  ref: string;
  status: StepStatus;
  durationMs: number;
  output: unknown;
  truncated: boolean;
  error: { code: string; message: string } | null;
}

export type RunStatus = 'success' | 'consumer_error' | 'internal_error';

export interface RunLogJobData {
  runId: string;
  teamId: string;
  projectId: string;
  actionId: string;
  source: string;
  env: string;
  status: RunStatus;
  startedAt: number;
  durationMs: number;
  inputs: Record<string, unknown>;
  steps: StepLogEntry[];
  consumerError: { code: string; message: string } | null;
  internalError: { code: string; message: string; stack?: string } | null;
}

export const RUN_LOG_QUEUE = 'run-log';
export const RUN_LOG_JOB = 'write-run-log';

/** 16 KB cap on step output. */
export const STEP_OUTPUT_SIZE_LIMIT = 16 * 1024;
