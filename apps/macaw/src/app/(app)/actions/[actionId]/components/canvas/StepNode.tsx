"use client";

import { forwardRef } from "react";
import { Database, Code2, Zap } from "lucide-react";
import type { StepDto } from "@calamo/shared";
import { RefPill } from "./RefPill";

export interface StepNodeProps {
  step: StepDto;
  order: number;
  unused: boolean;
  /** "Returns: <type>" tooltip; absent when the type can't be derived. */
  returnTypeLabel?: string;
  selected: boolean;
  highlighted: boolean;
  /** Step ids keyed by output name; lets ref pills resolve their target. */
  outputIndex: Map<string, string>;
  onSelect: () => void;
  onRefHover: (stepId: string | null) => void;
  onRefActivate: (stepId: string) => void;
}

function isRefValue(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("ref.");
}

function resolveRefTargetId(
  refStr: string,
  outputIndex: Map<string, string>,
): string | null {
  const parts = refStr.split(".");
  if (parts[1] !== "outputs") return null;
  const outputName = parts[2];
  if (!outputName) return null;
  return outputIndex.get(outputName) ?? null;
}

function summarizeLiteral(value: unknown): string {
  if (typeof value === "string") return `"${value}"`;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value)) return `[…]`;
  return "{…}";
}

/**
 * Standalone step card; placed by the parent canvas via vertical auto-layout.
 * Forwards a ref so the canvas can scroll the card into view when a sibling
 * step's ref pill points at it.
 */
export const StepNode = forwardRef<HTMLDivElement, StepNodeProps>(
  function StepNode(
    {
      step,
      order,
      unused,
      returnTypeLabel,
      selected,
      highlighted,
      outputIndex,
      onSelect,
      onRefHover,
      onRefActivate,
    },
    ref,
  ) {
    const isCommand = step.kind === "command";
    const isDb = isCommand && step.ref.startsWith("DB_");
    const Icon = isDb ? Database : isCommand ? Code2 : Zap;
    const argEntries = Object.entries(step.args ?? {}).slice(0, 3);

    return (
      <div
        ref={ref}
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect();
          }
        }}
        title={returnTypeLabel ? `Returns: ${returnTypeLabel}` : undefined}
        className={`relative w-80 cursor-pointer select-none rounded-lg border bg-card text-card-foreground shadow-sm transition-shadow hover:shadow-md ${
          isDb ? "border-primary/40" : "border-border"
        } ${selected || highlighted ? "ring-2 ring-primary" : ""}`}
      >
        <span
          title={`Runs at step ${order}`}
          className="absolute -left-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground shadow"
        >
          {order}
        </span>
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <div className="flex items-center gap-1.5 truncate">
            <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate font-mono text-[12.5px] font-medium">
              {step.ref}
            </span>
            {unused && (
              <span
                title="Output is not referenced by any other step"
                className="ml-1 shrink-0 rounded bg-muted px-1 py-0.5 font-mono text-[9px] uppercase text-muted-foreground"
              >
                unused
              </span>
            )}
          </div>
          <span className="ml-2 inline-flex items-center rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[10px] text-foreground">
            → {step.output || "—"}
          </span>
        </div>
        <div className="space-y-1 px-3 py-2">
          {argEntries.length === 0 ? (
            <div className="font-mono text-[11px] text-muted-foreground">
              no args
            </div>
          ) : (
            argEntries.map(([key, value]) => (
              <div
                key={key}
                className="flex items-baseline gap-1 truncate font-mono text-[11px]"
              >
                <span className="text-muted-foreground">{key}:</span>
                {isRefValue(value) ? (
                  <RefPill
                    refStr={value}
                    targetStepId={resolveRefTargetId(value, outputIndex)}
                    onHover={onRefHover}
                    onActivate={onRefActivate}
                  />
                ) : (
                  <span className="truncate text-foreground">
                    {summarizeLiteral(value)}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  },
);
