"use client";

import { useCallback, useState } from "react";
import type { RunRecord } from "./types";

const MAX_HISTORY = 10;
const storageKey = (actionId: string) => `calamo:run-history:${actionId}`;

function read(actionId: string): RunRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(actionId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RunRecord[]).slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

function write(actionId: string, history: RunRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKey(actionId),
      JSON.stringify(history.slice(0, MAX_HISTORY)),
    );
  } catch {
    // Quota / private mode — silently drop, history is best-effort.
  }
}

export function useRunHistory(actionId: string) {
  // Lazy init keeps the read out of the render path on the server. Component
  // only mounts client-side (parent gate) so this fires after hydration.
  const [history, setHistory] = useState<RunRecord[]>(() => read(actionId));

  const push = useCallback(
    (record: RunRecord) => {
      setHistory((prev) => {
        const next = [record, ...prev].slice(0, MAX_HISTORY);
        write(actionId, next);
        return next;
      });
    },
    [actionId],
  );

  const clear = useCallback(() => {
    setHistory([]);
    write(actionId, []);
  }, [actionId]);

  return { history, push, clear };
}
