import { REF_PREFIX } from "../constants/refs";
import type { CommandOptionSpec } from "../dtos/response/command.dto";
import type {
  NarrowingCondition,
  NarrowingRule,
  ReturnType,
} from "./return-types";

interface NarrowingInput {
  args?: Record<string, unknown>;
  options?: Record<string, unknown>;
}

/**
 * Applies the first matching rule from `rt.narrowing` and returns the
 * replacement type. Pass-through when no rules or no match.
 *
 * Only `option` and literal-`arg` conditions are evaluated — refs in args
 * are unresolvable statically and skip narrowing.
 */
export function applyNarrowing(rt: ReturnType, input: NarrowingInput): ReturnType {
  const rules = rt.narrowing;
  if (!rules || rules.length === 0) return rt;
  for (const rule of rules) {
    if (matchesCondition(rule.when, input)) {
      return resolveBecomes(rule.becomes, rt);
    }
  }
  return rt;
}

function matchesCondition(
  condition: NarrowingCondition,
  input: NarrowingInput,
): boolean {
  const value = lookupValue(condition, input);
  // `arg` source: refs cannot be pinned at narrowing time, so any string
  // starting with the ref prefix means "skip this rule".
  if (
    condition.source === "arg" &&
    typeof value === "string" &&
    value.startsWith(REF_PREFIX)
  ) {
    return false;
  }
  if ("equals" in condition) {
    return value === condition.equals;
  }
  return condition.in.includes(value);
}

function lookupValue(
  condition: NarrowingCondition,
  input: NarrowingInput,
): unknown {
  const bag = condition.source === "option" ? input.options : input.args;
  return bag?.[condition.name];
}

function resolveBecomes(
  becomes: NarrowingRule["becomes"],
  current: ReturnType,
): ReturnType {
  if (becomes === "$.inner") {
    if (current.type === "NULLABLE") return current.inner;
    // Pointer is meaningless on non-NULLABLE — fall through unchanged so a
    // misconfigured catalog doesn't blow up the resolver.
    return current;
  }
  return becomes;
}

/**
 * Fills missing keys with `default` values from the catalog so narrowing
 * rules can match the effective runtime config rather than just what the
 * author explicitly typed in.
 */
export function mergeOptionDefaults(
  stepOptions: Record<string, unknown> | undefined,
  specs: CommandOptionSpec[] | undefined,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...stepOptions };
  if (!specs) return merged;
  for (const spec of specs) {
    if (merged[spec.name] === undefined && spec.default !== undefined) {
      merged[spec.name] = spec.default;
    }
  }
  return merged;
}
