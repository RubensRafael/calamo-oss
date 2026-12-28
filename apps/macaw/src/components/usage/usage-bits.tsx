import type { PlanTier } from "@calamo/db";
import { cn } from "@/lib/utils";

export type UsageStatus = "healthy" | "near" | "at";

export function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

/** Percentage label that never collapses real usage to "0%". */
export function formatPct(value: number, max: number): string {
  if (max <= 0 || value <= 0) return "0%";
  const pct = (value / max) * 100;
  if (pct < 1) return "<1%";
  return `${Math.round(pct)}%`;
}

export function pctStatus(pct: number): UsageStatus {
  if (pct >= 1) return "at";
  if (pct >= 0.8) return "near";
  return "healthy";
}

export function statusColor(status: UsageStatus): {
  bar: string;
  chipBg: string;
  chipText: string;
  dot: string;
  label: string;
} {
  switch (status) {
    case "at":
      return {
        bar: "bg-destructive",
        chipBg: "bg-destructive/10 border-destructive/30",
        chipText: "text-destructive",
        dot: "bg-destructive",
        label: "At limit",
      };
    case "near":
      return {
        bar: "bg-amber-500",
        chipBg: "bg-amber-500/10 border-amber-500/30",
        chipText: "text-amber-600",
        dot: "bg-amber-500",
        label: "Near limit",
      };
    default:
      return {
        bar: "bg-primary",
        chipBg: "bg-primary-soft border-primary/20",
        chipText: "text-foreground",
        dot: "bg-primary",
        label: "Healthy",
      };
  }
}

export function UsageBar({
  value,
  max,
  className,
}: {
  value: number;
  max: number;
  className?: string;
}) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const { bar } = statusColor(pctStatus(pct));
  return (
    <div
      className={cn(
        "h-1.5 w-full overflow-hidden rounded-full bg-muted",
        className,
      )}
    >
      <div
        className={cn("h-full rounded-full transition-all", bar)}
        style={{ width: `${Math.max(2, pct * 100)}%` }}
      />
    </div>
  );
}

export function StatusChip({ status }: { status: UsageStatus }) {
  const c = statusColor(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium",
        c.chipBg,
        c.chipText,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", c.dot)} />
      {c.label}
    </span>
  );
}

export function PlanBadge({ plan }: { plan: PlanTier }) {
  if (plan === "PRO") {
    return (
      <span className="inline-flex items-center rounded-md bg-primary px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary-foreground">
        Pro
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
      Base
    </span>
  );
}
