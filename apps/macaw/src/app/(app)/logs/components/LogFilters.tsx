"use client";

import type { ActionResponseDto } from "@calamo/shared";
import type { RunLogQueryDto } from "@calamo/shared";
import { Input } from "@/components/ui/input";

type Filters = {
  actionId: string;
  status: RunLogQueryDto["status"] | "";
  source: RunLogQueryDto["source"] | "";
  from: string;
  to: string;
};

const STATUSES: { value: RunLogQueryDto["status"]; label: string }[] = [
  { value: "success", label: "Success" },
  { value: "consumer_error", label: "Consumer error" },
  { value: "internal_error", label: "Internal error" },
];

const SOURCES: { value: RunLogQueryDto["source"]; label: string }[] = [
  { value: "DASHBOARD", label: "Dashboard" },
  { value: "API", label: "API" },
  { value: "END_USER", label: "End-user" },
  { value: "MCP", label: "MCP" },
];

export function LogFilters({
  filters,
  actions,
  onChange,
}: {
  filters: Filters;
  actions: ActionResponseDto[];
  onChange: (next: Partial<Filters>) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={filters.actionId}
        onChange={(event) => onChange({ actionId: event.target.value })}
        className="h-8 rounded-md border border-input bg-background px-2.5 font-mono text-[12.5px] text-foreground"
      >
        <option value="">All actions</option>
        {actions.map((action) => (
          <option key={action.id} value={action.id}>
            {action.name}
          </option>
        ))}
      </select>

      <select
        value={filters.status}
        onChange={(event) =>
          onChange({ status: (event.target.value as RunLogQueryDto["status"]) || undefined })
        }
        className="h-8 rounded-md border border-input bg-background px-2.5 font-mono text-[12.5px] text-foreground"
      >
        <option value="">All statuses</option>
        {STATUSES.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>

      <select
        value={filters.source}
        onChange={(event) =>
          onChange({ source: (event.target.value as RunLogQueryDto["source"]) || undefined })
        }
        className="h-8 rounded-md border border-input bg-background px-2.5 font-mono text-[12.5px] text-foreground"
      >
        <option value="">All sources</option>
        {SOURCES.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>

      <Input
        type="datetime-local"
        value={filters.from}
        onChange={(event) => onChange({ from: event.target.value })}
        className="h-8 w-44 font-mono text-[12.5px]"
        placeholder="From"
      />
      <Input
        type="datetime-local"
        value={filters.to}
        onChange={(event) => onChange({ to: event.target.value })}
        className="h-8 w-44 font-mono text-[12.5px]"
        placeholder="To"
      />
    </div>
  );
}
