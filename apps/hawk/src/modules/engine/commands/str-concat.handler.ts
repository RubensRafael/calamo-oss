import { z } from 'zod';
import type { CommandHandler } from '../command.types';
import { zText } from './arg-schemas';

const argsSchema = z.object({
  text1: zText,
  text2: zText,
  separator: zText.optional(),
});

export const strConcat: CommandHandler = {
  name: 'STR_CONCAT',
  argsSchema,
  catalog: {
    description: 'Concatenates two strings with an optional separator.',
    args: [
      { name: 'text1', type: 'TEXT', required: true },
      { name: 'text2', type: 'TEXT', required: true },
      { name: 'separator', type: 'TEXT', required: false },
    ],
    returns: { type: 'TEXT' },
  },
  execute: (args) => {
    const { text1, text2, separator = '' } = argsSchema.parse(args);
    return Promise.resolve(`${text1}${separator}${text2}`);
  },
};
