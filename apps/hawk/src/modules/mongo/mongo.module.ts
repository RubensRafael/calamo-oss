import {
  Global,
  Inject,
  Logger,
  Module,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { MongoClient } from 'mongodb';
import { appEnv } from 'src/config/env';
import {
  MONGO_CLIENT,
  MONGO_DB_NAME,
  RUN_LOG_TTL_SECONDS,
  RUN_LOGS_COLLECTION,
} from './mongo.constants';
import { MongoService } from './mongo.service';

const logger = new Logger('MongoDB');

@Global()
@Module({
  providers: [
    {
      provide: MONGO_CLIENT,
      useFactory: () => new MongoClient(appEnv.MONGODB_URL),
    },
    MongoService,
  ],
  exports: [MongoService],
})
export class MongoModule implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient) {}

  async onModuleInit(): Promise<void> {
    await this.connectWithRetry();
    await this.ensureIndexes().catch((error: unknown) => {
      logger.warn(
        `MongoDB index setup failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }

  private async connectWithRetry(): Promise<void> {
    const maxAttempts = 10;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.client.connect();
        return;
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (attempt === maxAttempts) {
          logger.warn(
            `MongoDB unavailable after ${maxAttempts} attempts: ${msg}`,
          );
          return;
        }
        logger.warn(
          `MongoDB connect attempt ${attempt} failed: ${msg} — retrying in ${attempt * 2}s`,
        );
        await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.close().catch(() => undefined);
  }

  private async ensureIndexes(): Promise<void> {
    const col = this.client.db(MONGO_DB_NAME).collection(RUN_LOGS_COLLECTION);
    await Promise.all([
      col.createIndex({ projectId: 1, startedAt: -1 }),
      col.createIndex({ runId: 1 }, { unique: true }),
      col.createIndex(
        { startedAt: 1 },
        { expireAfterSeconds: RUN_LOG_TTL_SECONDS },
      ),
    ]);
  }
}
