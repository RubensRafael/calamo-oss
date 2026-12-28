"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { GitBranch } from "lucide-react";
import type { ActionInputDto } from "@calamo/shared";
import { ControlCard } from "./ControlCard";
import { InputsNode } from "./InputsNode";
import { Minimap } from "./Minimap";
import { StepNode } from "./StepNode";
import {
  flattenCanvasTree,
  type CanvasNode,
  type CanvasStepNode,
} from "./canvas-tree";
import { DRAG_MIME_COMMAND } from "./drag";

export type SequenceBranch = "condition" | "then" | "else" | "body";

interface ActionCanvasProps {
  inputs: ActionInputDto[];
  nodes: CanvasNode[];
  selectedStepOutput: string | null;
  onSelectStep: (stepId: string | null) => void;
  onDropCommand: (commandRef: string) => void;
  onDropToSequence: (sequenceNodeId: string, branch: SequenceBranch, commandRef: string, commandKind: "command" | "action") => void;
  hideOutline?: boolean;
}

interface NodeRenderProps {
  node: CanvasNode;
  selectedStepOutput: string | null;
  highlightedStepId: string | null;
  outputIndex: Map<string, string>;
  cardRefs: React.RefObject<Map<string, HTMLDivElement | null>>;
  onSelect: (stepId: string) => void;
  onHover: (stepId: string | null) => void;
  onActivate: (stepId: string) => void;
  onDropToSequence: (sequenceNodeId: string, branch: SequenceBranch, commandRef: string, commandKind: "command" | "action") => void;
}

/**
 * Top-to-bottom auto-laid-out flowchart. Vertical stack with parallel
 * columns at branch points and indented frames for loop bodies. No pan/zoom,
 * no drag-to-position — composition lives in drawers.
 */
export function ActionCanvas({
  inputs,
  nodes,
  selectedStepOutput,
  onSelectStep,
  onDropCommand,
  onDropToSequence,
  hideOutline = false,
}: ActionCanvasProps) {
  const [highlightedStepId, setHighlightedStepId] = useState<string | null>(
    null,
  );
  const cardRefs = useRef(new Map<string, HTMLDivElement | null>());

  const stepNodesFlat = useMemo<CanvasStepNode[]>(() => {
    return flattenCanvasTree(nodes).filter(
      (node): node is CanvasStepNode => node.kind === "step",
    );
  }, [nodes]);

  const outputIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of stepNodesFlat) {
      if (node.step.output) map.set(node.step.output, node.id);
    }
    return map;
  }, [stepNodesFlat]);

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const ref = event.dataTransfer.getData(DRAG_MIME_COMMAND);
      if (!ref) return;
      onDropCommand(ref);
    },
    [onDropCommand],
  );

  const handleBackgroundClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return;
      onSelectStep(null);
    },
    [onSelectStep],
  );

  const handleActivate = useCallback(
    (stepId: string) => {
      onSelectStep(stepId);
      const card = cardRefs.current.get(stepId);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    },
    [onSelectStep],
  );

  return (
    <div className="flex h-full w-full">
      <div
        className="min-w-0 flex-1 overflow-auto bg-muted/40"
        onClick={handleBackgroundClick}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <div className="mx-auto flex w-fit min-w-136 flex-col items-center gap-3 px-6 py-6">
          <InputsNode inputs={inputs} />
          {nodes.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-background px-4 py-3 text-center font-mono text-[11.5px] text-muted-foreground">
              Drag a command from the left to start the action.
            </div>
          ) : (
            nodes.map((node) => (
              <NodeRenderer
                key={node.id}
                node={node}
                selectedStepOutput={selectedStepOutput}
                highlightedStepId={highlightedStepId}
                outputIndex={outputIndex}
                cardRefs={cardRefs}
                onSelect={onSelectStep}
                onHover={setHighlightedStepId}
                onActivate={handleActivate}
                onDropToSequence={onDropToSequence}
              />
            ))
          )}
        </div>
      </div>
      {!hideOutline && (
        <Minimap
          stepNodes={stepNodesFlat}
          selectedStepOutput={selectedStepOutput}
          highlightedStepId={highlightedStepId}
          onSelectStep={handleActivate}
          onHighlightStep={setHighlightedStepId}
        />
      )}
    </div>
  );
}

