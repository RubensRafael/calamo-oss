"use client";

import { useMemo } from "react";
import { Check, Trash2 } from "lucide-react";
import { useWatch, type UseFormReturn } from "react-hook-form";

import type {
  ActionResponseDto,
  CommandArgSpec,
  CommandCatalogItemDto,
  CommandOptionSpec,
  ObjectFieldRef,
  ObjectResponseDto,
  ScopeGroupDto,
  StepDto,
} from "@calamo/shared";
import { isObjectShapedInputType } from "@calamo/shared";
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
import { ArgEditor } from "./ArgEditor";

interface StepDrawerProps {
  form: UseFormReturn<BuilderFormValues>;
  stepIndex: number | null;
  /**
   * When set, the drawer edits a nested step (inside an IF_ELSE branch)
   * rather than a top-level step. The step data must be passed via `subStep`;
   * paths inside the drawer will be prefixed with this string.
   * Example: `"steps.2.args.condition.0"`.
   */
  subStepPath?: string;
  /** The actual StepDto when editing a nested step (required when `subStepPath` is set). */
  subStep?: StepDto;
  /** Available outputs visible from outside the nested sequence. */
  subStepAvailableOutputs?: string[];
  /** Subset of subStepAvailableOutputs that are FOR_EACH iterator vars. */
  subStepIteratorOutputs?: string[];
  /** Opens the full drawer for a nested step inside an IF_ELSE branch. */
  onOpenSubStep?: (subStepPath: string, step: StepDto) => void;
  /** Discards pending edits and closes. */
  onCancel: () => void;
  /** Persists current form state and closes. */
  onSave: () => Promise<void> | void;
  /** Removes the step and persists. */
  onDelete: () => Promise<void> | void;
  saving: boolean;
  commands: CommandCatalogItemDto[];
  siblingActions: ActionResponseDto[];
  objects: ObjectResponseDto[];
  scopeGroups: ScopeGroupDto[];
  objectFields: Map<string, ObjectFieldRef[]>;
  selfName: string;
}

