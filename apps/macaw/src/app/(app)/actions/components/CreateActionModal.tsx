"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useRouter } from "next/navigation";
import type { HttpMethodDto } from "@calamo/shared";
import { createAction } from "@/data/services/actions.api";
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Info, Plus } from "lucide-react";

interface CreateActionModalProps {
  projectId: string;
  trigger: React.ReactNode;
  onSuccess: () => void;
}

interface FormValues {
  name: string;
  type: "function" | "route";
  method: HttpMethodDto;
  path: string;
}

const METHODS: HttpMethodDto[] = ["GET", "POST", "PATCH", "DELETE"];

const DEFAULT_VALUES: FormValues = {
  name: "",
  type: "route",
  method: "GET",
  path: "",
};

export function CreateActionModal({
  projectId,
  trigger,
  onSuccess,
}: CreateActionModalProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: DEFAULT_VALUES,
  });

  const type = useWatch({ control, name: "type" });

  const onSubmit = handleSubmit(async (values) => {
    const result = await createAction(projectId, {
      name: values.name,
      type: values.type,
      method: values.type === "route" ? values.method : undefined,
      path: values.type === "route" ? values.path : undefined,
      inputs: [],
      steps: [],
    });
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    reset(DEFAULT_VALUES);
    setOpen(false);
    onSuccess();
    if (result.data) {
      router.push(`/actions/${result.data.id}`);
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} className="space-y-4 pb-2">
          <DialogHeader>
            <DialogTitle>New action</DialogTitle>
          </DialogHeader>

          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Name (snake_case)</FieldLabel>
            <Input
              id="name"
              placeholder="send_welcome_email"
              className="font-mono"
              aria-invalid={!!errors.name}
              {...register("name", {
                required: "Name is required",
                setValueAs: (v: string) => v.toLowerCase(),
              })}
            />
            {errors.name && <FieldError>{errors.name.message}</FieldError>}
          </Field>

          <Field>
            <div className="flex items-center gap-1.5">
              <FieldLabel htmlFor="type">Type</FieldLabel>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-3.5 w-3.5 cursor-pointer text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent side="right" className="max-w-56">
                    <p>
                      <strong>Route</strong> — exposed as a REST endpoint,
                      callable via API key from any client.
                    </p>
                    <p className="mt-1">
                      <strong>Function</strong> — internal only, callable from
                      other actions as a step.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
            <select
              id="type"
              {...register("type")}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-[12.5px]"
            >
              <option value="function">Function (internal only)</option>
              <option value="route">Route (REST endpoint)</option>
            </select>
          </Field>

          {type === "route" && (
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <Field>
                <FieldLabel htmlFor="method">Method</FieldLabel>
                <select
                  id="method"
                  {...register("method")}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 font-mono text-[12.5px]"
                >
                  {METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>
              <Field data-invalid={!!errors.path}>
                <div className="flex items-center gap-1.5">
                  <FieldLabel htmlFor="path">Path</FieldLabel>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3.5 w-3.5 cursor-pointer text-muted-foreground" />
                      </TooltipTrigger>
                      <TooltipContent side="right" className="max-w-60">
                        <p>
                          Start with <code>/</code>. Use <code>:param</code> for
                          URL path parameters — they&apos;ll be available as{" "}
                          <code>ref.inputs.param</code> inside steps.
                        </p>
                        <p className="mt-1">
                          Query string params on GET routes are also available
                          via <code>ref.inputs.*</code>.
                        </p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <Input
                  id="path"
                  placeholder="/customers/:id"
                  className="font-mono"
                  aria-invalid={!!errors.path}
                  {...register("path", {
                    required: "Path is required for routes",
                  })}
                />
                {errors.path && <FieldError>{errors.path.message}</FieldError>}
              </Field>
            </div>
          )}

          <div className="pt-2">
            <Button type="submit" disabled={isSubmitting} className="w-full">
              {isSubmitting ? <Spinner /> : <Plus />}
              Create action
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
