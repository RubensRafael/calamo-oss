export class RunStepErrorDto {
  code: string;
  message: string;

  constructor(data: { code: string; message: string }) {
    this.code = data.code;
    this.message = data.message;
  }
}

export class RunStepDto {
  index: number;
  kind: string;
  ref: string;
  status: "success" | "command_error" | "internal_error";
  durationMs: number;
  output: unknown;
  truncated: boolean;
  error: RunStepErrorDto | null;

  constructor(data: {
    index: number;
    kind: string;
    ref: string;
    status: "success" | "command_error" | "internal_error";
    durationMs: number;
    output: unknown;
    truncated: boolean;
    error: { code: string; message: string } | null;
  }) {
    this.index = data.index;
    this.kind = data.kind;
    this.ref = data.ref;
    this.status = data.status;
    this.durationMs = data.durationMs;
    this.output = data.output;
    this.truncated = data.truncated;
    // Redact internal error details — only command errors are safe to surface.
    this.error =
      data.error && data.status !== "internal_error"
        ? new RunStepErrorDto(data.error)
        : data.error
          ? new RunStepErrorDto({ code: "INTERNAL_ERROR", message: "An internal error occurred" })
          : null;
  }
}

export class RunLogResponseDto {
  id: string;
  runId: string;
  projectId: string;
  actionId: string;
  source: string;
  env: string;
  status: "success" | "consumer_error" | "internal_error";
  startedAt: string;
  durationMs: number;
  inputs: Record<string, unknown>;
  steps: RunStepDto[];
  consumerError: { code: string; message: string } | null;

  constructor(data: {
    _id: string;
    runId: string;
    projectId: string;
    actionId: string;
    source: string;
    env: string;
    status: "success" | "consumer_error" | "internal_error";
    startedAt: Date;
    durationMs: number;
    inputs: Record<string, unknown>;
    steps: {
      index: number;
      kind: string;
      ref: string;
      status: "success" | "command_error" | "internal_error";
      durationMs: number;
      output: unknown;
      truncated: boolean;
      error: { code: string; message: string } | null;
    }[];
    consumerError: { code: string; message: string } | null;
  }) {
    this.id = data._id;
    this.runId = data.runId;
    this.projectId = data.projectId;
    this.actionId = data.actionId;
    this.source = data.source;
    this.env = data.env;
    this.status = data.status;
    this.startedAt = data.startedAt.toISOString();
    this.durationMs = data.durationMs;
    this.inputs = data.inputs;
    this.steps = data.steps.map((step) => new RunStepDto(step));
    this.consumerError = data.consumerError;
  }
}

export class RunLogListResponseDto {
  items: RunLogResponseDto[];
  total: number;
  page: number;
  pageSize: number;

  constructor(data: {
    items: RunLogResponseDto[];
    total: number;
    page: number;
    pageSize: number;
  }) {
    this.items = data.items;
    this.total = data.total;
    this.page = data.page;
    this.pageSize = data.pageSize;
  }
}
