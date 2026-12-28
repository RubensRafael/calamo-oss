import { z } from 'zod';
import type { CommandHandler } from '../command.types';
import { zNumber, zText } from './arg-schemas';

const singleSchema = z.object({ value: zText });

export const strLower: CommandHandler = {
  name: 'STR_LOWER',
  argsSchema: singleSchema,
  catalog: {
    description: 'Lowercases a string.',
    args: [{ name: 'value', type: 'TEXT', required: true }],
    returns: { type: 'TEXT' },
  },
  execute: (args) => {
    const { value } = singleSchema.parse(args);
    return Promise.resolve(value.toLowerCase());
  },
};

export const strTrim: CommandHandler = {
  name: 'STR_TRIM',
  argsSchema: singleSchema,
  catalog: {
    description: 'Removes leading and trailing whitespace from a string.',
    args: [{ name: 'value', type: 'TEXT', required: true }],
    returns: { type: 'TEXT' },
  },
  execute: (args) => {
    const { value } = singleSchema.parse(args);
    return Promise.resolve(value.trim());
  },
};

export const strLength: CommandHandler = {
  name: 'STR_LENGTH',
  argsSchema: singleSchema,
  catalog: {
    description: 'Returns the number of characters in a string.',
    args: [{ name: 'value', type: 'TEXT', required: true }],
    returns: { type: 'NUMBER' },
  },
  execute: (args) => {
    const { value } = singleSchema.parse(args);
    return Promise.resolve(value.length);
  },
};

const sliceSchema = z.object({
  value: zText,
  start: zNumber.int(),
  end: zNumber.int().optional(),
});

export const strSlice: CommandHandler = {
  name: 'STR_SLICE',
  argsSchema: sliceSchema,
  catalog: {
    description:
      'Extracts a section of a string from start to end index (exclusive). Negative indices count from the end.',
    args: [
      { name: 'value', type: 'TEXT', required: true },
      { name: 'start', type: 'NUMBER', required: true },
      { name: 'end', type: 'NUMBER', required: false },
    ],
    returns: { type: 'TEXT' },
  },
  execute: (args) => {
    const { value, start, end } = sliceSchema.parse(args);
    return Promise.resolve(value.slice(start, end));
  },
};
