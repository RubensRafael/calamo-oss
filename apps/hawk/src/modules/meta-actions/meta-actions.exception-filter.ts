import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import { ERROR_CODE_TO_HTTP_STATUS } from '@calamo/shared';
import { CommandError } from 'src/modules/engine/command-error';

/**
 * Exception filter for meta-action endpoints. Uses the same error shape as
 * the rest of the dashboard API: `{ statusCode, details, fields }`.
 *
 * `CommandError` is translated to that shape using `ERROR_CODE_TO_HTTP_STATUS`
 * for the status. `HttpException` (401/403) passes through with its own status.
 */
@Catch()
export class MetaActionsExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('MetaActions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof CommandError) {
      const status = ERROR_CODE_TO_HTTP_STATUS[exception.code];
      response.status(status).json({
        statusCode: status,
        details: [exception.message],
        fields: exception.publicFields ?? {},
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      response.status(status).json({
        statusCode: status,
        details: [exception.message],
        fields: {},
      });
      return;
    }

    this.logger.error(
      'Uncaught exception in meta-action',
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      details: ['Internal server error'],
      fields: {},
    });
  }
}
