"use client";

import { useMemo } from "react";
import type { FieldResponseDto } from "@calamo/shared";
import { useProject } from "@/contexts/ProjectContext";
import { toLocalInputValue } from "@/lib/datetime";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TextMuted } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

export type ObjectLiteralMode = "strict" | "partial";

export interface ObjectLiteralFormProps {
  pluralName: string;
  /**
   * `strict` mirrors `object:<plural>` — only isCreatable fields, required
   * fields get an asterisk. `partial` mirrors `partial:<plural>` — only
   * isUpdatable fields, all optional.
   */
  mode: ObjectLiteralMode;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  /** Show fields with `isVisible: false`. Off by default. */
  showHidden?: boolean;
  className?: string;
}

export function ObjectLiteralForm({
  pluralName,
  mode,
  value,
  onChange,
  showHidden = false,
  className,
}: ObjectLiteralFormProps) {
  const { objectFields } = useProject();
  const fields = objectFields[pluralName];

  const visibleFields = useMemo(() => {
    if (!fields) return [];
    return fields.filter((field) => {
      if (!showHidden && !field.isVisible) return false;
      return mode === "strict" ? field.isCreatable : field.isUpdatable;
    });
  }, [fields, mode, showHidden]);

  if (!fields) {
    return (
      <TextMuted className={className}>
        No fields available for &quot;{pluralName}&quot;.
      </TextMuted>
    );
  }

  if (visibleFields.length === 0) {
    return (
      <TextMuted className={className}>
        No editable fields for this {mode === "strict" ? "create" : "update"}{" "}
        payload.
      </TextMuted>
    );
  }

  const setField = (name: string, next: unknown) => {
    if (next === undefined) {
      const { [name]: _omit, ...rest } = value;
      onChange(rest);
      return;
    }
    onChange({ ...value, [name]: next });
  };

  return (
    <FieldGroup className={cn("gap-4", className)}>
      {visibleFields.map((field) => (
        <ObjectLiteralField
          key={field.id}
          field={field}
          mode={mode}
          value={value[field.name]}
          onChange={(next) => setField(field.name, next)}
        />
      ))}
    </FieldGroup>
  );
}

interface ObjectLiteralFieldProps {
  field: FieldResponseDto;
  mode: ObjectLiteralMode;
  value: unknown;
  onChange: (next: unknown) => void;
}

function ObjectLiteralField({
  field,
  mode,
  value,
  onChange,
}: ObjectLiteralFieldProps) {
  const showAsterisk = mode === "strict" && field.isRequired;
  const stringValue = value === undefined || value === null ? "" : String(value);

  const onText = (raw: string) => {
    onChange(raw === "" ? undefined : raw);
  };

  const onNumber = (raw: string) => {
    if (raw === "") {
      onChange(undefined);
      return;
    }
    const parsed = Number(raw);
    onChange(Number.isFinite(parsed) ? parsed : raw);
  };

  const onDatetime = (raw: string) => {
    onChange(raw === "" ? undefined : new Date(raw).toISOString());
  };

  return (
    <Field>
      <FieldLabel htmlFor={`olf-${field.id}`}>
        {field.label}
        {showAsterisk && <span className="text-destructive ml-0.5">*</span>}
      </FieldLabel>
      {field.type === "NUMBER" ? (
        <Input
          id={`olf-${field.id}`}
          type="number"
          inputMode="decimal"
          value={stringValue}
          onChange={(e) => onNumber(e.target.value)}
        />
      ) : field.type === "DATETIME" ? (
        <Input
          id={`olf-${field.id}`}
          type="datetime-local"
          className="font-mono text-xs"
          value={stringValue ? toLocalInputValue(stringValue) : ""}
          onChange={(e) => onDatetime(e.target.value)}
        />
      ) : field.type === "ENUM" ? (
        <select
          id={`olf-${field.id}`}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          value={stringValue}
          onChange={(e) => onText(e.target.value)}
        >
          {field.isNullable && <option value="">—</option>}
          {field.enumValues.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      ) : (
        <Input
          id={`olf-${field.id}`}
          type="text"
          value={stringValue}
          placeholder={field.type === "UUID" ? "UUID" : undefined}
          onChange={(e) => onText(e.target.value)}
          className={field.type === "UUID" ? "font-mono text-xs" : undefined}
        />
      )}
      <FieldDescription>{field.name}</FieldDescription>
    </Field>
  );
}
