import {
  REF_INPUT_PREFIX,
  REF_OUTPUT_PREFIX,
  REF_PREFIX,
  REF_TOKEN_PREFIX,
} from "../constants/refs";

export interface ParsedRef {
  kind: "input" | "output" | "token";
  name: string;
  /** Segments after `<name>` — `["email"]` for `ref.outputs.row.email`. */
  path: string[];
}

/**
 * A ref discovered inside an args tree, paired with the descent path
 * (keys/indices) relative to the args root.
 */
export interface CollectedRef {
  ref: ParsedRef;
  path: string[];
}

/**
 * Parses a `ref.{inputs|outputs|token}.<name>(.<rest>)` string into kind, name
 * and the trailing path segments. Returns `null` when the value isn't a
 * recognised ref string.
 */
export function parseRefString(value: unknown): ParsedRef | null {
  if (typeof value !== "string" || !value.startsWith(REF_PREFIX)) return null;

  let kind: ParsedRef["kind"];
  let rest: string;

  if (value.startsWith(REF_INPUT_PREFIX)) {
    kind = "input";
    rest = value.slice(REF_INPUT_PREFIX.length);
  } else if (value.startsWith(REF_OUTPUT_PREFIX)) {
    kind = "output";
    rest = value.slice(REF_OUTPUT_PREFIX.length);
  } else if (value.startsWith(REF_TOKEN_PREFIX)) {
    kind = "token";
    rest = value.slice(REF_TOKEN_PREFIX.length);
  } else {
    return null;
  }

  const [name, ...path] = rest.split(".");
  return name ? { kind, name, path } : null;
}

/** Inverse of `parseRefString`: builds `ref.{inputs|outputs|token}.<name>(.<path>)`. */
export function formatRef(
  kind: ParsedRef["kind"],
  name: string,
  path: string[] = [],
): string {
  let prefix: string;
  switch (kind) {
    case "input":
      prefix = REF_INPUT_PREFIX;
      break;
    case "output":
      prefix = REF_OUTPUT_PREFIX;
      break;
    case "token":
      prefix = REF_TOKEN_PREFIX;
      break;
  }
  return path.length === 0
    ? `${prefix}${name}`
    : `${prefix}${name}.${path.join(".")}`;
}

/** Walks `value` recursively and accumulates every `ref.*` string with its path. */
export function collectRefs(value: unknown): CollectedRef[] {
  const acc: CollectedRef[] = [];
  walk(value, [], acc);
  return acc;
}

function walk(value: unknown, path: string[], acc: CollectedRef[]): void {
  const direct = parseRefString(value);
  if (direct) {
    acc.push({ ref: direct, path: [...path] });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => walk(v, [...path, String(i)], acc));
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      walk(v, [...path, k], acc);
    }
  }
}
