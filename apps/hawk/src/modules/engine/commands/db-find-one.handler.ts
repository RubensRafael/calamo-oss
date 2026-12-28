import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import { CommandError } from '../command-error';
import type { CommandHandler } from '../command.types';
import { buildWhereSchema } from '../where-schema';
import { applyWhereToKnex } from '../where-knex';
import { applyIncludes, includeSchema } from '../include-fetcher';
import { projectRowToVisible, resolveObjectTable } from './db-helpers';

const baseArgsSchema = z.object({
  object: z.string().min(1),
  include: includeSchema,
});

const optionsSchema = z.object({
  throwIfMissing: z.boolean().default(true),
});

export function makeDbFindOneHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_FIND_ONE',
    argsSchema: baseArgsSchema,
    optionsSchema,
    catalog: {
      description:
        'Finds a single row by a unique field. The validator enforces that all WHERE fields are marked isUnique. Throws ROW_NOT_FOUND when missing unless throwIfMissing is set to false.',
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        { name: 'where', type: 'WHERE', required: true },
        { name: 'include', type: 'INCLUDE', required: false },
      ],
      returns: {
        type: 'NULLABLE',
        inner: { type: 'OBJECT_OF', parameterizedBy: 'object' },
        narrowing: [
          {
            when: { source: 'option', name: 'throwIfMissing', equals: true },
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
