"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import type {
  ActionInputDto,
  ActionResponseDto,
  CommandCatalogItemDto,
  FieldResponseDto,
  HttpMethodDto,
  ObjectFieldRef,
  ObjectResponseDto,
  ScopeGroupDto,
  SiblingActionRef,
  StepDto,
  UpdateActionDto,
} from "@calamo/shared";
import { joinPath, validateActionShape } from "@calamo/shared";
import { toast } from "sonner";
import { ArrowLeft, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import { AiPanel } from "@/components/ai/AiPanel";
import {
  deleteAction,
  getAction,
  listCommands,
  publishAction,
  updateAction,
} from "@/data/services/actions.api";
import { listScopeGroups } from "@/data/services/access.api";
import { useQuery } from "@/hooks/use-query";
import { useTeam } from "@/contexts/TeamContext";
import { useProject } from "@/contexts/ProjectContext";
import { displayArrayToastErrors } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { TextMuted } from "@/components/ui/typography";
import { ActionHeader } from "./ActionHeader";
import { InputsPanel } from "./InputsPanel";
import { LibraryPanel } from "./LibraryPanel";
import { StepDrawer } from "./StepDrawer";
import { InputDrawer } from "./InputDrawer";
import { ActionCanvas, type SequenceBranch } from "./canvas/ActionCanvas";
import { useFlowState, INPUTS_NODE_ID } from "./canvas/use-flow-state";
import { RunPanel } from "./run-panel/RunPanel";

// Stable empty defaults — `?? []` literals at the call site create a new
// array each render and destabilise useMemo/useEffect deps in BuilderInner.
const EMPTY_COMMANDS: CommandCatalogItemDto[] = [];
const EMPTY_SCOPE_GROUPS: ScopeGroupDto[] = [];

interface ActionBuilderProps {
  actionId: string;
}

export type BuilderFormValues = {
  name: string;
  description?: string;
  type: "function" | "route";
  method?: HttpMethodDto;
  path?: string;
  inputs: ActionInputDto[];
  steps: StepDto[];
};

export function ActionBuilder({ actionId }: ActionBuilderProps) {
  const router = useRouter();
  const { currentTeam } = useTeam();
  const { currentProject, actions, objects, objectFields, refreshActions } =
    useProject();
  const [selectedStepIndex, setSelectedStepIndex] = useState<number | null>(
    null,
  );
  const [selectedInputIndex, setSelectedInputIndex] = useState<number | null>(
    null,
  );
  const [runPanelOpen, setRunPanelOpen] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const { setOpen, setOpenMobile } = useSidebar();
  // Close the nav sidebar on mount to give the canvas full width.
  // Empty deps: runs once only so the user can reopen it manually.
  useEffect(() => {
    setOpen(false);
    setOpenMobile(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const actionQuery = useQuery(async () => {
    const result = await getAction(actionId);
    return result.data ?? null;
  }, [actionId]);

  const commandsQuery = useQuery(async () => {
    const result = await listCommands();
    return result.data ?? [];
  }, []);

  const scopeGroupsQuery = useQuery(async () => {
    if (!currentProject?.id) return [];
    const result = await listScopeGroups(currentProject.id);
    return result.data ?? [];
  }, [currentProject?.id]);

  const siblingActions = useMemo(
    () => actions.filter((a) => a.id !== actionId && a.type === "function"),
    [actions, actionId],
  );
  // Includes route actions so the validator can reject step refs to them.
  const validationSiblings = useMemo<SiblingActionRef[]>(
    () =>
      actions
        .filter((a) => a.id !== actionId)
        .map((a) => ({
          name: a.name,
          type: a.type,
          inputs: a.inputs,
          steps: a.steps,
        })),
    [actions, actionId],
  );

  const form = useForm<BuilderFormValues>({
    defaultValues: { name: "", type: "function", inputs: [], steps: [] },
  });

  useEffect(() => {
    if (actionQuery.data) {
      form.reset({
        name: actionQuery.data.name,
        description: actionQuery.data.description ?? undefined,
        type: actionQuery.data.type,
        method: actionQuery.data.method ?? undefined,
        path: actionQuery.data.path ?? undefined,
        inputs: actionQuery.data.inputs,
        steps: actionQuery.data.steps,
      });
    }
  }, [actionQuery.data, form]);

  // Persist whatever is currently in the form. Shared by header Save and by
  // every drawer's commit-on-save flow.
  const persistAction = useCallback(
    async (values: BuilderFormValues) => {
      const dto: UpdateActionDto = {
        name: values.name,
        description: values.description || undefined,
        type: values.type,
        method: values.type === "route" ? values.method : undefined,
        path: values.type === "route" ? values.path : undefined,
        inputs: values.inputs,
        steps: values.steps,
      };
      const result = await updateAction(actionId, dto);
      if (result.errors) {
        displayArrayToastErrors(result.errors);
        return false;
      }
      toast.success("Action saved");
      actionQuery.refetch();
      refreshActions();
      return true;
    },
    [actionId, actionQuery, refreshActions],
  );

  const onSubmit = form.handleSubmit((values) => persistAction(values));

  const handleDelete = async () => {
    if (!confirm("Delete this action? This cannot be undone.")) return;
    const result = await deleteAction(actionId);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    toast.success("Action deleted");
    refreshActions();
    router.push("/actions");
  };

  const handlePublish = useCallback(async () => {
    const saved = await persistAction(form.getValues());
    if (!saved) return;
    const result = await publishAction(actionId);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    toast.success("Action published");
    actionQuery.refetch();
  }, [actionId, actionQuery, persistAction, form]);

  if (!currentTeam || !currentProject) {
    return (
      <TextMuted>Select a team with a project to edit this action.</TextMuted>
    );
  }

  if (actionQuery.isLoading && !actionQuery.data) {
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  }

  if (!actionQuery.data) {
    return (
      <div>
        <Link href="/actions">
          <Button variant="ghost">
            <ArrowLeft />
            Back to actions
          </Button>
        </Link>
        <TextMuted className="mt-4">Action not found.</TextMuted>
      </div>
    );
  }

  const commands = commandsQuery.data ?? EMPTY_COMMANDS;

  return (
    <BuilderInner
      form={form}
      onSubmit={onSubmit}
      persistAction={persistAction}
      commands={commands}
      siblingActions={siblingActions}
      validationSiblings={validationSiblings}
      objects={objects}
      scopeGroups={scopeGroupsQuery.data ?? EMPTY_SCOPE_GROUPS}
      objectFields={objectFields}
      isSaving={form.formState.isSubmitting}
      onDelete={handleDelete}
      onPublish={handlePublish}
      onRollback={actionQuery.refetch}
      onRestoreDraft={actionQuery.refetch}
      actionId={actionId}
      publishedVersionId={actionQuery.data?.publishedVersionId ?? null}
      selectedStepIndex={selectedStepIndex}
      setSelectedStepIndex={setSelectedStepIndex}
      selectedInputIndex={selectedInputIndex}
      setSelectedInputIndex={setSelectedInputIndex}
      runPanelOpen={runPanelOpen}
      setRunPanelOpen={setRunPanelOpen}
      aiPanelOpen={aiPanelOpen}
      setAiPanelOpen={setAiPanelOpen}
      onAiMutated={actionQuery.refetch}
      savedAction={actionQuery.data}
    />
  );
}

interface BuilderInnerProps {
  form: ReturnType<typeof useForm<BuilderFormValues>>;
  onSubmit: (event: React.FormEvent) => void;
  persistAction: (values: BuilderFormValues) => Promise<boolean>;
  commands: CommandCatalogItemDto[];
  siblingActions: ActionResponseDto[];
  validationSiblings: SiblingActionRef[];
  objects: ObjectResponseDto[];
  scopeGroups: ScopeGroupDto[];
  objectFields: Record<string, FieldResponseDto[]>;
  isSaving: boolean;
  onDelete: () => void;
  onPublish: () => void;
  onRollback: () => void;
  onRestoreDraft: () => void;
  actionId: string;
  publishedVersionId: string | null;
  selectedStepIndex: number | null;
  setSelectedStepIndex: (index: number | null) => void;
  selectedInputIndex: number | null;
  setSelectedInputIndex: (index: number | null) => void;
  runPanelOpen: boolean;
  setRunPanelOpen: (open: boolean) => void;
  aiPanelOpen: boolean;
  setAiPanelOpen: (open: boolean) => void;
  onAiMutated: () => void;
  savedAction: ActionResponseDto | null;
}

function BuilderInner({
  form,
  onSubmit,
  persistAction,
  commands,
  siblingActions,
  validationSiblings,
  objects,
  scopeGroups,
  objectFields,
  isSaving,
  onDelete,
  onPublish,
  onRollback,
  onRestoreDraft,
  actionId,
  publishedVersionId,
  selectedStepIndex,
  setSelectedStepIndex,
  selectedInputIndex,
  setSelectedInputIndex,
  runPanelOpen,
  setRunPanelOpen,
  aiPanelOpen,
  setAiPanelOpen,
  onAiMutated,
  savedAction,
}: BuilderInnerProps) {
  // Snapshots taken when a drawer opens so closing it (X / ESC) can revert
  // any pending edits. Save instead persists the form as-is and clears the
  // snapshot. Drag-induced position changes on *other* steps may roll back
  // alongside an in-flight drawer revert; rare in practice and acceptable.
  const [stepSnapshot, setStepSnapshot] = useState<StepDto[] | null>(null);
  const [inputSnapshot, setInputSnapshot] = useState<ActionInputDto[] | null>(
    null,
  );
  const [savingDrawer, setSavingDrawer] = useState(false);
  // BuilderInner only mounts client-side (after data loads), so window is always available.
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [selectedSubStep, setSelectedSubStep] = useState<{
    path: string;
    step: StepDto;
  } | null>(null);
  const watchedName = useWatch({ control: form.control, name: "name" });
  const watchedType = useWatch({ control: form.control, name: "type" });
  const watchedMethod = useWatch({ control: form.control, name: "method" });
  const watchedPath = useWatch({ control: form.control, name: "path" });
  const watchedInputs = useWatch({ control: form.control, name: "inputs" });
  const watchedSteps = useWatch({ control: form.control, name: "steps" });
  const inputs = useMemo(() => watchedInputs ?? [], [watchedInputs]);
  const steps = useMemo(() => watchedSteps ?? [], [watchedSteps]);

  // Run the validator on every form change; errors map to react-hook-form
  // field paths and are echoed in the drawers. Backend runs the same check.
  const knownPlurals = useMemo(
    () => new Set(objects.map((o) => o.pluralName)),
    [objects],
  );
  // Project FieldResponseDto into the lighter ObjectFieldRef the validator consumes.
  const objectFieldsMap = useMemo(() => {
    const map = new Map<string, ObjectFieldRef[]>();
    for (const [plural, fields] of Object.entries(objectFields)) {
      map.set(
        plural,
        fields.map((f) => ({
          name: f.name,
          type: f.type,
          isCreatable: f.isCreatable,
          isUpdatable: f.isUpdatable,
          isRequired: f.isRequired,
          isNullable: f.isNullable,
          isUnique: f.isUnique,
          relatesTo: f.relatesTo,
          enumValues: f.enumValues,
        })),
      );
    }
    return map;
  }, [objectFields]);
  useEffect(() => {
    const ctx = {
      siblingActions: validationSiblings,
      commandsCatalog: commands,
      knownPlurals,
      knownScopeGroupSlugs: new Set(scopeGroups.map((g) => g.slug)),
      objectFields: objectFieldsMap,
      selfName: watchedName ?? "",
    };
    const errors = validateActionShape(
      {
        name: watchedName ?? "",
        type: watchedType,
        method: watchedMethod ?? null,
        path: watchedPath ?? null,
        inputs,
        steps,
      },
      ctx,
    );
    const fields: (keyof BuilderFormValues | string)[] = [
      "name",
      "type",
      "method",
      "path",
      ...inputs.flatMap((_, i) => [
        joinPath("inputs", i, "name"),
        joinPath("inputs", i, "type"),
        joinPath("inputs", i, "primitiveSourceConfig"),
        joinPath("inputs", i, "primitiveSourceConfig", "target"),
        joinPath("inputs", i, "primitiveSourceConfig", "source"),
      ]),
      ...steps.flatMap((_, i) => [
        joinPath("steps", i, "ref"),
        joinPath("steps", i, "output"),
        joinPath("steps", i, "args"),
        joinPath("steps", i, "args", "object"),
      ]),
    ];
    // Clear all validation fields in one call (single state notification),
    // then set only the fields that actually have errors.
    form.clearErrors(fields as never[]);
    for (const err of errors) {
      form.setError(err.field as never, {
        type: "validate",
        message: err.message,
      });
    }
  }, [
    form,
    validationSiblings,
    commands,
    knownPlurals,
    objectFieldsMap,
    watchedName,
    watchedType,
    watchedMethod,
    watchedPath,
    inputs,
    steps,
    scopeGroups,
  ]);

  const { nodes } = useFlowState({ steps, commands });
  const selectedStepOutput =
    selectedStepIndex !== null
      ? (steps[selectedStepIndex]?.output ?? null)
      : null;

  const handleSelectStep = useCallback(
    (stepId: string | null) => {
      if (stepId === null || stepId === INPUTS_NODE_ID) {
        setSelectedStepIndex(null);
        return;
      }
      const index = steps.findIndex((s) => s.output === stepId);
      if (index < 0) {
        setSelectedStepIndex(null);
        return;
      }
      // Snapshot before opening so cancel reverts any drawer edits.
      setStepSnapshot(steps);
      setSelectedStepIndex(index);
    },
    [steps, setSelectedStepIndex],
  );

  const handleDropCommand = useCallback(
    (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as {
          kind: "command" | "action";
          ref: string;
        };
        const fresh: StepDto = {
          kind: parsed.kind,
          ref: parsed.ref,
          args: {},
          output: `out_${steps.length + 1}`,
        };
        // Snapshot reflects pre-drop state so cancel removes the new step.
        setStepSnapshot(steps);
        form.setValue("steps", [...steps, fresh]);
        setSelectedStepIndex(steps.length);
      } catch {
        // ignore malformed drops
      }
    },
    [steps, form, setSelectedStepIndex],
  );

  const handleDropToSequence = useCallback(
    (
      stepOutput: string,
      branch: SequenceBranch,
      commandRef: string,
      commandKind: "command" | "action",
    ) => {
      const stepIndex = steps.findIndex((step) => step.output === stepOutput);
      if (stepIndex < 0) return;
      const current =
        (steps[stepIndex].args?.[branch] as StepDto[] | undefined) ?? [];
      const fresh: StepDto = {
        kind: commandKind,
        ref: commandRef,
        args: {},
        output: `out_${Date.now()}`,
      };
      form.setValue(
        `steps.${stepIndex}.args.${branch}` as `steps.${number}.args.${string}`,
        [...current, fresh],
      );
    },
    [steps, form],
  );

  const handleStepDrawerCancel = useCallback(() => {
    if (stepSnapshot) form.setValue("steps", stepSnapshot);
    setStepSnapshot(null);
    setSelectedStepIndex(null);
    setSelectedSubStep(null);
  }, [stepSnapshot, form, setSelectedStepIndex]);

  const handleStepDrawerSave = useCallback(async () => {
    setSavingDrawer(true);
    const ok = await persistAction(form.getValues());
    setSavingDrawer(false);
    if (!ok) return;
    setStepSnapshot(null);
    setSelectedStepIndex(null);
  }, [form, persistAction, setSelectedStepIndex]);

  const handleStepDrawerDelete = useCallback(async () => {
    if (selectedStepIndex === null) return;
    const next = steps.filter((_, i) => i !== selectedStepIndex);
    form.setValue("steps", next);
    setSavingDrawer(true);
    const ok = await persistAction({ ...form.getValues(), steps: next });
    setSavingDrawer(false);
    if (!ok) return;
    setStepSnapshot(null);
    setSelectedStepIndex(null);
  }, [selectedStepIndex, steps, form, persistAction, setSelectedStepIndex]);

  const handleSelectInput = useCallback(
    (index: number) => {
      setInputSnapshot(inputs);
      setSelectedInputIndex(index);
    },
    [inputs, setSelectedInputIndex],
  );

  const handleAddInput = useCallback(() => {
    const fresh: ActionInputDto = {
      name: `input_${inputs.length + 1}`,
      type: "TEXT",
      primitiveInputValidation: { required: true },
    };
    setInputSnapshot(inputs);
    form.setValue("inputs", [...inputs, fresh]);
    setSelectedInputIndex(inputs.length);
  }, [inputs, form, setSelectedInputIndex]);

  const handleInputDrawerCancel = useCallback(() => {
    if (inputSnapshot) form.setValue("inputs", inputSnapshot);
    setInputSnapshot(null);
    setSelectedInputIndex(null);
  }, [inputSnapshot, form, setSelectedInputIndex]);

  const handleInputDrawerSave = useCallback(async () => {
    setSavingDrawer(true);
    const ok = await persistAction(form.getValues());
    setSavingDrawer(false);
    if (!ok) return;
    setInputSnapshot(null);
    setSelectedInputIndex(null);
  }, [form, persistAction, setSelectedInputIndex]);

  const handleInputDrawerDelete = useCallback(async () => {
    if (selectedInputIndex === null) return;
    const next = inputs.filter((_, i) => i !== selectedInputIndex);
    form.setValue("inputs", next);
    setSavingDrawer(true);
    const ok = await persistAction({ ...form.getValues(), inputs: next });
    setSavingDrawer(false);
    if (!ok) return;
    setInputSnapshot(null);
    setSelectedInputIndex(null);
  }, [selectedInputIndex, inputs, form, persistAction, setSelectedInputIndex]);

  return (
    <div className="-mx-6 -my-5 flex h-[calc(100dvh-3rem)]">
      <form onSubmit={onSubmit} className="flex min-w-0 flex-1 flex-col">
        <ActionHeader
          form={form}
          isSaving={isSaving}
          onDelete={onDelete}
          onPublish={onPublish}
          onRollback={onRollback}
          onRestoreDraft={onRestoreDraft}
          actionId={actionId}
          publishedVersionId={publishedVersionId}
          runPanelOpen={runPanelOpen && watchedType === "route"}
          onToggleRunPanel={() => setRunPanelOpen(!runPanelOpen)}
          aiPanelOpen={aiPanelOpen}
          onToggleAiPanel={() => setAiPanelOpen(!aiPanelOpen)}
        />
        <div className="flex min-h-0 flex-1">
          {sidebarOpen && (
            <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-background">
              <InputsPanel
                form={form}
                onSelectInput={handleSelectInput}
                onAddInput={handleAddInput}
              />
              <LibraryPanel
                commands={commands}
                siblingActions={siblingActions}
                onAdd={(kind, ref) => handleDropCommand(JSON.stringify({ kind, ref }))}
              />
            </aside>
          )}
          <main className="relative min-w-0 flex-1 bg-muted/40">
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted-foreground shadow-sm hover:text-foreground"
              title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
            </button>
            <ActionCanvas
              inputs={inputs}
              nodes={nodes}
              selectedStepOutput={selectedStepOutput}
              onSelectStep={handleSelectStep}
              onDropCommand={(raw) => handleDropCommand(raw)}
              onDropToSequence={handleDropToSequence}
              hideOutline={
                (runPanelOpen && watchedType === "route") || aiPanelOpen
              }
            />
          </main>
          {runPanelOpen && watchedType === "route" && savedAction && (
            <RunPanel
              actionId={savedAction.id}
              method={savedAction.method}
              path={savedAction.path}
              inputs={savedAction.inputs}
              onClose={() => setRunPanelOpen(false)}
            />
          )}
        </div>
        <StepDrawer
          form={form}
          stepIndex={selectedStepIndex}
          onOpenSubStep={(path, step) => setSelectedSubStep({ path, step })}
          onCancel={handleStepDrawerCancel}
          onSave={handleStepDrawerSave}
          onDelete={handleStepDrawerDelete}
          saving={savingDrawer}
          commands={commands}
          siblingActions={siblingActions}
          objects={objects}
          scopeGroups={scopeGroups}
          objectFields={objectFieldsMap}
          selfName={watchedName ?? ""}
        />
        {selectedSubStep && (
          <StepDrawer
            form={form}
            stepIndex={null}
            subStepPath={selectedSubStep.path}
            subStep={selectedSubStep.step}
            subStepAvailableOutputs={(() => {
              const outerOutputs =
                selectedStepIndex !== null
                  ? steps
                      .slice(0, selectedStepIndex)
                      .map((s) => s.output)
                      .filter(
                        (o): o is string =>
                          typeof o === "string" && o.length > 0,
                      )
                  : [];
              const parentStep =
                selectedStepIndex !== null ? steps[selectedStepIndex] : null;
              if (
                parentStep?.ref === "FOR_EACH" &&
                typeof parentStep.args?.iteratorVar === "string" &&
                parentStep.args.iteratorVar.length > 0
              ) {
                return [...outerOutputs, parentStep.args.iteratorVar as string];
              }
              return outerOutputs;
            })()}
            subStepIteratorOutputs={(() => {
              const parentStep =
                selectedStepIndex !== null ? steps[selectedStepIndex] : null;
              if (
                parentStep?.ref === "FOR_EACH" &&
                typeof parentStep.args?.iteratorVar === "string" &&
                parentStep.args.iteratorVar.length > 0
              ) {
                return [parentStep.args.iteratorVar as string];
              }
              return undefined;
            })()}
            onOpenSubStep={(path, step) => setSelectedSubStep({ path, step })}
            onCancel={() => setSelectedSubStep(null)}
            onSave={async () => {
              const ok = await persistAction(form.getValues());
              if (!ok) return;
              // Refresh snapshot so cancelling the outer drawer doesn't revert a
              // sub-step that was already persisted to the DB.
              setStepSnapshot(form.getValues().steps);
              setSelectedSubStep(null);
            }}
            onDelete={async () => {
              if (!selectedSubStep) return;
              // path is like "steps.2.args.condition.0" — split off the last segment
              const lastDot = selectedSubStep.path.lastIndexOf(".");
              const parentPath = selectedSubStep.path.slice(0, lastDot);
              const idxStr = selectedSubStep.path.slice(lastDot + 1);
              const idx = Number(idxStr);
              if (!Number.isInteger(idx)) {
                setSelectedSubStep(null);
                return;
              }
              const current =
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (form.getValues(parentPath as any) as StepDto[] | undefined) ??
                [];
              form.setValue(
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                parentPath as any,
                current.filter((_, i) => i !== idx),
              );
              const ok = await persistAction(form.getValues());
              if (ok) setStepSnapshot(form.getValues().steps);
              setSelectedSubStep(null);
            }}
            saving={savingDrawer}
            commands={commands}
            siblingActions={siblingActions}
            objects={objects}
            scopeGroups={scopeGroups}
            objectFields={objectFieldsMap}
            selfName={watchedName ?? ""}
          />
        )}
        <InputDrawer
          form={form}
          inputIndex={selectedInputIndex}
          onCancel={handleInputDrawerCancel}
          onSave={handleInputDrawerSave}
          onDelete={handleInputDrawerDelete}
          saving={savingDrawer}
          objects={objects}
        />
      </form>
      {aiPanelOpen && savedAction && (
        <AiPanel
          onClose={() => setAiPanelOpen(false)}
          onMutated={onAiMutated}
          pageContext={{ type: "action", actionId: savedAction.id }}
        />
      )}
    </div>
  );
}
