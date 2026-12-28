"use client";

import { useMemo } from "react";
import type { CommandCatalogItemDto, StepDto } from "@calamo/shared";
import {
  applyNarrowing,
  collectRefs,
  mergeOptionDefaults,
  resolveParameterized,
} from "@calamo/shared";
import { describeReturnType } from "@/lib/path-suggestions";
import type {
  CanvasForEachNode,
  CanvasIfNode,
  CanvasNode,
  CanvasStepNode,
} from "./canvas-tree";

export const INPUTS_NODE_ID = "__inputs__";

interface UseFlowStateInput {
  steps: StepDto[];
  /** Catalog drives the per-step return-type tooltip. */
  commands: CommandCatalogItemDto[];
}

interface FlowState {
  nodes: CanvasNode[];
}

/**
 * Converts a flat StepDto array into a CanvasNode tree, expanding IF_ELSE
 * steps into CanvasIfNode with nested then/else branches so the canvas can
 * render parallel-column branching without inspecting raw args.
 */
function buildCanvasTree(
  steps: StepDto[],
  referencedOutputs: Set<string>,
  returnTypeLabels: Map<string, string>,
  orderOffset = 1,
): CanvasNode[] {
  return steps.map((step, index): CanvasNode => {
    const order = orderOffset + index;
    const id = step.output || `step-${order}`;

    if (
      step.kind === "command" &&
      step.ref === "IF_ELSE" &&
      step.args != null
    ) {
      const condSteps = Array.isArray(step.args.condition)
        ? (step.args.condition as StepDto[])
        : [];
      const thenSteps = Array.isArray(step.args.then)
        ? (step.args.then as StepDto[])
        : [];
      const elseSteps = Array.isArray(step.args.else)
        ? (step.args.else as StepDto[])
        : [];

      const lastCondStep = condSteps[condSteps.length - 1];
      const conditionLabel =
        typeof lastCondStep?.output === "string" && lastCondStep.output !== ""
          ? lastCondStep.output
          : "condition";

      const node: CanvasIfNode = {
        kind: "if",
        id,
        order,
        condition: conditionLabel,
        conditionNodes: buildCanvasTree(condSteps, referencedOutputs, returnTypeLabels, 1),
        thenBranch: buildCanvasTree(thenSteps, referencedOutputs, returnTypeLabels, 1),
        elseBranch: buildCanvasTree(elseSteps, referencedOutputs, returnTypeLabels, 1),
      };
      return node;
    }

    if (step.kind === "command" && step.ref === "FOR_EACH" && step.args != null) {
      const bodySteps = Array.isArray(step.args.body)
        ? (step.args.body as StepDto[])
        : [];
      const iterable =
        typeof step.args.iterable === "string"
          ? step.args.iterable
          : String(step.args.iterable ?? "");
      const iteratorVar =
        typeof step.args.iteratorVar === "string"
          ? step.args.iteratorVar
          : "item";

      const node: CanvasForEachNode = {
        kind: "for_each",
        id,
        order,
        iterable,
        iteratorVar,
        output: step.output,
        body: buildCanvasTree(bodySteps, referencedOutputs, returnTypeLabels, 1),
      };
      return node;
    }

    const stepNode: CanvasStepNode = {
      kind: "step",
      id,
      step,
      order,
      unused: !referencedOutputs.has(step.output),
      returnTypeLabel: returnTypeLabels.get(step.output),
    };
    return stepNode;
  });
}

export function useFlowState({
  steps,
  commands,
}: UseFlowStateInput): FlowState {
  const referencedOutputs = useMemo(() => {
    const set = new Set<string>();
    for (const step of steps) {
      for (const { ref } of collectRefs(step.args)) {
        if (ref.kind === "output") set.add(ref.name);
      }
    }
    return set;
  }, [steps]);

  const returnTypeLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const step of steps) {
      if (!step.output) continue;
      if (step.kind !== "command") continue;
      const cmd = commands.find((command) => command.name === step.ref);
      if (!cmd) continue;
      const base = resolveParameterized(cmd.returns, step.args);
      const narrowed = applyNarrowing(base, {
        args: step.args,
        options: mergeOptionDefaults(step.options, cmd.options),
      });
      labels.set(step.output, describeReturnType(narrowed));
    }
    return labels;
  }, [steps, commands]);

  const nodes = useMemo<CanvasNode[]>(
    () => buildCanvasTree(steps, referencedOutputs, returnTypeLabels),
    [steps, referencedOutputs, returnTypeLabels],
  );

  return { nodes };
}
