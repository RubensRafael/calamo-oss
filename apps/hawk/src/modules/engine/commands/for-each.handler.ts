import { z } from 'zod';
import type { StepDto } from '@calamo/shared';
import { ENGINE_LIMITS } from 'src/constants/engine-limits';
import { CommandError } from '../command-error';
import type { CommandHandler } from '../command.types';

const argsSchema = z.object({
  iterable: z.array(z.unknown()),
  iteratorVar: z.string().min(1),
  body: z.array(z.record(z.string(), z.unknown())),
});

export const forEach: CommandHandler = {
  name: 'FOR_EACH',
  argsSchema,
  catalog: {
    description:
      'Iterates over a list, running a body sequence for each item. ' +
      'The current item is available inside the body as ref.outputs.<iteratorVar>. ' +
      "Returns an array of each body's last step output.",
    args: [
      { name: 'iterable', type: 'ANY', required: true },
      { name: 'iteratorVar', type: 'TEXT', required: true },
      { name: 'body', type: 'STEP_SEQUENCE', required: true },
    ],
    returns: { type: 'UNKNOWN' },
  },
  execute: async (args, context) => {
    const { iterable, iteratorVar, body } = argsSchema.parse(args);

    if (iterable.length > ENGINE_LIMITS.forEachMaxItems) {
      throw new CommandError(
        'RUN_LIMIT_EXCEEDED',
        `FOR_EACH iterable of ${iterable.length} exceeds the limit of ${ENGINE_LIMITS.forEachMaxItems} items`,
        {
          details: {
            limit: ENGINE_LIMITS.forEachMaxItems,
            actual: iterable.length,
            kind: 'for_each',
          },
        },
      );
    }

    if (iterable.length === 0 || body.length === 0) return [];

    const results: unknown[] = [];
    for (const item of iterable) {
      const childCtx = {
        ...context,
        outputs: { ...context.outputs, [iteratorVar]: item },
      };
      const result = await context.runSteps(body as StepDto[], childCtx);
      results.push(result);
    }
    return results;
  },
};
