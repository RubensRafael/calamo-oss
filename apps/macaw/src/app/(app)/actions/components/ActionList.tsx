"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useTeam } from "@/contexts/TeamContext";
import { useProject } from "@/contexts/ProjectContext";
import { groupActionsByMethod } from "@/lib/group-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TextMuted } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { MethodBadge } from "@/components/MethodBadge";
import { CreateActionModal } from "./CreateActionModal";
import type { ActionResponseDto } from "@calamo/shared";
import type { MethodGroup } from "@/lib/group-actions";

function ActionRow({
  action,
  kind,
}: {
  action: ActionResponseDto;
  kind: "route" | "function";
}) {
  return (
    <Link
      href={`/actions/${action.id}`}
      className="flex items-center gap-2 rounded px-2 py-1.5 transition-colors hover:bg-muted/60"
    >
      <span className="min-w-0 flex-1 truncate font-mono text-[12.5px]">
        {action.name}
      </span>
      {kind === "route" && action.path ? (
        <code className="shrink-0 truncate text-[10.5px] text-muted-foreground max-w-30">
          {action.path}
        </code>
      ) : (
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {action.steps.length} {action.steps.length === 1 ? "step" : "steps"}
        </span>
      )}
    </Link>
  );
}

function GroupBoard({ group }: { group: MethodGroup }) {
  const isRoute = group.kind === "route";

  return (
    <div className="flex flex-col rounded-lg border border-border bg-card">
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        {isRoute ? (
          <MethodBadge method={group.method} />
        ) : (
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
            fn
          </span>
        )}
        <span className="text-[11px] text-muted-foreground">
          {group.actions.length}
        </span>
      </div>
      {/* Scrollable list */}
      <div className="max-h-64 overflow-y-auto px-1 py-1">
        {group.actions.map((action) => (
          <ActionRow key={action.id} action={action} kind={group.kind} />
        ))}
      </div>
    </div>
  );
}

export function ActionList() {
  const { currentTeam } = useTeam();
  const { currentProject, actions, isActionsLoading, refreshActions } = useProject();
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const filtered = query
      ? actions.filter((a) =>
          a.name.toLowerCase().includes(query.toLowerCase()),
        )
      : actions;
    return groupActionsByMethod(filtered);
  }, [actions, query]);

  if (!currentTeam || !currentProject) {
    return (
      <TextMuted>Select a team with a project to manage actions.</TextMuted>
    );
  }

  if (isActionsLoading && actions.length === 0) {
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  }

  const total = groups.reduce((n, g) => n + g.actions.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter actions..."
            className="h-9 pl-8 text-[12.5px]"
          />
        </div>
        <div className="flex-1" />
        <CreateActionModal
          projectId={currentProject.id}
          onSuccess={() => refreshActions()}
          trigger={
            <Button size="sm">
              <Plus className="h-4 w-4" />
              New action
            </Button>
          }
        />
      </div>

      {total === 0 ? (
        <div className="rounded-md border border-dashed border-border p-8 text-center text-[12.5px] text-muted-foreground">
          {actions.length === 0
            ? "No actions yet — create one to start composing logic."
            : "No actions match your filter."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {groups.map((group) => (
            <GroupBoard
              key={group.kind === "route" ? group.method : "fn"}
              group={group}
            />
          ))}
        </div>
      )}
    </div>
  );
}
