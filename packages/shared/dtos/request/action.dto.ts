import { z } from "zod";
import {
  HTTP_PATH_PATTERN,
  OBJECT_SHAPED_INPUT_PATTERN,
  SNAKE_CASE_PATTERN,
} from "../../helpers/patterns";

const PRIMITIVE_INPUT_TYPES = ["TEXT", "NUMBER", "UUID", "BOOLEAN"] as const;

export const HttpMethodSchema = z.enum(["GET", "POST", "PATCH", "DELETE"]);
export type HttpMethodDto = z.infer<typeof HttpMethodSchema>;

// Discriminator on ActionDefinition: a `function` is invoked only by other
// actions / internal callers (no method+path); a `route` is dispatched by
// the dynamic REST router. Type guards on the response DTO let the runner
// + router narrow without `!` non-null asserts on method/path.
export const ActionTypeSchema = z.enum(["function", "route"]);
export type ActionType = z.infer<typeof ActionTypeSchema>;

// Which part of the HTTP request a primitive input is pulled from.
export const InputSourceSchema = z.enum(["url", "query", "header", "body"]);
export type InputSource = z.infer<typeof InputSourceSchema>;

// Per-primitive-input source binding. `target` is the actual key in the
// chosen source (path segment name, query key, header name, or body key)
// — required and explicit so the input name and the wire name can diverge
// (input `user_id` ↔ header `X-USER-ID`).
export const PrimitiveSourceConfigSchema = z.object({
  source: InputSourceSchema,
  target: z.string().min(1),
});
export type PrimitiveSourceConfig = z.infer<typeof PrimitiveSourceConfigSchema>;

export type PrimitiveInputType = (typeof PRIMITIVE_INPUT_TYPES)[number];
export type ObjectInputType = `object:${string}`;
export type PartialInputType = `partial:${string}`;
export type ObjectShapedInputType = ObjectInputType | PartialInputType;
export type ActionInputType = PrimitiveInputType | ObjectShapedInputType;

// Accepts a primitive enum value, `object:<snake_case>` (strict: required
// fields of the target object must be present), or `partial:<snake_case>`
// (every key optional — patch semantics for update flows). Existence of the
// referenced ObjectDefinition is checked in ActionsService.
export const ActionInputTypeSchema = z
  .string()
  .refine(
    (v) =>
      (PRIMITIVE_INPUT_TYPES as readonly string[]).includes(v) ||
      OBJECT_SHAPED_INPUT_PATTERN.test(v),
    {
      message:
        "Must be TEXT | NUMBER | UUID | BOOLEAN | object:<snake_case> | partial:<snake_case>",
    },
  ) as unknown as z.ZodType<ActionInputType>;

// Config bag for validation rules that only make sense on primitive inputs
// (required / min / max / regex / …). Object-shaped inputs derive their
// shape from FieldDefinitions and ignore this field. Omitted → default to
// { required: true } for primitives.
export const PrimitiveInputValidationSchema = z.object({
  required: z.boolean(),
});
export type PrimitiveInputValidation = z.infer<
  typeof PrimitiveInputValidationSchema
>;

export const ActionInputSchema = z.object({
  name: z
    .string()
    .regex(SNAKE_CASE_PATTERN, "Must be snake_case (e.g. user_id)"),
  type: ActionInputTypeSchema,
  primitiveInputValidation: PrimitiveInputValidationSchema.optional(),
  primitiveSourceConfig: PrimitiveSourceConfigSchema.optional(),
});
export type ActionInputDto = z.infer<typeof ActionInputSchema>;

// A step invokes either a registered command or another action in the same
// project. `ref` holds the target name; `kind` disambiguates the lookup.
export const StepKindSchema = z.enum(["command", "action"]);
export type StepKind = z.infer<typeof StepKindSchema>;

export const StepSchema = z.object({
  kind: StepKindSchema,
  ref: z.string().min(1),
  args: z.record(z.string(), z.unknown()).default({}),
  /**
   * Per-step static configuration validated by each command's `optionsSchema`.
   * Refs are not allowed — options are author-time switches (e.g.
   * `throwIfMissing` on `DB_GET_ONE_BY_ID`), not runtime values.
   */
  options: z.record(z.string(), z.unknown()).optional(),
  output: z
    .string()
    .regex(SNAKE_CASE_PATTERN, "Must be snake_case (e.g. found_user)"),
});
export type StepDto = z.infer<typeof StepSchema>;

const uniqueOutputs = (steps: StepDto[]): boolean =>
  new Set(steps.map((s) => s.output)).size === steps.length;

const uniqueInputs = (inputs: ActionInputDto[]): boolean =>
  new Set(inputs.map((i) => i.name)).size === inputs.length;

export const CreateActionSchema = z
  .object({
    name: z
      .string()
      .regex(
        SNAKE_CASE_PATTERN,
        "Must be snake_case (e.g. create_order): start with a lowercase letter, then only lowercase letters, digits and underscores",
      ),
    description: z.string().optional(),
    type: ActionTypeSchema.optional(),
    method: HttpMethodSchema.optional(),
    path: z
      .string()
      .regex(HTTP_PATH_PATTERN, "Must be /segment[/segment|/:param]*")
      .optional(),
    inputs: z.array(ActionInputSchema).default([]),
    steps: z.array(StepSchema),
  })
  .refine((data) => uniqueInputs(data.inputs), {
    message: "Input names must be unique",
    path: ["inputs"],
  })
  .refine((data) => uniqueOutputs(data.steps), {
    message: "Step outputs must be unique",
    path: ["steps"],
  });
export type CreateActionInput = z.input<typeof CreateActionSchema>;
export type CreateActionDto = z.infer<typeof CreateActionSchema>;

export const UpdateActionSchema = z
  .object({
    name: z
      .string()
      .regex(
        SNAKE_CASE_PATTERN,
        "Must be snake_case (e.g. create_order): start with a lowercase letter, then only lowercase letters, digits and underscores",
      )
      .optional(),
    type: ActionTypeSchema.optional(),
    method: HttpMethodSchema.optional(),
    path: z
      .string()
      .regex(HTTP_PATH_PATTERN, "Must be /segment[/segment|/:param]*")
      .optional(),
    description: z.string().optional(),
    inputs: z.array(ActionInputSchema).optional(),
    steps: z.array(StepSchema).optional(),
  })
  .refine((data) => data.inputs === undefined || uniqueInputs(data.inputs), {
    message: "Input names must be unique",
    path: ["inputs"],
  })
  .refine((data) => data.steps === undefined || uniqueOutputs(data.steps), {
    message: "Step outputs must be unique",
    path: ["steps"],
  });
export type UpdateActionDto = z.infer<typeof UpdateActionSchema>;
