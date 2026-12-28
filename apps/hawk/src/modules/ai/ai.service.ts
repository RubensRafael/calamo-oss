import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import { withTrace, withResponseSpan, withCustomSpan } from '@openai/agents';
import { z } from 'zod';
import { appEnv, getReasoningSettings } from 'src/config/env';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { ObjectsService } from 'src/modules/objects/objects.service';
import { FieldsService } from 'src/modules/objects/fields.service';
import { ActionsService } from 'src/modules/actions/actions.service';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';
import { Err } from 'src/errors/err';
import type { StepDto } from '@calamo/shared';
import { EmailService } from 'src/modules/email/email.service';
import { AiContextBuilder } from './ai-context.builder';
import { PROMPTS, RESPONSE_PROMPT } from './ai-prompts';
import {
  AiIntent,
  AskSchema,
  CreateObjectSchema,
  AddFieldSchema,
  EditFieldSchema,
  DeleteFieldSchema,
  AddStepSchema,
  UpdateStepSchema,
  AddInputSchema,
} from './ai.types';
import type { AiChatDto, AiIntentValue } from './ai.types';

// ============================================================================
// Helpers
// ============================================================================

type SafeResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

async function safeExecute<T>(fn: () => Promise<T>): Promise<SafeResult<T>> {
  try {
    return { success: true, data: await fn() };
  } catch (err) {
    if (err instanceof Err) return { success: false, error: err.toString() };
    return { success: false, error: 'An unexpected error occurred' };
  }
}

const client = new OpenAI({ apiKey: appEnv.OPENAI_API_KEY });

