import { z } from 'zod';
import type { CommandHandler } from '../command.types';
import { CommandError } from '../command-error';
import type { ErrorCode } from '@calamo/shared';
import { ERROR_CODES } from '@calamo/shared';
import { zodEnumFromValues } from './arg-schemas';

const argsSchema = z.object({
  code: zodEnumFromValues(ERROR_CODES),
  message: z.string().min(1),
});

export const throwError: CommandHandler = {
  name: 'THROW_ERROR',
  argsSchema,
  catalog: {
    description:
      'Throws an error with the given code and message, stopping action execution.',
    args: [
      {
        name: 'code',
        type: 'ENUM',
        required: true,
        enumOptions: ERROR_CODES.map((c) => ({ value: c, label: c })),
      },
      { name: 'message', type: 'TEXT', required: true },
    ],
    returns: { type: 'UNKNOWN' },
  },
  execute: (args) => {
    const { code, message } = argsSchema.parse(args) as {
      code: ErrorCode;
      message: string;
    };
    throw new CommandError(code, message);
  },
};
