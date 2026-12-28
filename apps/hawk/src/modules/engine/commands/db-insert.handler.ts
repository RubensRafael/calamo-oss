import { randomUUID } from 'crypto';
import { hash as bcryptHash } from 'bcrypt';
import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { CommandHandler } from '../command.types';
import { CommandError } from '../command-error';
import {
  assertRecordLimit,
  projectRowToVisible,
  resolveObjectTable,
} from './db-helpers';
import { assertFieldValuesValid } from './validate-field-values';
import { adjustRecordCount } from 'src/modules/shared/helpers/knex-record-counter';

const argsSchema = z.object({
  object: z.string().min(1),
  data: z.record(z.string(), z.unknown()),
});

export function makeDbInsertHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_INSERT',
    argsSchema,
    catalog: {
      description:
        'Inserts a row into an object. Id is generated server-side. Required fields must be present; unknown keys and non-creatable keys are silently dropped.',
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        {
          name: 'data',
          type: 'OBJECT_OF',
          required: true,
          objectShape: { parameterizedBy: 'object', mode: 'strict' },
        },
      ],
      returns: { type: 'OBJECT_OF', parameterizedBy: 'object' },
    },
    execute: async (args, context) => {
      const { object, data } = argsSchema.parse(args);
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
          isRequired: true,
          isCreatable: true,
          isVisible: true,
          defaultValue: true,
          validations: true,
        },
      });
      const creatableKeys = new Set(
        fields.filter((f) => f.isCreatable).map((f) => f.name),
      );
      const required = fields.filter((f) => f.isRequired).map((f) => f.name);

      // Drop unknown + non-creatable keys silently. Required check runs on the
      // filtered data — the save-time invariant already blocks the combo
      // isRequired+!isCreatable, so this is defense in depth.
      const filteredData: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(data)) {
        if (creatableKeys.has(key)) {
          filteredData[key] = value;
        }
      }
      // The caller supplied a value for this field (an explicit null counts —
      // only omission lets a default fill in).
      const isProvided = (fieldName: string): boolean =>
        fieldName in filteredData;

      // Apply defaults for creatable fields the caller omitted. This is what
      // lets a NOT NULL column accept a write that does not set it.
      for (const field of fields) {
        if (
          field.isCreatable &&
          field.defaultValue !== null &&
          !isProvided(field.name)
        ) {
          filteredData[field.name] = field.defaultValue;
        }
      }

      assertFieldValuesValid(filteredData, fields, pluralName);

      // Hash PASSWORD fields before persisting — plain text never reaches the DB.
      for (const field of fields) {
        if (field.type === 'PASSWORD' && isProvided(field.name)) {
          filteredData[field.name] = await bcryptHash(
            String(filteredData[field.name]),
            10,
          );
        }
      }

      const missing = required.filter((reqKey) => !isProvided(reqKey));
      if (missing.length > 0) {
        const fields: Record<string, string[]> = {};
        for (const name of missing) fields[name] = ['Required'];
        throw new CommandError(
          'VALIDATION_FAILED',
          `Missing required fields on '${pluralName}'`,
          { fields, details: { object: pluralName } },
        );
      }

      const { teamId } = deps.tenantContext.require();
      await assertRecordLimit({
        prisma: deps.prisma,
        knex,
        schemaName,
        teamId,
      });

      const row = { id: randomUUID(), ...filteredData };
      const inserted = await knex.transaction(async (trx) => {
        const result = (await trx(`${schemaName}.${pluralName}`)
          .insert(row)
          .returning('*')) as Record<string, unknown>[];
        await adjustRecordCount(trx, schemaName, 1);
        return result;
      });
      return inserted[0] ? projectRowToVisible(inserted[0], fields) : null;
    },
  };
}
