"use client";

import { useState } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import {
  REF_PREFIX,
  type ActionInputDto,
  type CommandArgSpec,
  type CommandCatalogItemDto,
  type ObjectFieldRef,
  type ObjectResponseDto,
  type ScopeGroupDto,
  type StepDto,
} from "@calamo/shared";
import type { BuilderFormValues } from "./ActionBuilder";
import { Input } from "@/components/ui/input";
import { RefCombobox } from "@/components/RefCombobox";
import { KindBadge, nextKind, type ArgKind } from "@/components/KindBadge";
import { ObjectPluralCombobox } from "@/components/ObjectPluralCombobox";
import { ScopeGroupMultiSelect } from "@/components/ScopeGroupCombobox";
import { IncludeEditor } from "./IncludeEditor";
import { ObjectOfEditor } from "./ObjectOfEditor";
import { OrderByEditor } from "./OrderByEditor";
import { SequenceEditor } from "./SequenceEditor";
import { WhereEditor } from "./WhereEditor";
import {
  buildPathSuggestions,
  describeReturnType,
} from "@/lib/path-suggestions";
import { assertNever } from "@calamo/shared";
import { HelpTip } from "@/components/docs/HelpTip";

const ARG_HELP: Partial<Record<string, string>> = {
  WHERE:
    "Filter rows by field conditions. Each condition is a triple: field → operator → value. You can reference step outputs as the value using the ref picker.",
  ORDER_BY:
    "Sort results by one or more fields. Each entry is a field name and direction (asc/desc). Applied after WHERE filtering.",
  INCLUDE:
    "Eager-load related objects in a single batched query. Forward FK (this object → other) returns one row per parent. Reverse FK (other object → this) returns an array.",
};

interface ArgEditorProps {
  form: UseFormReturn<BuilderFormValues>;
  stepIndex: number;
  spec: CommandArgSpec;
  /**
   * When set, overrides the `steps.${stepIndex}.args.*` path prefix so the
   * editor can target a nested step (e.g. inside an IF_ELSE branch).
   * Example: `"steps.2.args.condition.0"`.
   */
  basePath?: string;
  /** Sibling argSpecs of the same command — used to find the companion `OBJECT_TYPE` arg for WHERE / ORDER_BY. */
  siblingArgs: CommandArgSpec[];
  /** Called when the user wants to open the full drawer for a nested step inside a STEP_SEQUENCE arg. */
  onOpenSubStep?: (subStepPath: string, step: import("@calamo/shared").StepDto) => void;
  inputs: ActionInputDto[];
  availableOutputs: string[];
  /** Output names that are FOR_EACH iterator vars — shown with an ITER badge. */
  iteratorOutputs?: string[];
  earlierSteps: StepDto[];
  selfName: string;
  commands: CommandCatalogItemDto[];
  objectFields: Map<string, ObjectFieldRef[]>;
  objects: ObjectResponseDto[];
  scopeGroups: ScopeGroupDto[];
}

function detectKind(value: unknown, argType: CommandArgSpec["type"]): ArgKind {
  if (argType === "OBJECT_OF") {
    if (value && typeof value === "object" && !Array.isArray(value)) return "object";
    return "ref";
  }
  if (typeof value === "string" && value.startsWith(REF_PREFIX)) return "ref";
  return "literal";
}

function defaultForKind(kind: ArgKind, argType: CommandArgSpec["type"]): unknown {
  if (kind === "ref") return "";
  switch (argType) {
    case "TEXT":
    case "UUID":
    case "OBJECT_TYPE":
      return "";
    case "NUMBER":
      return 0;
    case "BOOLEAN":
      return false;
    case "OBJECT_OF":
      return {};
    case "WHERE":
      return {};
    case "ORDER_BY":
      return [];
    case "INCLUDE":
    case "STEP_SEQUENCE":
    case "LIST_OF_ANY":
      return [];
    case "ANY":
      return null;
    case "ENUM":
      return "";
    case "LIST_OF_SCOPE_GROUP_TYPE":
      return [];
    default:
      assertNever(argType);
  }
}

