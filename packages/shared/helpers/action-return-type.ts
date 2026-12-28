import type { StepDto } from "../dtos/request/action.dto";
import type { CommandCatalogItemDto } from "../dtos/response/command.dto";
import type { ReturnType } from "./return-types";
import { applyNarrowing, mergeOptionDefaults } from "./narrowing";
import { REF_PREFIX } from "../constants/refs";
import { assertNever } from "./assert-never";

export interface ActionReturnTypeContext {
  commandsCatalog: CommandCatalogItemDto[];
  /** Looked up when the last step is `kind: "action"`. */
  siblingActionReturns?: Map<string, ReturnType>;
}

interface AnalyzableAction {
  name: string;
  steps: StepDto[];
}

const UNKNOWN: ReturnType = { type: "UNKNOWN" };

/**
 * Derives an action's return type from its last step. Action returns are
 * never persisted — a command's return-type change propagates immediately.
 */
export function getActionReturnType(
  action: AnalyzableAction,
  ctx: ActionReturnTypeContext,
): ReturnType {
  const last = action.steps[action.steps.length - 1];
  if (!last) return UNKNOWN;

  if (last.kind === "command") {
    const cmd = ctx.commandsCatalog.find((c) => c.name === last.ref);
    if (!cmd) return UNKNOWN;
    const base = resolveParameterized(cmd.returns, last.args);
    return applyNarrowing(base, {
      args: last.args,
      options: mergeOptionDefaults(last.options, cmd.options),
    });
  }

  return ctx.siblingActionReturns?.get(last.ref) ?? UNKNOWN;
}

/**
 * Substitutes OBJECT_OF / LIST_OF parameters against the matching sibling
 * arg value. Literal strings pin `resolved.plural`; ref values mark the
 * type UNRESOLVED. Non-parameterized variants pass through.
 */
export function resolveParameterized(
  rt: ReturnType,
  args: Record<string, unknown> | undefined,
): ReturnType {
  const { type } = rt;
  switch (type) {
    case "OBJECT_OF":
    case "LIST_OF": {
      const value = args?.[rt.parameterizedBy];
      if (typeof value === "string" && !value.startsWith(REF_PREFIX)) {
        return { ...rt, resolved: { plural: value } };
      }
      if (typeof value === "string" && value.startsWith(REF_PREFIX)) {
        return { type: "UNRESOLVED" };
      }
      return rt;
    }
    case "NULLABLE": {
      const inner = resolveParameterized(rt.inner, args);
      return { type: "NULLABLE", inner };
    }
    case "TEXT":
    case "NUMBER":
    case "UUID":
    case "BOOLEAN":
    case "UNKNOWN":
    case "UNRESOLVED":
      return rt;
    default:
      assertNever(type);
  }
}
