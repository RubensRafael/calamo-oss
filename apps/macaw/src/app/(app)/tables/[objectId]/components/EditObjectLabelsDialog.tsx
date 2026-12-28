"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { ObjectResponseDto } from "@calamo/shared";
import { deleteObject, updateObject } from "@/data/services/objects.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ConfirmationModal } from "@/components/modals/ConfirmationModal";
import { displayArrayToastErrors } from "@/lib/utils";

interface FormValues {
  singularLabel: string;
  pluralLabel: string;
}

interface EditObjectLabelsDialogProps {
  object: ObjectResponseDto | null;
  onClose: () => void;
  onSaved: () => void;
}

export function EditObjectLabelsDialog({
  object,
  onClose,
  onSaved,
}: EditObjectLabelsDialogProps) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<FormValues>({ defaultValues: { singularLabel: "", pluralLabel: "" } });

  useEffect(() => {
    if (object) {
      reset({ singularLabel: object.singularLabel, pluralLabel: object.pluralLabel });
    }
  }, [object, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (!object) return;
    const result = await updateObject(object.id, values);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    toast.success("Labels updated");
    onSaved();
    onClose();
  });

  const onDelete = async () => {
    if (!object) return;
    const result = await deleteObject(object.id);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    toast.success("Object deleted");
    onClose();
    router.push("/tables");
  };

  return (
    <Sheet open={object !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:w-96">
        <SheetHeader className="mb-6">
          <SheetTitle className="font-mono text-sm">
            Edit labels:{" "}
            <span className="text-muted-foreground">{object?.name}</span>
          </SheetTitle>
        </SheetHeader>

        <form onSubmit={onSubmit} className="space-y-4 px-4 pb-6">
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium" htmlFor="singularLabel">
              Singular label
            </label>
            <Input
              id="singularLabel"
              {...register("singularLabel")}
              placeholder="e.g. Customer"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-medium" htmlFor="pluralLabel">
              Plural label
            </label>
            <Input
              id="pluralLabel"
              {...register("pluralLabel")}
              placeholder="e.g. Customers"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting} className="flex-1">
              {isSubmitting ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>

        <div className="mt-6 border-t px-4 pt-4">
          <ConfirmationModal
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive"
              >
                Delete object
              </Button>
            }
            title="Delete object"
            description={`This permanently deletes "${object?.name}" and all of its data. This action cannot be undone.`}
            confirmText="Delete"
            onConfirm={() => void onDelete()}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
