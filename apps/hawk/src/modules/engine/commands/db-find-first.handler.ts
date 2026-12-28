import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import { CommandError } from '../command-error';
import type { CommandHandler } from '../command.types';
import { buildWhereSchema } from '../where-schema';
import { applyWhereToKnex } from '../where-knex';
import { orderBySchema } from '../order-by-schema';
import { applyIncludes, includeSchema } from '../include-fetcher';
import { projectRowToVisible, resolveObjectTable } from './db-helpers';

const baseArgsSchema = z.object({
  object: z.string().min(1),
  orderBy: orderBySchema,
  include: includeSchema,
});

const optionsSchema = z.object({
  throwIfMissing: z.boolean().default(true),
});

export function makeDbFindFirstHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_FIND_FIRST',
    argsSchema: baseArgsSchema,
    optionsSchema,
    catalog: {
      description:
        'Returns the first row matching the where filter, ordered by orderBy. Throws ROW_NOT_FOUND when missing unless throwIfMissing is set to false.',
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        { name: 'where', type: 'WHERE', required: false },
        { name: 'orderBy', type: 'ORDER_BY', required: false },
        { name: 'include', type: 'INCLUDE', required: false },
      ],
      returns: {
        type: 'NULLABLE',
        inner: { type: 'OBJECT_OF', parameterizedBy: 'object' },
        // Mirrors DB_GET_ONE_BY_ID: when the option guarantees presence,
        // the result is a non-null row.
        narrowing: [
          {
            when: {
              source: 'option',
              name: 'throwIfMissing',
              equals: true,
            },
            becomes: '$.inner',
          },
        ],
      },
      options: [
        {
          name: 'throwIfMissing',
          type: 'BOOLEAN',
          required: false,
          default: true,
          description:
            'Throw ROW_NOT_FOUND (404) when no row matches. Set to false to return null instead.',
        },
      ],
    },
    execute: async (args, context, options) => {
      const base = baseArgsSchema.parse(args);
      const { throwIfMissing } = optionsSchema.parse(options);
      const { schemaName, pluralName, objectId, projectId, knex } =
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
      const fields = await deps.prisma.fieldDefinition.findMany({
        where: { objectId },
        select: { name: true, isVisible: true },
      });
      const qb = knex(`${schemaName}.${pluralName}`);
      applyWhereToKnex(qb, where);
      for (const { field, direction } of base.orderBy) {
        qb.orderBy(field, direction);
      }
      const row = (await qb.first()) as Record<string, unknown> | undefined;
      if (!row) {
        if (throwIfMissing) {
          throw new CommandError(
            'ROW_NOT_FOUND',
            `No row found in '${pluralName}' matching the filter`,
            { details: { object: pluralName } },
          );
        }
        return null;
      }
      const projected = projectRowToVisible(row, fields);
      const [enriched] = await applyIncludes({
        rows: [projected],
        sourcePlural: pluralName,
        includes: base.include,
        prisma: deps.prisma,
        knex,
        projectId,
        schemaName,
      });
      return enriched;
    },
  };
}
