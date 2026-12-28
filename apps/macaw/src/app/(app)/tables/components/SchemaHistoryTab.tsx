"use client";

import { useState } from "react";
import { Undo2, ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import type { MigrationOperation, SchemaMigrationResponseDto } from "@calamo/shared";
import { useProject } from "@/contexts/ProjectContext";
import { useQuery } from "@/hooks/use-query";
import {
  listSchemaMigrations,
  rollbackLatest,
} from "@/data/services/schema-migrations.api";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { TextMuted } from "@/components/ui/typography";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

type PendingRollback = {
  token: string;
  warnings: string[];
};

const OPERATION_CONFIG: Record<
  MigrationOperation,
  { label: string; className: string }
> = {
  addColumns: {
    label: "ADD COLUMN",
    className:
      "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  },
  dropColumns: {
    label: "DROP COLUMN",
    className: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
  },
  createTable: {
    label: "CREATE TABLE",
    className: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  },
  dropTable: {
    label: "DROP TABLE",
    className:
      "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  },
  alterNullability: {
    label: "ALTER NULL",
    className:
      "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
  },
};

function OperationBadge({ operation }: { operation: MigrationOperation }) {
  const { label, className } = OPERATION_CONFIG[operation];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 font-mono text-xs font-semibold",
        className,
      )}
    >
      {label}
    </span>
  );
}

function MigrationRow({
  migration,
  isLatestActive,
  onRollback,
  isRollingBack,
}: {
  migration: SchemaMigrationResponseDto;
  isLatestActive: boolean;
  onRollback: () => void;
  isRollingBack: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  const appliedAt = new Date(migration.appliedAt).toLocaleString();
  const rolledBackAt = migration.rolledBackAt
    ? new Date(migration.rolledBackAt).toLocaleString()
    : null;

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
          >
            {expanded ? (
              <ChevronDown className="size-4" />
            ) : (
              <ChevronRight className="size-4" />
            )}
          </button>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <OperationBadge operation={migration.operation} />
              <span className="text-sm font-medium">{migration.description}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>#{migration.seq} · Applied {appliedAt}</span>
              {rolledBackAt && (
                <span className="inline-flex items-center rounded bg-orange-100 px-1.5 py-0.5 font-mono font-semibold text-orange-700 dark:bg-orange-900/40 dark:text-orange-300">
                  ROLLED BACK {rolledBackAt}
                </span>
              )}
            </div>
          </div>
        </div>

        {isLatestActive && migration.reversible && !rolledBackAt && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onRollback}
            disabled={isRollingBack}
            className="shrink-0"
          >
            {isRollingBack ? (
              <Spinner className="mr-1 size-3" />
            ) : (
              <Undo2 className="mr-1 size-3.5" />
            )}
            Rollback
          </Button>
        )}
      </div>

      {expanded && (
        <pre className="ml-6 overflow-x-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs">
          <code>{migration.sql}</code>
        </pre>
      )}
    </div>
  );
}

export function SchemaHistoryTab() {
  const { currentProject, refreshObjectFields } = useProject();
  const [pendingRollback, setPendingRollback] = useState<PendingRollback | null>(null);
  const [isRollingBack, setIsRollingBack] = useState(false);

  const { data: migrations, isLoading, refetch } = useQuery(async () => {
    if (!currentProject?.id) return [];
    const result = await listSchemaMigrations(currentProject.id);
    return result.data ?? [];
  }, [currentProject?.id]);

  const handleRollback = async (confirmToken?: string) => {
    if (!currentProject?.id) return;
    setIsRollingBack(true);
    const result = await rollbackLatest(currentProject.id, confirmToken);
    setIsRollingBack(false);
    if (result.errors) {
      toast.error(result.errors[0]);
      return;
    }
    if (result.data?.requiresConfirmation) {
      setPendingRollback({
        token: result.data.token ?? "",
        warnings: result.data.warnings ?? [],
      });
      return;
    }
    toast.success("Rolled back successfully");
    await refetch();
    await refreshObjectFields();
  };

  const handleConfirm = async () => {
    if (!pendingRollback) return;
    const token = pendingRollback.token;
    setPendingRollback(null);
    await handleRollback(token);
  };

  if (!currentProject) {
    return <TextMuted>Select a project to view migration history.</TextMuted>;
  }

  if (isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  }

  const rows = migrations ?? [];
  const latestActiveId = rows.find((m) => m.rolledBackAt === null)?.id ?? null;

  if (rows.length === 0) {
    return (
      <TextMuted>
        No schema changes yet. Create a table or add a field to see history.
      </TextMuted>
    );
  }

  return (
    <>
      <div className="space-y-2">
        {rows.map((migration) => (
          <MigrationRow
            key={migration.id}
            migration={migration}
            isLatestActive={migration.id === latestActiveId}
            onRollback={() => handleRollback(undefined)}
            isRollingBack={isRollingBack}
          />
        ))}
      </div>

      <AlertDialog
        open={pendingRollback !== null}
        onOpenChange={(open) => { if (!open) setPendingRollback(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Column has data — confirm rollback?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1">
                {pendingRollback?.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirm}
            >
              Rollback anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
