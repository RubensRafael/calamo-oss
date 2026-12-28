import type {
  ActionInputDto,
  StepDto,
} from "../../dtos/request/action.dto";
import type { CommandArgSpec } from "../../dtos/response/command.dto";
import { REF_PREFIX } from "../../constants/refs";
import {
  isReturnTypeCompatible,
  resolveRefType,
  type ResolverContext,
} from "../resolve-ref-type";
import type {
  SiblingActionRef,
  ValidatableAction,
  ValidationError,
} from "./types";
import { joinPath } from "../field-path";

/**
 * Validates a `step.kind === "action"` invocation against the target's
 * declared inputs: rejects unknown arg names, missing required inputs,
 * and ref-vs-input type mismatches.
 */
export function validateActionStepArgs(args: {
  step: StepDto;
  stepPath: string;
  target: SiblingActionRef;
  resolverCtx: ResolverContext;
  action: ValidatableAction;
  errors: ValidationError[];
}): void {
  const { step, stepPath, target, resolverCtx, action, errors } = args;
  const targetInputs = new Map(target.inputs.map((i) => [i.name, i]));
  const provided = step.args ?? {};

  for (const [argName, value] of Object.entries(provided)) {
    const input = targetInputs.get(argName);
    if (!input) {
      errors.push({
        field: joinPath(stepPath, "args", argName),
        message: `Action '${target.name}' has no input '${argName}'`,
      });
      continue;
    }
    if (typeof value === "string" && value.startsWith(REF_PREFIX)) {
      const resolved = resolveRefType(value, action, resolverCtx);
      const expected = actionInputTypeToArgType(input.type);
      if (
        expected &&
        !isReturnTypeCompatible(expected, resolved) &&
        resolved.type !== "UNRESOLVED" &&
        resolved.type !== "UNKNOWN"
      ) {
        errors.push({
          field: joinPath(stepPath, "args", argName),
          message: `Reference resolves to ${resolved.type}; input '${argName}' expects ${input.type}`,
        });
      }
    }
    // Literal-vs-primitive checks are intentionally skipped — most
    // action-step args are piped via refs.
  }

  for (const input of target.inputs) {
    const required = input.primitiveInputValidation?.required ?? true;
    if (required && !(input.name in provided)) {
      errors.push({
        field: joinPath(stepPath, "args"),
        message: `Action '${target.name}' requires input '${input.name}'`,
      });
    }
  }
}

function actionInputTypeToArgType(
  type: ActionInputDto["type"],
): CommandArgSpec["type"] | null {
  switch (type) {
    case "TEXT":
      return "TEXT";
    case "NUMBER":
      return "NUMBER";
    case "UUID":
      return "UUID";
    case "BOOLEAN":
      return "BOOLEAN";
    default:
      return "OBJECT_OF";
  }
}
