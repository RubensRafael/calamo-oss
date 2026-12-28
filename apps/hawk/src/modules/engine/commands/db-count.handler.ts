import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { CommandHandler } from '../command.types';
import { buildWhereSchema } from '../where-schema';
import { applyWhereToKnex } from '../where-knex';
import { resolveObjectTable } from './db-helpers';

const baseArgsSchema = z.object({
  object: z.string().min(1),
});

export function makeDbCountHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_COUNT',
    argsSchema: baseArgsSchema,
    catalog: {
      description:
        'Counts rows in an object that match the where filter. Returns NUMBER. Pair with DB_LIST when you need both pages and totals.',
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        { name: 'where', type: 'WHERE', required: false },
      ],
      returns: { type: 'NUMBER' },
    },
    execute: async (args, context) => {
      const base = baseArgsSchema.parse(args);
      const { schemaName, pluralName, projectId, knex } =
        await resolveObjectTable(
          {
            object: base.object,
            prisma: deps.prisma,
            tenantContext: deps.tenantContext,
          },
          context,
        );
      const whereSchema = await buildWhereSchema({
        prisma: deps.prisma,
        projectId,
        pluralName,
      });
      const where = whereSchema.parse(args?.where ?? {}) as
        | Record<string, Record<string, unknown>>
        | undefined;
      const qb = knex(`${schemaName}.${pluralName}`);
      applyWhereToKnex(qb, where);
      // Postgres returns count as a string ("bigint" → string in pg driver);
      // coerce explicitly so the engine surfaces a NUMBER.
      const result = (await qb.count<{ count: string | number }[]>(
        '* as count',
      )) as { count: string | number }[];
      const raw = result[0]?.count ?? 0;
      return Number(raw);
    },
  };
}
