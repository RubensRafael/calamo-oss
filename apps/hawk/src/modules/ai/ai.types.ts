import { z } from 'zod';
import { AI_INTENTS } from '@calamo/shared';

// ============================================================================
// Request
// ============================================================================

export const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1),
});

export const AiIntent = {
  ASK: 'ask',
  CREATE_OBJECT: 'create_object',
  ADD_FIELD: 'add_field',
  EDIT_FIELD: 'edit_field',
  DELETE_FIELD: 'delete_field',
  ADD_STEP: 'add_step',
  UPDATE_STEP: 'update_step',
  ADD_INPUT: 'add_input',
} as const;

export type AiIntentValue = (typeof AiIntent)[keyof typeof AiIntent];

export const AiChatSchema = z.object({
  messages: z.array(ChatMessageSchema).min(1),
  intent: z.enum(AI_INTENTS),
  pageContext: z
    .union([
      z.object({ type: z.literal('object'), objectId: z.string() }),
      z.object({ type: z.literal('action'), actionId: z.string() }),
    ])
    .optional(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export type AiChatDto = z.infer<typeof AiChatSchema>;
export type PageContext = AiChatDto['pageContext'];

// ============================================================================
// Planner schemas — one per intent, minimal
// Backend resolves objectId/actionName from pageContext; model only outputs
// the mutation payload.
// ============================================================================

const base = z.object({
  clarification: z.string().nullable(),
  response: z.string(),
});

export const CreateObjectSchema = base.extend({
  action: z
    .object({
      name: z.string(),
      pluralName: z.string(),
      singularLabel: z.string(),
      pluralLabel: z.string(),
    })
    .nullable(),
});

export const AddFieldSchema = base.extend({
  action: z
    .object({
      name: z.string(),
      label: z.string(),
      type: z.enum(['TEXT', 'NUMBER', 'UUID', 'ENUM', 'DATETIME']),
      isRequired: z.boolean(),
      isNullable: z.boolean(),
      isUnique: z.boolean(),
      relatesTo: z.string().nullable(),
      enumValues: z.array(z.string()).nullable(),
      stringDefaultValue: z.string().nullable(),
      numberDefaultValue: z.number().nullable(),
    })
    .nullable(),
});

export const EditFieldSchema = base.extend({
  action: z
    .object({
      fieldName: z.string(),
      label: z.string().nullable(),
      isRequired: z.boolean().nullable(),
      isNullable: z.boolean().nullable(),
      isVisible: z.boolean().nullable(),
      isUpdatable: z.boolean().nullable(),
      isUnique: z.boolean().nullable(),
      stringDefaultValue: z.string().nullable(),
      numberDefaultValue: z.number().nullable(),
    })
    .nullable(),
});

export const DeleteFieldSchema = base.extend({
  action: z.object({ fieldName: z.string() }).nullable(),
});

// args/options as JSON strings — additionalProperties not allowed in strict mode
export const AddStepSchema = base.extend({
  action: z
    .object({
      ref: z.string(),
      output: z.string(),
      argsJson: z.string(),
      optionsJson: z.string().nullable(),
    })
    .nullable(),
});

export const UpdateStepSchema = base.extend({
  action: z
    .object({
      stepOutput: z.string(),
      argsJson: z.string().nullable(),
      optionsJson: z.string().nullable(),
    })
    .nullable(),
});

// source/sourceTarget are null for function actions (caller provides values).
// For route actions: source="url" for :param segments, "query" for GET query
// strings, "body" for POST/PATCH body keys.
export const AddInputSchema = base.extend({
  action: z
    .object({
      name: z.string(),
      type: z.string(),
      required: z.boolean(),
      source: z.enum(['url', 'query', 'header', 'body']).nullable(),
      sourceTarget: z.string().nullable(),
    })
    .nullable(),
});

export const AskSchema = z.object({ response: z.string() });

export type CreateObjectOutput = z.infer<typeof CreateObjectSchema>;
export type AddFieldOutput = z.infer<typeof AddFieldSchema>;
export type EditFieldOutput = z.infer<typeof EditFieldSchema>;
export type DeleteFieldOutput = z.infer<typeof DeleteFieldSchema>;
export type AddStepOutput = z.infer<typeof AddStepSchema>;
export type UpdateStepOutput = z.infer<typeof UpdateStepSchema>;
export type AddInputOutput = z.infer<typeof AddInputSchema>;
