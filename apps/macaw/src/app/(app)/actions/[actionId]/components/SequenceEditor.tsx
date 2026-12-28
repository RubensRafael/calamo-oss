"use client";

import { useMemo, useState } from "react";
import { Code2, Database, Plus, Search, Trash2 } from "lucide-react";
import type { CommandCatalogItemDto, StepDto } from "@calamo/shared";
import { categorizeCommands } from "@/lib/command-categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface SequenceEditorProps {
  /** The form path that points to this array, e.g. `"steps.2.args.condition"`. */
  sequencePath: string;
  value: unknown;
  onChange: (next: StepDto[]) => void;
  commands: CommandCatalogItemDto[];
  /** Called when the user clicks a step row to edit it in the full drawer. */
  onOpenStep: (subStepPath: string, step: StepDto) => void;
}

let nextStepId = 0;
const newStepOutput = () => `out_seq_${++nextStepId}`;

function parseSteps(value: unknown): StepDto[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is StepDto =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as Record<string, unknown>).ref === "string",
  );
}

/**
 * Inline list of steps within a STEP_SEQUENCE arg (condition / then / else).
 * Supports add (via CommandPicker), remove, and click-to-edit via the main
 * StepDrawer — no inline arg editing here.
 */
export function SequenceEditor({
  sequencePath,
  value,
  onChange,
  commands,
  onOpenStep,
}: SequenceEditorProps) {
  const steps = parseSteps(value);

  const removeStep = (index: number) => {
    onChange(steps.filter((_, i) => i !== index));
  };

  const addStep = (ref: string) => {
    const fresh: StepDto = {
      kind: "command",
      ref,
      args: {},
      output: newStepOutput(),
    };
    onChange([...steps, fresh]);
  };

  return (
    <div className="space-y-2">
      {steps.length === 0 && (
        <p className="font-mono text-[11px] text-muted-foreground">
          No steps yet — add from the list below.
        </p>
      )}
      {steps.map((step, index) => (
        <StepRow
          key={step.output ?? index}
          step={step}
          onRemove={() => removeStep(index)}
          onClick={() => onOpenStep(`${sequencePath}.${index}`, step)}
        />
      ))}
      <CommandPicker commands={commands} onPick={addStep} />
    </div>
  );
}

function StepRow({
  step,
  onRemove,
  onClick,
}: {
  step: StepDto;
  onRemove: () => void;
  onClick: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      }}
      className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-2 transition-colors hover:bg-accent"
    >
      <div className="min-w-0 flex-1">
        <span className="truncate font-mono text-[12px] font-medium text-foreground">
          {step.ref}
        </span>
        {step.output && (
          <span className="ml-2 font-mono text-[10.5px] text-muted-foreground">
            → {step.output}
          </span>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 w-7 shrink-0 px-0 text-muted-foreground hover:text-destructive"
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
      >
        <Trash2 className="h-3 w-3" />
      </Button>
    </div>
  );
}

function CommandPicker({
  commands,
  onPick,
}: {
  commands: CommandCatalogItemDto[];
  onPick: (ref: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const categories = useMemo(() => {
    const q = query.toLowerCase();
    return categorizeCommands(commands)
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((cmd) =>
          cmd.name.toLowerCase().includes(q),
        ),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [commands, query]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-border px-2 py-1.5 font-mono text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground"
      >
        <Plus className="h-3 w-3" />
        Add step
      </button>
    );
  }

  return (
    <div className="space-y-1">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          className="h-7 w-full pl-6 font-mono text-[11px]"
          placeholder="Filter commands…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Escape") { setOpen(false); setQuery(""); } }}
        />
      </div>
      <div className="max-h-52 overflow-y-auto rounded-md border border-border bg-background">
        {categories.map((cat) => (
          <div key={cat.key}>
            <div className="sticky top-0 bg-background px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {cat.label}
            </div>
            {cat.items.map((cmd) => {
              const Icon = cmd.name.startsWith("DB_") ? Database : Code2;
              return (
                <button
                  key={cmd.name}
                  type="button"
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left font-mono text-[11.5px] hover:bg-accent"
                  onClick={() => {
                    onPick(cmd.name);
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  <Icon className="h-3 w-3 shrink-0 text-muted-foreground" />
                  {cmd.name}
                </button>
              );
            })}
          </div>
        ))}
        {categories.length === 0 && (
          <p className="px-2 py-2 font-mono text-[11px] text-muted-foreground">
            No matches
          </p>
        )}
      </div>
    </div>
  );
}
