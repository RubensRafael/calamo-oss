"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Copy,
  Play,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { STAGING_RESET_DAYS } from "@calamo/shared";
import { HelpTip } from "@/components/docs/HelpTip";
import { useWatch, type UseFormReturn } from "react-hook-form";
import { type HttpMethodDto, SNAKE_CASE_PATTERN } from "@calamo/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useProject } from "@/contexts/ProjectContext";
import type { BuilderFormValues } from "./ActionBuilder";
import { PublishedVersionModal } from "./PublishedVersionModal";
import { projectApiUrl } from "@/lib/project-url";

const METHOD_OPTIONS: HttpMethodDto[] = ["GET", "POST", "PATCH", "DELETE"];

interface ActionHeaderProps {
  form: UseFormReturn<BuilderFormValues>;
  isSaving: boolean;
  onDelete: () => void;
  onPublish: () => void;
  onRollback: () => void;
  onRestoreDraft: () => void;
  actionId: string;
  publishedVersionId: string | null;
  runPanelOpen: boolean;
  onToggleRunPanel: () => void;
  aiPanelOpen: boolean;
  onToggleAiPanel: () => void;
}

interface RouteControlsProps {
  form: UseFormReturn<BuilderFormValues>;
  runPanelOpen: boolean;
  onToggleRunPanel: () => void;
}

// Second row for route actions: name → method → path → Run
function RouteControls({ form, runPanelOpen, onToggleRunPanel }: RouteControlsProps) {
  const nameError = form.formState.errors.name?.message;
  return (
    <div className="flex items-center gap-2 px-4 pb-2">
      <Input
        {...form.register("name", {
          required: "Name is required",
          pattern: {
            value: SNAKE_CASE_PATTERN,
            message: "Must be snake_case",
          },
        })}
        aria-invalid={!!nameError}
        title={nameError}
        className="h-8 w-32 sm:w-44 border-transparent bg-transparent px-1 font-mono text-base font-medium hover:border-input focus:border-input"
      />
      <select
        {...form.register("method")}
        className="h-8 shrink-0 rounded-md border border-input bg-background px-2 font-mono text-[12px]"
      >
        {METHOD_OPTIONS.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
      <Input
        {...form.register("path")}
        placeholder="/path/:param"
        className="h-8 w-48 shrink-0 font-mono text-[12px]"
      />
      <Button
        type="button"
        variant={runPanelOpen ? "default" : "ghost"}
        size="sm"
        onClick={onToggleRunPanel}
        aria-pressed={runPanelOpen}
        className="ml-auto"
      >
        <Play className="h-4 w-4" />
        Run
      </Button>
    </div>
  );
}

export function ActionHeader({
  form,
  isSaving,
  onDelete,
  onPublish,
  onRollback,
  onRestoreDraft,
  actionId,
  publishedVersionId,
  runPanelOpen,
  onToggleRunPanel,
  aiPanelOpen,
  onToggleAiPanel,
}: ActionHeaderProps) {
  const { currentProject } = useProject();
  const [type, method, path] = useWatch({
    control: form.control,
    name: ["type", "method", "path"],
  });
  const nameError = form.formState.errors.name?.message;
  const [copied, setCopied] = useState(false);

  const endpointUrl =
    type === "route" && publishedVersionId && currentProject && path
      ? projectApiUrl(currentProject.slug, path)
      : null;

  const handleCopy = () => {
    if (!endpointUrl) return;
    navigator.clipboard.writeText(endpointUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col border-b border-border bg-background">
      {/* Main row */}
      <div className="flex items-center gap-2 px-4 py-2">
        <Link href="/actions">
          <Button type="button" variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back</span>
          </Button>
        </Link>

        {/* Name — only in main row for function type; route type puts it in RouteControls */}
        {type !== "route" && (
          <Input
            {...form.register("name", {
              required: "Name is required",
              pattern: {
                value: SNAKE_CASE_PATTERN,
                message: "Must be snake_case",
              },
            })}
            aria-invalid={!!nameError}
            title={nameError}
            className="h-8 w-32 sm:w-56 border-transparent bg-transparent px-1 font-mono text-base font-medium hover:border-input focus:border-input"
          />
        )}

        <div className="ml-1 flex items-center rounded-md border border-input bg-background p-0.5">
          <button
            type="button"
            onClick={() => form.setValue("type", "function")}
            className={`rounded px-2 py-1 text-[12px] transition-colors ${
              type === "function"
                ? "bg-primary-soft text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Function
          </button>
          <button
            type="button"
            onClick={() => form.setValue("type", "route")}
            className={`rounded px-2 py-1 text-[12px] transition-colors ${
              type === "route"
                ? "bg-primary-soft text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Route
          </button>
        </div>

        <div className="flex-1" />

        <span
          className={`hidden sm:inline rounded px-2 py-0.5 font-mono text-[11px] ${
            publishedVersionId
              ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
              : "bg-muted text-muted-foreground"
          }`}
        >
          {publishedVersionId ? "Published" : "Draft only"}
        </span>

        <PublishedVersionModal
          actionId={actionId}
          publishedVersionId={publishedVersionId}
          disabled={!publishedVersionId}
          onRollback={onRollback}
          onRestoreDraft={onRestoreDraft}
        />

        <Button
          type="button"
          variant={aiPanelOpen ? "default" : "ghost"}
          size="sm"
          onClick={onToggleAiPanel}
          aria-pressed={aiPanelOpen}
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden sm:inline">AI</span>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDelete}
          className="text-destructive"
        >
          <Trash2 className="h-4 w-4" />
        </Button>

        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="sm" onClick={onPublish}>
            <Upload className="h-4 w-4" />
            <span className="hidden sm:inline">Publish</span>
          </Button>
          <span className="hidden sm:inline">
            <HelpTip side="bottom">
              <strong>Staging</strong> — runs your draft steps against an
              isolated test schema. Safe to experiment: staging data is wiped
              every {STAGING_RESET_DAYS} days.
              <br />
              <br />
              <strong>Production</strong> — runs the published snapshot against
              your live data. API key calls and MCP server requests hit
              production and count toward your plan limits.
            </HelpTip>
          </span>
        </div>

        <Button type="submit" size="sm" disabled={isSaving}>
          {isSaving ? <Spinner /> : <Save className="h-4 w-4" />}
          <span className="hidden sm:inline">Save</span>
        </Button>
      </div>

      {/* Route controls — name | method | path | Run */}
      {type === "route" && (
        <RouteControls
          form={form}
          runPanelOpen={runPanelOpen}
          onToggleRunPanel={onToggleRunPanel}
        />
      )}

      {/* Endpoint URL display */}
      {endpointUrl && (
        <div className="flex items-center gap-2 border-t border-border/50 px-4 py-1.5">
          <span className="font-mono text-[11px] font-medium text-muted-foreground">
            {method}
          </span>
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            {endpointUrl}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="ml-0.5 shrink-0 text-muted-foreground/60 transition-colors hover:text-muted-foreground"
            aria-label="Copy endpoint URL"
          >
            {copied ? (
              <Check className="h-3 w-3 text-green-600" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
          </button>
        </div>
      )}

      <input
        {...form.register("description")}
        placeholder="Description (shown to LLMs via MCP)…"
        className="w-full border-none bg-transparent px-4 py-1.5 text-xs text-muted-foreground placeholder:text-muted-foreground/50 outline-none"
      />
    </div>
  );
}
