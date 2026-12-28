"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { FieldResponseDto, IncomingRelationDto } from "@calamo/shared";
import { useQuery } from "@/hooks/use-query";
import {
  deleteField,
  listFields,
  listIncomingRelations,
} from "@/data/services/objects.api";
import { useProject } from "@/contexts/ProjectContext";
import { displayArrayToastErrors } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AddFieldForm } from "./AddFieldForm";
import { EditFieldDrawer } from "./EditFieldDrawer";

interface FieldsTabProps {
  objectId: string;
  refreshTrigger?: number;
}

type PendingDelete = {
  fieldId: string;
  token: string;
  warnings: string[];
};

export function FieldsTab({ objectId, refreshTrigger }: FieldsTabProps) {
  const { refreshObjectFields } = useProject();
  const {
    data: fields,
    isLoading,
    refetch,
  } = useQuery(async () => {
    const result = await listFields(objectId);
    return result.data ?? [];
  }, [objectId, refreshTrigger]);

  const { data: incomingRelations, refetch: refetchIncoming } =
    useQuery(async () => {
      const result = await listIncomingRelations(objectId);
      return result.data ?? [];
    }, [objectId, refreshTrigger]);

  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(
    null,
  );
  const [editingField, setEditingField] = useState<FieldResponseDto | null>(
    null,
  );

  const onDeleteSuccess = () => {
    toast.success("Field deleted");
    refetch();
    refreshObjectFields();
  };

  const handleDelete = async (fieldId: string) => {
    const result = await deleteField(fieldId);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    const body = result.data!;
    if (body.requiresConfirmation) {
      setPendingDelete({
        fieldId,
        token: body.token!,
        warnings: body.warnings,
      });
      return;
    }
    onDeleteSuccess();
  };

  const handleConfirm = async () => {
    if (!pendingDelete) return;
    const result = await deleteField(
      pendingDelete.fieldId,
      pendingDelete.token,
    );
    setPendingDelete(null);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    onDeleteSuccess();
  };

  if (isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  }

  const list = fields ?? [];

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <AddFieldForm
            objectId={objectId}
            onSuccess={() => {
              refetch();
              refetchIncoming();
              refreshObjectFields();
            }}
          />
        </div>
        <div className="space-y-3">
          {list.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-8 text-center text-[12.5px] text-muted-foreground">
              No fields yet — add one on the left.
            </div>
          ) : (
            <div className="space-y-1.5">
              {list.map((field) => (
                <FieldCard
                  key={field.id}
                  field={field}
                  onEdit={setEditingField}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}

          {incomingRelations && incomingRelations.length > 0 && (
            <IncomingRelationsPanel relations={incomingRelations} />
          )}
        </div>
      </div>

      <EditFieldDrawer
        field={editingField}
        onClose={() => setEditingField(null)}
        onSaved={() => {
          refetch();
          refreshObjectFields();
        }}
      />

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete field?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                {pendingDelete?.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirm}
            >
              Delete anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function IncomingRelationsPanel({
  relations,
}: {
  relations: IncomingRelationDto[];
}) {
  const router = useRouter();
  return (
    <div className="mt-6 space-y-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        Referenced by
      </p>
      <div className="space-y-1.5">
        {relations.map((rel) => (
          <button
            key={rel.fieldId}
            type="button"
            onClick={() => router.push(`/tables/${rel.objectId}`)}
            className="flex w-full items-center gap-3 rounded-md border border-border bg-card px-3 py-2 text-left transition-colors hover:bg-muted/50"
          >
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {rel.isOneToOne ? "1:1" : "1:N"}
            </span>
            <span className="font-mono text-[13px] font-medium">
              {rel.pluralName}
            </span>
            <span className="text-[12px] text-muted-foreground">
              via {rel.fieldName}
            </span>
            <ArrowRight className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
    </div>
  );
}

function FieldCard({
  field,
  onEdit,
  onDelete,
}: {
  field: FieldResponseDto;
  onEdit: (field: FieldResponseDto) => void;
  onDelete: (id: string) => void;
}) {
  const flags: string[] = [];
  if (!field.isVisible) flags.push("not visible");
  if (!field.isCreatable) flags.push("not creatable");
  if (!field.isUpdatable) flags.push("not updatable");
  if (field.isNullable) flags.push("nullable");
  if (!field.isRequired) flags.push("optional");

  return (
    <div className="flex items-start justify-between rounded-md border border-border bg-card px-3 py-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <span className="font-mono text-[13px] font-medium">{field.name}</span>
        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
          {field.type}
        </span>
        {field.relatesTo && (
          <>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {field.isOneToOne ? "1:1" : "N:1"}
            </span>
            <span className="rounded border border-primary/40 px-1.5 py-0.5 font-mono text-[10px] text-foreground">
              → {field.relatesTo}
            </span>
          </>
        )}
        {field.isUnique && (
          <span className="rounded border border-primary/40 px-1.5 py-0.5 font-mono text-[10px] text-foreground">
            unique
          </span>
        )}
        {field.type === "ENUM" && field.enumValues.length > 0 && (
          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {field.enumValues.length <= 4
              ? field.enumValues.join(" · ")
              : `enum(${field.enumValues.length})`}
          </span>
        )}
        {field.defaultValue !== null && (
          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            default: {String(field.defaultValue)}
          </span>
        )}
        {field.validations && Object.keys(field.validations).length > 0 && (
          <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {[
              field.validations.minLength !== undefined &&
                `≥${field.validations.minLength}`,
              field.validations.maxLength !== undefined &&
                `≤${field.validations.maxLength}`,
              field.validations.min !== undefined &&
                `min:${field.validations.min}`,
              field.validations.max !== undefined &&
                `max:${field.validations.max}`,
              field.validations.allowedValues !== undefined &&
                `enum(${field.validations.allowedValues.length})`,
            ]
              .filter(Boolean)
              .join(" ")}
          </span>
        )}
        <span className="truncate text-[12px] text-muted-foreground">
          {field.label}
        </span>
        {flags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {flags.map((flag) => (
              <span
                key={flag}
                className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
              >
                {flag}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onEdit(field)}
          className="text-muted-foreground hover:text-foreground"
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onDelete(field.id)}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
