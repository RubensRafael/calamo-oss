import type { StepDto } from "../../dtos/request/action.dto";
import type {
  CommandArgSpec,
  CommandCatalogItemDto,
} from "../../dtos/response/command.dto";
import { REF_PREFIX } from "../../constants/refs";
import { resolveRefType, type ResolverContext } from "../resolve-ref-type";
import {
  isPrimitiveReturnType,
  unwrapNullable,
  type ReturnType,
} from "../return-types";
import { findOperatorSpec, type OperatorSpec } from "../where-operators";
import type { ObjectFieldRef, ObjectFieldType } from "../object-field-ref";
import type { ValidatableAction, ValidationError } from "./types";
import { joinPath } from "../field-path";
import { assertNever } from "../assert-never";

/**
 * `OBJECT_OF` whole-arg-ref check. Refs (literals are ignored here) must
 * resolve to an `OBJECT_OF` on the same plural the sibling `objectShape.parameterizedBy`
 * arg names.
 */
export function validateObjectShapeArg(args: {
  step: StepDto;
  stepPath: string;
  argSpec: CommandArgSpec;
  resolverCtx: ResolverContext;
  action: ValidatableAction;
  errors: ValidationError[];
}): void {
  const { step, stepPath, argSpec, resolverCtx, action, errors } = args;
  if (argSpec.type !== "OBJECT_OF") return;
  const shape = argSpec.objectShape;
  if (!shape) return;

  const pluralValue = step.args?.[shape.parameterizedBy];
  if (typeof pluralValue !== "string" || pluralValue.startsWith(REF_PREFIX)) {
    return;
  }
  const value = step.args?.[argSpec.name];
  if (value === undefined) return;
  const argPath = joinPath(stepPath, "args", argSpec.name);

  if (typeof value !== "string" || !value.startsWith(REF_PREFIX)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      validateObjectLiteralArg({
        value: value as Record<string, unknown>,
        argPath,
        pluralValue,
        resolverCtx,
        action,
        errors,
      });
    }
    return;
  }
  const resolved = unwrapNullable(resolveRefType(value, action, resolverCtx));
  if (resolved.type === "UNKNOWN" || resolved.type === "UNRESOLVED") return;
  if (resolved.type === "OBJECT_OF") {
    const refPlural = resolved.resolved?.plural;
    if (refPlural && refPlural !== pluralValue) {
      errors.push({
        field: argPath,
        message: `Reference resolves to '${refPlural}' but '${argSpec.name}' expects '${pluralValue}'`,
      });
    }
    return;
  }
  errors.push({
    field: argPath,
    message: `Reference resolves to ${resolved.type}; expected OBJECT_OF '${pluralValue}'`,
  });
}

/**
 * `WHERE` arg validation. Walks `{ field: { op: value } }` against the
 * plural's FieldDefinitions; rejects unknown fields, operators not allowed
 * for the field type, shorthand attempts, and operand type mismatches.
 * Plural is found via the sibling `OBJECT_TYPE` arg in the same command.
 */
export function validateWhereArg(args: {
  step: StepDto;
  stepPath: string;
  argSpec: CommandArgSpec;
  cmd: CommandCatalogItemDto;
  resolverCtx: ResolverContext;
  action: ValidatableAction;
  errors: ValidationError[];
}): void {
  const { step, stepPath, argSpec, cmd, resolverCtx, action, errors } = args;
  if (argSpec.type !== "WHERE") return;
  const value = step.args?.[argSpec.name];
  if (value === undefined) return;
  const argPath = joinPath(stepPath, "args", argSpec.name);

  const pluralArg = cmd.args.find((a) => a.type === "OBJECT_TYPE");
  if (!pluralArg) return; // command misconfigured — runtime catches.
  const pluralValue = step.args?.[pluralArg.name];
  if (typeof pluralValue !== "string" || pluralValue.startsWith(REF_PREFIX)) {
    return;
  }

  validateWhereBody({
    value,
    argPath,
    pluralValue,
    cmdName: cmd.name,
    resolverCtx,
    action,
    errors,
  });
}