function NodeRenderer(props: NodeRenderProps) {
  const { node } = props;

  if (node.kind === "step") {
    return (
      <StepNode
        ref={(element) => {
          if (element) props.cardRefs.current.set(node.id, element);
          else props.cardRefs.current.delete(node.id);
        }}
        step={node.step}
        order={node.order}
        unused={node.unused}
        returnTypeLabel={node.returnTypeLabel}
        selected={props.selectedStepOutput === node.id}
        highlighted={props.highlightedStepId === node.id}
        outputIndex={props.outputIndex}
        onSelect={() => props.onSelect(node.id)}
        onRefHover={props.onHover}
        onRefActivate={props.onActivate}
      />
    );
  }

  if (node.kind === "if") {
    return (
      <div className="flex flex-col items-center gap-2">
        <div
          ref={(element) => {
            if (element) props.cardRefs.current.set(node.id, element);
            else props.cardRefs.current.delete(node.id);
          }}
          onClick={() => props.onSelect(node.id)}
          className={`cursor-pointer select-none space-y-3 rounded-lg border border-primary/50 bg-primary-soft/40 py-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${
            props.selectedStepOutput === node.id || props.highlightedStepId === node.id
              ? "ring-2 ring-primary ring-offset-1"
              : ""
          }`}
        >
          <div className="px-4">
            <IfLabel expression={node.condition} />
          </div>
          <div className="border-t border-primary/20 px-4 pt-3">
            <BranchColumn label="condition" branch="condition" ifNodeId={node.id} nodes={node.conditionNodes} {...props} />
          </div>
        </div>
        <div className="rounded-lg border border-border bg-primary-soft/30 p-4">
          <div className="flex items-start gap-8">
            <BranchColumn label="then" branch="then" ifNodeId={node.id} nodes={node.thenBranch} {...props} />
            <BranchColumn label="else" branch="else" ifNodeId={node.id} nodes={node.elseBranch} {...props} />
          </div>
        </div>
      </div>
    );
  }

  if (node.kind === "for_each") {
    return (
      <div className="flex flex-col items-center gap-2">
        <ControlCard
          ref={(element) => {
            if (element) props.cardRefs.current.set(node.id, element);
            else props.cardRefs.current.delete(node.id);
          }}
          variant="for_each"
          expression={node.iterable}
          binding={node.iteratorVar}
          selected={props.selectedStepOutput === node.id}
          highlighted={props.highlightedStepId === node.id}
          onSelect={() => props.onSelect(node.id)}
        />
        <BodyColumn forEachNodeId={node.id} nodes={node.body} {...props} />
        <div className="rounded-md border border-dashed border-border bg-background px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
          ↩ end loop
        </div>
      </div>
    );
  }

  // return
  return (
    <ControlCard
      ref={(element) => {
        if (element) props.cardRefs.current.set(node.id, element);
        else props.cardRefs.current.delete(node.id);
      }}
      variant="return"
      expression={node.value}
      selected={props.selectedStepOutput === node.id}
      highlighted={props.highlightedStepId === node.id}
      onSelect={() => props.onSelect(node.id)}
    />
  );
}

interface BranchColumnProps extends NodeRenderProps {
  label: string;
  branch: SequenceBranch;
  ifNodeId: string;
  nodes: CanvasNode[];
}

function BranchColumn({ label, branch, ifNodeId, nodes, ...rest }: BranchColumnProps) {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (event: React.DragEvent) => {
    setIsDragOver(false);
    event.preventDefault();
    event.stopPropagation();
    const raw = event.dataTransfer.getData(DRAG_MIME_COMMAND);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { kind: "command" | "action"; ref: string };
      rest.onDropToSequence(ifNodeId, branch, parsed.ref, parsed.kind ?? "command");
    } catch {
      // ignore malformed drops
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="rounded-md border border-primary/40 bg-background px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-wider text-foreground">
        {label}
      </div>
      {nodes.map((child) => (
        <NodeRenderer key={child.id} {...rest} node={child} />
      ))}
      <div
        onDragOver={handleDragOver}
        onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(true); }}
        onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(false); }}
        onDrop={handleDrop}
        className={`w-60 rounded-md border border-dashed px-3 py-2 text-center font-mono text-[10.5px] transition-colors ${
          isDragOver
            ? "border-primary bg-primary/5 text-primary"
            : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
        }`}
      >
        + drop here
      </div>
    </div>
  );
}

interface BodyColumnProps extends NodeRenderProps {
  forEachNodeId: string;
  nodes: CanvasNode[];
}

function BodyColumn({ forEachNodeId, nodes, ...rest }: BodyColumnProps) {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (event: React.DragEvent) => {
    setIsDragOver(false);
    event.preventDefault();
    event.stopPropagation();
    const raw = event.dataTransfer.getData(DRAG_MIME_COMMAND);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { kind: "command" | "action"; ref: string };
      rest.onDropToSequence(
        forEachNodeId,
        "body",
        parsed.ref,
        parsed.kind ?? "command",
      );
    } catch {
      // ignore malformed drops
    }
  };

  return (
    <div className="rounded-lg border border-l-2 border-primary/60 bg-primary-soft/30 px-4 py-3">
      <div className="flex flex-col items-center gap-3">
        {nodes.map((child) => (
          <NodeRenderer key={child.id} {...rest} node={child} />
        ))}
        <div
          onDragOver={handleDragOver}
          onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(true); }}
          onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragOver(false); }}
          onDrop={handleDrop}
          className={`w-60 rounded-md border border-dashed px-3 py-2 text-center font-mono text-[10.5px] transition-colors ${
            isDragOver
              ? "border-primary bg-primary/5 text-primary"
              : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
          }`}
        >
          + drop here
        </div>
      </div>
    </div>
  );
}

function IfLabel({ expression }: { expression: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <GitBranch className="h-3 w-3 shrink-0 text-primary" />
      <span className="font-mono text-[12.5px] font-semibold text-foreground">
        if
      </span>
      <span className="truncate font-mono text-[11px] text-foreground/70">
        {expression}
      </span>
    </div>
  );
}
