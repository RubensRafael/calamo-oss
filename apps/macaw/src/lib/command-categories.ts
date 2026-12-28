import type { CommandCatalogItemDto } from "@calamo/shared";

export type CommandCategoryKey =
  | "database"
  | "string"
  | "numeric"
  | "logic"
  | "flow"
  | "auth"
  | "other";

export interface CategorizedCommands {
  key: CommandCategoryKey;
  label: string;
  items: CommandCatalogItemDto[];
}

const SECTION_LABELS: Record<CommandCategoryKey, string> = {
  database: "Database",
  string: "String",
  numeric: "Numeric",
  logic: "Logic",
  flow: "Flow",
  auth: "Auth",
  other: "Other",
};

const SECTION_ORDER: CommandCategoryKey[] = [
  "database",
  "string",
  "numeric",
  "logic",
  "flow",
  "auth",
  "other",
];

const AUTH_COMMANDS = new Set(["DB_VERIFY_PASSWORD", "ISSUE_TOKEN"]);
const FLOW_COMMANDS = new Set(["IF_ELSE", "FOR_EACH", "THROW_ERROR"]);

function inferSection(cmd: CommandCatalogItemDto): CommandCategoryKey {
  if (AUTH_COMMANDS.has(cmd.name)) return "auth";
  if (FLOW_COMMANDS.has(cmd.name)) return "flow";
  if (cmd.name.startsWith("DB_")) return "database";
  if (cmd.name.startsWith("STR_")) return "string";
  if (cmd.name.startsWith("NUM_")) return "numeric";
  if (
    cmd.name.startsWith("BOOL_") ||
    cmd.name === "IS_NULL" ||
    cmd.name === "IS_NOT_NULL"
  )
    return "logic";
  return "other";
}

export function categorizeCommands(
  commands: CommandCatalogItemDto[],
): CategorizedCommands[] {
  const buckets = new Map<CommandCategoryKey, CommandCatalogItemDto[]>();
  for (const cmd of commands) {
    const key = inferSection(cmd);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(cmd);
  }
  return SECTION_ORDER.filter((key) => buckets.has(key)).map((key) => ({
    key,
    label: SECTION_LABELS[key],
    items: buckets.get(key)!,
  }));
}
