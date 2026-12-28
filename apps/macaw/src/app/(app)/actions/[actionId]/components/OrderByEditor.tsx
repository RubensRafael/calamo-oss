"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { ObjectFieldRef } from "@calamo/shared";
import { Button } from "@/components/ui/button";

type Direction = "asc" | "desc";

interface OrderByRow {
  field: string;
  direction: Direction;
}

interface OrderByEditorProps {
  fields: ObjectFieldRef[];
  value: unknown;
  onChange: (next: OrderByRow[]) => void;
}

function parseRows(value: unknown): OrderByRow[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        return null;
      }
      const e = entry as Record<string, unknown>;
      const field = typeof e.field === "string" ? e.field : "";
      const direction: Direction = e.direction === "desc" ? "desc" : "asc";
      return { field, direction };
    })
    .filter((r): r is OrderByRow => r !== null);
}

/**
 * Structured editor for an `ORDER_BY` arg. Field dropdown is restricted to
 * the plural's `FieldDefinition` names. Up/Down arrows reorder rows.
 */
export function OrderByEditor({
  fields,
  value,
  onChange,
}: OrderByEditorProps) {
  const rows = parseRows(value);

  const update = (next: OrderByRow[]) => onChange(next);
  const addRow = () => update([...rows, { field: "", direction: "asc" }]);
  const removeRow = (i: number) => update(rows.filter((_, idx) => idx !== i));
  const patchRow = (i: number, patch: Partial<OrderByRow>) =>
    update(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const swap = (i: number, j: number) => {
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };

  return (
    <div className="space-y-1.5">
      {rows.length === 0 && (
        <p className="text-[11px] text-muted-foreground">
          No ordering — engine returns rows in insertion order.
        </p>
      )}
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <select
            value={row.field}
            onChange={(e) => patchRow(i, { field: e.target.value })}
            className="h-9 flex-1 rounded-md border border-input bg-background px-2 font-mono text-[12px]"
          >
            <option value="">— field —</option>
            {fields.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name}
              </option>
            ))}
          </select>
          <select
            value={row.direction}
            onChange={(e) =>
              patchRow(i, { direction: e.target.value as Direction })
            }
            className="h-9 rounded-md border border-input bg-background px-2 font-mono text-[12px]"
          >
            <option value="asc">asc</option>
            <option value="desc">desc</option>
          </select>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 w-7 px-0"
            onClick={() => swap(i, i - 1)}
            disabled={i === 0}
          >
            <ArrowUp className="h-3 w-3" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 w-7 px-0"
            onClick={() => swap(i, i + 1)}
            disabled={i === rows.length - 1}
          >
            <ArrowDown className="h-3 w-3" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 w-7 px-0"
            onClick={() => removeRow(i)}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 px-2"
        onClick={addRow}
      >
        <Plus className="h-3 w-3" />
        Add ordering
      </Button>
    </div>
  );
}
