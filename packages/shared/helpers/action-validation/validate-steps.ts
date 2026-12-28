import type { ActionInputDto, StepDto } from "../../dtos/request/action.dto";
import type {
  CommandArgSpec,
  CommandCatalogItemDto,
} from "../../dtos/response/command.dto";
import { SNAKE_CASE_PATTERN } from "../patterns";
import { assertNever } from "../assert-never";
import { REF_PREFIX } from "../../constants/refs";
import { collectRefs } from "../refs";
import {
  isReturnTypeCompatible,
  resolveRefType,
  type ResolverContext,
} from "../resolve-ref-type";
import type {
  SiblingActionRef,
  ValidatableAction,
  ValidationContext,
  ValidationError,
} from "./types";
import { joinPath } from "../field-path";
import { findCyclicTargets } from "./cycles";
import {
  validateObjectShapeArg,
  validateIncludeArg,
  validateOrderByArg,
  validateWhereArg,
} from "./validate-object-shape";
import { validateActionStepArgs } from "./validate-action-step";

/** All pre-built lookup tables shared across the recursive step validation. */
interface StepValidationCtx {
  inputNames: Set<string>;
  commandByName: Map<string, CommandCatalogItemDto>;
  siblingByName: Map<string, SiblingActionRef>;
  cyclicTargets: Set<string>;
  resolverCtx: ResolverContext;
  ctx: ValidationContext;
  action: ValidatableAction;
}

export function validateSteps(
  action: ValidatableAction,
  ctx: ValidationContext,
  errors: ValidationError[],
): void {
  const siblingByName = new Map(ctx.siblingActions.map((a) => [a.name, a]));
  const commandByName = new Map(ctx.commandsCatalog.map((c) => [c.name, c]));
  const resolverCtx: ResolverContext = {
    commandsCatalog: ctx.commandsCatalog,
    siblingActions: buildResolverSiblings(ctx.siblingActions),
    objectFields: ctx.objectFields,
  };
  const cyclicTargets = findCyclicTargets(action, ctx);
  const inputNames = new Set(action.inputs.map((i) => i.name));

  const sCtx: StepValidationCtx = {
    inputNames,
    commandByName,
    siblingByName,
    cyclicTargets,
    resolverCtx,
    ctx,
    action,
  };

  runStepSequence(action.steps, "steps", new Set(), sCtx, errors);
}

/**
 * Validates a sequence of steps in isolation.
 *
 * `initialOutputs` is a snapshot of the step outputs available at the point
 * where this sequence begins. Outputs produced *within* this sequence are
 * scoped locally and are NOT shared with sibling sequences — e.g. each branch
 * of IF_ELSE (condition / then / else) starts from the same parent snapshot
 * and grows independently.
 */
function runStepSequence(
  steps: StepDto[],
  pathPrefix: string,
  initialOutputs: Set<string>,
  sCtx: StepValidationCtx,
  errors: ValidationError[],
): void {
  // Local copies — mutations here never leak to the caller or sibling sequences.
  const stepOutputs = new Set(initialOutputs);
  const seenOutputs = new Set<string>();

  steps.forEach((step, i) => {
    const path = joinPath(pathPrefix, i);

    validateStepOutput(step, path, seenOutputs, errors);

    if (step.kind === "command") {
      validateCommandStep({ step, path, sCtx, stepOutputs, errors });
    } else {
      validateActionStep({ step, path, sCtx, errors });
    }

    validateRefsInArgs({ step, path, sCtx, stepOutputs, errors });

    if (step.output) stepOutputs.add(step.output);
  });
}

function validateStepOutput(
  step: StepDto,
  path: string,
  seenOutputs: Set<string>,
  errors: ValidationError[],
): void {
  if (!step.output) {
    errors.push({
      field: joinPath(path, "output"),
      message: "Output name is required",
    });
  } else if (!SNAKE_CASE_PATTERN.test(step.output)) {
    errors.push({
      field: joinPath(path, "output"),
      message: "Must be snake_case starting with a lowercase letter",
    });
  } else if (seenOutputs.has(step.output)) {
    errors.push({
      field: joinPath(path, "output"),
      message: `Duplicate step output '${step.output}'`,
    });
  }
  seenOutputs.add(step.output);
}

