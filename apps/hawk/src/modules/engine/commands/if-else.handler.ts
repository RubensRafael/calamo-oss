import { z } from 'zod';
import type { StepDto } from '@calamo/shared';
import type { CommandHandler } from '../command.types';

// Validate only the shape of the three sequence args (arrays of step-like
// objects). Deep StepDto validation happens at action-save time via
// CreateActionSchema; at runtime we just guard the boundaries.
const argsSchema = z.object({
  condition: z.array(z.record(z.string(), z.unknown())).min(1),
  then: z.array(z.record(z.string(), z.unknown())),
  else: z.array(z.record(z.string(), z.unknown())),
});

export const ifElse: CommandHandler = {
  name: 'IF_ELSE',
  argsSchema,
  catalog: {
    description:
      'Evaluates a condition sequence; runs the then-branch when true, ' +
      'else-branch otherwise. Returns the last step output of the executed branch.',
    args: [
      { name: 'condition', type: 'STEP_SEQUENCE', required: true },
      { name: 'then', type: 'STEP_SEQUENCE', required: true },
      { name: 'else', type: 'STEP_SEQUENCE', required: true },
    ],
    returns: { type: 'UNKNOWN' },
  },
  execute: async (args, context) => {
    const {
      condition,
      then: thenBranch,
      else: elseBranch,
    } = argsSchema.parse(args);

    const childCtx = () => ({ ...context, outputs: { ...context.outputs } });

    const condResult = await context.runSteps(
      condition as StepDto[],
      childCtx(),
    );

    const branch = condResult ? thenBranch : elseBranch;
    if (branch.length === 0) return undefined;

    return context.runSteps(branch as StepDto[], childCtx());
  },
};
