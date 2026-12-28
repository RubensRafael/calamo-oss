import type { ObjectDefinition, FieldDefinition, FieldType, OnDeleteBehavior } from "@calamo/db";
import type { FieldValidations, FieldDefaultValue } from "../request/object.dto";

export interface IncomingRelationDto {
  objectId: string;
  objectName: string;
  pluralName: string;
  fieldId: string;
  fieldName: string;
  fieldLabel: string;
  isOneToOne: boolean;
}

export class ObjectResponseDto {
  id: string;
  projectId: string;
  name: string;
  pluralName: string;
  singularLabel: string;
  pluralLabel: string;
  createdAt: string;
  updatedAt: string;

  constructor(data: ObjectDefinition) {
    this.id = data.id;
    this.projectId = data.projectId;
    this.name = data.name;
    this.pluralName = data.pluralName;
    this.singularLabel = data.singularLabel;
    this.pluralLabel = data.pluralLabel;
    this.createdAt = data.createdAt.toISOString();
    this.updatedAt = data.updatedAt.toISOString();
  }
}

export class FieldResponseDto {
  id: string;
  objectId: string;
  name: string;
  label: string;
  type: FieldType;
  isVisible: boolean;
  isCreatable: boolean;
  isUpdatable: boolean;
  isRequired: boolean;
  isNullable: boolean;
  isUnique: boolean;
  numberDisplayPrecision: number | null;
  /** Plural name of the FK target when this field is a belongs-to relation. */
  relatesTo: string | null;
  /** True when the FK is a 1:1 relation (UNIQUE constraint). */
  isOneToOne: boolean;
  /** ON DELETE behavior for the FK constraint. Only meaningful when relatesTo is set. */
  onDelete: OnDeleteBehavior;
  /** When true, this field's value is included in end-user token metadata via ISSUE_TOKEN. */
  isAuthTokenMetadata: boolean;
  /** Allowed values when type === "ENUM". Empty array for all other types. */
  enumValues: string[];
  /** Scalar applied at insert time when the field is omitted; null when unset. */
  defaultValue: FieldDefaultValue;
  validations: FieldValidations | null;
  createdAt: string;
  updatedAt: string;

  constructor(data: FieldDefinition) {
    this.id = data.id;
    this.objectId = data.objectId;
    this.name = data.name;
    this.label = data.label;
    this.type = data.type;
    this.isVisible = data.isVisible;
    this.isCreatable = data.isCreatable;
    this.isUpdatable = data.isUpdatable;
    this.isRequired = data.isRequired;
    this.isNullable = data.isNullable;
    this.isUnique = data.isUnique;
    this.numberDisplayPrecision = data.numberDisplayPrecision;
    this.relatesTo = data.relatesTo;
    this.isOneToOne = data.isOneToOne;
    this.onDelete = data.onDelete;
    this.isAuthTokenMetadata = data.isAuthTokenMetadata;
    this.enumValues = data.enumValues;
    this.defaultValue = (data.defaultValue ?? null) as FieldDefaultValue;
    this.validations = (data.validations ?? null) as FieldValidations | null;
    this.createdAt = data.createdAt.toISOString();
    this.updatedAt = data.updatedAt.toISOString();
  }
}
