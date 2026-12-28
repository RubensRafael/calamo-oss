import { z } from 'zod';
import type { CommandHandler } from '../command.types';
import { zText } from './arg-schemas';

const strPairSchema = z.object({
  left: zText,
  right: zText,
});

function makeStrCompare(
  name: string,
  description: string,
  compare: (l: string, r: string) => boolean,
): CommandHandler {
  return {
    name,
    argsSchema: strPairSchema,
    catalog: {
      description,
      args: [
        { name: 'left', type: 'TEXT', required: true },
        { name: 'right', type: 'TEXT', required: true },
      ],
      returns: { type: 'BOOLEAN' },
    },
    execute: (args) => {
      const { left, right } = strPairSchema.parse(args);
      return Promise.resolve(compare(left, right));
    },
  };
}

export const strEq = makeStrCompare(
  'STR_EQ',
  'Returns true if left equals right (case-sensitive).',
  (l, r) => l === r,
);
export const strNeq = makeStrCompare(
  'STR_NEQ',
  'Returns true if left does not equal right (case-sensitive).',
  (l, r) => l !== r,
);
export const strContains = makeStrCompare(
  'STR_CONTAINS',
  'Returns true if left contains right as a substring (case-sensitive).',
  (l, r) => l.includes(r),
);
export const strStartsWith = makeStrCompare(
  'STR_STARTS_WITH',
  'Returns true if left starts with right (case-sensitive).',
  (l, r) => l.startsWith(r),
);
export const strEndsWith = makeStrCompare(
  'STR_ENDS_WITH',
  'Returns true if left ends with right (case-sensitive).',
  (l, r) => l.endsWith(r),
);
