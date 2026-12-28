import type { Knex } from 'knex';
import type { z } from 'zod';
import type {
  CommandArgSpec,
  CommandOptionSpec,
  ReturnType,
  StepDto,
} from '@calamo/shared';

export interface CommandExecutionContext {
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  /** End-user token metadata, or null when the request is not token-authenticated. */
  token: { metadata: unknown } | null;
  /** Knex instance connected to this project's database (shared or Neon). */
  knex: Knex;
  /**
   * Injected by the engine at runtime. Executes a sequence of steps inside the
   * current execution scope (same inputs/outputs namespace). Used by
   * flow-control commands such as IF_ELSE and FOR_EACH.
   */
  runSteps: (
    steps: StepDto[],
    ctx: CommandExecutionContext,
  ) => Promise<unknown>;
}

export interface CommandCatalogEntry {
  name: string;
  description?: string;
  args: CommandArgSpec[];
  returns: ReturnType;
  options?: CommandOptionSpec[];
}

export interface CommandHandler {
  name: string;
  argsSchema?: z.ZodType;
  /** Validates `step.options` at runtime. Catalog `options` mirrors it for the UI. */
  optionsSchema?: z.ZodType;
  /**
   * UI metadata. Kept separate from `argsSchema` so serialization stays
   * dependency-free (no zod-to-json-schema).
   */
  catalog: Omit<CommandCatalogEntry, 'name'>;
  execute(
    args: Record<string, unknown>,
    context: CommandExecutionContext,
    options: Record<string, unknown>,
  ): Promise<unknown>;
}
