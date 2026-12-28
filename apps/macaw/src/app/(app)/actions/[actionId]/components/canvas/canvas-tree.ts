import type { StepDto } from "@calamo/shared";

export interface CanvasStepNode {
  kind: "step";
  id: string;
  step: StepDto;
  order: number;
  unused: boolean;
  /** "Returns: <type>" tooltip text; absent when the type can't be derived. */
  returnTypeLabel?: string;
}

export interface CanvasIfNode {
  kind: "if";
  id: string;
  order: number;
  /** Display label — last step output of the condition sequence. */
  condition: string;
  conditionNodes: CanvasNode[];
  thenBranch: CanvasNode[];
  elseBranch: CanvasNode[];
}

export interface CanvasForEachNode {
  kind: "for_each";
  id: string;
  order: number;
  iteratorVar: string;
  iterable: string;
  /** Output name when the loop collects iteration results into a list. */
  output?: string;
  body: CanvasNode[];
}

export interface CanvasReturnNode {
  kind: "return";
  id: string;
  order: number;
  value: string;
}

export type CanvasNode =
  | CanvasStepNode
  | CanvasIfNode
  | CanvasForEachNode
  | CanvasReturnNode;

/**
 * Depth-first flatten — used by the outline minimap so a nested branch tree
 * collapses into a single scrollable list of jumpable entries.
 */
export function flattenCanvasTree(nodes: CanvasNode[]): CanvasNode[] {
  const out: CanvasNode[] = [];
  for (const node of nodes) {
    out.push(node);
    if (node.kind === "if") {
      out.push(...flattenCanvasTree(node.conditionNodes));
      out.push(...flattenCanvasTree(node.thenBranch));
      out.push(...flattenCanvasTree(node.elseBranch));
    } else if (node.kind === "for_each") {
      out.push(...flattenCanvasTree(node.body));
    }
  }
  return out;
}
