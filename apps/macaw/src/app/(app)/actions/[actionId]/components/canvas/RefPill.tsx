"use client";

interface RefPillProps {
  refStr: string;
  /** Step id to scroll/highlight when interacted with. Null for inputs and unknown targets. */
  targetStepId: string | null;
  onHover: (stepId: string | null) => void;
  onActivate: (stepId: string) => void;
}

/**
 * Renders a `ref.outputs.X.field` (or `ref.inputs.name`) value as a clickable
 * pill. Hover highlights the source step in the canvas; click scrolls to it
 * and selects it. Non-interactive when the source isn't a step (inputs, or
 * dangling output references).
 */
export function RefPill({
  refStr,
  targetStepId,
  onHover,
  onActivate,
}: RefPillProps) {
  const display = refStr.replace(/^ref\./, "");
  const interactive = targetStepId !== null;

  return (
    <button
      type="button"
      disabled={!interactive}
      onClick={(event) => {
        event.stopPropagation();
        if (targetStepId) onActivate(targetStepId);
      }}
      onMouseEnter={() => {
        if (targetStepId) onHover(targetStepId);
      }}
      onMouseLeave={() => onHover(null)}
      title={refStr}
      className={`inline-flex max-w-full items-center truncate rounded-sm border px-1 py-0 font-mono text-[10.5px] transition-colors ${
        interactive
          ? "cursor-pointer border-primary/40 bg-primary-soft text-foreground hover:border-primary"
          : "cursor-default border-border bg-muted text-muted-foreground"
      }`}
    >
      {display}
    </button>
  );
}
