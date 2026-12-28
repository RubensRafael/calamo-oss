import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { Knex } from 'knex';
import type { ActionDefinition, ActionVersion } from '@calamo/db';
import type {
  ActionInputDto,
  PrimitiveInputType,
  StepDto,
} from '@calamo/shared';
import {
  assertNever,
  extractObjectShapedMode,
  extractObjectTypeName,
  isObjectShapedInputType,
} from '@calamo/shared';
import { ENGINE_LIMITS } from 'src/constants/engine-limits';
import { KnexService } from 'src/modules/shared/knex.service';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { ActionResourceContext } from 'src/modules/auth/resource-resolvers';
import { CommandError } from './command-error';
import type { CommandExecutionContext } from './command.types';
import { coreCommands } from './commands';
import { buildObjectPayloadSchema } from './object-payload-schema';
import { resolveReferences } from './reference-resolver';
import { translateEngineError } from './translate-error';
import type {
  StepLogEntry,
  StepStatus,
} from 'src/modules/run-log/run-log.types';
import { STEP_OUTPUT_SIZE_LIMIT } from 'src/modules/run-log/run-log.types';

function truncateOutput(value: unknown): {
  output: unknown;
  truncated: boolean;
} {
  const json = JSON.stringify(value);
  if (json.length <= STEP_OUTPUT_SIZE_LIMIT) {
    return { output: value, truncated: false };
  }
  return { output: json.slice(0, STEP_OUTPUT_SIZE_LIMIT), truncated: true };
}

/**
 * Run-scoped safety budget, shared across the whole run including nested actions
 * and loop/branch bodies. Mutated as commands execute; checked between steps.
 */
interface RunBudget {
  /** `Date.now()` past which the run is aborted. */
  readonly deadlineAt: number;
  /** Number of commands executed so far in this run. */
  commandCount: number;
}

function primitiveInputZod(type: PrimitiveInputType): z.ZodTypeAny {
  switch (type) {
    case 'TEXT':
      return z.string();
    case 'NUMBER':
      return z.number();
    case 'UUID':
      return z.uuid();
    case 'BOOLEAN':
      return z.boolean();
    default:
      assertNever(type);
  }
}

@Injectable()
export class ActionRunner {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knex: KnexService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async run(
    action: ActionDefinition,
    inputs: Record<string, unknown>,
    ctx: ActionResourceContext,
    publishedVersion: ActionVersion | null,
    tokenMetadata?: unknown,
    stepCollector?: StepLogEntry[],
  ): Promise<unknown> {
    const steps =
      publishedVersion !== null
        ? (publishedVersion.steps as unknown as StepDto[])
        : (action.steps as unknown as StepDto[]);

    const budget: RunBudget = {
      deadlineAt: Date.now() + ENGINE_LIMITS.runTimeoutMs,
      commandCount: 0,
    };

    return this.knex.withProject(
      {
        id: ctx.projectId,
        neonDatabaseUrl: ctx.neonDatabaseUrl,
        teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      },
      async (db) => {
        const schemaName =
          ctx.env === 'staging' ? db.stagingSchemaName : db.prodSchemaName;
        return this.tenantContext.run(
          { teamId: ctx.teamId, projectId: ctx.projectId, schemaName },
          () =>
            this.runInner(
              action,
              inputs,
              steps ?? [],
              ctx.projectId,
              new Set(),
              db.knex,
              budget,
              tokenMetadata,
              stepCollector,
            ),
        );
      },
    );
  }

  private async runInner(
    action: ActionDefinition,
    rawInputs: Record<string, unknown>,
    steps: StepDto[],
    projectId: string,
    callStack: Set<string>,
    knex: Knex,
    budget: RunBudget,
    tokenMetadata?: unknown,
    stepCollector?: StepLogEntry[],
  ): Promise<unknown> {
    if (callStack.has(action.id)) {
      throw new CommandError(
        'INTERNAL_ERROR',
        `Action cycle detected involving '${action.name}'`,
      );
    }
    callStack.add(action.id);
    try {
      const declaredInputs =
        (action.inputs as unknown as ActionInputDto[]) ?? [];
      const schema = await this.buildInputSchema(declaredInputs, projectId);
      let inputs: Record<string, unknown>;
      try {
        inputs = schema.parse(rawInputs);
      } catch (error) {
        translateEngineError(error, { stage: 'input' });
      }

      const execContext: CommandExecutionContext = {
        inputs,
        outputs: {},
        token: tokenMetadata !== undefined ? { metadata: tokenMetadata } : null,
        knex,
        // Sub-steps inside control flow (FOR_EACH, IF_ELSE) are not individually
        // logged — they run under the parent step entry.
        runSteps: (subSteps, ctx) =>
          this.runSteps(subSteps, ctx, projectId, callStack, budget),
      };

      return await this.runSteps(
        steps,
        execContext,
        projectId,
        callStack,
        budget,
        stepCollector,
      );
    } finally {
      callStack.delete(action.id);
    }
  }

