import { cn } from "@/lib/utils";

type RunStatus = "success" | "consumer_error" | "internal_error";
type StepStatus = "success" | "command_error" | "internal_error";

const RUN_LABEL: Record<RunStatus, string> = {
  success: "success",
  consumer_error: "consumer error",
  internal_error: "internal error",
};

const RUN_CLASS: Record<RunStatus, string> = {
  success: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  consumer_error: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  internal_error: "bg-destructive/10 text-destructive border-destructive/20",
};

const STEP_LABEL: Record<StepStatus, string> = {
  success: "ok",
  command_error: "cmd error",
  internal_error: "internal",
};

const STEP_CLASS: Record<StepStatus, string> = {
  success: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  command_error: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  internal_error: "bg-destructive/10 text-destructive border-destructive/20",
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] leading-none",
        RUN_CLASS[status],
      )}
    >
      {RUN_LABEL[status]}
    </span>
  );
}

export function StepStatusBadge({ status }: { status: StepStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] leading-none",
        STEP_CLASS[status],
      )}
    >
      {STEP_LABEL[status]}
    </span>
  );
}
