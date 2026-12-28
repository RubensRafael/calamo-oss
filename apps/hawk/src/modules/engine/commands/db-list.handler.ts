import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { CommandHandler } from '../command.types';
import { buildWhereSchema } from '../where-schema';
import { applyWhereToKnex } from '../where-knex';
import { orderBySchema } from '../order-by-schema';
import { applyIncludes, includeSchema } from '../include-fetcher';
import {
  PAGINATION_LIMIT_DEFAULT,
  PAGINATION_LIMIT_MAX,
  offsetSchema,
  requiredLimitSchema,
} from '../pagination-schema';
import { projectRowToVisible, resolveObjectTable } from './db-helpers';

const baseArgsSchema = z.object({
  object: z.string().min(1),
  orderBy: orderBySchema,
  include: includeSchema,
  limit: requiredLimitSchema,
  offset: offsetSchema,
});

export function makeDbListHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_LIST',
    argsSchema: baseArgsSchema, // partial validation; full where shape derived per object below
    catalog: {
      description: `Lists rows from an object with operator-aware filters, multi-key sort, and offset pagination. Hard cap of ${PAGINATION_LIMIT_MAX} rows; default ${PAGINATION_LIMIT_DEFAULT}.`,
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        { name: 'where', type: 'WHERE', required: false },
        { name: 'orderBy', type: 'ORDER_BY', required: false },
        { name: 'include', type: 'INCLUDE', required: false },
        { name: 'limit', type: 'NUMBER', required: false },
        { name: 'offset', type: 'NUMBER', required: false },
      ],
      returns: { type: 'LIST_OF', parameterizedBy: 'object' },
    },
    execute: async (args, context) => {
      const base = baseArgsSchema.parse(args);
      const table = await resolveObjectTable(
        {
          object: base.object,
          prisma: deps.prisma,
          tenantContext: deps.tenantContext,
        },
        context,
      );
      const { schemaName, pluralName, objectId, projectId } = table;
      // Build the operator-aware where schema for this specific plural and
      // parse only the where slice. Lets every object expose its own
      // operator menu without inflating the base schema.
      const whereSchema = await buildWhereSchema({
        prisma: deps.prisma,
        projectId,
        pluralName,
      });
      const where = whereSchema.parse(args?.where ?? {}) as
        | Record<string, Record<string, unknown>>
        | undefined;
      const fields = await deps.prisma.fieldDefinition.findMany({
        where: { objectId },
        select: { name: true, isVisible: true },
      });
      const qb = table.knex(`${schemaName}.${pluralName}`);
      applyWhereToKnex(qb, where);
      for (const { field, direction } of base.orderBy) {
        qb.orderBy(field, direction);
      }
      const rows = (await qb.limit(base.limit).offset(base.offset)) as Record<
        string,
        unknown
      >[];
      const projected = rows.map((row) => projectRowToVisible(row, fields));
      return applyIncludes({
        rows: projected,
        sourcePlural: pluralName,
        includes: base.include,
        prisma: deps.prisma,
        knex: table.knex,
        projectId,
        schemaName,
      });
    },
  };
}
