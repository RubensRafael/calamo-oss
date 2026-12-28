import type {
  ActionInputDto,
  ActionInputType,
  StepDto,
} from "../dtos/request/action.dto";
import { assertNever } from "./assert-never";
import type {
  CommandArgSpec,
  CommandCatalogItemDto,
} from "../dtos/response/command.dto";
import type { ReturnType } from "./return-types";
import type { ParsedRef } from "./refs";
import { parseRefString } from "./refs";
import { resolveParameterized } from "./action-return-type";
import { extractObjectTypeName, isObjectShapedInputType } from "./action-input";
import { applyNarrowing, mergeOptionDefaults } from "./narrowing";
import type { ObjectFieldRef, ObjectFieldType } from "./object-field-ref";

const UNKNOWN: ReturnType = { type: "UNKNOWN" };
const UNRESOLVED: ReturnType = { type: "UNRESOLVED" };

interface ResolverAction {
  name: string;
  inputs: ActionInputDto[];
  steps: StepDto[];
}

export interface ResolverContext {
  commandsCatalog: CommandCatalogItemDto[];
  /** Sibling actions keyed by name; consulted on `step.kind === "action"`. */
  siblingActions: Map<string, ResolverAction>;
  /** Fields per object plural; empty map disables OBJECT_OF walks. */
  objectFields: Map<string, ObjectFieldRef[]>;
}

const NUMERIC_SEGMENT = /^\d+$/;

/**
 * Resolves a `ref.{inputs|outputs}.<name>(.<rest>)` string to a ReturnType,
 * walking action graphs as needed. Cycles return UNRESOLVED. OBJECT_OF
 * without an `objectFields` entry collapses to UNRESOLVED at the
 * field-lookup hop.
 */
export function resolveRefType(
  refStr: string,
  action: ResolverAction,
  ctx: ResolverContext,
): ReturnType {
  const parsed = parseRefString(refStr);
  if (!parsed) return UNKNOWN;
  // Seed `visiting` with the root action so a → b → a collapses to
  // UNRESOLVED instead of recursing forever.
  return walkPath(
    resolveSource(parsed, action, ctx, new Set([action.name])),
    parsed.path,
    ctx,
  );
}

/** Maps a FieldDefinition to a ReturnType, wrapping NULLABLE when applicable. */
export function fieldRefToReturnType(field: ObjectFieldRef): ReturnType {
  const inner = primitiveFieldType(field.type);
  return field.isNullable ? { type: "NULLABLE", inner } : inner;
}

function primitiveFieldType(type: ObjectFieldType): ReturnType {
  switch (type) {
    case "TEXT":
      return { type: "TEXT" };
    case "NUMBER":
      return { type: "NUMBER" };
    case "UUID":
      return { type: "UUID" };
    case "DATETIME":
    case "ENUM":
    case "PASSWORD":
      return { type: "TEXT" };
    default:
      assertNever(type);
  }
}

function resolveSource(
  parsed: ParsedRef,
  action: ResolverAction,
  ctx: ResolverContext,
  visiting: Set<string>,
): ReturnType {
  switch (parsed.kind) {
    case "input": {
      const input = action.inputs.find((i) => i.name === parsed.name);
      return input ? actionInputToReturnType(input.type) : UNKNOWN;
    }
    case "output": {
      const step = action.steps.find((s) => s.output === parsed.name);
      if (!step) return UNKNOWN;
      return resolveStepReturnType(step, ctx, visiting);
    }
    case "token":
      // Token metadata schema is not known at save time — always UNKNOWN so
      // the validator accepts any usage without blocking the user.
      return UNKNOWN;
    default:
      assertNever(parsed.kind);
  }
}

/**
 * Resolved type of a step's output. Recurses into action targets; cycles
 * short-circuit via the `visiting` set.
 */
function resolveStepReturnType(
  step: StepDto,
  ctx: ResolverContext,
  visiting: Set<string>,
): ReturnType {
  if (step.kind === "command") {
    const cmd = ctx.commandsCatalog.find((c) => c.name === step.ref);
    if (!cmd) return UNKNOWN;
    const base = resolveParameterized(cmd.returns, step.args);
    return applyNarrowing(base, {
      args: step.args,
      options: mergeOptionDefaults(step.options, cmd.options),
    });
  }
  if (visiting.has(step.ref)) return UNRESOLVED;
  const sibling = ctx.siblingActions.get(step.ref);
  if (!sibling) return UNKNOWN;
  visiting.add(step.ref);
  const last = sibling.steps[sibling.steps.length - 1];
  const result = last ? resolveStepReturnType(last, ctx, visiting) : UNKNOWN;
  visiting.delete(step.ref);
  return result;
}

