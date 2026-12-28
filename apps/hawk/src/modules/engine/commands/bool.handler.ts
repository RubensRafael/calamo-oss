import { z } from 'zod';
import type { CommandHandler } from '../command.types';
import { zAny, zBoolean } from './arg-schemas';

// ---------------------------------------------------------------------------
// BOOL_AND
// ---------------------------------------------------------------------------

const andArgsSchema = z.object({
  values: z.array(zBoolean).min(1),
});

export const boolAnd: CommandHandler = {
  name: 'BOOL_AND',
  argsSchema: andArgsSchema,
  catalog: {
    description: 'Returns true only if every value in the list is true.',
    args: [{ name: 'values', type: 'LIST_OF_ANY', required: true }],
    returns: { type: 'BOOLEAN' },
  },
  execute: (args) => {
    const { values } = andArgsSchema.parse(args);
    return Promise.resolve(values.every(Boolean));
  },
};

// ---------------------------------------------------------------------------
// BOOL_OR
// ---------------------------------------------------------------------------

const orArgsSchema = z.object({
  values: z.array(zBoolean).min(1),
});

export const boolOr: CommandHandler = {
  name: 'BOOL_OR',
  argsSchema: orArgsSchema,
  catalog: {
    description: 'Returns true if at least one value in the list is true.',
    args: [{ name: 'values', type: 'LIST_OF_ANY', required: true }],
    returns: { type: 'BOOLEAN' },
  },
  execute: (args) => {
    const { values } = orArgsSchema.parse(args);
    return Promise.resolve(values.some(Boolean));
  },
};

// ---------------------------------------------------------------------------
// BOOL_NOT
// ---------------------------------------------------------------------------

const notArgsSchema = z.object({
  value: zBoolean,
});

export const boolNot: CommandHandler = {
  name: 'BOOL_NOT',
  argsSchema: notArgsSchema,
  catalog: {
    description: 'Returns the logical negation of the input boolean.',
    args: [{ name: 'value', type: 'BOOLEAN', required: true }],
    returns: { type: 'BOOLEAN' },
  },
  execute: (args) => {
    const { value } = notArgsSchema.parse(args);
    return Promise.resolve(!value);
  },
};

// ---------------------------------------------------------------------------
// IS_NULL
// ---------------------------------------------------------------------------

const isNullArgsSchema = z.object({
  value: zAny,
});

export const isNull: CommandHandler = {
  name: 'IS_NULL',
  argsSchema: isNullArgsSchema,
  catalog: {
    description: 'Returns true if the value is null or undefined.',
    args: [{ name: 'value', type: 'ANY', required: false }],
    returns: { type: 'BOOLEAN' },
  },
  execute: (args) => {
    return Promise.resolve(args['value'] == null);
  },
};

// ---------------------------------------------------------------------------
// IS_NOT_NULL
// ---------------------------------------------------------------------------

export const isNotNull: CommandHandler = {
  name: 'IS_NOT_NULL',
  argsSchema: isNullArgsSchema,
  catalog: {
    description: 'Returns true if the value is not null and not undefined.',
    args: [{ name: 'value', type: 'ANY', required: false }],
    returns: { type: 'BOOLEAN' },
  },
  execute: (args) => {
    return Promise.resolve(args['value'] != null);
  },
};
