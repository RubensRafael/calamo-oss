"use client";

import { forwardRef } from "react";
import { CornerDownLeft, GitBranch, Repeat } from "lucide-react";

interface ControlCardProps {
  variant: "if" | "for_each" | "return";
  /** For `if`: the boolean condition; `for_each`: the iterable; `return`: the value. */
  expression: string;
  /** Output binding shown only for `for_each` (e.g., the iterator var). */
  binding?: string;
  selected: boolean;
  highlighted: boolean;
  onSelect: () => void;
}

const VARIANT_LABEL: Record<ControlCardProps["variant"], string> = {
  if: "if",
  for_each: "for_each",
  return: "return",
};

const VARIANT_ICON = {
  if: GitBranch,
  for_each: Repeat,
  return: CornerDownLeft,
} as const;

/**
 * Card for a flow-control node (`if`, `for_each`, `return`). Shares the
 * 240px width of step cards but uses the primary-soft accent and the
 * keyword-first layout to read clearly inside branch columns / loop frames.
 */
export const ControlCard = forwardRef<HTMLDivElement, ControlCardProps>(
  function ControlCard(
    { variant, expression, binding, selected, highlighted, onSelect },
    ref,
  ) {
    const Icon = VARIANT_ICON[variant];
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
        className={`w-80 cursor-pointer select-none rounded-lg border border-primary/50 bg-primary-soft/40 px-3 py-2 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${
          selected || highlighted ? "ring-2 ring-primary ring-offset-1" : ""
        }`}
      >
        <div className="flex items-center gap-1.5">
          <Icon className="h-3 w-3 shrink-0 text-primary" />
          <span className="font-mono text-[12.5px] font-semibold text-foreground">
            {VARIANT_LABEL[variant]}
          </span>
          {binding && (
            <span className="ml-auto font-mono text-[10.5px] text-muted-foreground">
              → {binding}
            </span>
          )}
        </div>
        <div className="mt-1 truncate font-mono text-[11px] text-foreground">
          {expression}
        </div>
      </div>
    );
  },
);
