// Pure validation for an authored action shape. Backend services run it
// before persisting; the frontend runs it on form change and pipes results
// to react-hook-form's `setError(field, { message })`.

import {
  HTTP_PATH_PATTERN,
  PATH_PARAM_PATTERN,
  SNAKE_CASE_PATTERN,
} from "../patterns";
import {
  extractObjectTypeName,
  isObjectShapedInputType,
} from "../action-input";
import type {
  ValidatableAction,
  ValidationContext,
  ValidationError,
} from "./types";
import { joinPath } from "../field-path";
import { validateSteps } from "./validate-steps";

/** Runs every validation check and returns errors flat. Empty = valid. */
export function validateActionShape(
  action: ValidatableAction,
  ctx: ValidationContext,
): ValidationError[] {
  const errors: ValidationError[] = [];

  validateName(action.name, errors);
  validateRoute(action, errors);
  validateInputs(action, ctx, errors);
  validateSteps(action, ctx, errors);

  return errors;
}

function validateName(name: string, errors: ValidationError[]): void {
  if (!name) {
    errors.push({ field: "name", message: "Name is required" });
    return;
  }
  if (!SNAKE_CASE_PATTERN.test(name)) {
    errors.push({
      field: "name",
      message: "Must be snake_case starting with a lowercase letter",
    });
  }
}

function validateRoute(action: ValidatableAction, errors: ValidationError[]): void {
  if (action.type !== "route") return;
  if (!action.method) {
    errors.push({ field: "method", message: "Method is required for routes" });
  }
  if (!action.path) {
    errors.push({ field: "path", message: "Path is required for routes" });
    return;
  }
  if (!HTTP_PATH_PATTERN.test(action.path)) {
    errors.push({
      field: "path",
      message: "Must be /segment[/segment|/:param]*",
    });
    return;
  }
  // Each :param must be backed by a primitive input with source=url.
  const params = Array.from(action.path.matchAll(PATH_PARAM_PATTERN)).map(
    (m) => m[1],
  );
  action.inputs.forEach((input, i) => {
    const config = input.primitiveSourceConfig;
    if (!config || config.source !== "url") return;
    if (!params.includes(config.target)) {
      errors.push({
        field: joinPath("inputs", i, "primitiveSourceConfig", "target"),
        message: `No :${config.target} segment in path`,
      });
    }
    if (isObjectShapedInputType(input.type)) {
      errors.push({
        field: joinPath("inputs", i, "primitiveSourceConfig", "source"),
        message: "source=url is only valid for primitive input types",
      });
    }
  });
  // GET / DELETE cannot carry an object-shaped body payload.
  const hasBodyObjectShaped = action.inputs.some((input) => {
    const source = input.primitiveSourceConfig?.source ?? "body";
    return source === "body" && isObjectShapedInputType(input.type);
  });
  if (
    hasBodyObjectShaped &&
    (action.method === "GET" || action.method === "DELETE")
  ) {
    errors.push({
      field: "method",
      message: `${action.method} cannot carry a body payload (object: / partial: inputs)`,
    });
  }
}

function validateInputs(
  action: ValidatableAction,
  ctx: ValidationContext,
  errors: ValidationError[],
): void {
  const seen = new Set<string>();
  action.inputs.forEach((input, i) => {
    const path = joinPath("inputs", i);
    if (!input.name) {
      errors.push({ field: joinPath(path, "name"), message: "Name is required" });
    } else if (!SNAKE_CASE_PATTERN.test(input.name)) {
      errors.push({
        field: joinPath(path, "name"),
        message: "Must be snake_case starting with a lowercase letter",
      });
    } else if (seen.has(input.name)) {
      errors.push({
        field: joinPath(path, "name"),
        message: `Duplicate input name '${input.name}'`,
      });
    }
    seen.add(input.name);

    if (isObjectShapedInputType(input.type)) {
      const plural = extractObjectTypeName(input.type);
      if (!ctx.knownPlurals.has(plural)) {
        errors.push({
          field: joinPath(path, "type"),
          message: `Unknown object '${plural}' in this project`,
        });
      }
    }

    // Route-only: primitive inputs need a fully specified source binding.
    if (
      action.type === "route" &&
      !isObjectShapedInputType(input.type) &&
      input.primitiveSourceConfig === undefined
    ) {
      errors.push({
        field: joinPath(path, "primitiveSourceConfig"),
        message: "Routes require a source/target for primitive inputs",
      });
    }
  });
}
