"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import pluralize from "pluralize";
import { createObject } from "@/data/services/objects.api";
import { displayArrayToastErrors } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Plus } from "lucide-react";
import type { CreateObjectDto } from "@calamo/shared";

interface CreateObjectModalProps {
  projectId: string;
  trigger: React.ReactNode;
  onSuccess: () => void;
}

const EMPTY: CreateObjectDto = {
  name: "",
  pluralName: "",
  singularLabel: "",
  pluralLabel: "",
};

/** "customer_order" → "customer_orders" */
function deriveSnakePlural(snake: string): string {
  if (!snake) return "";
  const parts = snake.split("_");
  parts[parts.length - 1] = pluralize.plural(parts[parts.length - 1]);
  return parts.join("_");
}

/** "customer_order" → "Customer Order" */
function snakeToTitle(snake: string): string {
  return snake
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

type DerivedField = "pluralName" | "singularLabel" | "pluralLabel";

export function CreateObjectModal({
  projectId,
  trigger,
  onSuccess,
}: CreateObjectModalProps) {
  const [open, setOpen] = useState(false);
  const [locked, setLocked] = useState<Set<DerivedField>>(new Set());

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateObjectDto>({ defaultValues: EMPTY });

  const nameReg = register("name", {
    required: "Required",
    setValueAs: (v: string) => v.toLowerCase().replace(/\s+/g, "_"),
  });
  const pluralNameReg = register("pluralName", {
    required: "Required",
    setValueAs: (v: string) => v.toLowerCase().replace(/\s+/g, "_"),
  });
  const singularLabelReg = register("singularLabel", { required: "Required" });
  const pluralLabelReg = register("pluralLabel", { required: "Required" });

  const handleNameChange = (raw: string) => {
    const snake = raw.toLowerCase().replace(/\s+/g, "_");
    const plural = deriveSnakePlural(snake);
    if (!locked.has("pluralName")) setValue("pluralName", plural);
    if (!locked.has("singularLabel")) setValue("singularLabel", snakeToTitle(snake));
    if (!locked.has("pluralLabel")) setValue("pluralLabel", snakeToTitle(plural));
  };

  const lockField = (field: DerivedField) =>
    setLocked((prev) => new Set([...prev, field]));

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      reset(EMPTY);
      setLocked(new Set());
    }
    setOpen(nextOpen);
  };

  const onSubmit = handleSubmit(async (values) => {
    const result = await createObject(projectId, values);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    handleClose(false);
    onSuccess();
  });

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} className="space-y-5 pb-2">
          <DialogHeader>
            <DialogTitle>New Object</DialogTitle>
          </DialogHeader>

          {/* Row 1 — snake_case identifiers */}
          <div>
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Identifiers (snake_case)
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="name">Singular</FieldLabel>
                <Input
                  id="name"
                  placeholder="customer"
                  aria-invalid={!!errors.name}
                  {...nameReg}
                  onChange={(e) => {
                    void nameReg.onChange(e);
                    handleNameChange(e.target.value);
                  }}
                />
                {errors.name && <FieldError>{errors.name.message}</FieldError>}
              </Field>

              <Field data-invalid={!!errors.pluralName}>
                <FieldLabel htmlFor="pluralName">Plural</FieldLabel>
                <Input
                  id="pluralName"
                  placeholder="customers"
                  aria-invalid={!!errors.pluralName}
                  {...pluralNameReg}
                  onChange={(e) => {
                    lockField("pluralName");
                    void pluralNameReg.onChange(e);
                  }}
                />
                {errors.pluralName && (
                  <FieldError>{errors.pluralName.message}</FieldError>
                )}
              </Field>
            </div>
          </div>

          {/* Row 2 — human-readable labels */}
          <div>
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Display labels
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field data-invalid={!!errors.singularLabel}>
                <FieldLabel htmlFor="singularLabel">Singular</FieldLabel>
                <Input
                  id="singularLabel"
                  placeholder="Customer"
                  aria-invalid={!!errors.singularLabel}
                  {...singularLabelReg}
                  onChange={(e) => {
                    lockField("singularLabel");
                    void singularLabelReg.onChange(e);
                  }}
                />
                {errors.singularLabel && (
                  <FieldError>{errors.singularLabel.message}</FieldError>
                )}
              </Field>

              <Field data-invalid={!!errors.pluralLabel}>
                <FieldLabel htmlFor="pluralLabel">Plural</FieldLabel>
                <Input
                  id="pluralLabel"
                  placeholder="Customers"
                  aria-invalid={!!errors.pluralLabel}
                  {...pluralLabelReg}
                  onChange={(e) => {
                    lockField("pluralLabel");
                    void pluralLabelReg.onChange(e);
                  }}
                />
                {errors.pluralLabel && (
                  <FieldError>{errors.pluralLabel.message}</FieldError>
                )}
              </Field>
            </div>
          </div>

          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? <Spinner /> : <Plus />}
            Create Object
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