// ============================================================================
// Service
// ============================================================================

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly contextBuilder: AiContextBuilder,
    private readonly objectsService: ObjectsService,
    private readonly fieldsService: FieldsService,
    private readonly actionsService: ActionsService,
    private readonly email: EmailService,
  ) {}

  async chat(
    ctx: ProjectResourceContext,
    dto: AiChatDto,
  ): Promise<{ message: string; mutated: boolean }> {
    const userMessage = dto.messages[dto.messages.length - 1]?.content ?? '';
    const { intent, pageContext } = dto;

    return withTrace(
      `calamo:${intent}:${userMessage.substring(0, 60)}`,
      async () => {
        this.logger.log(
          `chat project=${ctx.projectId} intent=${intent} msg="${userMessage.substring(0, 80)}"`,
        );

        const context = await this.contextBuilder.build(
          ctx.projectId,
          intent,
          pageContext,
        );
        const instructions = `${PROMPTS[intent] ?? PROMPTS[AiIntent.ASK]}\n\n== Context ==\n${context}`;
        const input: OpenAI.Responses.ResponseInputItem[] = dto.messages.map(
          (m) => ({ role: m.role, content: m.content }),
        );

        if (intent === AiIntent.ASK) {
          return this.handleAsk(instructions, input);
        }

        const schema = this.schemaFor(intent);

        let planRaw: Record<string, unknown>;
        try {
          const response = await withResponseSpan(
            async (span) => {
              const res = await client.responses.parse({
                model: appEnv.OPENAI_MODEL,
                instructions,
                input,
                text: {
                  format: {
                    type: 'json_schema',
                    name: 'planner_output',
                    schema: z.toJSONSchema(schema),
                    strict: true,
                  },
                },
                ...getReasoningSettings('low'),
              });
              span.spanData.response_id = res.id;
              return res;
            },
            { data: { response_id: '' } },
          );

          planRaw = JSON.parse(response.output_text) as Record<string, unknown>;
          this.logger.log(
            `planner intent=${intent} in=${response.usage?.input_tokens} out=${response.usage?.output_tokens} action=${JSON.stringify(planRaw['action'])}`,
          );
        } catch (err) {
          this.logger.error('Planner call failed', err);
          void this.email.sendOpenAIFailureAlert('plan', err);
          return {
            message: 'Something went wrong. Please try again.',
            mutated: false,
          };
        }

        const clarification = planRaw['clarification'] as string | null;
        if (clarification) {
          return { message: clarification, mutated: false };
        }

        const action = planRaw['action'];
        if (!action) {
          return { message: planRaw['response'] as string, mutated: false };
        }

        const { label, error } = await withCustomSpan(
          () => this.executeIntent(ctx, intent, action, pageContext),
          { data: { name: `execute:${intent}` } },
        );

        const executionLine = error
          ? `[ERROR] ${label}: ${error}`
          : `[OK] ${label}`;
        this.logger.log(executionLine);

        try {
          const responseCall = await withResponseSpan(
            async (span) => {
              const res = await client.responses.create({
                model: appEnv.OPENAI_MODEL,
                instructions: RESPONSE_PROMPT,
                input: [
                  { role: 'user', content: userMessage },
                  {
                    role: 'user',
                    content: `[EXECUTION RESULT]\n${executionLine}`,
                  },
                ],
                ...getReasoningSettings('minimal'),
              });
              span.spanData.response_id = res.id;
              return res;
            },
            { data: { response_id: '' } },
          );
          return {
            message:
              responseCall.output_text ?? (planRaw['response'] as string),
            mutated: !error,
          };
        } catch (err) {
          this.logger.error('Response agent call failed', err);
          void this.email.sendOpenAIFailureAlert('response', err);
          return { message: planRaw['response'] as string, mutated: !error };
        }
      },
    );
  }

  private async handleAsk(
    instructions: string,
    input: OpenAI.Responses.ResponseInputItem[],
  ): Promise<{ message: string; mutated: boolean }> {
    try {
      const response = await withResponseSpan(
        async (span) => {
          const res = await client.responses.parse({
            model: appEnv.OPENAI_MODEL,
            instructions,
            input,
            text: {
              format: {
                type: 'json_schema',
                name: 'ask_output',
                schema: z.toJSONSchema(AskSchema),
                strict: true,
              },
            },
            ...getReasoningSettings('minimal'),
          });
          span.spanData.response_id = res.id;
          return res;
        },
        { data: { response_id: '' } },
      );
      const plan = AskSchema.parse(JSON.parse(response.output_text));
      return { message: plan.response, mutated: false };
    } catch (err) {
      this.logger.error('Ask call failed', err);
      void this.email.sendOpenAIFailureAlert('ask', err);
      return {
        message: 'Something went wrong. Please try again.',
        mutated: false,
      };
    }
  }

  private schemaFor(intent: AiIntentValue) {
    switch (intent) {
      case AiIntent.CREATE_OBJECT:
        return CreateObjectSchema;
      case AiIntent.ADD_FIELD:
        return AddFieldSchema;
      case AiIntent.EDIT_FIELD:
        return EditFieldSchema;
      case AiIntent.DELETE_FIELD:
        return DeleteFieldSchema;
      case AiIntent.ADD_STEP:
        return AddStepSchema;
      case AiIntent.UPDATE_STEP:
        return UpdateStepSchema;
      case AiIntent.ADD_INPUT:
        return AddInputSchema;
      default:
        return AskSchema;
    }
  }

  private async executeIntent(
    ctx: ProjectResourceContext,
    intent: string,
    action: unknown,
    pageContext: AiChatDto['pageContext'],
  ): Promise<{ label: string; error?: string }> {
    switch (intent) {
      case AiIntent.CREATE_OBJECT:
        return this.execCreateObject(ctx, action);
      case AiIntent.ADD_FIELD:
        return this.execAddField(ctx, action, pageContext);
      case AiIntent.EDIT_FIELD:
        return this.execEditField(ctx, action, pageContext);
      case AiIntent.DELETE_FIELD:
        return this.execDeleteField(ctx, action, pageContext);
      case AiIntent.ADD_STEP:
        return this.execAddStep(ctx, action, pageContext);
      case AiIntent.UPDATE_STEP:
        return this.execUpdateStep(ctx, action, pageContext);
      case AiIntent.ADD_INPUT:
        return this.execAddInput(ctx, action, pageContext);
      default:
        return { label: intent, error: 'Unknown intent' };
    }
  }

  // --------------------------------------------------------------------------
  // Executors
  // --------------------------------------------------------------------------

  private async execCreateObject(
    ctx: ProjectResourceContext,
    action: unknown,
  ): Promise<{ label: string; error?: string }> {
    const spec = CreateObjectSchema.shape.action.unwrap().parse(action);
    const label = `create_object ${spec.pluralName}`;
    const result = await safeExecute(() =>
      this.objectsService.create(ctx, spec),
    );
    return result.success ? { label } : { label, error: result.error };
  }

  private async execAddField(
    ctx: ProjectResourceContext,
    action: unknown,
    pageContext: AiChatDto['pageContext'],
  ): Promise<{ label: string; error?: string }> {
    if (pageContext?.type !== 'object')
      return { label: 'add_field', error: 'no object in context' };
    const spec = AddFieldSchema.shape.action.unwrap().parse(action);
    const obj = await this.prisma.objectDefinition.findUnique({
      where: { id: pageContext.objectId },
      select: { id: true, pluralName: true },
    });
    if (!obj) return { label: 'add_field', error: 'object not found' };
    const label = `add_field ${obj.pluralName}.${spec.name}`;
    const fieldCtx = {
      type: 'object' as const,
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      migrating: ctx.migrating,
      objectId: obj.id,
      pluralName: obj.pluralName,
    };
    const defaultValue =
      spec.numberDefaultValue ?? spec.stringDefaultValue ?? undefined;
    const result = await safeExecute(() =>
      this.fieldsService.create(fieldCtx, {
        name: spec.name,
        label: spec.label,
        type: spec.type,
        isRequired: spec.isRequired,
        isNullable: spec.isNullable,
        isUnique: spec.isUnique,
        relatesTo: spec.relatesTo ?? undefined,
        enumValues: spec.enumValues ?? undefined,
        defaultValue: defaultValue ?? null,
      }),
    );
    return result.success ? { label } : { label, error: result.error };
  }

  private async execEditField(
    ctx: ProjectResourceContext,
    action: unknown,
    pageContext: AiChatDto['pageContext'],
  ): Promise<{ label: string; error?: string }> {
    if (pageContext?.type !== 'object')
      return { label: 'edit_field', error: 'no object in context' };
    const spec = EditFieldSchema.shape.action.unwrap().parse(action);
    const obj = await this.prisma.objectDefinition.findUnique({
      where: { id: pageContext.objectId },
      select: { id: true, pluralName: true },
    });
    if (!obj) return { label: 'edit_field', error: 'object not found' };
    const field = await this.prisma.fieldDefinition.findFirst({
      where: { objectId: obj.id, name: spec.fieldName },
      select: { id: true },
    });
    if (!field)
      return {
        label: `edit_field ${spec.fieldName}`,
        error: 'field not found',
      };
    const label = `edit_field ${obj.pluralName}.${spec.fieldName}`;
    const fieldCtx = {
      type: 'field' as const,
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      migrating: ctx.migrating,
      objectId: obj.id,
      fieldId: field.id,
      pluralName: obj.pluralName,
    };
    const editDefault =
      spec.numberDefaultValue ?? spec.stringDefaultValue ?? undefined;
    const dto: Record<string, unknown> = {};
    if (spec.label !== null) dto.label = spec.label;
    if (spec.isRequired !== null) dto.isRequired = spec.isRequired;
    if (spec.isNullable !== null) dto.isNullable = spec.isNullable;
    if (spec.isVisible !== null) dto.isVisible = spec.isVisible;
    if (spec.isUpdatable !== null) dto.isUpdatable = spec.isUpdatable;
    if (spec.isUnique !== null) dto.isUnique = spec.isUnique;
    if (editDefault !== undefined) dto.defaultValue = editDefault;
    const result = await safeExecute(() =>
      this.fieldsService.update(fieldCtx, dto as never),
    );
    return result.success ? { label } : { label, error: result.error };
  }

  private async execDeleteField(
    ctx: ProjectResourceContext,
    action: unknown,
    pageContext: AiChatDto['pageContext'],
  ): Promise<{ label: string; error?: string }> {
    if (pageContext?.type !== 'object')
      return { label: 'delete_field', error: 'no object in context' };
    const spec = DeleteFieldSchema.shape.action.unwrap().parse(action);
    const obj = await this.prisma.objectDefinition.findUnique({
      where: { id: pageContext.objectId },
      select: { id: true, pluralName: true },
    });
    if (!obj) return { label: 'delete_field', error: 'object not found' };
    const field = await this.prisma.fieldDefinition.findFirst({
      where: { objectId: obj.id, name: spec.fieldName },
      select: { id: true },
    });
    if (!field)
      return {
        label: `delete_field ${spec.fieldName}`,
        error: 'field not found',
      };
    const label = `delete_field ${obj.pluralName}.${spec.fieldName}`;
    const fieldCtx = {
      type: 'field' as const,
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      migrating: ctx.migrating,
      objectId: obj.id,
      fieldId: field.id,
      pluralName: obj.pluralName,
    };
    const result = await safeExecute(() => this.fieldsService.remove(fieldCtx));
    return result.success ? { label } : { label, error: result.error };
  }

  private async execAddStep(
    ctx: ProjectResourceContext,
    action: unknown,
    pageContext: AiChatDto['pageContext'],
  ): Promise<{ label: string; error?: string }> {
    if (pageContext?.type !== 'action')
      return { label: 'add_step', error: 'no action in context' };
    const spec = AddStepSchema.shape.action.unwrap().parse(action);
    const dbAction = await this.prisma.actionDefinition.findUnique({
      where: { id: pageContext.actionId },
      select: {
        id: true,
        name: true,
        type: true,
        method: true,
        path: true,
        inputs: true,
        steps: true,
      },
    });
    if (!dbAction) return { label: 'add_step', error: 'action not found' };
    const label = `add_step ${dbAction.name} += ${spec.ref} → ${spec.output}`;
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(spec.argsJson) as Record<string, unknown>;
    } catch {
      return { label, error: 'invalid argsJson' };
    }
    let options: Record<string, unknown> | undefined;
    if (spec.optionsJson) {
      try {
        options = JSON.parse(spec.optionsJson) as Record<string, unknown>;
      } catch {
        return { label, error: 'invalid optionsJson' };
      }
    }
    const newStep: Record<string, unknown> = {
      kind: 'command',
      ref: spec.ref,
      output: spec.output,
      args,
    };
    if (options) newStep.options = options;
    const currentSteps = (dbAction.steps ?? []) as unknown[];
    const actionCtx = {
      type: 'action' as const,
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      migrating: ctx.migrating,
      actionId: dbAction.id,
      actionName: dbAction.name,
    };
    const result = await safeExecute(() =>
      this.actionsService.update(actionCtx, {
        steps: [...currentSteps, newStep] as never,
      }),
    );
    return result.success ? { label } : { label, error: result.error };
  }

  private async execUpdateStep(
    ctx: ProjectResourceContext,
    action: unknown,
    pageContext: AiChatDto['pageContext'],
  ): Promise<{ label: string; error?: string }> {
    if (pageContext?.type !== 'action')
      return { label: 'update_step', error: 'no action in context' };
    const spec = UpdateStepSchema.shape.action.unwrap().parse(action);
    const dbAction = await this.prisma.actionDefinition.findUnique({
      where: { id: pageContext.actionId },
      select: {
        id: true,
        name: true,
        type: true,
        method: true,
        path: true,
        inputs: true,
        steps: true,
      },
    });
    if (!dbAction) return { label: 'update_step', error: 'action not found' };
    const label = `update_step ${dbAction.name}.${spec.stepOutput}`;
    const currentSteps = (dbAction.steps ?? []) as StepDto[];
    const stepIdx = currentSteps.findIndex(
      (step) => step.output === spec.stepOutput,
    );
    if (stepIdx === -1)
      return { label, error: `step "${spec.stepOutput}" not found` };
    const existing = currentSteps[stepIdx];
    let patchedArgs = existing.args;
    if (spec.argsJson) {
      try {
        patchedArgs = JSON.parse(spec.argsJson) as Record<string, unknown>;
      } catch {
        return { label, error: 'invalid argsJson' };
      }
    }
    let patchedOptions = existing.options;
    if (spec.optionsJson) {
      try {
        patchedOptions = JSON.parse(spec.optionsJson) as Record<
          string,
          unknown
        >;
      } catch {
        return { label, error: 'invalid optionsJson' };
      }
    }
    const updatedSteps = [...currentSteps];
    updatedSteps[stepIdx] = {
      ...existing,
      args: patchedArgs ?? {},
      options: patchedOptions,
    };
    const actionCtx = {
      type: 'action' as const,
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      migrating: ctx.migrating,
      actionId: dbAction.id,
      actionName: dbAction.name,
    };
    const result = await safeExecute(() =>
      this.actionsService.update(actionCtx, { steps: updatedSteps }),
    );
    return result.success ? { label } : { label, error: result.error };
  }

  private async execAddInput(
    ctx: ProjectResourceContext,
    action: unknown,
    pageContext: AiChatDto['pageContext'],
  ): Promise<{ label: string; error?: string }> {
    if (pageContext?.type !== 'action')
      return { label: 'add_input', error: 'no action in context' };
    const spec = AddInputSchema.shape.action.unwrap().parse(action);
    const dbAction = await this.prisma.actionDefinition.findUnique({
      where: { id: pageContext.actionId },
      select: { id: true, name: true, type: true, inputs: true, steps: true },
    });
    if (!dbAction) return { label: 'add_input', error: 'action not found' };
    const label = `add_input ${dbAction.name}.${spec.name}`;
    const currentInputs = (dbAction.inputs ?? []) as Record<string, unknown>[];
    const alreadyExists = currentInputs.some(
      (inp) => (inp as { name: string }).name === spec.name,
    );
    if (alreadyExists)
      return { label, error: `input "${spec.name}" already exists` };
    const newInput: Record<string, unknown> = {
      name: spec.name,
      type: spec.type,
      primitiveInputValidation: { required: spec.required },
    };
    if (spec.source && spec.sourceTarget) {
      newInput.primitiveSourceConfig = {
        source: spec.source,
        target: spec.sourceTarget,
      };
    }
    const actionCtx = {
      type: 'action' as const,
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      migrating: ctx.migrating,
      actionId: dbAction.id,
      actionName: dbAction.name,
    };
    const result = await safeExecute(() =>
      this.actionsService.update(actionCtx, {
        inputs: [...currentInputs, newInput] as never,
      }),
    );
    return result.success ? { label } : { label, error: result.error };
  }
}
