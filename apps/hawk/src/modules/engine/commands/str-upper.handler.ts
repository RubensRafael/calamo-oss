import { z } from 'zod';
import type { CommandHandler } from '../command.types';
import { zText } from './arg-schemas';

const argsSchema = z.object({
  value: zText,
});

export const strUpper: CommandHandler = {
  name: 'STR_UPPER',
  argsSchema,
  catalog: {
    description: 'Uppercases a string.',
    args: [{ name: 'value', type: 'TEXT', required: true }],
    returns: { type: 'TEXT' },
  },
  execute: (args) => {
    const { value } = argsSchema.parse(args);
    return Promise.resolve(value.toUpperCase());
  },
};
