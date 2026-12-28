export type ObjectFieldType = "TEXT" | "NUMBER" | "UUID" | "DATETIME" | "ENUM" | "PASSWORD";

/**
 * Lightweight FieldDefinition snapshot consumed by the validator and
 * resolver. Backend and frontend project richer DTOs into this shape.
 */
export interface ObjectFieldRef {
  name: string;
  type: ObjectFieldType;
  isCreatable: boolean;
  isUpdatable: boolean;
  isRequired: boolean;
  isNullable: boolean;
  isUnique: boolean;
  /** Plural name of the FK target when this field is a belongs-to relation. */
  relatesTo: string | null;
  /** Allowed values when type === "ENUM". Empty for all other types. */
  enumValues: string[];
}