/**
 * Body walker for WHERE — runs against an already-resolved plural. Reused by
 * `validateWhereArg` (top-level) and `validateIncludeArg` (per-entry sub-arg).
 */
export function validateWhereBody(args: {
  value: unknown;
  argPath: string;
  pluralValue: string;
  cmdName?: string;
  resolverCtx: ResolverContext;
  action: ValidatableAction;
  errors: ValidationError[];
}): void {
  const { value, argPath, pluralValue, cmdName, resolverCtx, action, errors } = args;

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    errors.push({
      field: argPath,
      message: "where must be an object of { field: { op: value } } pairs",
    });
    return;
  }

  const fields = resolverCtx.objectFields.get(pluralValue);
  if (!fields) return;
  const fieldByName = new Map(fields.map((f) => [f.name, f]));

  for (const [fieldName, opObject] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const fieldPath = joinPath(argPath, fieldName);
    const field = fieldByName.get(fieldName);
    if (!field) {
      errors.push({
        field: fieldPath,
        message: `Unknown field '${fieldName}' on '${pluralValue}'`,
      });
      continue;
    }
    if (cmdName === "DB_FIND_ONE" && !field.isUnique) {
      errors.push({
        field: fieldPath,
        message: `Field '${fieldName}' is not unique — DB_FIND_ONE only allows unique fields in where`,
      });
      continue;
    }
    if (
      typeof opObject !== "object" ||
      opObject === null ||
      Array.isArray(opObject)
    ) {
      errors.push({
        field: fieldPath,
        message:
          'Each where field needs an operator object — shorthand like { field: "x" } is not supported, use { field: { eq: "x" } }',
      });
      continue;
    }
    const ops = opObject as Record<string, unknown>;
    if (Object.keys(ops).length === 0) {
      errors.push({
        field: fieldPath,
        message: "where field needs at least one operator",
      });
      continue;
    }
    for (const [opName, opValue] of Object.entries(ops)) {
      const spec = findOperatorSpec(field.type, opName);
      if (!spec) {
        errors.push({
          field: joinPath(fieldPath, opName),
          message: `Operator '${opName}' is not allowed on ${field.type} field '${fieldName}'`,
        });
        continue;
      }
      validateOperatorValue({
        opValue,
        spec,
        field,
        path: joinPath(fieldPath, opName),
        resolverCtx,
        action,
        errors,
      });
    }
  }
}

function validateOperatorValue(args: {
  opValue: unknown;
  spec: OperatorSpec;
  field: ObjectFieldRef;
  path: string;
  resolverCtx: ResolverContext;
  action: ValidatableAction;
  errors: ValidationError[];
}): void {
  const { opValue, spec, field, path, resolverCtx, action, errors } = args;

  if (spec.valueKind === "boolean") {
    if (typeof opValue === "string" && opValue.startsWith(REF_PREFIX)) {
      const resolved = unwrapNullable(
        resolveRefType(opValue, action, resolverCtx),
      );
      if (resolved.type !== "BOOLEAN" && !isUnknownish(resolved)) {
        errors.push({
          field: path,
          message: `Reference resolves to ${resolved.type}; '${spec.name}' expects BOOLEAN`,
        });
      }
      return;
    }
    if (typeof opValue !== "boolean") {
      errors.push({
        field: path,
        message: `'${spec.name}' expects boolean (true / false)`,
      });
    }
    return;
  }

  if (spec.valueKind === "list") {
    if (typeof opValue === "string" && opValue.startsWith(REF_PREFIX)) {
      // LIST_OF refs aren't producible today; runtime catches type mismatch.
      return;
    }
    if (!Array.isArray(opValue)) {
      errors.push({
        field: path,
        message: `'${spec.name}' expects an array`,
      });
      return;
    }
    opValue.forEach((entry, i) => {
      if (typeof entry === "string" && entry.startsWith(REF_PREFIX)) {
        const resolved = unwrapNullable(
          resolveRefType(entry, action, resolverCtx),
        );
        checkPrimitiveMatch({
          resolved,
          fieldType: field.type,
          spec,
          path: joinPath(path, i),
          errors,
        });
        return;
      }
      checkLiteralMatchesFieldType({
        literal: entry,
        fieldType: field.type,
        opName: spec.name,
        path: joinPath(path, i),
        errors,
      });
    });
    return;
  }

  // single
  if (typeof opValue === "string" && opValue.startsWith(REF_PREFIX)) {
    const resolved = unwrapNullable(
      resolveRefType(opValue, action, resolverCtx),
    );
    checkPrimitiveMatch({
      resolved,
      fieldType: field.type,
      spec,
      path,
      errors,
    });
    return;
  }
  checkLiteralMatchesFieldType({
    literal: opValue,
    fieldType: field.type,
    opName: spec.name,
    path,
    errors,
  });
}

