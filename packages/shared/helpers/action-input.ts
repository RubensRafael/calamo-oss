import type {
  ActionInputType,
  ObjectInputType,
  ObjectShapedInputType,
  PartialInputType,
} from "../dtos/request/action.dto";

const OBJECT_INPUT_PREFIX = "object:";
const PARTIAL_INPUT_PREFIX = "partial:";

// The payload validation mode attached to an object-shaped input type.
// `strict` enforces field-level required; `partial` makes every field
// optional (patch semantics). Kept next to the prefix constants so a new
// prefix lands in a single file.
export type ObjectPayloadMode = "strict" | "partial";

export const isObjectInputType = (
  type: ActionInputType,
): type is ObjectInputType => type.startsWith(OBJECT_INPUT_PREFIX);

export const isPartialInputType = (
  type: ActionInputType,
): type is PartialInputType => type.startsWith(PARTIAL_INPUT_PREFIX);

export const isObjectShapedInputType = (
  type: ActionInputType,
): type is ObjectShapedInputType =>
  isObjectInputType(type) || isPartialInputType(type);

export const extractObjectTypeName = (type: ObjectShapedInputType): string =>
  type.slice(type.indexOf(":") + 1);

export const extractObjectShapedMode = (
  type: ObjectShapedInputType,
): ObjectPayloadMode => (isObjectInputType(type) ? "strict" : "partial");
