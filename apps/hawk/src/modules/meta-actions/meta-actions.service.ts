import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import type {
  CommandExecutionContext,
  CommandHandler,
} from 'src/modules/engine/command.types';
import { translateEngineError } from 'src/modules/engine/translate-error';
import { makeDbCountHandler } from 'src/modules/engine/commands/db-count.handler';
import { makeDbDeleteHandler } from 'src/modules/engine/commands/db-delete.handler';
import { makeDbInsertHandler } from 'src/modules/engine/commands/db-insert.handler';
import { makeDbListHandler } from 'src/modules/engine/commands/db-list.handler';
import { makeDbUpdateHandler } from 'src/modules/engine/commands/db-update.handler';
import type { ObjectResourceContext } from 'src/modules/auth/resource-resolvers';
import { KnexService } from 'src/modules/shared/knex.service';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { TenantContextService } from 'src/modules/shared/tenant-context.service';

@Injectable()
export class MetaActionsService {
  private readonly listHandler: CommandHandler;
  private readonly countHandler: CommandHandler;
  private readonly insertHandler: CommandHandler;
  private readonly updateHandler: CommandHandler;
  private readonly deleteHandler: CommandHandler;

  constructor(
    private readonly knex: KnexService,
    prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {
    const deps = { knex, prisma, tenantContext };
    this.listHandler = makeDbListHandler(deps);
    this.countHandler = makeDbCountHandler(deps);
    this.insertHandler = makeDbInsertHandler(deps);
    this.updateHandler = makeDbUpdateHandler(deps);
    this.deleteHandler = makeDbDeleteHandler(deps);
  }

  async queryRecords(
    ctx: ObjectResourceContext,
    opts: { limit: number; offset: number; where?: Record<string, unknown> },
  ): Promise<{ rows: Record<string, unknown>[]; total: number }> {
    const [rows, total] = await Promise.all([
      this.run(
        ctx,
        (db) =>
          this.listHandler.execute(
            {
              object: ctx.pluralName,
              limit: opts.limit,
              offset: opts.offset,
              where: opts.where,
            },
            MetaActionsService.buildContext(db.knex),
            {},
          ) as Promise<Record<string, unknown>[]>,
      ),
      this.run(
        ctx,
        (db) =>
          this.countHandler.execute(
            { object: ctx.pluralName, where: opts.where },
            MetaActionsService.buildContext(db.knex),
            {},
          ) as Promise<number>,
      ),
    ]);
    return { rows, total };
  }

  insertRecord(
    ctx: ObjectResourceContext,
    data: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null> {
    return this.run(
      ctx,
      (db) =>
        this.insertHandler.execute(
          { object: ctx.pluralName, data },
          MetaActionsService.buildContext(db.knex),
          {},
        ) as Promise<Record<string, unknown> | null>,
    );
  }

  updateRecord(
    ctx: ObjectResourceContext,
    id: string,
    data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    return this.run(
      ctx,
      (db) =>
        this.updateHandler.execute(
          { object: ctx.pluralName, id, data },
          MetaActionsService.buildContext(db.knex),
          {},
        ) as Promise<Record<string, unknown>>,
    );
  }

  deleteRecord(
    ctx: ObjectResourceContext,
    id: string,
  ): Promise<Record<string, unknown>> {
    return this.run(
      ctx,
      (db) =>
        this.deleteHandler.execute(
          { object: ctx.pluralName, id },
          MetaActionsService.buildContext(db.knex),
          {},
        ) as Promise<Record<string, unknown>>,
    );
  }

  private run<T>(
    ctx: ObjectResourceContext,
    fn: (db: { knex: Knex }) => Promise<T>,
  ): Promise<T> {
    return this.knex.withProject(
      {
        id: ctx.projectId,
        neonDatabaseUrl: ctx.neonDatabaseUrl,
        teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      },
      async (db) =>
        this.tenantContext.run(
          {
            teamId: ctx.teamId,
            projectId: ctx.projectId,
            schemaName: db.prodSchemaName,
          },
          async () => {
            try {
              return await fn(db);
            } catch (error) {
              translateEngineError(error, { stage: 'execute' });
            }
          },
        ),
    );
  }

  private static buildContext(knex: Knex): CommandExecutionContext {
    return {
      knex,
      inputs: {},
      outputs: {},
      token: null,
      runSteps: () => Promise.resolve(null),
    };
  }
}
