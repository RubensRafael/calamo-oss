"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { AlertCircle, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { useQuery } from "@/hooks/use-query";
import { cn } from "@/lib/utils";
import {
  getProjectRecords,
  getProjectTimeline,
  getProjectUsage,
} from "@/data/services/usage.api";
import type {
  RecordUsageDto,
  UsageSummaryDto,
  UsageTimelineDto,
} from "@calamo/shared";
import {
  UsageBar,
  formatNumber,
  formatPct,
  pctStatus,
  statusColor,
} from "@/components/usage/usage-bits";
import { useTeam } from "@/contexts/TeamContext";

const chartConfig = {
  runs: { label: "Runs", color: "var(--chart-1)" },
} satisfies ChartConfig;

export function ProjectUsagePanel({
  projectId,
  slug,
}: {
  projectId: string;
  slug: string;
}) {
  const { currentTeam } = useTeam();
  const { data, isLoading } = useQuery(async () => {
    const [usage, records, timeline] = await Promise.all([
      getProjectUsage(projectId),
      getProjectRecords(projectId),
      getProjectTimeline(projectId, { granularity: "hour" }),
    ]);
    return {
      usage: usage.data,
      records: records.data,
      timeline: timeline.data,
    };
  }, [projectId]);

  if (isLoading || !data?.usage || !data.records) {
    return (
      <Card className="flex items-center justify-center py-12">
        <Spinner />
      </Card>
    );
  }
  const { usage, records, timeline } = data;
  const consumerRuns =
    usage.bySource.API + usage.bySource.END_USER + usage.bySource.MCP;
  const runsPct = consumerRuns / usage.maxRunsPerMonth;
  const recPct = records.rowCount / records.maxRecords;
  const worst = pctStatus(Math.max(runsPct, recPct));

  return (
    <div className="space-y-4">
      <div className="font-mono text-[12.5px] text-muted-foreground">
        Usage · <span className="text-foreground">@{slug}</span>
      </div>

      {worst !== "healthy" && (
        <WarningBanner
          runsPct={runsPct}
          recPct={recPct}
          plan={currentTeam?.plan ?? "BASE"}
        />
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <RunsCard usage={usage} consumerRuns={consumerRuns} />
        <RecordsCard records={records} />
      </div>

      <RunVolumeChart timeline={timeline} />

      <p className="text-[11.5px] text-muted-foreground">
        Limits apply per project. Only consumer traffic (API + End-user + MCP)
        counts toward the monthly run limit.
      </p>
    </div>
  );
}

function WarningBanner({
  runsPct,
  recPct,
  plan,
}: {
  runsPct: number;
  recPct: number;
  plan: string;
}) {
  const atLimit = recPct >= 1 || runsPct >= 1;
  const Icon = atLimit ? AlertCircle : AlertTriangle;

  let msg: string;
  if (recPct >= 1) {
    msg = "Record limit reached — new inserts are blocked. Upgrade to PRO.";
  } else if (runsPct >= 1) {
    msg =
      plan === "BASE"
        ? "Monthly run limit reached on this project. New consumer requests are blocked."
        : "Included runs exceeded. Additional consumer requests are billed automatically.";
  } else if (recPct >= runsPct) {
    msg = `You've used ${Math.round(recPct * 100)}% of this project's record limit.`;
  } else {
    msg = `You've used ${Math.round(runsPct * 100)}% of your monthly runs on this project.`;
  }

  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-[12.5px]",
        atLimit
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-amber-500/30 bg-amber-500/10 text-amber-600",
      )}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="font-medium">{msg}</span>
    </div>
  );
}

const SOURCES = [
  { label: "API", key: "API", color: "var(--chart-2)" },
  { label: "MCP", key: "MCP", color: "var(--chart-3)" },
  { label: "End-user", key: "END_USER", color: "var(--chart-4)" },
] as const;

function RunsCard({
  usage,
  consumerRuns,
}: {
  usage: UsageSummaryDto;
  consumerRuns: number;
}) {
  const totalConsumer = Math.max(1, consumerRuns);
  return (
    <Card className="p-5">
      <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">
        Runs this month
      </div>
      <div className="mb-3 flex items-baseline gap-2">
        <div className="font-mono text-[26px] font-semibold tabular-nums text-foreground">
          {formatNumber(consumerRuns)}
        </div>
        <div className="font-mono text-[13px] text-muted-foreground">
          / {formatNumber(usage.maxRunsPerMonth)}
        </div>
      </div>
      <UsageBar value={consumerRuns} max={usage.maxRunsPerMonth} />

      <div className="mt-4 space-y-2">
        {SOURCES.map((source) => {
          const value = usage.bySource[source.key];
          const pct = Math.round((value / totalConsumer) * 100);
          return (
            <div key={source.key} className="flex items-center gap-3">
              <div className="flex w-20 items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-sm"
                  style={{ background: source.color }}
                />
                <span className="text-[11.5px] text-muted-foreground">
                  {source.label}
                </span>
              </div>
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.max(2, pct)}%`,
                    background: source.color,
                  }}
                />
              </div>
              <div className="w-16 text-right font-mono text-[11.5px] text-foreground">
                {formatNumber(value)}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function RecordsCard({ records }: { records: RecordUsageDto }) {
  const pct = records.rowCount / records.maxRecords;
  const status = pctStatus(pct);
  const c = statusColor(status);
  return (
    <Card className="p-5">
      <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">
        Records
      </div>
      <div className="mb-3 flex items-baseline gap-2">
        <div className="font-mono text-[26px] font-semibold tabular-nums text-foreground">
          {formatNumber(records.rowCount)}
        </div>
        <div className="font-mono text-[13px] text-muted-foreground">
          / {formatNumber(records.maxRecords)}
        </div>
      </div>
      <UsageBar value={records.rowCount} max={records.maxRecords} />
      <div className="mt-4 text-[11.5px] text-muted-foreground">
        Across all objects in this project.{" "}
        <span className={cn("font-medium", status !== "healthy" && c.chipText)}>
          {formatPct(records.rowCount, records.maxRecords)} used
        </span>
        .
      </div>
    </Card>
  );
}

function RunVolumeChart({ timeline }: { timeline: UsageTimelineDto | null }) {
  const chartData = (timeline?.buckets ?? []).map((bucket) => ({
    time: new Date(bucket.bucket).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    runs: bucket.count,
  }));

  return (
    <Card className="p-5">
      <div className="mb-3">
        <div className="text-[13px] font-semibold text-foreground">
          Run volume
        </div>
        <div className="text-[11.5px] text-muted-foreground">Last 24h, hourly</div>
      </div>
      {chartData.length === 0 ? (
        <div className="flex h-40 items-center justify-center text-[12.5px] text-muted-foreground">
          No runs in this window yet.
        </div>
      ) : (
        <ChartContainer config={chartConfig} className="h-56 w-full">
          <AreaChart data={chartData} margin={{ top: 4, right: 4, left: -16 }}>
            <defs>
              <linearGradient id="runs-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-runs)" stopOpacity={0.3} />
                <stop offset="100%" stopColor="var(--color-runs)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="time"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval={3}
            />
            <YAxis tickLine={false} axisLine={false} width={36} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Area
              type="monotone"
              dataKey="runs"
              stroke="var(--color-runs)"
              strokeWidth={1.5}
              fill="url(#runs-grad)"
            />
          </AreaChart>
        </ChartContainer>
      )}
    </Card>
  );
}