function validateCommandStep(args: {
  step: StepDto;
  path: string;
  sCtx: StepValidationCtx;
  /** Snapshot of outputs available at the start of this step (read-only here). */
  stepOutputs: Set<string>;
  errors: ValidationError[];
}): void {
  const { step, path, sCtx, stepOutputs, errors } = args;
  const { commandByName, ctx, resolverCtx, action } = sCtx;
  const cmd = commandByName.get(step.ref);
  if (!cmd) {
    errors.push({
      field: joinPath(path, "ref"),
      message: `Unknown command '${step.ref}'`,
    });
    return;
  }
  // OBJECT_TYPE args carry a plural name string — only checked when literal.
  for (const argSpec of cmd.args) {
    if (argSpec.type !== "OBJECT_TYPE") continue;
    const value = step.args?.[argSpec.name];
    if (
      typeof value === "string" &&
      !value.startsWith(REF_PREFIX) &&
      !ctx.knownPlurals.has(value)
    ) {
      errors.push({
        field: joinPath(path, "args", argSpec.name),
        message: `Unknown object '${value}' in this project`,
      });
    }
  }
  // LIST_OF_SCOPE_GROUP_TYPE — validate each literal slug in the array.
  if (ctx.knownScopeGroupSlugs) {
    for (const argSpec of cmd.args) {
      if (argSpec.type !== "LIST_OF_SCOPE_GROUP_TYPE") continue;
      const value = step.args?.[argSpec.name];
      if (!Array.isArray(value)) continue;
      value.forEach((item, i) => {
        if (
          typeof item === "string" &&
          !item.startsWith(REF_PREFIX) &&
          !ctx.knownScopeGroupSlugs!.has(item)
        ) {
          errors.push({
            field: joinPath(path, "args", argSpec.name, String(i)),
            message: `Unknown scope group '${item}' in this project`,
          });
        }
      });
    }
  }
  // Literal-value type check; refs are handled in validateRefsInArgs.
  for (const argSpec of cmd.args) {
    const value = step.args?.[argSpec.name];
    if (value === undefined) continue;
    if (typeof value === "string" && value.startsWith(REF_PREFIX)) continue;
    if (!isLiteralCompatibleWithArgType(value, argSpec)) {
      errors.push({
        field: joinPath(path, "args", argSpec.name),
        message: literalMismatchMessage(argSpec.type, value),
      });
    }
  }
  for (const argSpec of cmd.args) {
    if (argSpec.objectShape) {
      validateObjectShapeArg({
        step,
        stepPath: path,
        argSpec,
        resolverCtx,
        action,
        errors,
      });
    }
    if (argSpec.type === "WHERE") {
      validateWhereArg({
        step,
        stepPath: path,
        argSpec,
        cmd,
        resolverCtx,
        action,
        errors,
      });
    }
    if (argSpec.type === "ORDER_BY") {
      validateOrderByArg({
        step,
        stepPath: path,
        argSpec,
        cmd,
        resolverCtx,
        errors,
      });
    }
    if (argSpec.type === "INCLUDE") {
      validateIncludeArg({
        step,
        stepPath: path,
        argSpec,
        cmd,
        resolverCtx,
        action,
        errors,
      });
    }

    // STEP_SEQUENCE args contain nested steps — validate each branch in
    // isolation, starting from a snapshot of the parent's current outputs.
    // Each branch is independent: outputs from `condition` are not visible
    // inside `then`, and vice-versa.
    if (argSpec.type === "STEP_SEQUENCE") {
      const branch = step.args?.[argSpec.name];
      if (Array.isArray(branch)) {
        // FOR_EACH body: inject iteratorVar so refs to it (ref.outputs.<var>)
        // pass validation — the engine populates it at runtime before each iteration.
        let bodyInitial = stepOutputs;
        if (
          step.ref === "FOR_EACH" &&
          argSpec.name === "body" &&
          typeof step.args?.iteratorVar === "string" &&
          step.args.iteratorVar.length > 0
        ) {
          bodyInitial = new Set([...stepOutputs, step.args.iteratorVar as string]);
        }
        runStepSequence(
          branch as StepDto[],
          joinPath(path, "args", argSpec.name),
          bodyInitial,
          sCtx,
          errors,
        );
      }
    }
  }
}

function validateActionStep(args: {
  step: StepDto;
  path: string;
  sCtx: StepValidationCtx;
  errors: ValidationError[];
}): void {
  const { step, path, sCtx, errors } = args;
  const { siblingByName, cyclicTargets, resolverCtx, ctx, action } = sCtx;
  if (step.ref === ctx.selfName) {
    errors.push({
      field: joinPath(path, "ref"),
      message: "Action cannot invoke itself (would always cycle)",
    });
    return;
  }
  const target = siblingByName.get(step.ref);
  if (!target) {
    errors.push({
      field: joinPath(path, "ref"),
      message: `Unknown action '${step.ref}' in this project`,
    });
    return;
  }
  if (target.type !== "function") {
    errors.push({
      field: joinPath(path, "ref"),
      message: `Cannot invoke route action '${step.ref}' as a step (only function actions are reusable)`,
    });
    return;
  }
  if (cyclicTargets.has(step.ref)) {
    errors.push({
      field: joinPath(path, "ref"),
      message: `Action chain through '${step.ref}' loops back to '${ctx.selfName}'`,
    });
  }
  validateActionStepArgs({
    step,
    stepPath: path,
    target,
    resolverCtx,
    action,
    errors,
  });
}

