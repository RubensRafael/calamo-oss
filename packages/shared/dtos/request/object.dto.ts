import { z } from "zod";
import { SNAKE_CASE_PATTERN } from "../../helpers/patterns";

export const CreateObjectSchema = z.object({
  name: z
    .string()
    .regex(SNAKE_CASE_PATTERN, "Must be snake_case (e.g. customer_order): start with a lowercase letter, then only lowercase letters, digits and underscores"),
  pluralName: z
    .string()
    .regex(SNAKE_CASE_PATTERN, "Must be snake_case (e.g. customer_orders): start with a lowercase letter, then only lowercase letters, digits and underscores"),
  singularLabel: z.string().min(1),
  pluralLabel: z.string().min(1),
});
export type CreateObjectInput = z.input<typeof CreateObjectSchema>;
export type CreateObjectDto = z.infer<typeof CreateObjectSchema>;

export const UpdateObjectSchema = z.object({
  singularLabel: z.string().min(1).optional(),
  pluralLabel: z.string().min(1).optional(),
});
export type UpdateObjectDto = z.infer<typeof UpdateObjectSchema>;

export const FieldValidationsSchema = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  minLength: z.number().int().min(0).optional(),
  maxLength: z.number().int().min(1).optional(),
  allowedValues: z.array(z.string().min(1)).min(1).optional(),
});
export type FieldValidations = z.infer<typeof FieldValidationsSchema>;

/**
 * A field's scalar default: a string or number, `null` to clear it, or absent
 * to leave it unchanged. Type-specific coercion (e.g. ENUM membership) happens
 * in `FieldsService`.
 */
export const DefaultValueSchema = z
  .union([z.string(), z.number()])
  .nullable()
  .optional();
export type FieldDefaultValue = string | number | null;

// Cross-flag invariants (numberDisplayPrecision↔type, isRequired↔isNullable,
// isCreatable↔isRequired) live in FieldsService.validateFieldInvariants so
// create/update share a single enforcement path.
export const CreateFieldSchema = z.object({
  name: z
    .string()
    .regex(SNAKE_CASE_PATTERN, "Must be snake_case (e.g. email_address): start with a lowercase letter, then only lowercase letters, digits and underscores"),
  label: z.string().min(1),
  type: z.enum(["TEXT", "NUMBER", "UUID", "DATETIME", "ENUM", "PASSWORD"]),
  isVisible: z.boolean().optional(),
  isCreatable: z.boolean().optional(),
  isUpdatable: z.boolean().optional(),
  isRequired: z.boolean().optional(),
  isNullable: z.boolean().optional(),
  numberDisplayPrecision: z.number().int().min(0).optional(),
  /** Adds a UNIQUE constraint to the column. Immutable post-creation. */
  isUnique: z.boolean().optional(),
  /**
   * Plural name of the target object when this field is a belongs-to FK.
   * Only valid when `type === "UUID"`. Cross-flag check + target existence
   * check enforced in `FieldsService.create`. Immutable post-creation.
   */
  relatesTo: z.string().min(1).optional(),
  /** When true the FK column is UNIQUE — a 1:1 relation. Only valid with relatesTo. */
  isOneToOne: z.boolean().optional(),
  /**
   * ON DELETE behavior for the FK constraint. Only valid when relatesTo is set.
   * SET_NULL requires isNullable = true.
   */
  onDelete: z.enum(["RESTRICT", "SET_NULL", "CASCADE"]).optional(),
  /** When true, this field's value is included in end-user token metadata via ISSUE_TOKEN. */
  isAuthTokenMetadata: z.boolean().optional(),
  /** Allowed string values. Required when `type === "ENUM"`, ignored otherwise. */
  enumValues: z.array(z.string().min(1)).min(1).optional(),
  /**
   * Scalar default applied at insert time when this field is omitted. Coerced
   * and validated against the field type in `FieldsService`. Not allowed on
   * PASSWORD or relation (relatesTo) fields.
   */
  defaultValue: DefaultValueSchema,
  validations: FieldValidationsSchema.optional(),
});
export type CreateFieldInput = z.input<typeof CreateFieldSchema>;
export type CreateFieldDto = z.infer<typeof CreateFieldSchema>;

export const UpdateFieldSchema = z.object({
  label: z.string().min(1).optional(),
  isVisible: z.boolean().optional(),
  isCreatable: z.boolean().optional(),
  isUpdatable: z.boolean().optional(),
  isRequired: z.boolean().optional(),
  /** Toggle the column's NOT NULL constraint. Runs `ALTER COLUMN SET/DROP NOT NULL`. */
  isNullable: z.boolean().optional(),
  numberDisplayPrecision: z.number().int().min(0).optional(),
  /** Toggle the UNIQUE constraint on the column. Adding guards against existing duplicates. */
  isUnique: z.boolean().optional(),
  /**
   * Change the ON DELETE behavior of the FK constraint. Only valid when the field has relatesTo.
   * SET_NULL requires the field to be nullable.
   */
  onDelete: z.enum(["RESTRICT", "SET_NULL", "CASCADE"]).optional(),
  /** Replace the allowed values for an ENUM field. Removing a value is blocked if any rows hold it. */
  enumValues: z.array(z.string().min(1)).min(1).optional(),
  /** Pass `null` to clear the default; a scalar to set it. */
  defaultValue: DefaultValueSchema,
  /** Pass `null` to clear validations; an object to set/replace them. */
  validations: FieldValidationsSchema.nullable().optional(),
});
export type UpdateFieldDto = z.infer<typeof UpdateFieldSchema>;
