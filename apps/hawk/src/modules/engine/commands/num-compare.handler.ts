import { z } from 'zod';
import type { CommandHandler } from '../command.types';
import { zNumber } from './arg-schemas';

const numPairSchema = z.object({
  left: zNumber,
  right: zNumber,
});

function makeNumCompare(
  name: string,
  description: string,
  compare: (l: number, r: number) => boolean,
): CommandHandler {
  return {
    name,
    argsSchema: numPairSchema,
    catalog: {
      description,
      args: [
        { name: 'left', type: 'NUMBER', required: true },
        { name: 'right', type: 'NUMBER', required: true },
      ],
      returns: { type: 'BOOLEAN' },
    },
    execute: (args) => {
      const { left, right } = numPairSchema.parse(args);
      return Promise.resolve(compare(left, right));
    },
  };
}

export const numEq = makeNumCompare(
  'NUM_EQ',
  'Returns true if left equals right.',
  (l, r) => l === r,
);
export const numNeq = makeNumCompare(
  'NUM_NEQ',
  'Returns true if left does not equal right.',
  (l, r) => l !== r,
);
export const numGt = makeNumCompare(
  'NUM_GT',
  'Returns true if left is greater than right.',
  (l, r) => l > r,
);
export const numGte = makeNumCompare(
  'NUM_GTE',
  'Returns true if left is greater than or equal to right.',
  (l, r) => l >= r,
);
export const numLt = makeNumCompare(
  'NUM_LT',
  'Returns true if left is less than right.',
  (l, r) => l < r,
);
export const numLte = makeNumCompare(
  'NUM_LTE',
  'Returns true if left is less than or equal to right.',
  (l, r) => l <= r,
);
