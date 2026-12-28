import 'dotenv/config';

import type { TestingModule, TestingModuleBuilder } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { AppModule } from '../src/app.module';
import { appEnv } from '../src/config/env';
import { PrismaService } from '../src/modules/shared/prisma.service';
import { KnexService } from '../src/modules/shared/knex.service';
import { SESSION_COOKIE } from '../src/modules/auth/session-cookie';
import {
  AllExceptionsFilter,
  ZodErrorFilter,
} from '../src/errors/error.filter';
import { PlanTier, Role, SubscriptionStatus } from '@calamo/db';
import {
  TO_NEON_QUEUE,
  TO_SHARED_QUEUE,
} from '../src/modules/plan-migration/plan-migration.types';

/** Extracts the session JWT from the Set-Cookie header of a login or signup response. */
export function sessionTokenFrom(headers: Record<string, unknown>): string {
  const setCookie = (headers['set-cookie'] as string[] | undefined) ?? [];
  const entry = setCookie.find((cookie) =>
    cookie.startsWith(`${SESSION_COOKIE}=`),
  );
  if (!entry) throw new Error('response did not set the session cookie');
  return entry.split(';')[0].slice(SESSION_COOKIE.length + 1);
}

/** Request headers that authenticate as the dashboard user holding `token`, the way the browser does. */
export function authAs(token: string): Record<string, string> {
  return { Cookie: `${SESSION_COOKIE}=${token}` };
}

export class TestDatabaseManager {
  private userCounter = 0;

  constructor(
    private prisma: PrismaService,
    private knex: KnexService,
    private app: INestApplication<App>,
    private toNeonQueue: Queue,
    private toSharedQueue: Queue,
  ) {}

