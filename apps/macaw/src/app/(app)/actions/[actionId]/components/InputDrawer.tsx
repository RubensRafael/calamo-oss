"use client";

import { useMemo } from "react";
import { Check, Trash2 } from "lucide-react";
import { useWatch, type UseFormReturn } from "react-hook-form";

import type { ActionInputType, ObjectResponseDto } from "@calamo/shared";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import type { BuilderFormValues } from "./ActionBuilder";
import { HelpTip } from "@/components/docs/HelpTip";

interface InputDrawerProps {
  form: UseFormReturn<BuilderFormValues>;
  inputIndex: number | null;
  onCancel: () => void;
  onSave: () => Promise<void> | void;
  onDelete: () => Promise<void> | void;
  saving: boolean;
  objects: ObjectResponseDto[];
}

const PRIMITIVE_TYPES: ActionInputType[] = ["TEXT", "NUMBER", "UUID", "BOOLEAN"];

export function InputDrawer({
  form,
  inputIndex,
  onCancel,
  onSave,
  onDelete,
  saving,
  objects,
}: InputDrawerProps) {
  const actionType = useWatch({ control: form.control, name: "type" });
  const watchedInputs = useWatch({ control: form.control, name: "inputs" });
  const inputs = useMemo(() => watchedInputs ?? [], [watchedInputs]);

  const open = inputIndex !== null;
  const current = inputIndex !== null ? inputs[inputIndex] : null;

  const typeOptions = useMemo<ActionInputType[]>(() => {
    return [
      ...PRIMITIVE_TYPES,
      ...objects.flatMap((obj) => [
        `object:${obj.pluralName}` as ActionInputType,
        `partial:${obj.pluralName}` as ActionInputType,
      ]),
    ];
  }, [objects]);

  if (!current || inputIndex === null) {
    return (
      <Sheet open={open} onOpenChange={(v) => !v && onCancel()}>
        <SheetContent side="right" className="w-full sm:w-140 sm:max-w-140" />
      </Sheet>
    );
  }

  const isPrimitive = (PRIMITIVE_TYPES as string[]).includes(current.type);
  const isRoute = actionType === "route";

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onCancel()}>
      <SheetContent side="right" className="w-full sm:w-140 sm:max-w-140">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="font-mono text-[14px]">
            {current.name}
          </SheetTitle>
        </SheetHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <Field>
            <FieldLabel>Name (snake_case)</FieldLabel>
            <Input
              {...form.register(`inputs.${inputIndex}.name`)}
              className="h-9 font-mono text-[12px]"
            />
          </Field>
          <Field>
            <FieldLabel>Type</FieldLabel>
            <select
              {...form.register(`inputs.${inputIndex}.type`)}
              className="h-9 w-full rounded-md border border-input bg-background px-2 font-mono text-[12px]"
            >
              {typeOptions.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </Field>
          {isPrimitive && (
            <>
              <Field>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    {...form.register(
                      `inputs.${inputIndex}.primitiveInputValidation.required`,
                    )}
                  />
                  <span>Required</span>
                </label>
              </Field>
              {isRoute && (
                <>
                  <Field>
                    <div className="flex items-center gap-1">
                      <FieldLabel>Source</FieldLabel>
                      <HelpTip side="right">
                        Where the value comes from in the HTTP request.{" "}
                        <strong>url</strong> — path param (e.g. /items/:id).{" "}
                        <strong>query</strong> — ?key=value.{" "}
                        <strong>body</strong> — JSON body field.{" "}
                        <strong>header</strong> — request header. The{" "}
                        <em>target</em> key below names the field inside that
                        source (e.g. &quot;id&quot; for url, or &quot;X-TOKEN&quot; for header).
                      </HelpTip>
                    </div>
                    <select
                      {...form.register(
                        `inputs.${inputIndex}.primitiveSourceConfig.source`,
                      )}
                      className="h-9 w-full rounded-md border border-input bg-background px-2 text-[12px]"
                    >
                      <option value="">— pick —</option>
                      <option value="url">url</option>
                      <option value="query">query</option>
                      <option value="header">header</option>
                      <option value="body">body</option>
                    </select>
                  </Field>
                  <Field>
                    <FieldLabel>Target (wire key)</FieldLabel>
                    <Input
                      {...form.register(
                        `inputs.${inputIndex}.primitiveSourceConfig.target`,
                      )}
                      className="h-9 font-mono text-[12px]"
                      placeholder="e.g. id, X-USER-ID"
                    />
                  </Field>
                </>
              )}
            </>
          )}
          {!isPrimitive && (
            <div className="rounded-md border border-input bg-muted/40 px-3 py-2 text-[11.5px] text-muted-foreground">
              Object-shaped inputs always read the full request body. Source/target
              do not apply.
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-border p-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void onDelete()}
            disabled={saving}
            className="text-destructive"
          >
            <Trash2 className="h-4 w-4" />
            Delete
          </Button>
          <div className="flex-1" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void onSave()}
            disabled={saving}
          >
            {saving ? <Spinner /> : <Check className="h-4 w-4" />}
            Save
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
