"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  History as HistoryIcon,
  Inbox,
  Play,
  X,
} from "lucide-react";
import type { ActionInputDto, HttpMethodDto } from "@calamo/shared";
import { checkTeamAccess, STAGING_RESET_DAYS } from "@calamo/shared";
import { useProject } from "@/contexts/ProjectContext";
import { useTeam } from "@/contexts/TeamContext";
import { TextMuted } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { HelpTip } from "@/components/docs/HelpTip";
import { RequestBuilder } from "./RequestBuilder";
import { ResponseView, StatusBadge } from "./ResponseView";
import type { RunRecord } from "./types";
import { useRunAction } from "./use-run-action";
import { useRunHistory } from "./use-run-history";

type Section = "request" | "response" | "history";

interface RunPanelProps {
  actionId: string;
  method: HttpMethodDto | null;
  path: string | null;
  inputs: ActionInputDto[];
  onClose: () => void;
}

export function RunPanel({
  actionId,
  method,
  path,
  inputs,
  onClose,
}: RunPanelProps) {
  const { currentProject } = useProject();
  const { currentTeam } = useTeam();
  const [open, setOpen] = useState<Record<Section, boolean>>({
    request: true,
    response: true,
    history: false,
  });
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [env, setEnv] = useState<"staging" | "prod">("staging");
  const containerRef = useRef<HTMLDivElement>(null);

  const { running, current, run, setFromHistory } = useRunAction();
  const { history, push } = useRunHistory(actionId);

  const ready = useMemo(
    () => Boolean(currentProject && method && path),
    [currentProject, method, path],
  );

  const canRun = useMemo(() => {
    if (!currentTeam) return false;
    return checkTeamAccess({
      subscriptionStatus: currentTeam.subscriptionStatus,
      trialStartedAt: currentTeam.trialStartedAt
        ? new Date(currentTeam.trialStartedAt)
        : null,
    }).hasAccess;
  }, [currentTeam]);

  const handleRun = useCallback(async () => {
    if (!ready || !canRun || !currentProject || !method || !path) return;
    const record = await run({
      projectId: currentProject.id,
      projectSlug: currentProject.slug,
      method,
      path,
      inputs,
      values,
      env,
    });
    push(record);
    setOpen((o) => ({ ...o, response: true }));
  }, [ready, canRun, currentProject, method, path, run, inputs, values, env, push]);

  // Cmd/Ctrl+Enter triggers Run anywhere inside the panel.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        void handleRun();
      }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [handleRun]);

  const loadFromHistory = (record: RunRecord) => {
    setValues({ ...(record.request as Record<string, unknown>) });
    setFromHistory(record);
    setOpen((o) => ({ ...o, request: true, response: true }));
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex min-h-0 flex-col border-l border-border bg-background sm:relative sm:inset-auto sm:z-auto sm:w-160 sm:shrink-0"
      role="region"
      aria-label="Run panel"
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border bg-muted/30 px-3">
        <Play className="h-3.5 w-3.5 text-primary" />
        <div className="text-[12px] font-semibold uppercase tracking-wider">
          Run
        </div>
        <span className="font-mono text-[11px] text-muted-foreground">
          {method ?? "?"} {path ?? "/"}
        </span>
        <div className="flex-1" />
        <div className="flex items-center gap-1">
          <HelpTip side="bottom">
            <strong>staging</strong> — runs draft steps against the staging DB
            schema. Changes here don&apos;t affect your live API.
            <br />
            <strong>prod</strong> — runs the published snapshot against the
            production DB schema. Requires the action to be published first.
            <br />
            <br />
            The staging environment lets you test your actions without touching
            production data. Staging data is wiped every {STAGING_RESET_DAYS}{" "}
            days.
          </HelpTip>
        </div>
        <div className="flex items-center rounded border border-input bg-background p-0.5">
          {(["staging", "prod"] as const).map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setEnv(e)}
              className={`rounded px-2 py-0.5 font-mono text-[10px] transition-colors ${
                env === e
                  ? "bg-primary-soft text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {e}
            </button>
          ))}
        </div>
        <kbd className="hidden rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
          ⌘ ↵
        </kbd>
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Close run panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!ready && (
          <TextMuted className="px-3 py-3 text-xs">
            Save a method + path before running this action.
          </TextMuted>
        )}
        {ready && !canRun && (
          <TextMuted className="px-3 py-3 text-xs">
            Subscription inactive — renew your plan to run actions.
          </TextMuted>
        )}

        <SectionShell
          title="Request"
          openState={open.request}
          onToggle={() => setOpen((o) => ({ ...o, request: !o.request }))}
          rightSlot={
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleRun();
              }}
              disabled={!ready || running || !canRun}
              className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-2.5 text-[11.5px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              <Play className="h-3 w-3" />
              {running ? "Running..." : "Run"}
            </button>
          }
        >
          <RequestBuilder
            inputs={inputs}
            values={values}
            onChange={setValues}
          />
        </SectionShell>

        <SectionShell
          title="Response"
          openState={open.response}
          onToggle={() => setOpen((o) => ({ ...o, response: !o.response }))}
          rightSlot={
            current ? (
              <div className="flex items-center gap-2">
                <StatusBadge status={current.status} />
                <span className="font-mono text-[11px] text-muted-foreground">
                  {current.latencyMs}ms
                </span>
              </div>
            ) : null
          }
        >
          {current ? (
            <ResponseView record={current} />
          ) : (
            <EmptyState
              icon={<Inbox className="h-5 w-5" />}
              title="No response yet"
              hint="Run the request to see the response here."
            />
          )}
        </SectionShell>

        <SectionShell
          title={`History${history.length ? ` · ${history.length}` : ""}`}
          openState={open.history}
          onToggle={() => setOpen((o) => ({ ...o, history: !o.history }))}
        >
          {history.length === 0 ? (
            <EmptyState
              icon={<HistoryIcon className="h-5 w-5" />}
              title="No runs yet"
              hint="Up to the last 10 runs will appear here."
            />
          ) : (
            <ul className="divide-y divide-border">
              {history.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => loadFromHistory(h)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-accent"
                  >
                    <span className="w-12 shrink-0 font-mono text-[10.5px] text-muted-foreground">
                      {fmtTime(h.ts)}
                    </span>
                    <span className="truncate font-mono text-[11.5px]">
                      {h.method} {h.path}
                    </span>
                    <span className="ml-auto">
                      <StatusBadge status={h.status} compact />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SectionShell>
      </div>
    </div>
  );
}

function SectionShell({
  title,
  openState,
  onToggle,
  rightSlot,
  children,
}: {
  title: string;
  openState: boolean;
  onToggle: () => void;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-border">
      <div
        className="flex h-9 cursor-pointer select-none items-center gap-2 px-3 hover:bg-accent/40"
        onClick={onToggle}
      >
        <button
          type="button"
          aria-expanded={openState}
          className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
        >
          {openState ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider">
          {title}
        </h3>
        <div className="ml-auto flex items-center gap-2">{rightSlot}</div>
      </div>
      {openState && <div>{children}</div>}
    </section>
  );
}

function EmptyState({
  icon,
  title,
  hint,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <div
      className={cn("flex flex-col items-center gap-1 px-3 py-6 text-center")}
    >
      <div className="text-muted-foreground">{icon}</div>
      <div className="text-[12px] font-medium">{title}</div>
      <div className="text-[11px] text-muted-foreground">{hint}</div>
    </div>
  );
}

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
