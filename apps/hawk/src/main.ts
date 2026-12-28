import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { Request } from 'express';
import * as swaggerUi from 'swagger-ui-express';
import { AppModule } from './app.module';
import { appEnv } from './config/env';
import { isDynamicApiPath } from './modules/router/dynamic-api-path';
import { ZodErrorFilter, AllExceptionsFilter } from './errors/error.filter';
import type { CorsOptionsCallback } from '@nestjs/common/interfaces/external/cors-options.interface';

async function bootstrap() {
  if (appEnv.NODE_ENV === 'development') {
    console.log(
      `Running in development mode on port http://localhost:${appEnv.PORT}`,
    );
  }
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableCors((req: Request, callback: CorsOptionsCallback) => {
    if (isDynamicApiPath(req.path)) {
      callback(null, { origin: '*' });
    } else {
      callback(null, {
        origin: appEnv.WEB_ORIGIN.split(',').map((s) => s.trim()),
        credentials: true,
      });
    }
  });
  app.useGlobalFilters(new ZodErrorFilter());
  app.useGlobalFilters(new AllExceptionsFilter());
  // Serve swagger-ui static assets at a fixed path so per-project /docs pages can load them.
  app.use('/swagger-ui-assets', swaggerUi.serve);
  await app.listen(appEnv.PORT);
}
// eslint-disable-next-line @typescript-eslint/no-floating-promises
bootstrap();