/**
 * Maps an ActionInputType to a ReturnType. `object:`/`partial:` produce
 * OBJECT_OF with `parameterizedBy: ""` (source already pinned).
 */
function actionInputToReturnType(type: ActionInputType): ReturnType {
  switch (type) {
    case "TEXT":
      return { type: "TEXT" };
    case "NUMBER":
      return { type: "NUMBER" };
    case "UUID":
      return { type: "UUID" };
    case "BOOLEAN":
      return { type: "BOOLEAN" };
    default: {
      // object: and partial: are template-literal types — isObjectShapedInputType
      // narrows them; no new primitives can reach here without a compile error.
      if (isObjectShapedInputType(type)) {
        return {
          type: "OBJECT_OF",
          parameterizedBy: "",
          resolved: { plural: extractObjectTypeName(type) },
        };
      }
      assertNever(type);
    }
  }
}

/**
 * Descends `segments` over a ReturnType. Unwraps NULLABLE; LIST_OF +
 * numeric segment pivots to the element OBJECT_OF; OBJECT_OF +
 * field-name segment resolves via `objectFields`.
 */
function walkPath(
  rt: ReturnType,
  segments: string[],
  ctx: ResolverContext,
): ReturnType {
  let current = rt;
  for (const seg of segments) {
    if (current.type === "NULLABLE") {
      current = current.inner;
    }
    const { type } = current;
    switch (type) {
      case "LIST_OF": {
        if (!NUMERIC_SEGMENT.test(seg)) {
          current = UNKNOWN;
          break;
        }
        if (current.resolved) {
          current = {
            type: "OBJECT_OF",
            parameterizedBy: current.parameterizedBy,
            resolved: current.resolved,
          };
        } else {
          current = UNRESOLVED;
        }
        break;
      }
      case "OBJECT_OF": {
        const plural = current.resolved?.plural;
        const fields = plural ? ctx.objectFields.get(plural) : undefined;
        if (!fields) {
          current = UNRESOLVED;
          break;
        }
        const field = fields.find((f) => f.name === seg);
        current = field ? fieldRefToReturnType(field) : UNKNOWN;
        break;
      }
      case "UNRESOLVED":
      case "UNKNOWN":
        return current;
      // Primitive leaf types — no path segment can descend into them.
      case "TEXT":
      case "NUMBER":
      case "UUID":
      case "BOOLEAN":
      case "NULLABLE":
        return UNKNOWN;
      default:
        assertNever(type);
    }
  }
  return current;
}

/**
 * TEXT↔UUID interchangeable, NUMBER/BOOLEAN strict, OBJECT_OF requires
 * an OBJECT_OF-resolved ReturnType, UNKNOWN/UNRESOLVED never errors.
 */
export function isReturnTypeCompatible(
  argType: CommandArgSpec["type"],
  returnType: ReturnType,
): boolean {
  const rt = returnType.type === "NULLABLE" ? returnType.inner : returnType;
  if (rt.type === "UNKNOWN" || rt.type === "UNRESOLVED") return true;
  switch (argType) {
    case "TEXT":
    case "UUID":
    case "OBJECT_TYPE":
      return rt.type === "TEXT" || rt.type === "UUID";
    case "NUMBER":
      return rt.type === "NUMBER";
    case "BOOLEAN":
      return rt.type === "BOOLEAN";
    case "ANY":
      return true;
    case "LIST_OF_ANY":
      return rt.type === "LIST_OF";
    case "OBJECT_OF":
      return rt.type === "OBJECT_OF";
    case "ORDER_BY":
    case "STEP_SEQUENCE":
    case "INCLUDE":
    case "ENUM":
    case "LIST_OF_SCOPE_GROUP_TYPE":
    // Opaque to the static type system — the engine handles it directly.
    case "WHERE":
      // Structural args; refs at the whole-arg level aren't statically
      // pinable today. Operator-value refs inside WHERE are pinned by
      // `validateWhereArg`. Runtime zod catches malformed shapes.
      return true;
    default:
      assertNever(argType);
  }
}
