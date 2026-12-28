"use client";

import { useEffect } from "react";
import { useForm, useWatch, Controller } from "react-hook-form";
import { toast } from "sonner";
import { X } from "lucide-react";
import type { FieldResponseDto, UpdateFieldDto } from "@calamo/shared";
import { updateField } from "@/data/services/objects.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { displayArrayToastErrors } from "@/lib/utils";

interface FormValues {
  label: string;
  isVisible: boolean;
  isCreatable: boolean;
  isUpdatable: boolean;
  isRequired: boolean;
  isNullable: boolean;
  isUnique: boolean;
  onDelete: "RESTRICT" | "SET_NULL" | "CASCADE";
  hasDefault: boolean;
  defaultValue: string;
  enumValuesRaw: string;
}

const DEFAULT_VALUES: FormValues = {
  label: "",
  isVisible: true,
  isCreatable: true,
  isUpdatable: true,
  isRequired: false,
  isNullable: false,
  isUnique: false,
  onDelete: "RESTRICT",
  hasDefault: false,
  defaultValue: "",
  enumValuesRaw: "",
};

function toFormValues(field: FieldResponseDto): FormValues {
  const dv = field.defaultValue;
  return {
    label: field.label,
    isVisible: field.isVisible,
    isCreatable: field.isCreatable,
    isUpdatable: field.isUpdatable,
    isRequired: field.isRequired,
    isNullable: field.isNullable,
    isUnique: field.isUnique,
    onDelete: field.onDelete,
    hasDefault: dv !== null && dv !== undefined,
    defaultValue: dv !== null && dv !== undefined ? String(dv) : "",
    enumValuesRaw: field.enumValues.join(", "),
  };
}

interface EditFieldDrawerProps {
  field: FieldResponseDto | null;
  onClose: () => void;
  onSaved: () => void;
}

export function EditFieldDrawer({
  field,
  onClose,
  onSaved,
}: EditFieldDrawerProps) {
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { isSubmitting },
  } = useForm<FormValues>({ defaultValues: DEFAULT_VALUES });

  useEffect(() => {
    if (field) reset(toFormValues(field));
  }, [field, reset]);

  const hasDefault = useWatch({ control, name: "hasDefault" });
  const isCreatable = useWatch({ control, name: "isCreatable" });

  const onSubmit = handleSubmit(async (values) => {
    if (!field) return;

    const dto: UpdateFieldDto = {
      label: values.label,
      isVisible: values.isVisible,
      isCreatable: values.isCreatable,
      isUpdatable: values.isUpdatable,
      isRequired: values.isRequired,
      isNullable: values.isNullable,
      isUnique: values.isUnique,
    };
    if (field.relatesTo) dto.onDelete = values.onDelete;

    if (values.hasDefault && values.defaultValue.trim() !== "") {
      dto.defaultValue = values.defaultValue.trim();
    } else if (!values.hasDefault) {
      dto.defaultValue = null;
    }

    if (field.type === "ENUM") {
      const parsed = values.enumValuesRaw
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      if (parsed.length > 0) dto.enumValues = parsed;
    }

    const result = await updateField(field.id, dto);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    toast.success("Field updated");
    onSaved();
    onClose();
  });

  return (
    <Sheet open={field !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:w-96">
        <SheetHeader className="mb-6">
          <SheetTitle className="font-mono text-sm">
            Edit field:{" "}
            <span className="text-muted-foreground">{field?.name}</span>
          </SheetTitle>
        </SheetHeader>

        <form onSubmit={onSubmit} className="space-y-6 px-4 pb-6">
          {/* Read-only info */}
          <div className="flex flex-wrap gap-2">
            <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
              {field?.type}
            </span>
            {field?.relatesTo && (
              <span className="rounded border border-primary/40 px-2 py-0.5 font-mono text-[11px] text-foreground">
                → {field.relatesTo}
              </span>
            )}
          </div>

          {/* Label */}
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium">Label</label>
            <Input
              {...register("label")}
              placeholder="Display label"
            />
          </div>

          {/* Flags */}
          <div className="space-y-3">
            <p className="text-[12px] font-medium">Flags</p>
            <Controller
              control={control}
              name="isVisible"
              render={({ field: f }) => (
                <ToggleSwitch
                  label="Visible in responses"
                  checked={f.value}
                  onChange={f.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="isCreatable"
              render={({ field: f }) => (
                <ToggleSwitch
                  label="Creatable by client"
                  checked={f.value}
                  onChange={f.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="isUpdatable"
              render={({ field: f }) => (
                <ToggleSwitch
                  label="Updatable by client"
                  checked={f.value}
                  onChange={f.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="isRequired"
              render={({ field: f }) => (
                <ToggleSwitch
                  label="Required on create"
                  checked={f.value}
                  onChange={f.onChange}
                  disabled={!isCreatable}
                />
              )}
            />
            <Controller
              control={control}
              name="isNullable"
              render={({ field: f }) => (
                <ToggleSwitch
                  label="Nullable (allows NULL)"
                  checked={f.value}
                  onChange={f.onChange}
                />
              )}
            />
            {!field?.relatesTo && (
              <Controller
                control={control}
                name="isUnique"
                render={({ field: f }) => (
                  <ToggleSwitch
                    label="Unique constraint"
                    checked={f.value}
                    onChange={f.onChange}
                    description={
                      !f.value
                        ? "Adding UNIQUE will fail if duplicate values exist"
                        : undefined
                    }
                  />
                )}
              />
            )}
          </div>

          {/* ON DELETE (FK fields only) */}
          {field?.relatesTo && (
            <div className="space-y-1.5">
              <label className="text-[12px] font-medium" htmlFor="onDelete">
                ON DELETE
              </label>
              <select
                id="onDelete"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                {...register("onDelete")}
              >
                <option value="RESTRICT">RESTRICT (default)</option>
                <option value="CASCADE">CASCADE</option>
                <option value="SET_NULL">SET NULL (requires nullable)</option>
              </select>
              <p className="text-[11px] text-muted-foreground">
                What happens to this row when the referenced record is deleted.
              </p>
            </div>
          )}

          {/* Default value */}
          {field?.type !== "PASSWORD" && !field?.relatesTo && (
            <div className="space-y-2">
              <p className="text-[12px] font-medium">Default value</p>
              <Controller
                control={control}
                name="hasDefault"
                render={({ field: f }) => (
                  <ToggleSwitch
                    label="Has default"
                    checked={f.value}
                    onChange={f.onChange}
                  />
                )}
              />
              {hasDefault && (
                <Input
                  {...register("defaultValue")}
                  placeholder={
                    field?.type === "DATETIME"
                      ? "ISO 8601, e.g. 2024-01-01T00:00:00.000Z"
                      : field?.type === "NUMBER"
                        ? "Numeric value"
                        : "Default text value"
                  }
                  className="mt-1"
                />
              )}
            </div>
          )}

          {/* Enum values */}
          {field?.type === "ENUM" && (
            <div className="space-y-1.5">
              <label className="text-[12px] font-medium">Enum values</label>
              <Input
                {...register("enumValuesRaw")}
                placeholder="active, archived, pending"
              />
              <p className="text-[11px] text-muted-foreground">
                Comma-separated. Removing a value is blocked if rows hold it.
              </p>
            </div>
          )}

          <div className="mt-8 flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="flex-1"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="flex-1"
            >
              {isSubmitting ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
