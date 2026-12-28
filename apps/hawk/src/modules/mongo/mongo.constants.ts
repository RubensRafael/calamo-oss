import { appEnv } from 'src/config/env';

export const MONGO_CLIENT = 'MONGO_CLIENT';
/** Staging shares the cluster with production, so it gets its own database (created on first write). */
export const MONGO_DB_NAME =
  appEnv.NODE_ENV === 'staging' ? 'calamo_staging' : 'calamo';
export const RUN_LOGS_COLLECTION = 'run_logs';

/** 30 days — how long run log documents are retained before MongoDB auto-expires them. */
export const RUN_LOG_TTL_SECONDS = 30 * 24 * 60 * 60;
