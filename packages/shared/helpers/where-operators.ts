import type { ObjectFieldType } from "./object-field-ref";

/**
 * `valueKind` declares the shape of an operator's single operand:
 * - `"single"` → one value of the field's type (TEXT → string, NUMBER → number).
 * - `"list"`   → array of values of the field's type (`in`, `nin`).
 * - `"boolean"` → literal true/false (`is_null`).
 *
 */
export type OperatorValueKind = "single" | "list" | "boolean";

export interface OperatorSpec {
  name: string;
  valueKind: OperatorValueKind;
}

const COMMON: OperatorSpec[] = [
  { name: "eq", valueKind: "single" },
  { name: "neq", valueKind: "single" },
  { name: "in", valueKind: "list" },
  { name: "nin", valueKind: "list" },
  { name: "is_null", valueKind: "boolean" },
];

const TEXT_LIKE: OperatorSpec[] = [
  { name: "contains", valueKind: "single" },
  { name: "starts_with", valueKind: "single" },
  { name: "ends_with", valueKind: "single" },
];

const NUMBER_RANGE: OperatorSpec[] = [
  { name: "gt", valueKind: "single" },
  { name: "gte", valueKind: "single" },
  { name: "lt", valueKind: "single" },
  { name: "lte", valueKind: "single" },
];

/**
 * Single source of truth for which operators apply to which field type.
 * Read by both the engine zod-builder and the validator.
 */
export const OPERATORS_BY_FIELD_TYPE: Record<ObjectFieldType, OperatorSpec[]> =
  {
    TEXT: [...COMMON, ...TEXT_LIKE],
    UUID: [...COMMON],
    NUMBER: [...COMMON, ...NUMBER_RANGE],
    DATETIME: [...COMMON, ...NUMBER_RANGE],
    ENUM: [...COMMON],
    PASSWORD: [],
  };

/** Lookup helper. Returns the spec or undefined when the operator isn't valid for the type. */
export function findOperatorSpec(
  fieldType: ObjectFieldType,
  operatorName: string,
): OperatorSpec | undefined {
  return OPERATORS_BY_FIELD_TYPE[fieldType].find(
    (op) => op.name === operatorName,
  );
}