export function ArgEditor({
  form,
  stepIndex,
  spec,
  basePath,
  siblingArgs,
  inputs,
  availableOutputs,
  iteratorOutputs,
  earlierSteps,
  selfName,
  commands,
  objectFields,
  objects,
  scopeGroups,
  onOpenSubStep,
}: ArgEditorProps) {
  const stepBasePath = basePath ?? `steps.${stepIndex}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const path = `${stepBasePath}.args.${spec.name}` as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const value = useWatch({ control: form.control, name: path as any });
  const isStructured =
    spec.type === "WHERE" ||
    spec.type === "ORDER_BY" ||
    spec.type === "INCLUDE" ||
    spec.type === "STEP_SEQUENCE" ||
    spec.type === "OBJECT_TYPE" ||
    spec.type === "LIST_OF_SCOPE_GROUP_TYPE";

  // Resolve the plural for WHERE / ORDER_BY via the sibling OBJECT_TYPE arg.
  const pluralArgName = siblingArgs.find((a) => a.type === "OBJECT_TYPE")?.name;
  const pluralValue = useWatch({
    control: form.control,
    name: pluralArgName
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? (`${stepBasePath}.args.${pluralArgName}` as any)
      : (`steps.${stepIndex}.args.__none__` as never),
  });
  const fieldsForPlural =
    typeof pluralValue === "string" && objectFields.get(pluralValue)
      ? objectFields.get(pluralValue)!
      : [];
  // Kind is local state — once initialized from the persisted value, the
  // toggle drives it explicitly (otherwise an empty value always falls back
  // to "literal" and the user can never reach ref mode).
  const [kind, setKind] = useState<ArgKind>(() => detectKind(value, spec.type));

  const errorMessage =
    (form.formState.errors.steps?.[stepIndex]?.args as
      | Record<string, { message?: string } | undefined>
      | undefined)?.[spec.name]?.message;

  const suggestions = buildPathSuggestions({
    inputs,
    steps: earlierSteps,
    selfName,
    commands,
    objectFields,
    expectedArgType: spec.type,
  });
  const refOptions = suggestions.map((s) => ({
    label: s.label,
    value: s.value,
    typeBadge: describeReturnType(s.type),
    returnType: s.type,
  }));

  // For OBJECT_OF field-level editor: suggestions without type filter so
  // individual field refs (outputs.step.name, etc.) are included.
  const allSuggestions =
    spec.type === "OBJECT_OF"
      ? buildPathSuggestions({ inputs, steps: earlierSteps, selfName, commands, objectFields }).map(
          (s) => ({ label: s.label, value: s.value, typeBadge: describeReturnType(s.type), returnType: s.type }),
        )
      : refOptions;
  // Fallback for empty objectFields (no project loaded yet).
  // Also always adds any availableOutputs not already covered by suggestions
  // — this ensures synthetic outputs like FOR_EACH iteratorVar appear even
  // when other typed suggestions exist.
  for (const out of availableOutputs) {
    const refValue = `${REF_PREFIX}outputs.${out}`;
    if (!refOptions.some((o) => o.value === refValue)) {
      const isIterator = iteratorOutputs?.includes(out) ?? false;
      refOptions.push({ label: `outputs.${out}`, value: refValue, typeBadge: isIterator ? "ITER" : "", returnType: { type: "UNKNOWN" } });
    }
  }

  const handleKindToggle = () => {
    if (spec.type === "OBJECT_OF") {
      const next = kind === "ref" ? "object" : "ref";
      setKind(next);
      form.setValue(path, next === "object" ? {} : "");
      return;
    }
    const next = nextKind(kind);
    setKind(next);
    form.setValue(path, defaultForKind(next, spec.type));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[12px] text-foreground">
          {spec.name}
          {spec.required && <span className="ml-0.5 text-destructive">*</span>}
        </span>
        <div className="flex items-center gap-1">
          <span className="font-mono text-[10px] uppercase text-muted-foreground">
            {spec.type}
          </span>
          {ARG_HELP[spec.type] && (
            <HelpTip side="left">{ARG_HELP[spec.type]}</HelpTip>
          )}
          {!isStructured && (
            <KindBadge kind={kind} onClick={handleKindToggle} />
          )}
        </div>
      </div>
      {spec.type === "WHERE" ? (
        <WhereEditor
          fields={fieldsForPlural}
          value={
            value && typeof value === "object" && !Array.isArray(value)
              ? (value as Record<string, unknown>)
              : undefined
          }
          onChange={(v) => form.setValue(path, v)}
          refSuggestions={refOptions}
        />
      ) : spec.type === "ORDER_BY" ? (
        <OrderByEditor
          fields={fieldsForPlural}
          value={value}
          onChange={(v) => form.setValue(path, v)}
        />
      ) : spec.type === "INCLUDE" ? (
        <IncludeEditor
          sourcePlural={typeof pluralValue === "string" ? pluralValue : ""}
          objectFields={objectFields}
          value={value}
          onChange={(v) => form.setValue(path, v)}
        />
      ) : spec.type === "STEP_SEQUENCE" ? (
        <SequenceEditor
          sequencePath={String(path)}
          value={value}
          onChange={(next) => form.setValue(path, next)}
          commands={commands}
          onOpenStep={onOpenSubStep ?? (() => undefined)}
        />
      ) : spec.type === "OBJECT_OF" && kind === "object" ? (
        <ObjectOfEditor
          fields={fieldsForPlural}
          value={
            value && typeof value === "object" && !Array.isArray(value)
              ? (value as Record<string, unknown>)
              : {}
          }
          onChange={(v) => form.setValue(path, v)}
          refSuggestions={allSuggestions}
        />
      ) : kind === "ref" ? (
        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <span className="text-[11px] text-muted-foreground">
              Reference
            </span>
            <HelpTip side="right">
              <span className="block font-semibold mb-1">How refs work</span>
              <span>
                <code className="font-mono">ref.inputs.X</code> — value from
                the action&apos;s declared inputs.
              </span>
              <br />
              <span>
                <code className="font-mono">ref.outputs.slot</code> — output of
                a previous step named &quot;slot&quot;.
              </span>
              <br />
              <span>
                Inside FOR_EACH, the iterator var is shown with an{" "}
                <strong>ITER</strong> badge. The list shows only refs whose
                return type is compatible with this argument.
              </span>
            </HelpTip>
          </div>
          <RefCombobox
            value={(value as string) ?? ""}
            onChange={(v) => form.setValue(path, v)}
            options={refOptions}
            placeholder="Pick a reference"
          />
        </div>
      ) : spec.type === "OBJECT_TYPE" ? (
        <ObjectPluralCombobox
          value={typeof value === "string" ? value : ""}
          onChange={(v) => form.setValue(path, v)}
          objects={objects}
        />
      ) : spec.type === "LIST_OF_SCOPE_GROUP_TYPE" ? (
        <ScopeGroupMultiSelect
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={(v) => form.setValue(path, v)}
          scopeGroups={scopeGroups}
        />
      ) : (
        <LiteralInput
          type={spec.type}
          value={value}
          onChange={(v) => form.setValue(path, v)}
          enumOptions={spec.enumOptions}
        />
      )}
      {errorMessage && (
        <p className="text-[11px] text-destructive">{errorMessage}</p>
      )}
    </div>
  );
}

function LiteralInput({
  type,
  value,
  onChange,
  enumOptions,
}: {
  type: CommandArgSpec["type"];
  value: unknown;
  onChange: (v: unknown) => void;
  enumOptions?: { value: string; label: string }[];
}) {
  if (type === "ENUM" && enumOptions) {
    return (
      <select
        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-[12px] focus:outline-none focus:ring-1 focus:ring-ring"
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">— select —</option>
        {enumOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }
  if (type === "BOOLEAN") {
    return (
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="font-mono text-[12px]">{value ? "true" : "false"}</span>
      </label>
    );
  }
  if (type === "NUMBER") {
    return (
      <Input
        type="number"
        className="h-9 font-mono text-[12px]"
        value={typeof value === "number" ? value : ""}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "" ? "" : Number(v));
        }}
      />
    );
  }
  return (
    <Input
      type="text"
      className="h-9 font-mono text-[12px]"
      value={typeof value === "string" ? value : ""}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