function validateRefsInArgs(args: {
  step: StepDto;
  path: string;
  sCtx: StepValidationCtx;
  stepOutputs: Set<string>;
  errors: ValidationError[];
}): void {
  const { step, path, sCtx, stepOutputs, errors } = args;
  const { inputNames, commandByName, resolverCtx, action } = sCtx;

  // Exclude STEP_SEQUENCE args from ref collection: their sub-steps are
  // validated recursively by runStepSequence and refs inside them are scoped
  // to their own branch. Including them here would cause false-positive errors
  // (refs to outputs produced *within* the branch would appear unresolvable
  // from the parent's stepOutputs snapshot).
  const argsForRefCollection = buildArgsWithoutSequences(step, commandByName);
  const collected = collectRefs(argsForRefCollection);
  for (const { ref } of collected) {
    if (ref.kind === "input" && !inputNames.has(ref.name)) {
      errors.push({
        field: joinPath(path, "args"),
        message: `Reference 'ref.inputs.${ref.name}' has no matching input`,
      });
    } else if (ref.kind === "output" && !stepOutputs.has(ref.name)) {
      errors.push({
        field: joinPath(path, "args"),
        message: `Reference 'ref.outputs.${ref.name}' must point at a previous step's output`,
      });
    }
  }

  // Top-level refs in command args are checked against the arg's expected
  // type. Nested refs inside an OBJECT_OF arg are not type-checked here.
  if (step.kind !== "command") return;
  const cmd = commandByName.get(step.ref);
  if (!cmd) return;
  for (const { path: argPath } of collected) {
    if (argPath.length !== 1) continue;
    const argName = argPath[0];
    const argSpec = cmd.args.find((a) => a.name === argName);
    if (!argSpec) continue;
    const value = step.args?.[argName];
    if (typeof value !== "string" || !value.startsWith(REF_PREFIX)) continue;
    const resolved = resolveRefType(value, action, resolverCtx);
    if (!isReturnTypeCompatible(argSpec.type, resolved)) {
      errors.push({
        field: joinPath(path, "args", argName),
        message: refMismatchMessage(argSpec.type, resolved),
      });
    }
  }
}

function isLiteralCompatibleWithArgType(
  value: unknown,
  argSpec: CommandArgSpec,
): boolean {
  switch (argSpec.type) {
    case "TEXT":
    case "UUID":
    case "OBJECT_TYPE":
      return typeof value === "string";
    case "NUMBER":
      return typeof value === "number" && Number.isFinite(value);
    case "BOOLEAN":
      return typeof value === "boolean";
    case "OBJECT_OF":
    case "WHERE":
    case "ORDER_BY":
    case "INCLUDE":
    case "STEP_SEQUENCE":
    case "LIST_OF_ANY":
    case "LIST_OF_SCOPE_GROUP_TYPE":
    case "ANY":
    case "ENUM":
      return true;
    default:
      assertNever(argSpec.type);
  }
}

function literalMismatchMessage(
  argType: CommandArgSpec["type"],
  value: unknown,
): string {
  return `Expected ${argType} but got literal of type ${describeJsType(value)}`;
}

function refMismatchMessage(
  argType: CommandArgSpec["type"],
  resolved: { type: string },
): string {
  return `Expected ${argType} but reference resolves to ${resolved.type}`;
}

function describeJsType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/**
 * Returns a shallow copy of `step.args` with all STEP_SEQUENCE keys removed.
 * Used to prevent collectRefs from descending into sub-step arrays whose refs
 * are already validated recursively by runStepSequence.
 */
function buildArgsWithoutSequences(
  step: StepDto,
  commandByName: Map<string, CommandCatalogItemDto>,
): Record<string, unknown> {
  if (!step.args || step.kind !== "command") return step.args ?? {};
  const cmd = commandByName.get(step.ref);
  if (!cmd) return step.args;
  const sequenceKeys = new Set(
    cmd.args
      .filter((a) => a.type === "STEP_SEQUENCE")
      .map((a) => a.name),
  );
  if (sequenceKeys.size === 0) return step.args;
  return Object.fromEntries(
    Object.entries(step.args).filter(([k]) => !sequenceKeys.has(k)),
  );
}

function buildResolverSiblings(
  siblings: SiblingActionRef[],
): ResolverContext["siblingActions"] {
  const map = new Map<
    string,
    { name: string; inputs: ActionInputDto[]; steps: StepDto[] }
  >();
  for (const s of siblings) {
    map.set(s.name, { name: s.name, inputs: s.inputs, steps: s.steps });
  }
  return map;
}
