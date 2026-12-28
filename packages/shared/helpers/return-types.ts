/**
 * Static-narrowing condition. `option` reads `step.options.<name>`; `arg`
 * reads `step.args.<name>` and only matches when the value is a literal
 * (refs skip — narrowing can't resolve them statically).
 */
export type NarrowingCondition =
  | { source: "option" | "arg"; name: string; equals: unknown }
  | { source: "option" | "arg"; name: string; in: unknown[] };

/**
 * First-match-wins replacement applied to a `ReturnType`. `becomes` accepts
 * a literal type or the symbolic pointer `"$.inner"` (current node's
 * `inner` field — only valid on NULLABLE).
 */
export interface NarrowingRule {
  when: NarrowingCondition;
  becomes: ReturnType | "$.inner";
}

/**
 * Discriminated union describing the value a command or action returns.
 *
 * UNKNOWN = no information; checks should skip.
 * UNRESOLVED = family known (e.g. LIST_OF) but the parameter (a ref) cannot
 * be pinned. Family-level mismatches are still catchable.
 *
 * Each variant may carry an optional `narrowing` array — rules evaluated
 * against the consuming step to replace the type when an option/arg pins
 * a tighter shape (e.g. NULLABLE → its inner when `throwIfMissing: true`).
 */
export type ReturnType = (
  | { type: "TEXT" }
  | { type: "NUMBER" }
  | { type: "UUID" }
  | { type: "BOOLEAN" }
  | {
      type: "OBJECT_OF";
      parameterizedBy: string;
      resolved?: { plural: string };
    }
  | {
      type: "LIST_OF";
      parameterizedBy: string;
      resolved?: { plural: string };
    }
  | { type: "NULLABLE"; inner: ReturnType }
  | { type: "UNKNOWN" }
  | { type: "UNRESOLVED" }
) & { narrowing?: NarrowingRule[] };

export type PrimitiveReturnType = Extract<
  ReturnType,
  { type: "TEXT" | "NUMBER" | "UUID" | "BOOLEAN" }
>;

const PRIMITIVE_KINDS: ReadonlySet<ReturnType["type"]> = new Set([
  "TEXT",
  "NUMBER",
  "UUID",
  "BOOLEAN",
]);

/** True for TEXT/NUMBER/UUID/BOOLEAN. */
export function isPrimitiveReturnType(
  rt: ReturnType,
): rt is PrimitiveReturnType {
  return PRIMITIVE_KINDS.has(rt.type);
}

/** Strips one NULLABLE wrapper. Call before family checks. */
export function unwrapNullable(rt: ReturnType): ReturnType {
  return rt.type === "NULLABLE" ? rt.inner : rt;
}
