"use client";

import { useForm, useWatch } from "react-hook-form";
import { createField } from "@/data/services/objects.api";
import { useProject } from "@/contexts/ProjectContext";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { displayArrayToastErrors } from "@/lib/utils";
import { Plus } from "lucide-react";
import type { FieldType } from "@calamo/db";
import type { CreateFieldDto, FieldValidations } from "@calamo/shared";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

type RelationDirection = "belongs_to" | "has_one" | "has_many";

interface AddFieldFormProps {
  objectId: string;
  onSuccess: () => void;
}

interface FormValues {
  name: string;
  label: string;
  type: FieldType;
  isVisible: boolean;
  isUpdatable: boolean;
  isRequired: boolean;
  isNullable: boolean;
  isUnique: boolean;
  defaultValue: string;
  numberDisplayPrecision: string;
  relatesTo: string;
  direction: RelationDirection;
  onDelete: "RESTRICT" | "SET_NULL" | "CASCADE";
  // ENUM
  enumValues: string; // comma-separated
  // TEXT validations
  minLength: string;
  maxLength: string;
  allowedValues: string; // comma-separated
  // NUMBER validations
  min: string;
  max: string;
  // Auth
  isAuthTokenMetadata: boolean;
}

const TYPES: FieldType[] = [
  "TEXT",
  "NUMBER",
  "UUID",
  "DATETIME",
  "ENUM",
  "PASSWORD",
];

const DEFAULT_VALUES: FormValues = {
  name: "",
  label: "",
  type: "TEXT",
  isVisible: true,
  isUpdatable: true,
  isRequired: true,
  isNullable: false,
  isUnique: false,
  defaultValue: "",
  numberDisplayPrecision: "",
  relatesTo: "",
  direction: "belongs_to",
  onDelete: "RESTRICT",
  enumValues: "",
  minLength: "",
  maxLength: "",
  allowedValues: "",
  min: "",
  max: "",
  isAuthTokenMetadata: false,
};

/** A scalar default is only meaningful on non-PASSWORD, non-relation fields. */
function allowsDefault(values: FormValues): boolean {
  const isRelation = values.type === "UUID" && values.relatesTo !== "";
  return values.type !== "PASSWORD" && !isRelation;
}

function buildDto(values: FormValues): CreateFieldDto {
  const defaultProvided =
    allowsDefault(values) && values.defaultValue.trim() !== "";
  const dto: CreateFieldDto = {
    name: values.name,
    label: values.label,
    type: values.type,
    isVisible: values.isVisible,
    isUpdatable: values.isUpdatable,
    // A NOT NULL column needs either required=true or a default.
    isRequired: values.isRequired || (!values.isNullable && !defaultProvided),
    isNullable: values.isNullable,
  };
  if (defaultProvided) {
    dto.defaultValue =
      values.type === "NUMBER"
        ? Number(values.defaultValue)
        : values.defaultValue;
  }
  if (values.type === "NUMBER" && values.numberDisplayPrecision !== "") {
    const parsed = Number(values.numberDisplayPrecision);
    if (Number.isFinite(parsed)) {
      dto.numberDisplayPrecision = parsed;
    }
  }
  if (values.type === "UUID" && values.relatesTo !== "") {
    dto.relatesTo = values.relatesTo;
    if (values.onDelete !== "RESTRICT") dto.onDelete = values.onDelete;
  }
  if (values.direction === "has_one") {
    dto.isOneToOne = true;
  }
  if (values.isUnique) {
    dto.isUnique = true;
  }
  if (values.isAuthTokenMetadata) {
    dto.isAuthTokenMetadata = true;
  }
  if (values.type === "ENUM") {
    const parsed = values.enumValues
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (parsed.length > 0) dto.enumValues = parsed;
  }
  const validations: FieldValidations = {};
  if (values.type === "TEXT") {
    const minLen = parseInt(values.minLength, 10);
    const maxLen = parseInt(values.maxLength, 10);
    if (!isNaN(minLen)) validations.minLength = minLen;
    if (!isNaN(maxLen)) validations.maxLength = maxLen;
    const allowed = values.allowedValues
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (allowed.length > 0) validations.allowedValues = allowed;
  }
  if (values.type === "NUMBER") {
    const minVal = parseFloat(values.min);
    const maxVal = parseFloat(values.max);
    if (!isNaN(minVal)) validations.min = minVal;
    if (!isNaN(maxVal)) validations.max = maxVal;
  }
  if (Object.keys(validations).length > 0) {
    dto.validations = validations;
  }
  return dto;
}

