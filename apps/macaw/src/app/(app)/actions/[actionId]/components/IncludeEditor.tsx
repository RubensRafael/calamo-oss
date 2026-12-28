"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import type { ObjectFieldRef } from "@calamo/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OrderByEditor } from "./OrderByEditor";
import { WhereEditor } from "./WhereEditor";

interface IncludeEntry {
  object: string;
  via: string;
  as?: string;
  where?: Record<string, unknown>;
  orderBy?: unknown;
  limit?: number;
}

interface IncludeEditorProps {
  sourcePlural: string;
  objectFields: Map<string, ObjectFieldRef[]>;
  value: unknown;
  onChange: (next: IncludeEntry[]) => void;
}

function parseEntries(value: unknown): IncludeEntry[] {
  if (!Array.isArray(value)) return [];
  const out: IncludeEntry[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const e = entry as Record<string, unknown>;
    const next: IncludeEntry = {
      object: typeof e.object === "string" ? e.object : "",
      via: typeof e.via === "string" ? e.via : "",
    };
    if (typeof e.as === "string") next.as = e.as;
    if (typeof e.limit === "number") next.limit = e.limit;
    if (e.where && typeof e.where === "object" && !Array.isArray(e.where)) {
      next.where = e.where as Record<string, unknown>;
    }
    if (Array.isArray(e.orderBy)) next.orderBy = e.orderBy;
    out.push(next);
  }
  return out;
}

/**
 * Returns FK field names that connect `source` and `target`. Each result
 * carries which side carries the FK so the engine can pick the direction.
 */
function viaCandidates(
  source: string,
  target: string,
  objectFields: Map<string, ObjectFieldRef[]>,
): Array<{ name: string; direction: "forward" | "reverse" }> {
  const out: Array<{ name: string; direction: "forward" | "reverse" }> = [];
  const sourceFields = objectFields.get(source) ?? [];
  for (const field of sourceFields) {
    if (field.relatesTo === target) {
      out.push({ name: field.name, direction: "forward" });
    }
  }
  const targetFields = objectFields.get(target) ?? [];
  for (const field of targetFields) {
    if (field.relatesTo === source) {
      out.push({ name: field.name, direction: "reverse" });
    }
  }
  return out;
}

/**
 * Plurals that have at least one FK connecting with `source`, in either
 * direction. Used to populate the include's "object" dropdown.
 */
function connectedPlurals(
  source: string,
  objectFields: Map<string, ObjectFieldRef[]>,
): string[] {
  const out = new Set<string>();
  const sourceFields = objectFields.get(source) ?? [];
  for (const field of sourceFields) {
    if (field.relatesTo) out.add(field.relatesTo);
  }
  for (const [plural, fields] of objectFields.entries()) {
    if (plural === source) continue;
    if (fields.some((field) => field.relatesTo === source)) out.add(plural);
  }
  return Array.from(out).sort();
}

function defaultAs(entry: IncludeEntry, direction: "forward" | "reverse"): string {
  if (direction === "forward") return entry.via.replace(/_id$/, "");
  return entry.object;
}

/**
 * Structured editor for an `INCLUDE` arg. Object dropdown is restricted to
 * plurals connected to the source via an FK; via dropdown lists matching
 * FK fields. Optional sub-args (where / orderBy / limit / as) live behind
 * an "advanced" toggle per entry.
 */
