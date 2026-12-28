"use client";

import { Hash, Plus } from "lucide-react";
import { useFieldArray, type UseFormReturn } from "react-hook-form";
import { isObjectShapedInputType } from "@calamo/shared";
import type { BuilderFormValues } from "./ActionBuilder";
import { Button } from "@/components/ui/button";

interface InputsPanelProps {
  form: UseFormReturn<BuilderFormValues>;
  onSelectInput: (index: number) => void;
  onAddInput: () => void;
}

export function InputsPanel({
  form,
  onSelectInput,
  onAddInput,
}: InputsPanelProps) {
  const { fields } = useFieldArray({
    control: form.control,
    name: "inputs",
  });

  return (
    <div className="border-b border-border">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Inputs
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-1.5"
          onClick={onAddInput}
        >
          <Plus className="h-3 w-3" />
        </Button>
      </div>
      <div className="space-y-px px-2 pb-2">
        {fields.length === 0 && (
          <div className="px-2 py-1.5 text-[11.5px] text-muted-foreground">
            No inputs declared.
          </div>
        )}
        {fields.map((field, index) => {
          const input = form.getValues(`inputs.${index}`);
          const isObjectShaped = isObjectShapedInputType(input.type);
          return (
            <button
              key={field.id}
              type="button"
              onClick={() => onSelectInput(index)}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent"
            >
              <span className="flex items-center gap-1 truncate">
                <Hash className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="truncate font-mono text-[12.5px]">
                  {input.name}
                </span>
              </span>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                  isObjectShaped
                    ? "border border-primary/40 text-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {input.type}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
