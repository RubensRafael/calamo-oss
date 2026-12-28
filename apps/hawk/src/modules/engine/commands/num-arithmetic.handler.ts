import { z } from 'zod';
import type { CommandHandler } from '../command.types';
import { zNumber } from './arg-schemas';
import { CommandError } from '../command-error';

const pairSchema = z.object({ left: zNumber, right: zNumber });
const singleSchema = z.object({ value: zNumber });

function makeBinary(
  name: string,
  description: string,
  fn: (left: number, right: number) => number,
): CommandHandler {
  return {
    name,
    argsSchema: pairSchema,
    catalog: {
      description,
      args: [
        { name: 'left', type: 'NUMBER', required: true },
        { name: 'right', type: 'NUMBER', required: true },
      ],
      returns: { type: 'NUMBER' },
    },
    execute: (args) => {
      const { left, right } = pairSchema.parse(args);
      return Promise.resolve(fn(left, right));
    },
  };
}

export const numAdd = makeBinary(
  'NUM_ADD',
  'Returns left + right.',
  (l, r) => l + r,
);
export const numSub = makeBinary(
  'NUM_SUB',
  'Returns left - right.',
  (l, r) => l - r,
);
export const numMul = makeBinary(
  'NUM_MUL',
  'Returns left * right.',
  (l, r) => l * r,
);
export const numMod = makeBinary(
  'NUM_MOD',
  'Returns left modulo right.',
  (l, r) => l % r,
);
export const numMin = makeBinary(
  'NUM_MIN',
  'Returns the smaller of left and right.',
  Math.min,
);
export const numMax = makeBinary(
  'NUM_MAX',
  'Returns the larger of left and right.',
  Math.max,
);

// NUM_DIV is separate — needs divide-by-zero guard.
const divSchema = pairSchema;
export const numDiv: CommandHandler = {
  name: 'NUM_DIV',
  argsSchema: divSchema,
  catalog: {
    description: 'Returns left / right. Throws if right is zero.',
    args: [
      { name: 'left', type: 'NUMBER', required: true },
      { name: 'right', type: 'NUMBER', required: true },
    ],
    returns: { type: 'NUMBER' },
  },
  execute: (args) => {
    const { left, right } = divSchema.parse(args);
    if (right === 0)
      throw new CommandError('BAD_REQUEST', 'Cannot divide by zero');
    return Promise.resolve(left / right);
  },
};

export const numAbs: CommandHandler = {
  name: 'NUM_ABS',
  argsSchema: singleSchema,
  catalog: {
    description: 'Returns the absolute value of a number.',
    args: [{ name: 'value', type: 'NUMBER', required: true }],
    returns: { type: 'NUMBER' },
  },
  execute: (args) => {
    const { value } = singleSchema.parse(args);
    return Promise.resolve(Math.abs(value));
  },
};

const roundSchema = z.object({
  value: zNumber,
  precision: zNumber.int().min(0).optional(),
});
export const numRound: CommandHandler = {
  name: 'NUM_ROUND',
  argsSchema: roundSchema,
  catalog: {
    description:
      'Rounds a number to the given number of decimal places (default 0).',
    args: [
      { name: 'value', type: 'NUMBER', required: true },
      { name: 'precision', type: 'NUMBER', required: false },
    ],
    returns: { type: 'NUMBER' },
  },
  execute: (args) => {
    const { value, precision = 0 } = roundSchema.parse(args);
    const factor = Math.pow(10, precision);
    return Promise.resolve(Math.round(value * factor) / factor);
  },
};

export const numFloor: CommandHandler = {
  name: 'NUM_FLOOR',
  argsSchema: singleSchema,
  catalog: {
    description: 'Returns the largest integer less than or equal to the value.',
    args: [{ name: 'value', type: 'NUMBER', required: true }],
    returns: { type: 'NUMBER' },
  },
  execute: (args) => {
    const { value } = singleSchema.parse(args);
    return Promise.resolve(Math.floor(value));
  },
};

export const numCeil: CommandHandler = {
  name: 'NUM_CEIL',
  argsSchema: singleSchema,
  catalog: {
    description:
      'Returns the smallest integer greater than or equal to the value.',
    args: [{ name: 'value', type: 'NUMBER', required: true }],
    returns: { type: 'NUMBER' },
  },
  execute: (args) => {
    const { value } = singleSchema.parse(args);
    return Promise.resolve(Math.ceil(value));
  },
};

export const numToStr: CommandHandler = {
  name: 'NUM_TO_STR',
  argsSchema: singleSchema,
  catalog: {
    description: 'Converts a number to its string representation.',
    args: [{ name: 'value', type: 'NUMBER', required: true }],
    returns: { type: 'TEXT' },
  },
  execute: (args) => {
    const { value } = singleSchema.parse(args);
    return Promise.resolve(String(value));
  },
};
