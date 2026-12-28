"use client";

import { useCallback, useState } from "react";
import { Eye, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  listActionVersions,
  restoreDraftAction,
  rollbackAction,
} from "@/data/services/actions.api";
import type { ActionVersionResponseDto } from "@calamo/shared";

interface PublishedVersionModalProps {
  actionId: string;
  publishedVersionId: string | null;
  disabled?: boolean;
  onRollback?: () => void;
  onRestoreDraft?: () => void;
}

export function PublishedVersionModal({
  actionId,
  publishedVersionId,
  disabled,
  onRollback,
  onRestoreDraft,
}: PublishedVersionModalProps) {
  const [versions, setVersions] = useState<ActionVersionResponseDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [rollingBack, setRollingBack] = useState<string | null>(null);
  const [restoringDraft, setRestoringDraft] = useState<string | null>(null);

  const handleOpen = useCallback(
    async (open: boolean) => {
      if (!open) return;
      setLoading(true);
      const res = await listActionVersions(actionId);
      setVersions(res.data ?? []);
      setLoading(false);
    },
    [actionId],
  );

  const handleRollback = async (versionId: string) => {
    setRollingBack(versionId);
    const res = await rollbackAction(actionId, versionId);
    setRollingBack(null);
    if (res.errors) {
      toast.error("Rollback failed");
      return;
    }
    toast.success("Rolled back to selected version");
    onRollback?.();
  };

  const handleRestoreDraft = async (versionId: string) => {
    setRestoringDraft(versionId);
    const res = await restoreDraftAction(actionId, versionId);
    setRestoringDraft(null);
    if (res.errors) {
      toast.error("Failed to load version to draft");
      return;
    }
    toast.success("Draft updated with selected version");
    onRestoreDraft?.();
  };

  return (
    <Dialog onOpenChange={(open) => void handleOpen(open)}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" disabled={disabled}>
          <Eye className="h-4 w-4" />
          Prod
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Published versions</DialogTitle>
        </DialogHeader>

        {loading && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Loading…
          </p>
        )}
        {!loading && versions.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No published versions yet.
          </p>
        )}
        {!loading && versions.length > 0 && (
          <ol className="flex flex-col gap-3">
            {versions.map((version, idx) => {
              const isCurrent = version.id === publishedVersionId;
              return (
                <li
                  key={version.id}
                  className={`rounded-md border px-3 py-2 text-[12px] ${isCurrent ? "border-primary/40 bg-primary/5" : "border-border bg-muted/30"}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 font-mono text-[10px] font-semibold text-primary">
                      {versions.length - idx}
                    </span>
                    <span className="text-muted-foreground">
                      {new Date(version.createdAt).toLocaleString()} · by{" "}
                      {version.publishedBy} ·{" "}
                      {version.steps.length} step
                      {version.steps.length !== 1 ? "s" : ""}
                    </span>
                    {isCurrent && (
                      <span className="ml-auto rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        current
                      </span>
                    )}
                    <div className={`flex items-center gap-1 ${isCurrent ? "" : "ml-auto"}`}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        disabled={restoringDraft !== null || rollingBack !== null}
                        title="Overwrite your current draft with this version's steps — does not affect production"
                        onClick={() => void handleRestoreDraft(version.id)}
                      >
                        {restoringDraft === version.id ? "Loading…" : "Load to draft"}
                      </Button>
                      {!isCurrent && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          disabled={rollingBack !== null || restoringDraft !== null}
                          onClick={() => void handleRollback(version.id)}
                        >
                          <RotateCcw className="mr-1 h-3 w-3" />
                          {rollingBack === version.id ? "Rolling back…" : "Rollback"}
                        </Button>
                      )}
                    </div>
                  </div>
                  {version.steps.length > 0 && (
                    <ol className="mt-2 flex flex-col gap-1.5 pl-7">
                      {version.steps.map((step, stepIdx) => (
                        <StepCard key={stepIdx} index={stepIdx + 1} step={step} />
                      ))}
                    </ol>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StepCard({
  index,
  step,
}: {
  index: number;
  step: Record<string, unknown>;
}) {
  const ref = typeof step["ref"] === "string" ? step["ref"] : "—";
  const output = typeof step["output"] === "string" ? step["output"] : null;
  const args =
    step["args"] && typeof step["args"] === "object"
      ? Object.entries(step["args"] as Record<string, unknown>)
      : [];

  return (
    <li className="rounded border border-border/50 bg-background px-2 py-1.5 text-[11px]">
      <div className="flex items-center gap-2">
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-muted font-mono text-[9px] font-semibold text-muted-foreground">
          {index}
        </span>
        <span className="font-mono font-semibold">{ref}</span>
        {output && (
          <span className="ml-auto rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
            → {output}
          </span>
        )}
      </div>
      {args.length > 0 && (
        <ul className="mt-1 flex flex-col gap-0.5 pl-6">
          {args.map(([key, val]) => (
            <li key={key} className="flex gap-1.5">
              <span className="text-muted-foreground">{key}:</span>
              <span className="truncate font-mono text-foreground">
                {JSON.stringify(val)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
