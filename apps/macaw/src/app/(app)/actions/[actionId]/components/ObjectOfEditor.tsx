"use client";

import { useState } from "react";
import { REF_PREFIX, type ObjectFieldRef, type ObjectFieldType, type ReturnType } from "@calamo/shared";
import { Input } from "@/components/ui/input";
import { RefCombobox } from "@/components/RefCombobox";
import { KindBadge } from "@/components/KindBadge";

type RefSuggestion = { label: string; value: string; typeBadge: string; returnType: ReturnType };

interface ObjectOfEditorProps {
  fields: ObjectFieldRef[];
  value: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
  refSuggestions: RefSuggestion[];
}

function compatibleWithField(rt: ReturnType, fieldType: ObjectFieldType): boolean {
  const unwrapped = rt.type === "NULLABLE" ? rt.inner : rt;
  if (unwrapped.type === "UNKNOWN" || unwrapped.type === "UNRESOLVED") return true;
  if (fieldType === "NUMBER") return unwrapped.type === "NUMBER";
  // TEXT, UUID, DATETIME, ENUM all accept TEXT-compatible refs
  return unwrapped.type === "TEXT" || unwrapped.type === "UUID";
}

function fieldKind(val: unknown): "ref" | "literal" {
  return typeof val === "string" && val.startsWith(REF_PREFIX) ? "ref" : "literal";
}

export function ObjectOfEditor({ fields, value, onChange, refSuggestions }: ObjectOfEditorProps) {
  const [kinds, setKinds] = useState<Record<string, "ref" | "literal">>(() =>
    Object.fromEntries(fields.map((field) => [field.name, fieldKind(value[field.name])]))
  );

  const setField = (name: string, val: unknown) => {
    if (val === undefined || val === "") {
      const next = { ...value };
      delete next[name];
      onChange(next);
    } else {
      onChange({ ...value, [name]: val });
    }
  };

  const toggleKind = (name: string) => {
    const next = kinds[name] === "ref" ? "literal" : "ref";
    setKinds((prev) => ({ ...prev, [name]: next }));
    const next2 = { ...value };
    delete next2[name];
    onChange(next2);
  };

  if (fields.length === 0) {
    return (
      <p className="text-[11px] text-muted-foreground">
        Select an object first to see its fields.
      </p>
    );
  }

  return (
    <div className="space-y-2 rounded-md border border-border p-2">
      {fields.map((field) => {
        const kind = kinds[field.name] ?? "literal";
        const val = value[field.name];
        return (
          <div key={field.name} className="flex items-center gap-2">
            <span className="w-28 shrink-0 truncate font-mono text-[11px] text-muted-foreground">
              {field.name}
            </span>
            <KindBadge kind={kind} onClick={() => toggleKind(field.name)} />
            <div className="min-w-0 flex-1">
              {kind === "ref" ? (
                <RefCombobox
                  value={typeof val === "string" ? val : ""}
                  onChange={(v) => setField(field.name, v)}
                  options={refSuggestions.filter((s) => compatibleWithField(s.returnType, field.type))}
                  placeholder="ref…"
                />
              ) : field.type === "NUMBER" ? (
                <Input
                  type="number"
                  className="h-8 font-mono text-[12px]"
                  value={typeof val === "number" ? val : ""}
                  onChange={(e) =>
                    setField(field.name, e.target.value === "" ? "" : Number(e.target.value))
                  }
                  placeholder="0"
                />
              ) : field.type === "ENUM" && field.enumValues.length > 0 ? (
                <select
                  className="h-8 w-full rounded-md border border-input bg-background px-2 font-mono text-[12px]"
                  value={typeof val === "string" ? val : ""}
                  onChange={(e) => setField(field.name, e.target.value)}
                >
                  <option value="">—</option>
                  {field.enumValues.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <Input
                  type={field.type === "DATETIME" ? "datetime-local" : "text"}
                  className="h-8 font-mono text-[12px]"
                  value={typeof val === "string" ? val : ""}
                  onChange={(e) => setField(field.name, e.target.value)}
                  placeholder={field.type === "DATETIME" ? "" : "value…"}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
