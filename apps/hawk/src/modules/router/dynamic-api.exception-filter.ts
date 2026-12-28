import {
  Catch,
  type ExceptionFilter,
  type ArgumentsHost,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { ERROR_CODE_TO_HTTP_STATUS, type ErrorEnvelope } from '@calamo/shared';
import { CommandError } from '../engine/command-error';
import { RouterError } from './router-error';

/**
 * Single error boundary for the dynamic API. Only `CommandError` and
 * `RouterError` may surface as their declared codes; anything else escapes
 * the engine as a bug, gets logged, and is rendered as a generic 500.
 */
@Catch()
export class DynamicApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('DynamicApi');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    const envelope = this.toEnvelope(exception);
    const status = ERROR_CODE_TO_HTTP_STATUS[envelope.error.code];
    this.logger.debug(
      `${status} ${envelope.error.code} — ${envelope.error.message} - ${JSON.stringify(envelope.error.fields)}`,
    );
    response.status(status).json(envelope);
  }

  private toEnvelope(exception: unknown): ErrorEnvelope {
    if (exception instanceof CommandError) {
      return {
        error: {
          code: exception.code,
          message: exception.message,
          ...(exception.publicDetails && { details: exception.publicDetails }),
          ...(exception.publicFields && { fields: exception.publicFields }),
        },
      };
    }
    if (exception instanceof RouterError) {
      return {
        error: { code: exception.code, message: exception.message },
      };
    }
    this.logger.error(
      'Uncaught exception escaped the dynamic API boundary',
      exception instanceof Error ? exception.stack : String(exception),
    );
    return {
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    };
  }
}
