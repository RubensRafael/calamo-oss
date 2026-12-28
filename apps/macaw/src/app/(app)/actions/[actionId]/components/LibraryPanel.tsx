"use client";

import { useMemo, useState } from "react";
import { Search, Database, Code2, Zap, GripVertical, Plus, ShieldCheck } from "lucide-react";
import type {
  ActionResponseDto,
  CommandCatalogItemDto,
} from "@calamo/shared";
import { categorizeCommands } from "@/lib/command-categories";
import { DRAG_MIME_COMMAND } from "./canvas/drag";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface LibraryPanelProps {
  commands: CommandCatalogItemDto[];
  siblingActions: ActionResponseDto[];
  onAdd: (kind: "command" | "action", ref: string) => void;
}

export function LibraryPanel({ commands, siblingActions, onAdd }: LibraryPanelProps) {
  const [query, setQuery] = useState("");

  const filteredCategories = useMemo(() => {
    const q = query.toLowerCase();
    return categorizeCommands(commands).map((cat) => ({
      ...cat,
      items: cat.items.filter((item) => item.name.toLowerCase().includes(q)),
    }));
  }, [commands, query]);

  const filteredActions = useMemo(() => {
    const q = query.toLowerCase();
    return siblingActions.filter((action) =>
      action.name.toLowerCase().includes(q),
    );
  }, [siblingActions, query]);

  return (
    <div className="flex min-h-0 flex-col">
      <div className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        Library
      </div>
      <div className="px-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter commands and actions..."
            className="h-7 w-full rounded-md border border-input bg-background pl-7 pr-2 text-[12px] focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      </div>
      <div className="mt-2 flex-1 overflow-y-auto px-2 pb-3">
        {filteredCategories.map((cat) => (
          <div key={cat.key} className="mb-2">
            <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {cat.label}
            </div>
            {cat.items.map((cmd) => (
              <DraggableRow
                key={cmd.name}
                kind="command"
                refName={cmd.name}
                description={cmd.description}
                onAdd={onAdd}
                icon={
                  cat.key === "database"
                    ? Database
                    : cat.key === "auth"
                      ? ShieldCheck
                      : Code2
                }
              />
            ))}
          </div>
        ))}
        {filteredActions.length > 0 && (
          <div className="mb-2">
            <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Actions
            </div>
            {filteredActions.map((action) => (
              <DraggableRow
                key={action.id}
                kind="action"
                refName={action.name}
                onAdd={onAdd}
                icon={Zap}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DraggableRow({
  kind,
  refName,
  description,
  icon: Icon,
  onAdd,
}: {
  kind: "command" | "action";
  refName: string;
  description?: string;
  icon: typeof Database;
  onAdd: (kind: "command" | "action", ref: string) => void;
}) {
  const handleDragStart = (event: React.DragEvent) => {
    event.dataTransfer.setData(
      DRAG_MIME_COMMAND,
      JSON.stringify({ kind, ref: refName }),
    );
    event.dataTransfer.effectAllowed = "move";
  };

  const draggable = (
    <div
      draggable
      onDragStart={handleDragStart}
      className="flex flex-1 cursor-grab items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] transition-colors hover:bg-accent active:cursor-grabbing"
    >
      <GripVertical className="h-3 w-3 shrink-0 text-muted-foreground" />
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate font-mono text-[12px]">{refName}</span>
    </div>
  );

  const inner = description ? (
    <TooltipProvider>
      <Tooltip delayDuration={400}>
        <TooltipTrigger asChild>{draggable}</TooltipTrigger>
        <TooltipContent side="left" className="max-w-48 text-[11px]">
          {description}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ) : (
    draggable
  );

  return (
    <div className="flex items-center">
      {inner}
      <button
        type="button"
        onClick={() => onAdd(kind, refName)}
        className="flex sm:hidden h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
        aria-label={`Add ${refName}`}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