function checkPrimitiveMatch(args: {
  resolved: ReturnType;
  fieldType: ObjectFieldType;
  spec: OperatorSpec;
  path: string;
  errors: ValidationError[];
}): void {
  const { resolved, fieldType, spec, path, errors } = args;
  if (isUnknownish(resolved)) return;
  if (!isPrimitiveReturnType(resolved)) {
    errors.push({
      field: path,
      message: `Reference resolves to ${resolved.type}; '${spec.name}' expects ${fieldType}`,
    });
    return;
  }
  if (!primitiveCompatible(resolved.type, fieldType)) {
    errors.push({
      field: path,
      message: `Reference resolves to ${resolved.type}; '${spec.name}' expects ${fieldType}`,
    });
  }
}

function checkLiteralMatchesFieldType(args: {
  literal: unknown;
  fieldType: ObjectFieldType;
  path: string;
  errors: ValidationError[];
  opName?: string;
}): void {
  const { literal, fieldType, path, errors, opName } = args;
  let ok: boolean;
  switch (fieldType) {
    case "NUMBER":
      ok = typeof literal === "number";
      break;
    case "TEXT":
    case "UUID":
    case "DATETIME":
    case "ENUM":
    case "PASSWORD":
      ok = typeof literal === "string";
      break;
    default:
      assertNever(fieldType);
  }
  if (!ok) {
    const prefix = opName ? `'${opName}' on a` : "A";
    errors.push({
      field: path,
      message: `${prefix} ${fieldType} field expects a ${fieldType.toLowerCase()} value`,
    });
  }
}

function validateObjectLiteralArg(args: {
  value: Record<string, unknown>;
  argPath: string;
  pluralValue: string;
  resolverCtx: ResolverContext;
  action: ValidatableAction;
  errors: ValidationError[];
}): void {
  const { value, argPath, pluralValue, resolverCtx, action, errors } = args;
  const fields = resolverCtx.objectFields.get(pluralValue);
  if (!fields) return;
  const fieldByName = new Map(fields.map((field) => [field.name, field]));

  for (const [key, val] of Object.entries(value)) {
    const field = fieldByName.get(key);
    if (!field) continue;
    const fieldPath = joinPath(argPath, key);

    if (typeof val === "string" && val.startsWith(REF_PREFIX)) {
      const resolved = unwrapNullable(resolveRefType(val, action, resolverCtx));
      if (
        !isUnknownish(resolved) &&
        (!isPrimitiveReturnType(resolved) ||
          !primitiveCompatible(resolved.type, field.type))
      ) {
        errors.push({
          field: fieldPath,
          message: `Reference resolves to ${resolved.type}; field '${key}' expects ${field.type}`,
        });
      }
    } else if (val !== null) {
      checkLiteralMatchesFieldType({ literal: val, fieldType: field.type, path: fieldPath, errors });
    }
  }
}

function isUnknownish(rt: ReturnType): boolean {
  return rt.type === "UNKNOWN" || rt.type === "UNRESOLVED";
}

