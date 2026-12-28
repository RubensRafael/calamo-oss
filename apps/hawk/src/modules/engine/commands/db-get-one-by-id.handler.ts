import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import { CommandError } from '../command-error';
import type { CommandHandler } from '../command.types';
import { applyIncludes, includeSchema } from '../include-fetcher';
import { projectRowToVisible, resolveObjectTable } from './db-helpers';

const argsSchema = z.object({
  object: z.string().min(1),
  id: z.string().min(1),
  include: includeSchema,
});

const optionsSchema = z.object({
  throwIfMissing: z.boolean().default(true),
});

export function makeDbGetOneByIdHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_GET_ONE_BY_ID',
    argsSchema,
    optionsSchema,
    catalog: {
      description:
        'Fetches a single row by id. Throws ROW_NOT_FOUND when missing unless `throwIfMissing` is set to false.',
      args: [
        {
          name: 'object',
          type: 'OBJECT_TYPE',
          required: true,
          description: 'Plural name of the target object.',
        },
        {
          name: 'id',
          type: 'UUID',
          required: true,
          description: 'Primary key of the row to fetch.',
        },
        {
          name: 'include',
          type: 'INCLUDE',
          required: false,
          description: 'Eager-load related rows via belongs-to FKs.',
        },
      ],
      returns: {
        type: 'NULLABLE',
        inner: { type: 'OBJECT_OF', parameterizedBy: 'object' },
        // When `throwIfMissing` is on (the default), the row is guaranteed
        // present — narrow away the NULLABLE wrapper so downstream paths
        // and tooltips reflect the real shape.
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
            'Throw ROW_NOT_FOUND (404) when the row does not exist. Set to false to return null instead (e.g. upsert-style flows).',
        },
      ],
    },
    execute: async (args, context, options) => {
      const { object, id, include } = argsSchema.parse(args);
      const { throwIfMissing } = optionsSchema.parse(options);
      const { schemaName, pluralName, objectId, projectId, knex } =
        await resolveObjectTable(
          {
            object,
            prisma: deps.prisma,
            tenantContext: deps.tenantContext,
          },
          context,
        );
      const fields = await deps.prisma.fieldDefinition.findMany({
        where: { objectId },
        select: { name: true, isVisible: true },
      });
      const row = (await knex(`${schemaName}.${pluralName}`)
        .where({ id })
        .first()) as Record<string, unknown> | undefined;
      if (!row) {
        if (throwIfMissing) {
          throw new CommandError(
            'ROW_NOT_FOUND',
            `Row not found in '${pluralName}'`,
            { details: { object: pluralName, id } },
          );
        }
        return null;
      }
      const projected = projectRowToVisible(row, fields);
      const [enriched] = await applyIncludes({
        rows: [projected],
        sourcePlural: pluralName,
        includes: include,
        prisma: deps.prisma,
        knex,
        projectId,
        schemaName,
      });
      return enriched;
    },
  };
}
