"use client";

import type { ActionResponseDto, RunLogResponseDto, RunStepDto } from "@calamo/shared";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { RunStatusBadge, StepStatusBadge } from "./StatusBadge";
import { formatDuration, formatDatetime } from "../log-utils";

export function LogDetailSheet({
  log,
  action,
  onClose,
}: {
  log: RunLogResponseDto | null;
  action: ActionResponseDto | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={log !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col overflow-y-auto sm:max-w-2xl">
        {log && (
          <>
            <SheetHeader className="mb-4">
              <SheetTitle className="font-mono text-[13px]">
                {action?.name ?? log.actionId}
              </SheetTitle>
              <div className="flex flex-wrap gap-3 pt-1 text-[12px] text-muted-foreground">
                <RunStatusBadge status={log.status} />
                <span>{formatDatetime(log.startedAt)}</span>
                <span>{formatDuration(log.durationMs)}</span>
                <span className="uppercase">{log.source}</span>
              </div>
            </SheetHeader>

            {action && (
              <section className="mb-4">
                <div className="mb-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                  Action
                </div>
                <div className="rounded-md border bg-muted/40 px-3 py-2.5 font-mono text-[12px]">
                  {action.type === "route" && action.method && action.path && (
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
                        {action.method}
                      </span>
                      <span className="text-foreground">{action.path}</span>
                    </div>
                  )}
                  {action.inputs.length > 0 && (
                    <div className="space-y-0.5">
                      {action.inputs.map((input) => {
                        const required = input.primitiveInputValidation?.required ?? false;
                        return (
                          <div key={input.name} className="flex items-center gap-2 text-[11.5px]">
                            <span className="text-foreground">{input.name}</span>
                            <span className="text-muted-foreground">{input.type}</span>
                            <span className={required ? "text-amber-500" : "text-muted-foreground/50"}>
                              {required ? "required" : "optional"}
                            </span>
                            {input.primitiveSourceConfig && (
                              <span className="text-muted-foreground/60">
                                ← {input.primitiveSourceConfig.source}:{input.primitiveSourceConfig.target}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}

            {Object.keys(log.inputs).length > 0 && (
              <section className="mb-4">
                <div className="mb-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                  Inputs
                </div>
                <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-[11.5px] text-foreground">
                  {JSON.stringify(log.inputs, null, 2)}
                </pre>
              </section>
            )}

            {log.consumerError && log.steps.length === 0 && (
              <section className="mb-4">
                <div className="mb-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                  Error
                </div>
                <div className="rounded border border-amber-500/20 bg-amber-500/5 p-3 font-mono text-[12px]">
                  <span className="font-semibold text-amber-600">
                    {log.consumerError.code}
                  </span>
                  <span className="ml-2 text-foreground">
                    {log.consumerError.message}
                  </span>
                </div>
              </section>
            )}

            <section>
              <div className="mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">
                Steps · {log.steps.length}
              </div>
              <div className="space-y-2">
                {log.steps.map((step) => (
                  <StepCard key={step.index} step={step} />
                ))}
              </div>
            </section>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function StepCard({ step }: { step: RunStepDto }) {
  return (
    <div className="rounded-md border bg-card p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          #{step.index + 1}
        </span>
        <StepStatusBadge status={step.status} />
        <span className="flex-1 truncate font-mono text-[12.5px] text-foreground">
          {step.ref}
        </span>
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
          {formatDuration(step.durationMs)}
        </span>
      </div>

      {step.error && (
        <div className="mb-2 rounded border border-destructive/20 bg-destructive/5 p-2 font-mono text-[11.5px] text-destructive">
          <span className="font-semibold">{step.error.code}</span>
          {" · "}
          {step.error.message}
        </div>
      )}

      {step.output !== null && step.output !== undefined && (
        <pre className="overflow-x-auto rounded bg-muted p-2 font-mono text-[11px] text-foreground">
          {typeof step.output === "string"
            ? step.output
            : JSON.stringify(step.output, null, 2)}
          {step.truncated && (
            <span className="block text-muted-foreground">… (truncated)</span>
          )}
        </pre>
      )}
    </div>
  );
}
