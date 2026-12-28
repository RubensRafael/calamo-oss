"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { ChevronsUpDown, Check, Plus, Trash2, X } from "lucide-react";
import {
  OPERATORS_BY_FIELD_TYPE,
  REF_PREFIX,
  type ObjectFieldRef,
  type OperatorSpec,
  type OperatorValueKind,
} from "@calamo/shared";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toLocalInputValue } from "@/lib/datetime";
import {
  parseWhereForUI,
  serializeWhereFromUI,
  type WhereRow,
} from "@/lib/where-utils";

interface RefOption {
  label: string;
  value: string;
  typeBadge?: string;
}

interface WhereEditorProps {
  fields: ObjectFieldRef[];
  value: Record<string, unknown> | undefined;
  onChange: (next: Record<string, unknown>) => void;
  refSuggestions?: RefOption[];
}

let nextRowId = 0;
const newRowId = () => `wr_${nextRowId++}`;

/**
 * Structured editor for a `WHERE` arg. Renders one row per
 * `(field, operator, value)` triple; multiple operators on the same field
 * land as separate rows.
 */
export function WhereEditor({ fields, value, onChange, refSuggestions }: WhereEditorProps) {
  const [rows, setRows] = useState<WhereRow[]>(() => parseWhereForUI(value));

  const fieldByName = useMemo(
    () => new Map(fields.map((f) => [f.name, f])),
    [fields],
  );

  const update = (next: WhereRow[]) => {
    setRows(next);
    onChange(serializeWhereFromUI(next));
  };

  const addRow = () =>
    update([
      ...rows,
      { id: newRowId(), field: "", operator: "", value: "" },
    ]);
  const removeRow = (id: string) =>
    update(rows.filter((r) => r.id !== id));
  const patchRow = (id: string, patch: Partial<WhereRow>) =>
    update(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-1.5">
      {rows.length === 0 && (
        <p className="text-[11px] text-muted-foreground">
          No conditions — matches all rows.
        </p>
      )}
      {rows.map((row) => (
        <WhereRowEditor
          key={row.id}
          row={row}
          fields={fields}
          fieldByName={fieldByName}
          refSuggestions={refSuggestions}
          onPatch={(patch) => patchRow(row.id, patch)}
          onRemove={() => removeRow(row.id)}
        />
      ))}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 px-2"
        onClick={addRow}
      >
        <Plus className="h-3 w-3" />
        Add condition
      </Button>
    </div>
  );
}

function WhereRowEditor({
  row,
  fields,
  fieldByName,
  refSuggestions,
  onPatch,
  onRemove,
}: {
  row: WhereRow;
  fields: ObjectFieldRef[];
  fieldByName: Map<string, ObjectFieldRef>;
  refSuggestions?: RefOption[];
  onPatch: (patch: Partial<WhereRow>) => void;
  onRemove: () => void;
}) {
  const field = row.field ? fieldByName.get(row.field) : undefined;
  const operators: OperatorSpec[] = field
    ? OPERATORS_BY_FIELD_TYPE[field.type]
    : [];
  const operator = operators.find((o) => o.name === row.operator);

  const handleFieldChange = (next: string) => {
    // Clear operator + value when the field changes — operator menu may not
    // include the previous selection (e.g. switching TEXT → NUMBER drops `contains`).
    onPatch({ field: next, operator: "", value: "" });
  };

  return (
    <div className="space-y-1 rounded-md border border-input bg-background/50 p-2">
      <div className="flex items-center gap-1.5">
        <select
          value={row.field}
          onChange={(e) => handleFieldChange(e.target.value)}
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
          value={row.operator}
          onChange={(e) => onPatch({ operator: e.target.value, value: "" })}
          disabled={!field}
          className="h-9 rounded-md border border-input bg-background px-2 font-mono text-[12px] disabled:opacity-50"
        >
          <option value="">— op —</option>
          {operators.map((o) => (
            <option key={o.name} value={o.name}>
              {o.name}
            </option>
          ))}
        </select>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 w-7 px-0"
          onClick={onRemove}
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>
      {operator && field && (
        <ValueInput
          valueKind={operator.valueKind}
          fieldType={field.type}
          enumValues={field.enumValues}
          value={row.value}
          onChange={(v) => onPatch({ value: v })}
          refSuggestions={refSuggestions}
        />
      )}
    </div>
  );
}