  /** Waits until all enqueued migration jobs have been processed (completed or failed). */
  async waitForMigrationJobs(timeoutMs = 10_000): Promise<void> {
    const isIdle = async () => {
      const [neon, shared] = await Promise.all([
        this.toNeonQueue.getJobCountByTypes('active', 'waiting', 'delayed'),
        this.toSharedQueue.getJobCountByTypes('active', 'waiting', 'delayed'),
      ]);
      return neon === 0 && shared === 0;
    };
    const deadline = Date.now() + timeoutMs;
    while (!(await isIdle())) {
      if (Date.now() > deadline) {
        throw new Error(
          `Migration jobs did not complete within ${timeoutMs}ms`,
        );
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    }
  }

  private async drainMigrationQueues(): Promise<void> {
    await Promise.all([this.toNeonQueue.drain(), this.toSharedQueue.drain()]);
    // Wait for any already-active jobs to finish before wiping the DB.
    const isIdle = async () => {
      const [neon, shared] = await Promise.all([
        this.toNeonQueue.getActiveCount(),
        this.toSharedQueue.getActiveCount(),
      ]);
      return neon === 0 && shared === 0;
    };
    while (!(await isIdle())) {
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    }
  }

  async cleanDatabase() {
    await this.drainMigrationQueues();
    const schemas = await this.prisma.$queryRaw<{ schema_name: string }[]>`
      SELECT schema_name FROM information_schema.schemata
      WHERE schema_name LIKE 'project\_%' ESCAPE '\'
    `;
    for (const { schema_name } of schemas) {
      await this.prisma.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS "${schema_name}" CASCADE`,
      );
    }

    await this.prisma.project.deleteMany();
    await this.prisma.teamMember.deleteMany();
    await this.prisma.team.deleteMany();
    await this.prisma.user.deleteMany();
  }

  async createUser(data?: {
    firstName?: string;
    lastName?: string;
    email?: string;
    password?: string;
  }) {
    this.userCounter++;
    const firstName = data?.firstName ?? `User${this.userCounter}`;
    const lastName = data?.lastName ?? 'Test';
    const email = data?.email ?? `test${this.userCounter}@example.com`;
    const password = data?.password ?? 'Password1';

    const user = await this.prisma.user.create({
      data: {
        firstName,
        lastName,
        email,
        password: await bcrypt.hash(password, 10),
      },
    });

    const loginRes = await request(this.app.getHttpServer())
      .post('/auth/login')
      .send({ email, password });
    const token = sessionTokenFrom(loginRes.headers);

    return { user, token, password };
  }

  async createTeam(
    ownerId: string,
    data?: { name?: string; slug?: string; plan?: PlanTier },
  ) {
    const slug = data?.slug ?? `team-${Math.random().toString(36).slice(2, 8)}`;
    const name = data?.name ?? `Team ${slug}`;
    const plan = data?.plan ?? PlanTier.BASE;
    return this.prisma.team.create({
      data: {
        name,
        slug,
        plan,
        trialStartedAt: new Date(),
        subscriptionStatus: SubscriptionStatus.TRIALING,
        members: { create: { userId: ownerId, role: Role.OWNER } },
      },
    });
  }

  async addMember(userId: string, teamId: string, role: Role = Role.MEMBER) {
    return this.prisma.teamMember.create({
      data: { userId, teamId, role },
    });
  }

  async createProject(teamId: string, slug?: string) {
    const project = await this.prisma.project.create({
      data: {
        teamId,
        slug: slug ?? `proj-${Math.random().toString(36).slice(2, 8)}`,
      },
    });
    await this.knex.bootstrapProjectSchemas(project);
    return project;
  }

  async schemaExists(schemaName: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.schemata WHERE schema_name = ${schemaName}
      ) AS exists
    `;
    return rows[0]?.exists ?? false;
  }

  async tableExists(schemaName: string, tableName: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = ${schemaName} AND table_name = ${tableName}
      ) AS exists
    `;
    return rows[0]?.exists ?? false;
  }

  async columnType(
    schemaName: string,
    tableName: string,
    columnName: string,
  ): Promise<string | null> {
    const rows = await this.prisma.$queryRaw<{ data_type: string }[]>`
      SELECT data_type FROM information_schema.columns
      WHERE table_schema = ${schemaName}
        AND table_name = ${tableName}
        AND column_name = ${columnName}
    `;
    return rows[0]?.data_type ?? null;
  }

  async columnIsNullable(
    schemaName: string,
    tableName: string,
    columnName: string,
  ): Promise<boolean | null> {
    const rows = await this.prisma.$queryRaw<{ is_nullable: string }[]>`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_schema = ${schemaName}
        AND table_name = ${tableName}
        AND column_name = ${columnName}
    `;
    const flag = rows[0]?.is_nullable;
    if (!flag) return null;
    return flag === 'YES';
  }

  async constraintExists(
    schemaName: string,
    tableName: string,
    constraintName: string,
  ): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_schema = ${schemaName}
          AND table_name = ${tableName}
          AND constraint_name = ${constraintName}
      ) AS exists
    `;
    return rows[0]?.exists ?? false;
  }

  async numericPrecision(
    schemaName: string,
    tableName: string,
    columnName: string,
  ): Promise<{ precision: number; scale: number } | null> {
    const rows = await this.prisma.$queryRaw<
      { numeric_precision: number; numeric_scale: number }[]
    >`
      SELECT numeric_precision, numeric_scale FROM information_schema.columns
      WHERE table_schema = ${schemaName}
        AND table_name = ${tableName}
        AND column_name = ${columnName}
    `;
    const row = rows[0];
    if (!row) return null;
    return { precision: row.numeric_precision, scale: row.numeric_scale };
  }

  async createObject(
    projectId: string,
    data?: { name?: string; pluralName?: string },
  ) {
    const stamp = Math.random().toString(36).slice(2, 8);
    const name = data?.name ?? `obj_${stamp}`;
    const pluralName = data?.pluralName ?? `${name}s`;
    const object = await this.prisma.objectDefinition.create({
      data: {
        projectId,
        name,
        pluralName,
        singularLabel: name,
        pluralLabel: pluralName,
      },
    });
    await this.knex.withProject(
      { id: projectId, neonDatabaseUrl: null },
      async (db) => {
        for (const schemaName of db.schemaNames) {
          await db.knex.schema
            .withSchema(schemaName)
            .createTable(object.pluralName, (t) => {
              t.uuid('id').primary();
              t.timestamps(true, true);
            });
        }
      },
    );
    return object;
  }
}

export interface TestContext {
  app: INestApplication<App>;
  prisma: PrismaService;
  knex: KnexService;
  dbManager: TestDatabaseManager;
  databaseUrl: string;
}

export async function createTestApp(
  configure?: (builder: TestingModuleBuilder) => TestingModuleBuilder,
): Promise<TestContext> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  const moduleFixture: TestingModule = await (
    configure ? configure(builder) : builder
  ).compile();

  const app: INestApplication<App> = moduleFixture.createNestApplication();
  app.useGlobalFilters(new ZodErrorFilter());
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();

  const prisma = moduleFixture.get<PrismaService>(PrismaService);
  const knex = moduleFixture.get<KnexService>(KnexService);
  const toNeonQueue = moduleFixture.get<Queue>(getQueueToken(TO_NEON_QUEUE));
  const toSharedQueue = moduleFixture.get<Queue>(
    getQueueToken(TO_SHARED_QUEUE),
  );
  const dbManager = new TestDatabaseManager(
    prisma,
    knex,
    app,
    toNeonQueue,
    toSharedQueue,
  );

  return { app, prisma, knex, dbManager, databaseUrl: appEnv.DATABASE_URL };
}
