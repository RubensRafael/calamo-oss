"use client";

import type { RunLogResponseDto } from "@calamo/shared";
import { Card } from "@/components/ui/card";
import { RunStatusBadge } from "./StatusBadge";
import { formatDuration, formatRelative } from "../log-utils";

export function LogsTable({
  items,
  actionNameById,
  onSelect,
}: {
  items: RunLogResponseDto[];
  actionNameById: Map<string, string>;
  onSelect: (log: RunLogResponseDto) => void;
}) {
  if (items.length === 0) {
    return (
      <Card className="flex items-center justify-center py-14">
        <span className="font-mono text-[12.5px] text-muted-foreground">
          No logs found.
        </span>
      </Card>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Card>
        <table className="w-full min-w-130">
          <thead>
            <tr className="border-b">
              <th className="px-4 py-2.5 text-left font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
                Action
              </th>
              <th className="px-4 py-2.5 text-left font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
                Status
              </th>
              <th className="px-4 py-2.5 text-left font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
                Source
              </th>
              <th className="px-4 py-2.5 text-left font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
                Steps
              </th>
              <th className="px-4 py-2.5 text-left font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
                Duration
              </th>
              <th className="px-4 py-2.5 text-left font-mono text-[11px] uppercase tracking-wide text-muted-foreground">
                Started
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((log) => (
              <tr
                key={log.id}
                onClick={() => onSelect(log)}
                className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
              >
                <td className="px-4 py-2.5 font-mono text-[12.5px] text-foreground">
                  {actionNameById.get(log.actionId) ?? log.actionId}
                </td>
                <td className="px-4 py-2.5">
                  <RunStatusBadge status={log.status} />
                </td>
                <td className="px-4 py-2.5 font-mono text-[12.5px] uppercase text-muted-foreground">
                  {log.source}
                </td>
                <td className="px-4 py-2.5 font-mono text-[12.5px] tabular-nums text-muted-foreground">
                  {log.steps.length}
                </td>
                <td className="px-4 py-2.5 font-mono text-[12.5px] tabular-nums text-muted-foreground">
                  {formatDuration(log.durationMs)}
                </td>
                <td className="px-4 py-2.5 font-mono text-[12.5px] text-muted-foreground">
                  {formatRelative(log.startedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
