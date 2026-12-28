import type {
  ActionInputDto,
  CommandCatalogItemDto,
  ObjectFieldRef,
  ReturnType,
  StepDto,
} from "@calamo/shared";
import {
  REF_PREFIX,
  fieldRefToReturnType,
  formatRef,
  isReturnTypeCompatible,
  resolveRefType,
  unwrapNullable,
  type CommandArgSpec,
  type ResolverContext,
} from "@calamo/shared";

export interface PathSuggestion {
  label: string;
  value: string;
  type: ReturnType;
}

export interface PathSuggestionInput {
  inputs: ActionInputDto[];
  steps: StepDto[];
  selfName: string;
  commands: CommandCatalogItemDto[];
  objectFields: Map<string, ObjectFieldRef[]>;
  /** Restricts the result to entries that satisfy this CommandArgType. */
  expectedArgType?: CommandArgSpec["type"];
}

/**
 * Builds RefCombobox options: each input/step output as a root, plus one
 * level of nested fields when the source resolves to OBJECT_OF with a
 * matching `objectFields` entry. Filtered by `expectedArgType` when set.
 */
export function buildPathSuggestions(
  args: PathSuggestionInput,
): PathSuggestion[] {
  const action = {
    name: args.selfName,
    inputs: args.inputs,
    steps: args.steps,
  };
  const ctx: ResolverContext = {
    commandsCatalog: args.commands,
    siblingActions: new Map(),
    objectFields: args.objectFields,
  };

  const out: PathSuggestion[] = [];
  const push = (label: string, value: string) => {
    const type = resolveRefType(value, action, ctx);
    if (
      args.expectedArgType &&
      !isReturnTypeCompatible(args.expectedArgType, type)
    ) {
      return;
    }
    out.push({ label, value, type });
  };

  for (const input of args.inputs) {
    expandSource("input", input.name, args, action, ctx, push, out);
  }
  for (const step of args.steps) {
    if (!step.output) continue;
    expandSource("output", step.output, args, action, ctx, push, out);
  }
  return out;
}

function expandSource(
  kind: "input" | "output",
  name: string,
  args: PathSuggestionInput,
  action: { name: string; inputs: ActionInputDto[]; steps: StepDto[] },
  ctx: ResolverContext,
  push: (label: string, value: string) => void,
  out: PathSuggestion[],
): void {
  const root = formatRef(kind, name);
  const label = root.slice(REF_PREFIX.length);
  push(label, root);
  expandFromRoot({
    root,
    label,
    action,
    ctx,
    objectFields: args.objectFields,
    expected: args.expectedArgType,
    out,
  });
}

function expandFromRoot(args: {
  root: string;
  label: string;
  action: { name: string; inputs: ActionInputDto[]; steps: StepDto[] };
  ctx: ResolverContext;
  objectFields: Map<string, ObjectFieldRef[]>;
  expected: CommandArgSpec["type"] | undefined;
  out: PathSuggestion[];
}): void {
  const rootType = unwrapNullable(
    resolveRefType(args.root, args.action, args.ctx),
  );
  const plural =
    rootType.type === "OBJECT_OF" ? rootType.resolved?.plural : undefined;
  if (!plural) return;
  const fields = args.objectFields.get(plural);
  if (!fields) return;
  for (const field of fields) {
    const childType = fieldRefToReturnType(field);
    if (
      args.expected &&
      !isReturnTypeCompatible(args.expected, childType)
    ) {
      continue;
    }
    args.out.push({
      label: `${args.label}.${field.name}`,
      value: `${args.root}.${field.name}`,
      type: childType,
    });
  }
}

/** Short tag for type badges and tooltips ("TEXT", "LIST_OF customers"). */
export function describeReturnType(rt: ReturnType): string {
  switch (rt.type) {
    case "TEXT":
    case "NUMBER":
    case "UUID":
    case "BOOLEAN":
    case "UNKNOWN":
    case "UNRESOLVED":
      return rt.type;
    case "OBJECT_OF":
      return rt.resolved ? `OBJECT_OF ${rt.resolved.plural}` : "OBJECT_OF";
    case "LIST_OF":
      return rt.resolved ? `LIST_OF ${rt.resolved.plural}` : "LIST_OF";
    case "NULLABLE":
      return `${describeReturnType(rt.inner)}?`;
  }
}
