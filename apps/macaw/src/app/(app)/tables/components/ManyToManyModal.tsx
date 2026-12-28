"use client";

import { useState } from "react";
import pluralize from "pluralize";
import { toast } from "sonner";
import { createField, createObject } from "@/data/services/objects.api";
import { useProject } from "@/contexts/ProjectContext";
import { displayArrayToastErrors } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

interface ManyToManyModalProps {
  projectId: string;
  trigger: React.ReactNode;
  onSuccess: () => void;
}

function deriveSnakePlural(snake: string): string {
  if (!snake) return "";
  const parts = snake.split("_");
  parts[parts.length - 1] = pluralize.plural(parts[parts.length - 1]);
  return parts.join("_");
}

function snakeToTitle(snake: string): string {
  return snake
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function ManyToManyModal({
  projectId,
  trigger,
  onSuccess,
}: ManyToManyModalProps) {
  const { objects } = useProject();
  const [open, setOpen] = useState(false);
  const [objectAId, setObjectAId] = useState("");
  const [objectBId, setObjectBId] = useState("");
  const [junctionName, setJunctionName] = useState("");
  const [junctionNameLocked, setJunctionNameLocked] = useState(false);
  const [fieldAName, setFieldAName] = useState("");
  const [fieldBName, setFieldBName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const objectA = objects.find((obj) => obj.id === objectAId);
  const objectB = objects.find((obj) => obj.id === objectBId);

  const derivedJunctionName =
    objectA && objectB ? `${objectA.name}_${objectB.name}` : "";
  const effectiveJunctionName = junctionName || derivedJunctionName;
  const effectivePluralName = deriveSnakePlural(effectiveJunctionName);
  const effectiveFieldA = fieldAName || (objectA ? `${objectA.name}_id` : "");
  const effectiveFieldB = fieldBName || (objectB ? `${objectB.name}_id` : "");

  const handleObjectAChange = (id: string) => {
    setObjectAId(id);
    const obj = objects.find((o) => o.id === id);
    if (obj && !junctionNameLocked && objectB) {
      setJunctionName(`${obj.name}_${objectB.name}`);
    }
  };

  const handleObjectBChange = (id: string) => {
    setObjectBId(id);
    const obj = objects.find((o) => o.id === id);
    if (obj && !junctionNameLocked && objectA) {
      setJunctionName(`${objectA.name}_${obj.name}`);
    }
  };

  const reset = () => {
    setObjectAId("");
    setObjectBId("");
    setJunctionName("");
    setJunctionNameLocked(false);
    setFieldAName("");
    setFieldBName("");
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) reset();
    setOpen(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objectA || !objectB) return;
    setIsSubmitting(true);
    try {
      const objResult = await createObject(projectId, {
        name: effectiveJunctionName,
        pluralName: effectivePluralName,
        singularLabel: snakeToTitle(effectiveJunctionName),
        pluralLabel: snakeToTitle(effectivePluralName),
      });
      if (objResult.errors) {
        displayArrayToastErrors(objResult.errors);
        return;
      }
      const junctionId = objResult.data!.id;

      const fieldAResult = await createField(junctionId, {
        name: effectiveFieldA,
        label: objectA.singularLabel,
        type: "UUID",
        isRequired: true,
        relatesTo: objectA.pluralName,
      });
      if (fieldAResult.errors) {
        displayArrayToastErrors(fieldAResult.errors);
        return;
      }

      const fieldBResult = await createField(junctionId, {
        name: effectiveFieldB,
        label: objectB.singularLabel,
        type: "UUID",
        isRequired: true,
        relatesTo: objectB.pluralName,
      });
      if (fieldBResult.errors) {
        displayArrayToastErrors(fieldBResult.errors);
        return;
      }

      toast.success(`"${snakeToTitle(effectiveJunctionName)}" created`);
      handleClose(false);
      onSuccess();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit} className="space-y-5 pb-2">
          <DialogHeader>
            <DialogTitle>Add Many-to-Many Relation</DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel>Object A</FieldLabel>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={objectAId}
                onChange={(e) => handleObjectAChange(e.target.value)}
              >
                <option value="">— select —</option>
                {objects
                  .filter((obj) => obj.id !== objectBId)
                  .map((obj) => (
                    <option key={obj.id} value={obj.id}>
                      {obj.pluralLabel}
                    </option>
                  ))}
              </select>
            </Field>
            <Field>
              <FieldLabel>Object B</FieldLabel>
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={objectBId}
                onChange={(e) => handleObjectBChange(e.target.value)}
              >
                <option value="">— select —</option>
                {objects
                  .filter((obj) => obj.id !== objectAId)
                  .map((obj) => (
                    <option key={obj.id} value={obj.id}>
                      {obj.pluralLabel}
                    </option>
                  ))}
              </select>
            </Field>
          </div>

          {objectA && objectB && (
            <>
              <div>
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Junction object
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel>Identifier (singular)</FieldLabel>
                    <Input
                      placeholder={derivedJunctionName}
                      value={junctionName}
                      onChange={(e) => {
                        setJunctionName(
                          e.target.value.toLowerCase().replace(/\s+/g, "_"),
                        );
                        setJunctionNameLocked(true);
                      }}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Plural</FieldLabel>
                    <Input
                      value={effectivePluralName}
                      readOnly
                      className="opacity-60"
                    />
                  </Field>
                </div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  FK field names
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel>→ {objectA.pluralLabel}</FieldLabel>
                    <Input
                      placeholder={`${objectA.name}_id`}
                      value={fieldAName}
                      onChange={(e) =>
                        setFieldAName(e.target.value.toLowerCase())
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel>→ {objectB.pluralLabel}</FieldLabel>
                    <Input
                      placeholder={`${objectB.name}_id`}
                      value={fieldBName}
                      onChange={(e) =>
                        setFieldBName(e.target.value.toLowerCase())
                      }
                    />
                  </Field>
                </div>
                <p className="mt-1.5 font-mono text-xs text-muted-foreground">
                  {effectiveJunctionName} →(FK)→ {objectA.pluralName} ·{" "}
                  {effectiveJunctionName} →(FK)→ {objectB.pluralName}
                </p>
              </div>
            </>
          )}

          <Button
            type="submit"
            disabled={!objectA || !objectB || isSubmitting}
            className="w-full"
          >
            {isSubmitting && <Spinner />}
            Create Relation
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
