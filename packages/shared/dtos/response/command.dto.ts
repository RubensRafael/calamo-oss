import type { ReturnType } from "../../helpers/return-types";

/**
 * Shape of a command argument slot.
 *
 * - `OBJECT_TYPE` — a string constrained to a plural name from the project.
 * - `OBJECT_OF`  — a record literal of the plural's fields (see `objectShape`).
 * - `WHERE`      — an operator-object filter over the plural's fields. Plural
 *                  is found via the sibling `OBJECT_TYPE` arg.
 * - `ORDER_BY`   — `Array<{ field, direction }>` with `field` constrained to
 *                  the plural's `FieldDefinition` names. Plural ditto.
 * - `INCLUDE`    — `Array<{ object, via, ... }>` eager-loading related rows.
 *                  Direction (forward/reverse) is detected from `relatesTo`.
 */
export type CommandArgType =
  | "TEXT"
  | "NUMBER"
  | "UUID"
  | "BOOLEAN"
  | "LIST_OF_ANY"
  | "ANY"
  | "STEP_SEQUENCE"
  | "OBJECT_OF"
  | "OBJECT_TYPE"
  | "ORDER_BY"
  | "WHERE"
  | "INCLUDE"
  | "ENUM"
  | "LIST_OF_SCOPE_GROUP_TYPE";

/**
 * Shape contract for `OBJECT_OF` args. `parameterizedBy` names the sibling
 * arg whose value pins the plural; `mode` selects the per-field schema:
 * - `"strict"`  ↔ `object:<plural>` (every required field present, types match).
 * - `"partial"` ↔ `partial:<plural>` (every key optional, types match).
 */
export interface CommandArgObjectShape {
  parameterizedBy: string;
  mode: "strict" | "partial";
}

export interface CommandEnumOption {
  value: string;
  label: string;
}

export interface CommandArgSpec {
  name: string;
  type: CommandArgType;
  required: boolean;
  description?: string;
  /** Required when `type === "OBJECT_OF"`. */
  objectShape?: CommandArgObjectShape;
  /** Required when `type === "ENUM"`. */
  enumOptions?: CommandEnumOption[];
}

/**
 * Static per-step option (author-time switch). Distinct from args: options
 * never accept refs and are not part of the runtime data flow.
 */
export interface CommandOptionSpec {
  name: string;
  type: "TEXT" | "NUMBER" | "BOOLEAN" | "ENUM";
  required: boolean;
  default?: unknown;
  description?: string;
  /** Required when `type === "ENUM"`. */
  enumOptions?: CommandEnumOption[];
}

export class CommandCatalogItemDto {
  name: string;
  description?: string;
  args: CommandArgSpec[];
  /** Static return-type metadata; action-level return is derived. */
  returns: ReturnType;
  /** Author-time options; absent ↔ no configurable options. */
  options?: CommandOptionSpec[];

  constructor(data: {
    name: string;
    description?: string;
    args: CommandArgSpec[];
    returns: ReturnType;
    options?: CommandOptionSpec[];
  }) {
    this.name = data.name;
    this.description = data.description;
    this.args = data.args;
    this.returns = data.returns;
    this.options = data.options;
  }
}
