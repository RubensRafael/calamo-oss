"use client";

import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useQuery } from "@/hooks/use-query";
import { cn } from "@/lib/utils";
import {
  getProjectRecords,
  getProjectUsage,
} from "@/data/services/usage.api";
import {
  StatusChip,
  UsageBar,
  formatNumber,
  formatPct,
  pctStatus,
} from "@/components/usage/usage-bits";

export function ProjectUsageCard({
  projectId,
  slug,
  selected,
  onSelect,
}: {
  projectId: string;
  slug: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const { data } = useQuery(async () => {
    const [usage, records] = await Promise.all([
      getProjectUsage(projectId),
      getProjectRecords(projectId),
    ]);
    return { usage: usage.data, records: records.data };
  }, [projectId]);

  const usage = data?.usage;
  const records = data?.records;
  const consumerRuns = usage
    ? usage.bySource.API + usage.bySource.END_USER + usage.bySource.MCP
    : 0;
  const runsPct = usage ? consumerRuns / usage.maxRunsPerMonth : 0;
  const recPct = records ? records.rowCount / records.maxRecords : 0;
  const status = pctStatus(Math.max(runsPct, recPct));

  return (
    <button type="button" onClick={onSelect} className="block w-full text-left">
      <Card
        className={cn(
          "h-full p-4 transition-colors hover:border-primary/40 hover:shadow-sm",
          selected && "border-primary/60 ring-1 ring-primary/20",
        )}
      >
        <div className="mb-4 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-[12.5px] font-semibold text-foreground">
              @{slug}
            </div>
          </div>
          {usage && records ? <StatusChip status={status} /> : <Spinner />}
        </div>

        <div className="space-y-3">
          <UsageMetric
            label="Runs this month"
            value={consumerRuns}
            max={usage?.maxRunsPerMonth ?? 0}
            ready={!!usage}
          />
          <UsageMetric
            label="Records"
            value={records?.rowCount ?? 0}
            max={records?.maxRecords ?? 0}
            ready={!!records}
          />
        </div>
      </Card>
    </button>
  );
}

function UsageMetric({
  label,
  value,
  max,
  ready,
}: {
  label: string;
  value: number;
  max: number;
  ready: boolean;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        <span className="font-mono text-[11.5px] text-muted-foreground">
          {ready ? formatPct(value, max) : "…"}
        </span>
      </div>
      <div className="mb-1.5 font-mono text-[12.5px] text-foreground">
        {formatNumber(value)}{" "}
        <span className="text-muted-foreground">/ {formatNumber(max)}</span>
      </div>
      <UsageBar value={value} max={max || 1} />
    </div>
  );
}