export function AddFieldForm({ objectId, onSuccess }: AddFieldFormProps) {
  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: DEFAULT_VALUES,
  });

  // Subscribe via useWatch so React Compiler can memoize this component.
  // useForm's `watch()` returns a function that the compiler can't safely
  // memoize and bails out of compilation for the whole component.
  const type = useWatch({ control, name: "type" });
  const isNullable = useWatch({ control, name: "isNullable" });
  const relatesTo = useWatch({ control, name: "relatesTo" });
  const direction = useWatch({ control, name: "direction" });
  const flagVisible = useWatch({ control, name: "isVisible" });
  const flagUpdatable = useWatch({ control, name: "isUpdatable" });
  const flagRequired = useWatch({ control, name: "isRequired" });
  const flagUnique = useWatch({ control, name: "isUnique" });
  const flagAuthMeta = useWatch({ control, name: "isAuthTokenMetadata" });
  const isNumber = type === "NUMBER";
  const isUuid = type === "UUID";
  const isEnum = type === "ENUM";
  const isPassword = type === "PASSWORD";
  const enumValuesRaw = useWatch({ control, name: "enumValues" });
  const enumValuesEmpty =
    isEnum &&
    enumValuesRaw
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean).length === 0;
  const defaultValueRaw = useWatch({ control, name: "defaultValue" });
  const allowsDefaultValue = !isPassword && !(isUuid && relatesTo !== "");
  const hasDefault = allowsDefaultValue && defaultValueRaw.trim() !== "";
  // A NOT NULL column with no default must be required (matches the backend invariant).
  const requiredForced = !isNullable && !hasDefault;
  const { objects } = useProject();

  const currentObject = objects.find((obj) => obj.id === objectId);
  const targetObject =
    relatesTo !== ""
      ? objects.find((obj) => obj.pluralName === relatesTo)
      : undefined;

  const relatesToProps = register("relatesTo");
  const typeProps = register("type");

  const onSubmit = handleSubmit(async (values) => {
    if (
      values.type === "UUID" &&
      values.relatesTo !== "" &&
      (values.direction === "has_many" || values.direction === "has_one")
    ) {
      const target = objects.find((obj) => obj.pluralName === values.relatesTo);
      if (!target) {
        displayArrayToastErrors([
          "Target object not found. It may have been deleted.",
        ]);
        return;
      }
      if (!currentObject) {
        displayArrayToastErrors(["Cannot resolve the current object."]);
        return;
      }
      // The FK field lives on the target object and points back to the current object.
      const dto = buildDto({ ...values, relatesTo: currentObject.pluralName });
      const result = await createField(target.id, dto);
      if (result.errors) {
        displayArrayToastErrors(result.errors);
        return;
      }
      toast.success(`Field "${dto.name}" created on "${target.pluralName}"`);
      reset(DEFAULT_VALUES);
      onSuccess();
      return;
    }

    const result = await createField(objectId, buildDto(values));
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    reset(DEFAULT_VALUES);
    onSuccess();
  });

  // A NOT NULL column needs required=true OR a default. Toggling off nullable
  // with no default forces required ON; with a default it's free.
  const handleNullableChange = (nullable: boolean) => {
    setValue("isNullable", nullable);
    if (!nullable && !hasDefault) {
      setValue("isRequired", true);
    }
  };

  const hasManyTargetMissing =
    isUuid &&
    relatesTo !== "" &&
    (direction === "has_many" || direction === "has_one") &&
    !targetObject;
  const submitBlocked = hasManyTargetMissing || enumValuesEmpty;

  const currentPluralName = currentObject?.pluralName ?? "this";
  const targetPluralName = targetObject?.pluralName ?? relatesTo;
  const fkPreview =
    isUuid && relatesTo !== ""
      ? direction === "belongs_to"
        ? `${currentPluralName} →(FK)→ ${targetPluralName}`
        : direction === "has_one"
          ? `${targetPluralName} →(FK·unique)→ ${currentPluralName}`
          : `${targetPluralName} →(FK)→ ${currentPluralName}`
      : null;

  return (
    <Card>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="fieldName">Identifier</FieldLabel>
              <Input
                id="fieldName"
                placeholder="email_address"
                aria-invalid={!!errors.name}
                {...register("name", {
                  required: "Name is required",
                  setValueAs: (v: string) => v.toLowerCase(),
                })}
              />
              <FieldDescription>
                Column name in the database — snake_case only
              </FieldDescription>
              {errors.name && <FieldError>{errors.name.message}</FieldError>}
              {isUuid &&
                relatesTo !== "" &&
                (direction === "has_many" || direction === "has_one") && (
                  <FieldDescription>
                    This field will be created on{" "}
                    {targetObject?.pluralLabel ?? relatesTo}
                  </FieldDescription>
                )}
            </Field>

            <Field data-invalid={!!errors.label}>
              <FieldLabel htmlFor="fieldLabel">Display label</FieldLabel>
              <Input
                id="fieldLabel"
                placeholder="Email Address"
                aria-invalid={!!errors.label}
                {...register("label", { required: "Label is required" })}
              />
              <FieldDescription>
                Shown to users in the UI — any format
              </FieldDescription>
              {errors.label && <FieldError>{errors.label.message}</FieldError>}
            </Field>

            <Field data-invalid={!!errors.type}>
              <FieldLabel htmlFor="fieldType">Type</FieldLabel>
              <select
                id="fieldType"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                {...typeProps}
                onChange={(e) => {
                  typeProps.onChange(e);
                  setValue("direction", "belongs_to");
                }}
              >
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              {errors.type && <FieldError>{errors.type.message}</FieldError>}
            </Field>
          </div>

          {isNumber && (
            <Field data-invalid={!!errors.numberDisplayPrecision}>
              <FieldLabel htmlFor="numberDisplayPrecision">
                Display precision (decimal places)
              </FieldLabel>
              <Input
                id="numberDisplayPrecision"
                type="number"
                min={0}
                placeholder="2"
                aria-invalid={!!errors.numberDisplayPrecision}
                {...register("numberDisplayPrecision")}
              />
              {errors.numberDisplayPrecision && (
                <FieldError>{errors.numberDisplayPrecision.message}</FieldError>
              )}
            </Field>
          )}

          {isUuid && (
            <Field data-invalid={!!errors.relatesTo}>
              <FieldLabel htmlFor="relatesTo">Related object</FieldLabel>
              <select
                id="relatesTo"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                {...relatesToProps}
                onChange={(e) => {
                  relatesToProps.onChange(e);
                  setValue("direction", "belongs_to");
                }}
              >
                <option value="">— none —</option>
                {objects.map((obj) => (
                  <option key={obj.id} value={obj.pluralName}>
                    {obj.pluralName}
                  </option>
                ))}
              </select>
              {errors.relatesTo && (
                <FieldError>{errors.relatesTo.message}</FieldError>
              )}
            </Field>
          )}

          {isUuid && relatesTo !== "" && (
            <>
              <Field>
                <FieldLabel htmlFor="direction">Relation direction</FieldLabel>
                <select
                  id="direction"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  {...register("direction")}
                >
                  <option value="belongs_to">
                    {currentObject?.pluralLabel ?? "These"} belong to one{" "}
                    {targetObject?.singularLabel ?? relatesTo}
                  </option>
                  <option value="has_one">
                    {currentObject?.singularLabel ?? "This"} has one{" "}
                    {targetObject?.singularLabel ?? relatesTo}
                  </option>
                  <option value="has_many">
                    {currentObject?.singularLabel ?? "This"} has many{" "}
                    {targetObject?.pluralLabel ?? relatesTo}
                  </option>
                </select>
              </Field>

              <Field>
                <FieldLabel htmlFor="onDelete">ON DELETE</FieldLabel>
                <select
                  id="onDelete"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  {...register("onDelete")}
                >
                  <option value="RESTRICT">RESTRICT (default)</option>
                  <option value="CASCADE">CASCADE</option>
                  <option value="SET_NULL">SET NULL (requires nullable)</option>
                </select>
                <FieldDescription>
                  What happens to this row when the referenced record is deleted.
                </FieldDescription>
              </Field>

              {fkPreview && (
                <p className="font-mono text-xs text-muted-foreground">
                  {fkPreview}
                </p>
              )}

              {hasManyTargetMissing && (
                <p className="text-xs text-destructive">
                  Target object not found. It may have been deleted.
                </p>
              )}
            </>
          )}

          {isEnum && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <p className="text-[11.5px] font-medium text-muted-foreground uppercase tracking-wide">
                Enum values
              </p>
              <Field data-invalid={enumValuesEmpty}>
                <FieldLabel htmlFor="enumValues">
                  Values{" "}
                  <span className="text-muted-foreground font-normal">
                    (comma-separated, required)
                  </span>
                </FieldLabel>
                <Input
                  id="enumValues"
                  placeholder="active, inactive, pending"
                  aria-invalid={enumValuesEmpty}
                  {...register("enumValues")}
                />
                <FieldDescription>
                  Values cannot be changed after creation without deleting the
                  field.
                </FieldDescription>
                {enumValuesEmpty && (
                  <FieldError>At least one value is required</FieldError>
                )}
              </Field>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ToggleSwitch
              id="flag-visible"
              checked={flagVisible}
              onChange={(v) => setValue("isVisible", v)}
              label="Visible"
              description="Returned in list and find responses."
            />
            <ToggleSwitch
              id="flag-updatable"
              checked={flagUpdatable}
              onChange={(v) => setValue("isUpdatable", v)}
              label="Updatable"
              description="Can be changed after the record is created."
            />
            <ToggleSwitch
              id="flag-nullable"
              checked={isNullable}
              onChange={handleNullableChange}
              label="Nullable"
              description="Allows NULL in the database column."
            />
            <ToggleSwitch
              id="flag-required"
              checked={flagRequired || requiredForced}
              onChange={(v) => setValue("isRequired", v)}
              disabled={requiredForced}
              label="Required"
              description={
                requiredForced
                  ? "Forced on — column is NOT NULL with no default."
                  : "Must be provided when inserting a record."
              }
            />
            <ToggleSwitch
              id="flag-unique"
              checked={flagUnique}
              onChange={(v) => setValue("isUnique", v)}
              label="Unique"
              description="Enforces a UNIQUE constraint at the database level."
            />
            {!isPassword && (
              <ToggleSwitch
                id="flag-auth-metadata"
                checked={flagAuthMeta}
                onChange={(v) => setValue("isAuthTokenMetadata", v)}
                label="Auth token metadata"
                description="Included in the JWT payload when this object is used for auth."
              />
            )}
          </div>

          {allowsDefaultValue && (
            <Field>
              <FieldLabel htmlFor="defaultValue">
                Default value{" "}
                <span className="text-muted-foreground font-normal">
                  (optional)
                </span>
              </FieldLabel>
              <Input
                id="defaultValue"
                type={isNumber ? "number" : "text"}
                placeholder={
                  isEnum
                    ? "one of the allowed values"
                    : "applied when this field is omitted"
                }
                {...register("defaultValue")}
              />
              <FieldDescription>
                Used at insert time when the field isn’t provided — lets a NOT
                NULL column accept writes that omit it.
              </FieldDescription>
            </Field>
          )}

          {isPassword && (
            <p className="text-[11px] text-muted-foreground">
              Value is hashed on save and never returned in responses.
            </p>
          )}

          {(isNumber || type === "TEXT") && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <p className="text-[11.5px] font-medium text-muted-foreground uppercase tracking-wide">
                Validations (optional)
              </p>
              {type === "TEXT" && (
                <div className="grid grid-cols-1 gap-3">
                  <Field>
                    <FieldLabel htmlFor="minLength">Min length</FieldLabel>
                    <Input
                      id="minLength"
                      type="number"
                      min={0}
                      placeholder="0"
                      {...register("minLength")}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="maxLength">Max length</FieldLabel>
                    <Input
                      id="maxLength"
                      type="number"
                      min={1}
                      placeholder="255"
                      {...register("maxLength")}
                    />
                  </Field>
                  <Field className="col-span-2">
                    <FieldLabel htmlFor="allowedValues">
                      Allowed values{" "}
                      <span className="text-muted-foreground font-normal">
                        (comma-separated enum)
                      </span>
                    </FieldLabel>
                    <Input
                      id="allowedValues"
                      placeholder="active, inactive, pending"
                      {...register("allowedValues")}
                    />
                  </Field>
                </div>
              )}
              {isNumber && (
                <div className="grid grid-cols-1 gap-3">
                  <Field>
                    <FieldLabel htmlFor="min">Min</FieldLabel>
                    <Input
                      id="min"
                      type="number"
                      placeholder="0"
                      {...register("min")}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="max">Max</FieldLabel>
                    <Input
                      id="max"
                      type="number"
                      placeholder="100"
                      {...register("max")}
                    />
                  </Field>
                </div>
              )}
            </div>
          )}

          <Button type="submit" disabled={isSubmitting || submitBlocked}>
            {isSubmitting ? <Spinner /> : <Plus />}
            Add Field
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
