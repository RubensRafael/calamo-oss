"use client";

import type { ActionInputDto, PrimitiveInputType } from "@calamo/shared";
import {
  extractObjectShapedMode,
  extractObjectTypeName,
  isObjectShapedInputType,
} from "@calamo/shared";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TextMuted } from "@/components/ui/typography";
import { ObjectLiteralForm } from "@/components/ObjectLiteralForm";

interface RequestBuilderProps {
  inputs: ActionInputDto[];
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function RequestBuilder({
  inputs,
  values,
  onChange,
}: RequestBuilderProps) {
  if (inputs.length === 0) {
    return (
      <TextMuted className="px-3 py-3 text-xs">
        This action takes no inputs.
      </TextMuted>
    );
  }

  const setValue = (name: string, next: unknown) => {
    if (next === undefined) {
      const { [name]: _omit, ...rest } = values;
      onChange(rest);
      return;
    }
    onChange({ ...values, [name]: next });
  };

  const groupOf = (input: ActionInputDto): "url" | "query" | "header" | "body" => {
    if (isObjectShapedInputType(input.type)) return "body";
    return input.primitiveSourceConfig?.source ?? "body";
  };

  const groups = {
    url: inputs.filter((i) => groupOf(i) === "url"),
    query: inputs.filter((i) => groupOf(i) === "query"),
    header: inputs.filter((i) => groupOf(i) === "header"),
    body: inputs.filter((i) => groupOf(i) === "body"),
  };

  return (
    <div className="flex flex-col gap-4 px-3 py-3">
      {groups.url.length > 0 && (
        <Group label="URL parameters">
          {groups.url.map((input) => (
            <PrimitiveRow
              key={input.name}
              input={input}
              value={values[input.name]}
              onChange={(v) => setValue(input.name, v)}
            />
          ))}
        </Group>
      )}
      {groups.query.length > 0 && (
        <Group label="Query">
          {groups.query.map((input) => (
            <PrimitiveRow
              key={input.name}
              input={input}
              value={values[input.name]}
              onChange={(v) => setValue(input.name, v)}
            />
          ))}
        </Group>
      )}
      {groups.header.length > 0 && (
        <Group label="Headers">
          {groups.header.map((input) => (
            <PrimitiveRow
              key={input.name}
              input={input}
              value={values[input.name]}
              onChange={(v) => setValue(input.name, v)}
            />
          ))}
        </Group>
      )}
      {groups.body.length > 0 && (
        <Group label="Body">
          {groups.body.map((input) =>
            isObjectShapedInputType(input.type) ? (
              <div key={input.name} className="flex flex-col gap-2">
                <ObjectLiteralForm
                  pluralName={extractObjectTypeName(input.type)}
                  mode={extractObjectShapedMode(input.type)}
                  value={(values[input.name] as Record<string, unknown>) ?? {}}
                  onChange={(next) => setValue(input.name, next)}
                />
              </div>
            ) : (
              <PrimitiveRow
                key={input.name}
                input={input}
                value={values[input.name]}
                onChange={(v) => setValue(input.name, v)}
              />
            ),
          )}
        </Group>
      )}
    </div>
  );
}

function Group({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </h4>
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

function PrimitiveRow({
  input,
  value,
  onChange,
}: {
  input: ActionInputDto;
  value: unknown;
  onChange: (next: unknown) => void;
}) {
  const type = input.type as PrimitiveInputType;
  const stringValue = value === undefined || value === null ? "" : String(value);

  return (
    <Field>
      <FieldLabel htmlFor={`req-${input.name}`}>{input.name}</FieldLabel>
      {type === "NUMBER" ? (
        <Input
          id={`req-${input.name}`}
          type="number"
          inputMode="decimal"
          value={stringValue}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") {
              onChange(undefined);
              return;
            }
            const parsed = Number(raw);
            onChange(Number.isFinite(parsed) ? parsed : raw);
          }}
        />
      ) : type === "BOOLEAN" ? (
        <Input
          id={`req-${input.name}`}
          type="text"
          value={stringValue}
          placeholder="true / false"
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") onChange(undefined);
            else if (raw === "true") onChange(true);
            else if (raw === "false") onChange(false);
            else onChange(raw);
          }}
        />
      ) : (
        <Input
          id={`req-${input.name}`}
          type="text"
          value={stringValue}
          placeholder={type === "UUID" ? "UUID" : undefined}
          className={type === "UUID" ? "font-mono text-xs" : undefined}
          onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
        />
      )}
      <FieldDescription>{type.toLowerCase()}</FieldDescription>
    </Field>
  );
}
