import type { StepDto } from "../../dtos/request/action.dto";
import type { CommandCatalogItemDto } from "../../dtos/response/command.dto";
import type { SiblingActionRef, ValidatableAction, ValidationContext } from "./types";

/**
 * DFS through the sibling-action graph. Returns the set of step refs in
 * the current action that begin a cycle back to selfName. Bounded at
 * depth 64 to keep pathological graphs from running away.
 *
 * Walks into STEP_SEQUENCE branches (e.g. IF_ELSE condition/then/else) so
 * that action-step cycles hidden inside branches are also detected.
 */
export function findCyclicTargets(
  action: ValidatableAction,
  ctx: ValidationContext,
): Set<string> {
  const cycles = new Set<string>();
  const byName = new Map(ctx.siblingActions.map((s) => [s.name, s]));
  const commandByName = new Map(ctx.commandsCatalog.map((c) => [c.name, c]));
  for (const ref of collectActionStepRefs(action.steps, commandByName)) {
    if (ref === action.name) continue;
    if (reachesBack(ref, action.name, byName, commandByName, new Set(), 0)) {
      cycles.add(ref);
    }
  }
  return cycles;
}

/**
 * Recursively collects all action-step `ref` values from a step sequence,
 * descending into any STEP_SEQUENCE command args.
 */
function collectActionStepRefs(
  steps: StepDto[],
  commandByName: Map<string, CommandCatalogItemDto>,
): string[] {
  const refs: string[] = [];
  for (const step of steps) {
    if (step.kind === "action") {
      refs.push(step.ref);
    } else if (step.kind === "command") {
      const cmd = commandByName.get(step.ref);
      if (!cmd) continue;
      for (const argSpec of cmd.args) {
        if (argSpec.type !== "STEP_SEQUENCE") continue;
        const branch = step.args?.[argSpec.name];
        if (Array.isArray(branch)) {
          refs.push(...collectActionStepRefs(branch as StepDto[], commandByName));
        }
      }
    }
  }
  return refs;
}

function reachesBack(
  target: string,
  needle: string,
  byName: Map<string, SiblingActionRef>,
  commandByName: Map<string, CommandCatalogItemDto>,
  visited: Set<string>,
  depth: number,
): boolean {
  if (depth > 64) return false;
  if (target === needle) return true;
  if (visited.has(target)) return false;
  visited.add(target);
  const sibling = byName.get(target);
  if (!sibling) return false;
  for (const ref of collectActionStepRefs(sibling.steps, commandByName)) {
    if (reachesBack(ref, needle, byName, commandByName, visited, depth + 1)) return true;
  }
  return false;
}