export function StepDrawer({
  form,
  stepIndex,
  subStepPath,
  subStep,
  subStepAvailableOutputs,
  subStepIteratorOutputs,
  onOpenSubStep,
  onCancel,
  onSave,
  onDelete,
  saving,
  commands,
  siblingActions,
  objects,
  scopeGroups,
  objectFields,
  selfName,
}: StepDrawerProps) {
  const watchedSteps = useWatch({ control: form.control, name: "steps" });
  const watchedInputs = useWatch({ control: form.control, name: "inputs" });
  const steps = useMemo(() => watchedSteps ?? [], [watchedSteps]);
  const inputs = useMemo(() => watchedInputs ?? [], [watchedInputs]);

  const isSubStep = subStepPath !== undefined && subStep !== undefined;
  const open = isSubStep ? true : stepIndex !== null;
  const step = isSubStep ? subStep : stepIndex !== null ? steps[stepIndex] : null;
  // Effective index used only for top-level steps; sub-steps use subStepPath.
  const effectiveIndex = isSubStep ? 0 : (stepIndex ?? 0);

  const argSpecs = useMemo<CommandArgSpec[]>(() => {
    if (!step) return [];
    if (step.kind === "command") {
      const cmd = commands.find((c) => c.name === step.ref);
      return cmd?.args ?? [];
    }
    const action = siblingActions.find((a) => a.name === step.ref);
    return (
      action?.inputs.map(
        (inp): CommandArgSpec => ({
          name: inp.name,
          type: isObjectShapedInputType(inp.type)
            ? "OBJECT_OF"
            : (inp.type as CommandArgSpec["type"]),
          required: inp.primitiveInputValidation?.required ?? true,
        }),
      ) ?? []
    );
  }, [step, commands, siblingActions]);

  const optionSpecs = useMemo<CommandOptionSpec[]>(() => {
    if (!step || step.kind !== "command") return [];
    return commands.find((c) => c.name === step.ref)?.options ?? [];
  }, [step, commands]);

  const availableOutputs = useMemo(() => {
    if (isSubStep) return subStepAvailableOutputs ?? [];
    if (stepIndex === null) return [];
    return steps
      .slice(0, stepIndex)
      .map((s) => s.output)
      .filter((o): o is string => typeof o === "string" && o.length > 0);
  }, [isSubStep, subStepAvailableOutputs, steps, stepIndex]);

  return (
    <Sheet open={open} onOpenChange={(value) => !value && onCancel()}>
      <SheetContent side="right" className="w-full sm:w-140 sm:max-w-140">
        {step && (isSubStep || stepIndex !== null) && (
          <>
            <SheetHeader className="border-b border-border">
              <SheetTitle className="font-mono text-[14px]">
                {step.ref}
                {isSubStep && (
                  <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                    (branch step)
                  </span>
                )}
              </SheetTitle>
            </SheetHeader>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <Field>
                <FieldLabel>Output name</FieldLabel>
                <Input
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  {...form.register((isSubStep ? `${subStepPath}.output` : `steps.${stepIndex}.output`) as any)}
                  className="h-9 font-mono text-[12px]"
                />
              </Field>
              <div className="space-y-3">
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Arguments
                </div>
                {argSpecs.length === 0 ? (
                  <div className="text-[12px] text-muted-foreground">
                    No arguments.
                  </div>
                ) : (
                  argSpecs.map((spec) => (
                    <ArgEditor
                      key={spec.name}
                      form={form}
                      stepIndex={effectiveIndex}
                      basePath={isSubStep ? subStepPath : undefined}
                      spec={spec}
                      siblingArgs={argSpecs}
                      inputs={inputs}
                      availableOutputs={availableOutputs}
                      iteratorOutputs={subStepIteratorOutputs}
                      earlierSteps={isSubStep ? (subStepAvailableOutputs ?? []).map((o) => steps.find((s) => s.output === o)).filter((s): s is StepDto => s !== undefined) : steps.slice(0, stepIndex ?? 0)}
                      selfName={selfName}
                      commands={commands}
                      objectFields={objectFields}
                      objects={objects}
                      scopeGroups={scopeGroups}
                      onOpenSubStep={onOpenSubStep}
                    />
                  ))
                )}
              </div>
              {optionSpecs.length > 0 && (
                <div className="space-y-3">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Options
                  </div>
                  {optionSpecs.map((spec) => (
                    <OptionEditor
                      key={spec.name}
                      form={form}
                      stepIndex={effectiveIndex}
                      basePath={isSubStep ? subStepPath : undefined}
                      spec={spec}
                    />
                  ))}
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
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/**
 * Per-step option widget. Reads/writes `steps.<i>.options.<name>` directly
 * via `form.setValue`. Defaults from the catalog are honored at *runtime*
 * by the engine; the UI shows the raw stored value (undefined ↔ default).
 */
function OptionEditor({
  form,
  stepIndex,
  basePath,
  spec,
}: {
  form: UseFormReturn<BuilderFormValues>;
  stepIndex: number;
  basePath?: string;
  spec: CommandOptionSpec;
}) {
  const stepBasePath = basePath ?? `steps.${stepIndex}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const path = `${stepBasePath}.options.${spec.name}` as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = useWatch({ control: form.control, name: path as any });
  const value = raw === undefined ? spec.default : raw;

  const setValue = (next: unknown) => {
    const stored = next === spec.default ? undefined : next;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    form.setValue(path as any, stored, { shouldDirty: true });
  };

  if (spec.type === "BOOLEAN") {
    const checked = value === true;
    return (
      <Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setValue(e.target.checked)}
          />
          <span className="font-mono text-[12px]">{spec.name}</span>
        </label>
        {spec.description && (
          <span className="text-[11px] text-muted-foreground">
            {spec.description}
          </span>
        )}
      </Field>
    );
  }

  const stringValue =
    value === undefined || value === null ? "" : String(value);

  if (spec.type === "ENUM" && spec.enumOptions) {
    return (
      <Field>
        <FieldLabel className="font-mono text-[12px]">{spec.name}</FieldLabel>
        <select
          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-[12px] focus:outline-none focus:ring-1 focus:ring-ring"
          value={stringValue}
          onChange={(e) => setValue(e.target.value || undefined)}
        >
          <option value="">— default —</option>
          {spec.enumOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {spec.description && (
          <span className="text-[11px] text-muted-foreground">{spec.description}</span>
        )}
      </Field>
    );
  }

  return (
    <Field>
      <FieldLabel className="font-mono text-[12px]">{spec.name}</FieldLabel>
      <Input
        type={spec.type === "NUMBER" ? "number" : "text"}
        inputMode={spec.type === "NUMBER" ? "decimal" : undefined}
        value={stringValue}
        onChange={(e) => {
          const next = e.target.value;
          if (next === "") {
            setValue(undefined);
            return;
          }
          if (spec.type === "NUMBER") {
            const parsed = Number(next);
            setValue(Number.isFinite(parsed) ? parsed : next);
          } else {
            setValue(next);
          }
        }}
        className="h-9 font-mono text-[12px]"
      />
      {spec.description && (
        <span className="text-[11px] text-muted-foreground">
          {spec.description}
        </span>
      )}
    </Field>
  );
}