// TEXT and UUID are interchangeable (UUID is a string subset). NUMBER strict.
// DATETIME maps to TEXT in the return-type system (ISO string).
function primitiveCompatible(
  resolved: ReturnType["type"],
  fieldType: ObjectFieldType,
): boolean {
  switch (fieldType) {
    case "NUMBER":
      return resolved === "NUMBER";
    case "TEXT":
    case "UUID":
    case "DATETIME":
    case "ENUM":
    case "PASSWORD":
      return resolved === "TEXT" || resolved === "UUID";
    default:
      assertNever(fieldType);
  }
}

/**
 * Validates an `ORDER_BY` arg: array of `{ field, direction }` where `field`
 * is one of the FieldDefinition names on the plural the sibling
 * `OBJECT_TYPE` arg resolves to.
 */
export function validateOrderByArg(args: {
  step: StepDto;
  stepPath: string;
  argSpec: CommandArgSpec;
  cmd: CommandCatalogItemDto;
  resolverCtx: ResolverContext;
  errors: ValidationError[];
}): void {
  const { step, stepPath, argSpec, cmd, resolverCtx, errors } = args;
  if (argSpec.type !== "ORDER_BY") return;
  const value = step.args?.[argSpec.name];
  if (value === undefined) return;

  const argPath = joinPath(stepPath, "args", argSpec.name);
  const pluralArg = cmd.args.find((a) => a.type === "OBJECT_TYPE");
  if (!pluralArg) return; // command misconfigured — let the runtime catch.
  const pluralValue = step.args?.[pluralArg.name];
  if (typeof pluralValue !== "string" || pluralValue.startsWith(REF_PREFIX)) {
    return;
  }
  validateOrderByBody({ value, argPath, pluralValue, resolverCtx, errors });
}

/**
 * Body walker for ORDER_BY — runs against an already-resolved plural. Shared
 * with `validateIncludeArg` so each include entry can sort by target fields.
 */
export function validateOrderByBody(args: {
  value: unknown;
  argPath: string;
  pluralValue: string;
  resolverCtx: ResolverContext;
  errors: ValidationError[];
}): void {
  const { value, argPath, pluralValue, resolverCtx, errors } = args;
  if (!Array.isArray(value)) {
    errors.push({
      field: argPath,
      message: "orderBy must be an array of { field, direction }",
    });
    return;
  }
  const fields = resolverCtx.objectFields.get(pluralValue);
  if (!fields) return;
  const fieldNames = new Set(fields.map((f) => f.name));

  value.forEach((rawEntry, index) => {
    const entryPath = joinPath(argPath, index);
    if (
      typeof rawEntry !== "object" ||
      rawEntry === null ||
      Array.isArray(rawEntry)
    ) {
      errors.push({
        field: entryPath,
        message: "orderBy entry must be an object { field, direction }",
      });
      return;
    }
    const entry = rawEntry as Record<string, unknown>;
    if (typeof entry.field !== "string") {
      errors.push({
        field: joinPath(entryPath, "field"),
        message: "field must be a string",
      });
    } else if (!fieldNames.has(entry.field)) {
      errors.push({
        field: joinPath(entryPath, "field"),
        message: `Unknown field '${entry.field}' on '${pluralValue}'`,
      });
    }
    if (
      entry.direction !== undefined &&
      entry.direction !== "asc" &&
      entry.direction !== "desc"
    ) {
      errors.push({
        field: joinPath(entryPath, "direction"),
        message: 'direction must be "asc" or "desc"',
      });
    }
  });
}

/**
 * Validates an `INCLUDE` arg: array of `{ object, via, as?, where?, orderBy?,
 * limit? }`. The `object` must be a known plural; `via` must connect the
 * source plural (sibling `OBJECT_TYPE` arg) and the target plural in either
 * direction:
 *   - forward (belongs-to): `source.fields[via].relatesTo === target`
 *   - reverse (has-many):   `target.fields[via].relatesTo === source`
 * Sub-args reuse `validateWhereBody` / `validateOrderByBody` against the
 * target plural.
 */