export function IncludeEditor({
  sourcePlural,
  objectFields,
  value,
  onChange,
}: IncludeEditorProps) {
  const entries = parseEntries(value);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const targets = connectedPlurals(sourcePlural, objectFields);

  const update = (next: IncludeEntry[]) => onChange(next);
  const addEntry = () => update([...entries, { object: "", via: "" }]);
  const removeEntry = (targetIndex: number) =>
    update(entries.filter((_, index) => index !== targetIndex));
  const patchEntry = (targetIndex: number, patch: Partial<IncludeEntry>) =>
    update(
      entries.map((entry, index) =>
        index === targetIndex ? { ...entry, ...patch } : entry,
      ),
    );
  const toggleExpand = (targetIndex: number) => {
    const next = new Set(expanded);
    if (next.has(targetIndex)) next.delete(targetIndex);
    else next.add(targetIndex);
    setExpanded(next);
  };

  if (!sourcePlural) {
    return (
      <p className="text-[11px] text-muted-foreground">
        Pick the source object first.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {entries.length === 0 && (
        <p className="text-[11px] text-muted-foreground">
          No includes — set up belongs-to FKs on fields to enable.
        </p>
      )}
      {entries.map((entry, index) => {
        const candidates = entry.object
          ? viaCandidates(sourcePlural, entry.object, objectFields)
          : [];
        const selectedVia = candidates.find(
          (candidate) => candidate.name === entry.via,
        );
        const targetFields = entry.object
          ? (objectFields.get(entry.object) ?? [])
          : [];
        const isOpen = expanded.has(index);
        const asPlaceholder = selectedVia
          ? defaultAs(entry, selectedVia.direction)
          : "";
        return (
          <div
            key={index}
            className="space-y-1.5 rounded-md border border-border bg-background p-2"
          >
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 w-7 px-0"
                onClick={() => toggleExpand(index)}
              >
                {isOpen ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
              </Button>
              <select
                value={entry.object}
                onChange={(event) =>
                  patchEntry(index, { object: event.target.value, via: "" })
                }
                className="h-9 flex-1 rounded-md border border-input bg-background px-2 font-mono text-[12px]"
              >
                <option value="">— object —</option>
                {targets.map((plural) => (
                  <option key={plural} value={plural}>
                    {plural}
                  </option>
                ))}
              </select>
              <select
                value={entry.via}
                onChange={(event) =>
                  patchEntry(index, { via: event.target.value })
                }
                disabled={!entry.object}
                className="h-9 flex-1 rounded-md border border-input bg-background px-2 font-mono text-[12px] disabled:opacity-50"
              >
                <option value="">— via —</option>
                {candidates.map((candidate) => (
                  <option
                    key={`${candidate.name}-${candidate.direction}`}
                    value={candidate.name}
                  >
                    {candidate.name} (
                    {candidate.direction === "forward" ? "→" : "←"})
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 w-7 px-0"
                onClick={() => removeEntry(index)}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
            {isOpen && (
              <div className="space-y-1.5 border-t border-border pt-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-16 font-mono text-[10px] text-muted-foreground">
                    as
                  </span>
                  <Input
                    className="h-8 flex-1 font-mono text-[12px]"
                    value={entry.as ?? ""}
                    placeholder={asPlaceholder || "auto"}
                    onChange={(event) =>
                      patchEntry(index, {
                        as:
                          event.target.value === ""
                            ? undefined
                            : event.target.value,
                      })
                    }
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-16 font-mono text-[10px] text-muted-foreground">
                    limit
                  </span>
                  <Input
                    type="number"
                    min={0}
                    className="h-8 flex-1 font-mono text-[12px]"
                    value={entry.limit ?? ""}
                    onChange={(event) => {
                      const next = event.target.value;
                      patchEntry(index, {
                        limit: next === "" ? undefined : Number(next),
                      });
                    }}
                  />
                </div>
                <div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    where
                  </span>
                  <WhereEditor
                    fields={targetFields}
                    value={entry.where}
                    onChange={(next) =>
                      patchEntry(index, {
                        where:
                          next && Object.keys(next).length > 0
                            ? next
                            : undefined,
                      })
                    }
                  />
                </div>
                <div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    orderBy
                  </span>
                  <OrderByEditor
                    fields={targetFields}
                    value={entry.orderBy}
                    onChange={(next) =>
                      patchEntry(index, {
                        orderBy: next.length > 0 ? next : undefined,
                      })
                    }
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 px-2"
        onClick={addEntry}
      >
        <Plus className="h-3 w-3" />
        Add include
      </Button>
    </div>
  );
}
