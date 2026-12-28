"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { RunRecord } from "./types";
import { cn } from "@/lib/utils";

interface ResponseViewProps {
  record: RunRecord;
}

export function ResponseView({ record }: ResponseViewProps) {
  const [headersOpen, setHeadersOpen] = useState(false);
  const headerEntries = Object.entries(record.response.headers);

  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <div>
        <h4 className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          Body
        </h4>
        <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed">
          {formatBody(record.response.body)}
        </pre>
      </div>
      {headerEntries.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setHeadersOpen((v) => !v)}
            className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {headersOpen ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            Headers · {headerEntries.length}
          </button>
          {headersOpen && (
            <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-background">
              {headerEntries.map(([key, value]) => (
                <li
                  key={key}
                  className="flex items-start gap-3 px-3 py-1.5 font-mono text-[11px]"
                >
                  <span className="w-40 shrink-0 text-muted-foreground">
                    {key}
                  </span>
                  <span className="break-all">{value}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function StatusBadge({
  status,
  compact = false,
}: {
  status: number;
  compact?: boolean;
}) {
  const tone =
    status === 0
      ? "bg-muted text-muted-foreground"
      : status >= 500
        ? "bg-destructive/15 text-destructive"
        : status >= 400
          ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
          : status >= 200
            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
            : "bg-muted text-muted-foreground";
  return (
    <span
      className={cn(
        "rounded font-mono font-medium",
        compact ? "px-1 py-0.5 text-[10px]" : "px-1.5 py-0.5 text-[11px]",
        tone,
      )}
    >
      {status === 0 ? "ERR" : status}
    </span>
  );
}

function formatBody(body: unknown): string {
  if (body === null || body === undefined) return "(empty)";
  if (typeof body === "string") return body === "" ? "(empty)" : body;
  try {
    return JSON.stringify(body, null, 2);
  } catch {
    return String(body);
  }
}
