"use client";

import { Code2, Database } from "lucide-react";
import type { CanvasStepNode } from "./canvas-tree";

interface MinimapProps {
  stepNodes: CanvasStepNode[];
  selectedStepOutput: string | null;
  highlightedStepId: string | null;
  onSelectStep: (stepId: string) => void;
  onHighlightStep: (stepId: string | null) => void;
}

/**
 * Right-edge outline of every step in the action; each row is a clickable
 * button that selects + scrolls (delegated by the canvas) and highlights on
 * hover. Lives outside the scrollable canvas region so it stays visible
 * while the user moves through long actions.
 */
export function Minimap({
  stepNodes,
  selectedStepOutput,
  highlightedStepId,
  onSelectStep,
  onHighlightStep,
}: MinimapProps) {
  if (stepNodes.length === 0) return null;
  return (
    <div className="hidden h-full w-120 shrink-0 flex-col border-l border-border bg-background/95 lg:flex">
      <div className="border-b border-border px-4 py-3 text-xs uppercase tracking-wider text-muted-foreground">
        Outline
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto px-2 py-2">
        {stepNodes.map((node, index) => {
          const isDb =
            node.step.kind === "command" && node.step.ref.startsWith("DB_");
          const Icon = isDb ? Database : Code2;
          const isSelected = selectedStepOutput === node.id;
          const isHighlighted = highlightedStepId === node.id;
          return (
            <button
              key={`${node.id}-${index}`}
              type="button"
              onClick={() => onSelectStep(node.id)}
              onMouseEnter={() => onHighlightStep(node.id)}
              onMouseLeave={() => onHighlightStep(null)}
              className={`flex w-full items-center gap-2 truncate rounded-md px-2.5 py-1.5 text-left font-mono text-[12.5px] transition-colors ${
                isSelected || isHighlighted
                  ? "bg-primary-soft text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title={node.step.kind === "command" ? node.step.ref : undefined}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isDb ? "text-primary" : "text-muted-foreground"
                }`}
              />
              <span className="truncate">{node.id}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
