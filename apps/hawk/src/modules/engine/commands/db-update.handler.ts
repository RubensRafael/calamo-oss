import { hash as bcryptHash } from 'bcrypt';
import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { CommandHandler } from '../command.types';
import { CommandError } from '../command-error';
import { projectRowToVisible, resolveObjectTable } from './db-helpers';
import { assertFieldValuesValid } from './validate-field-values';

const argsSchema = z.object({
  object: z.string().min(1),
  id: z.string().min(1),
  data: z.record(z.string(), z.unknown()),
});

export function makeDbUpdateHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_UPDATE',
    argsSchema,
    catalog: {
      description:
        'Updates a row by id. Unknown keys and keys whose field is not updatable are silently dropped. Throws if row not found.',
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        { name: 'id', type: 'UUID', required: true },
        {
          name: 'data',
          type: 'OBJECT_OF',
          required: true,
          objectShape: { parameterizedBy: 'object', mode: 'partial' },
        },
      ],
      returns: { type: 'OBJECT_OF', parameterizedBy: 'object' },
    },
    execute: async (args, context) => {
      const { object, id, data } = argsSchema.parse(args);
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
        select: {
          name: true,
          type: true,
          isUpdatable: true,
          isVisible: true,
          validations: true,
        },
      });
      const updatableKeys = new Set(
        fields.filter((f) => f.isUpdatable).map((f) => f.name),
      );

      // Drop unknown keys + keys whose field isn't updatable.
      const filteredData: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(data)) {
        if (updatableKeys.has(key)) {
          filteredData[key] = value;
        }
      }

      assertFieldValuesValid(filteredData, fields, pluralName);

      for (const field of fields) {
        if (field.type === 'PASSWORD' && field.name in filteredData) {
          filteredData[field.name] = await bcryptHash(
            String(filteredData[field.name]),
            10,
          );
        }
      }

      const rows = (await knex(`${schemaName}.${pluralName}`)
        .where({ id })
        .update(filteredData)
        .returning('*')) as Record<string, unknown>[];
      if (rows.length === 0) {
        throw new CommandError(
          'ROW_NOT_FOUND',
          `Row not found in '${pluralName}'`,
          { details: { object: pluralName, id } },
        );
      }
      return projectRowToVisible(rows[0], fields);
    },
  };
}
