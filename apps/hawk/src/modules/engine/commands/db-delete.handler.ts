import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { CommandHandler } from '../command.types';
import { CommandError } from '../command-error';
import { projectRowToVisible, resolveObjectTable } from './db-helpers';
import { adjustRecordCount } from 'src/modules/shared/helpers/knex-record-counter';

const argsSchema = z.object({
  object: z.string().min(1),
  id: z.string().min(1),
});

export function makeDbDeleteHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_DELETE',
    argsSchema,
    catalog: {
      description:
        'Deletes a row by id. Throws if row not found. Returns the deleted row so downstream steps can log or branch on it.',
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        { name: 'id', type: 'UUID', required: true },
      ],
      returns: { type: 'OBJECT_OF', parameterizedBy: 'object' },
    },
    execute: async (args, context) => {
      const { object, id } = argsSchema.parse(args);
      const { schemaName, pluralName, objectId, knex } =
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

      const rows = await knex.transaction(async (trx) => {
        const deleted = (await trx(`${schemaName}.${pluralName}`)
          .where({ id })
          .delete()
          .returning('*')) as Record<string, unknown>[];
        if (deleted.length === 0) {
          throw new CommandError(
            'ROW_NOT_FOUND',
            `Row not found in '${pluralName}'`,
            { details: { object: pluralName, id } },
          );
        }
        await adjustRecordCount(trx, schemaName, -1);
        return deleted;
      });
      return projectRowToVisible(rows[0], fields);
    },
  };
}