export function validateIncludeArg(args: {
  step: StepDto;
  stepPath: string;
  argSpec: CommandArgSpec;
  cmd: CommandCatalogItemDto;
  resolverCtx: ResolverContext;
  action: ValidatableAction;
  errors: ValidationError[];
}): void {
  const { step, stepPath, argSpec, cmd, resolverCtx, action, errors } = args;
  if (argSpec.type !== "INCLUDE") return;
  const value = step.args?.[argSpec.name];
  if (value === undefined) return;
  const argPath = joinPath(stepPath, "args", argSpec.name);
  if (!Array.isArray(value)) {
    errors.push({
      field: argPath,
      message: "include must be an array of { object, via, ... } entries",
    });
    return;
  }

  const pluralArg = cmd.args.find((a) => a.type === "OBJECT_TYPE");
  if (!pluralArg) return;
  const sourcePlural = step.args?.[pluralArg.name];
  if (
    typeof sourcePlural !== "string" ||
    sourcePlural.startsWith(REF_PREFIX)
  ) {
    return;
  }
  const sourceFields = resolverCtx.objectFields.get(sourcePlural);

  value.forEach((rawEntry, index) => {
    const entryPath = joinPath(argPath, index);
    if (
      typeof rawEntry !== "object" ||
      rawEntry === null ||
      Array.isArray(rawEntry)
    ) {
      errors.push({
        field: entryPath,
        message: "include entry must be an object",
      });
      return;
    }
    const entry = rawEntry as Record<string, unknown>;
    if (typeof entry.object !== "string" || entry.object.length === 0) {
      errors.push({
        field: joinPath(entryPath, "object"),
        message: "object is required",
      });
      return;
    }
    const targetPlural = entry.object;
    if (!resolverCtx.objectFields.has(targetPlural)) {
      errors.push({
        field: joinPath(entryPath, "object"),
        message: `Unknown object '${targetPlural}'`,
      });
      return;
    }
    if (typeof entry.via !== "string" || entry.via.length === 0) {
      errors.push({
        field: joinPath(entryPath, "via"),
        message: "via is required",
      });
      return;
    }
    const via = entry.via;
    const targetFields = resolverCtx.objectFields.get(targetPlural);

    const forwardField = sourceFields?.find(
      (field) => field.name === via && field.relatesTo === targetPlural,
    );
    const reverseField = targetFields?.find(
      (field) => field.name === via && field.relatesTo === sourcePlural,
    );
    if (!forwardField && !reverseField) {
      errors.push({
        field: joinPath(entryPath, "via"),
        message: `via '${via}' doesn't connect '${sourcePlural}' and '${targetPlural}' as a foreign key`,
      });
      return;
    }

    if (
      entry.as !== undefined &&
      (typeof entry.as !== "string" || entry.as.length === 0)
    ) {
      errors.push({
        field: joinPath(entryPath, "as"),
        message: "as must be a non-empty string",
      });
    }
    if (entry.where !== undefined) {
      validateWhereBody({
        value: entry.where,
        argPath: joinPath(entryPath, "where"),
        pluralValue: targetPlural,
        resolverCtx,
        action,
        errors,
      });
    }
    if (entry.orderBy !== undefined) {
      validateOrderByBody({
        value: entry.orderBy,
        argPath: joinPath(entryPath, "orderBy"),
        pluralValue: targetPlural,
        resolverCtx,
        errors,
      });
    }
    if (entry.limit !== undefined) {
      const limitPath = joinPath(entryPath, "limit");
      if (
        typeof entry.limit === "string" &&
        entry.limit.startsWith(REF_PREFIX)
      ) {
        const resolved = unwrapNullable(
          resolveRefType(entry.limit, action, resolverCtx),
        );
        if (
          resolved.type !== "NUMBER" &&
          resolved.type !== "UNKNOWN" &&
          resolved.type !== "UNRESOLVED"
        ) {
          errors.push({
            field: limitPath,
            message: `Reference resolves to ${resolved.type}; limit expects NUMBER`,
          });
        }
      } else if (typeof entry.limit !== "number" || entry.limit < 0) {
        errors.push({
          field: limitPath,
          message: "limit must be a non-negative number",
        });
      }
    }
  });
}