function ValueInput({
  valueKind,
  fieldType,
  enumValues,
  value,
  onChange,
  refSuggestions,
}: {
  valueKind: OperatorValueKind;
  fieldType: ObjectFieldRef["type"];
  enumValues?: string[];
  value: unknown;
  onChange: (next: unknown) => void;
  refSuggestions?: RefOption[];
}) {
  if (valueKind === "boolean") {
    return (
      <label className="flex h-9 items-center gap-2 px-2 text-sm">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="font-mono text-[12px]">
          {value === true ? "true" : "false"}
        </span>
      </label>
    );
  }
  if (valueKind === "list") {
    const list = Array.isArray(value) ? value : [];
    return (
      <ListPillsInput
        items={list as Array<string | number>}
        fieldType={fieldType}
        enumValues={enumValues}
        onChange={onChange}
      />
    );
  }
  // DATETIME/NUMBER fields: use specialized inputs unless the current value
  // is a ref string, in which case fall through to the text + ref picker path.
  const isRef = typeof value === "string" && value.startsWith(REF_PREFIX);
  if (fieldType === "ENUM" && enumValues && enumValues.length > 0 && !isRef) {
    const stringValue = typeof value === "string" ? value : "";
    return (
      <div className="flex gap-1">
        <select
          className="h-9 flex-1 rounded-md border border-input bg-background px-2 font-mono text-[12px]"
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">—</option>
          {enumValues.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
        {refSuggestions && refSuggestions.length > 0 && (
          <RefPickerButton current={stringValue} options={refSuggestions} onSelect={onChange} />
        )}
      </div>
    );
  }
  if (fieldType === "DATETIME" && !isRef) {
    return (
      <div className="flex gap-1">
        <Input
          type="datetime-local"
          className="h-9 flex-1 font-mono text-[12px]"
          value={
            typeof value === "string" && value
              ? toLocalInputValue(value)
              : ""
          }
          onChange={(e) => {
            const v = e.target.value;
            onChange(v ? new Date(v).toISOString() : "");
          }}
        />
        {refSuggestions && refSuggestions.length > 0 && (
          <RefPickerButton current="" options={refSuggestions} onSelect={onChange} />
        )}
      </div>
    );
  }
  if (fieldType === "NUMBER" && !isRef) {
    return (
      <div className="flex gap-1">
        <Input
          type="number"
          className="h-9 flex-1 font-mono text-[12px]"
          value={typeof value === "number" ? value : ""}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v === "" ? "" : Number(v));
          }}
        />
        {refSuggestions && refSuggestions.length > 0 && (
          <RefPickerButton
            current=""
            options={refSuggestions}
            onSelect={onChange}
          />
        )}
      </div>
    );
  }
  const stringValue = typeof value === "string" ? value : "";
  return (
    <div className="flex gap-1">
      <Input
        type="text"
        className="h-9 flex-1 font-mono text-[12px]"
        placeholder={fieldType === "UUID" ? "UUID" : undefined}
        value={stringValue}
        onChange={(e) => onChange(e.target.value)}
      />
      {refSuggestions && refSuggestions.length > 0 && (
        <RefPickerButton
          current={stringValue}
          options={refSuggestions}
          onSelect={onChange}
        />
      )}
    </div>
  );
}

function RefPickerButton({
  current,
  options,
  onSelect,
}: {
  current: string;
  options: RefOption[];
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-input bg-background transition-colors hover:bg-accent",
            current.startsWith(REF_PREFIX) && "border-primary/50 text-primary",
          )}
          title="Pick a reference"
        >
          <ChevronsUpDown className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="end">
        <Command>
          <CommandInput placeholder="Search references…" />
          <CommandList>
            <CommandEmpty>No references available.</CommandEmpty>
            <CommandGroup>
              {options.map((opt) => (
                <CommandItem
                  key={opt.value}
                  value={opt.value}
                  onSelect={() => {
                    onSelect(opt.value);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4 shrink-0",
                      current === opt.value ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="flex-1 truncate font-mono text-[12px]">
                    {opt.label}
                  </span>
                  {opt.typeBadge && (
                    <span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                      {opt.typeBadge}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Pill-style multi-value input for `in` / `nin`. Each entry is either a
 * literal (string or number depending on the field type) or a ref string
 * (`ref.inputs.x`) — refs are kept as-is and substituted at runtime.
 * Whole-arg refs (`{ in: "ref.x" }`) are NOT supported here; use one pill
 * per element.
 */
function ListPillsInput({
  items,
  fieldType,
  enumValues,
  onChange,
}: {
  items: Array<string | number>;
  fieldType: ObjectFieldRef["type"];
  enumValues?: string[];
  onChange: (next: Array<string | number>) => void;
}) {
  const [draft, setDraft] = useState("");

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed === "") return;
    onChange([...items, parseEntry(trimmed, fieldType)]);
    setDraft("");
  };

  const removeAt = (i: number) =>
    onChange(items.filter((_, idx) => idx !== i));

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commit();
      return;
    }
    if (e.key === "Backspace" && draft === "" && items.length > 0) {
      removeAt(items.length - 1);
    }
  };

  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1 rounded-md border border-input bg-background p-1">
      {items.map((item, i) => {
        const ref = isRefValue(item);
        return (
          <span
            key={i}
            className={cn(
              "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px]",
              ref
                ? "border border-primary/40 text-foreground"
                : "bg-muted text-foreground",
            )}
          >
            {String(item)}
            <button
              type="button"
              onClick={() => removeAt(i)}
              className="text-muted-foreground hover:text-foreground"
              aria-label={`Remove ${String(item)}`}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        );
      })}
      {enumValues && enumValues.length > 0 ? (
        <select
          className="h-7 flex-1 bg-transparent px-1 font-mono text-[12px] outline-none"
          value=""
          onChange={(e) => {
            const val = e.target.value;
            if (val && !items.includes(val)) onChange([...items, val]);
          }}
        >
          <option value="">+ add…</option>
          {enumValues
            .filter((v) => !items.includes(v))
            .map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
        </select>
      ) : (
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={commit}
          placeholder={
            items.length === 0 ? "Type and press Enter (or comma)" : ""
          }
          className="min-w-32 flex-1 bg-transparent px-1 font-mono text-[12px] outline-none"
        />
      )}
    </div>
  );
}

function parseEntry(
  raw: string,
  fieldType: ObjectFieldRef["type"],
): string | number {
  // Refs are kept as strings — engine substitutes them at runtime; static
  // type-check happens in the validator (`validateWhereArg`).
  if (raw.startsWith(REF_PREFIX)) return raw;
  if (fieldType === "NUMBER") {
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
  }
  return raw;
}

function isRefValue(item: unknown): boolean {
  return typeof item === "string" && item.startsWith(REF_PREFIX);
}