  private async runSteps(
    steps: StepDto[],
    execContext: CommandExecutionContext,
    projectId: string,
    callStack: Set<string>,
    budget: RunBudget,
    stepCollector?: StepLogEntry[],
  ): Promise<unknown> {
    let lastOutput: unknown = undefined;
    for (const [index, step] of steps.entries()) {
      this.assertWithinDeadline(budget);
      const handler =
        step.kind === 'command' ? coreCommands[step.ref] : undefined;
      const sequenceArgNames = new Set(
        handler?.catalog.args
          .filter((a) => a.type === 'STEP_SEQUENCE')
          .map((a) => a.name) ?? [],
      );
      const resolvedArgs: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(step.args ?? {})) {
        resolvedArgs[key] = sequenceArgNames.has(key)
          ? val
          : resolveReferences(val, execContext);
      }
      const stepStart = Date.now();
      try {
        if (step.kind === 'command') {
          lastOutput = await this.runCommand(
            step,
            resolvedArgs,
            execContext,
            budget,
          );
        } else {
          lastOutput = await this.runNestedAction(
            step,
            resolvedArgs,
            projectId,
            callStack,
            execContext.knex,
            budget,
          );
        }
        if (stepCollector) {
          const { output, truncated } = truncateOutput(lastOutput);
          stepCollector.push({
            index,
            kind: step.kind,
            ref: step.ref,
            status: 'success',
            durationMs: Date.now() - stepStart,
            output,
            truncated,
            error: null,
          });
        }
      } catch (error) {
        if (stepCollector) {
          const cmdError = error instanceof CommandError ? error : null;
          const stepStatus: StepStatus = cmdError
            ? 'command_error'
            : 'internal_error';
          stepCollector.push({
            index,
            kind: step.kind,
            ref: step.ref,
            status: stepStatus,
            durationMs: Date.now() - stepStart,
            output: null,
            truncated: false,
            error: {
              code: cmdError ? cmdError.code : 'INTERNAL_ERROR',
              message: error instanceof Error ? error.message : String(error),
            },
          });
        }
        throw error;
      }
      execContext.outputs[step.output] = lastOutput;
    }
    return lastOutput;
  }

  private async runCommand(
    step: StepDto,
    resolvedArgs: Record<string, unknown>,
    execContext: CommandExecutionContext,
    budget: RunBudget,
  ): Promise<unknown> {
    budget.commandCount += 1;
    if (budget.commandCount > ENGINE_LIMITS.maxCommandsPerRun) {
      throw new CommandError(
        'RUN_LIMIT_EXCEEDED',
        `Run exceeded the command limit of ${ENGINE_LIMITS.maxCommandsPerRun}`,
        {
          details: { limit: ENGINE_LIMITS.maxCommandsPerRun, kind: 'commands' },
        },
      );
    }
    const handler = coreCommands[step.ref];
    if (!handler) {
      throw new CommandError('INTERNAL_ERROR', `Unknown command: ${step.ref}`);
    }
    if (handler.argsSchema) {
      try {
        handler.argsSchema.parse(resolvedArgs);
      } catch (error) {
        translateEngineError(error, { stage: 'args', ref: step.ref });
      }
    }
    const options = step.options ?? {};
    if (handler.optionsSchema) {
      try {
        handler.optionsSchema.parse(options);
      } catch (error) {
        translateEngineError(error, { stage: 'options', ref: step.ref });
      }
    }
    try {
      return await handler.execute(resolvedArgs, execContext, options);
    } catch (error) {
      translateEngineError(error, { stage: 'execute', ref: step.ref });
    }
  }

  private assertWithinDeadline(budget: RunBudget): void {
    if (Date.now() > budget.deadlineAt) {
      throw new CommandError(
        'RUN_LIMIT_EXCEEDED',
        `Run exceeded the time limit of ${ENGINE_LIMITS.runTimeoutMs}ms`,
        { details: { limit: ENGINE_LIMITS.runTimeoutMs, kind: 'timeout' } },
      );
    }
  }

  private async runNestedAction(
    step: StepDto,
    resolvedArgs: Record<string, unknown>,
    projectId: string,
    callStack: Set<string>,
    knex: Knex,
    budget: RunBudget,
  ): Promise<unknown> {
    const nested = await this.prisma.actionDefinition.findFirst({
      where: { projectId, name: step.ref },
      include: { publishedVersion: true },
    });
    if (!nested) {
      throw new CommandError('INTERNAL_ERROR', `Unknown action: ${step.ref}`);
    }
    const ctx = this.tenantContext.require();
    const isStaging = KnexService.isStagingSchema(ctx.schemaName);
    const nestedSteps = isStaging
      ? (nested.steps as unknown as StepDto[])
      : ((nested.publishedVersion?.steps ??
          nested.steps) as unknown as StepDto[]);
    return this.runInner(
      nested,
      resolvedArgs,
      nestedSteps,
      projectId,
      callStack,
      knex,
      budget,
    );
  }

  private async buildInputSchema(
    inputs: ActionInputDto[],
    projectId: string,
  ): Promise<z.ZodType<Record<string, unknown>>> {
    const shape: Record<string, z.ZodTypeAny> = {};
    for (const input of inputs) {
      shape[input.name] = await this.schemaForInput(input, projectId);
    }
    return z.object(shape);
  }

  private async schemaForInput(
    input: ActionInputDto,
    projectId: string,
  ): Promise<z.ZodTypeAny> {
    if (isObjectShapedInputType(input.type)) {
      return buildObjectPayloadSchema({
        prisma: this.prisma,
        projectId,
        pluralName: extractObjectTypeName(input.type),
        mode: extractObjectShapedMode(input.type),
      });
    }
    const base = primitiveInputZod(input.type);
    const required = input.primitiveInputValidation?.required ?? true;
    return required ? base : base.optional();
  }
}
