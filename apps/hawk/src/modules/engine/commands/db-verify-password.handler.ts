import { compare as bcryptCompare } from 'bcrypt';
import { z } from 'zod';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { CommandHandler } from '../command.types';
import { CommandError } from '../command-error';
import { buildWhereSchema } from '../where-schema';
import { applyWhereToKnex } from '../where-knex';
import { projectRowToVisible, resolveObjectTable } from './db-helpers';

const argsSchema = z.object({
  object: z.string().min(1),
  where: z.record(z.string(), z.unknown()),
  field: z.string().min(1),
  password: z.string().min(1),
});

export function makeDbVerifyPasswordHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
}): CommandHandler {
  return {
    name: 'DB_VERIFY_PASSWORD',
    argsSchema,
    catalog: {
      description:
        'Looks up a unique record by WHERE, verifies the plain-text password against the stored bcrypt hash in `field`, and returns the record. Throws UNAUTHORIZED if no record found or password does not match.',
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        { name: 'where', type: 'WHERE', required: true },
        {
          name: 'field',
          type: 'TEXT',
          required: true,
          description: 'Name of the PASSWORD field to verify against',
        },
        {
          name: 'password',
          type: 'TEXT',
          required: true,
          description: 'Plain-text password to check',
        },
      ],
      returns: { type: 'OBJECT_OF', parameterizedBy: 'object' },
    },
    execute: async (args, context) => {
      const { object, where, field, password } = argsSchema.parse(args);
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
        select: { name: true, type: true, isVisible: true },
      });

      const passwordField = fields.find((f) => f.name === field);
      if (!passwordField || passwordField.type !== 'PASSWORD') {
        throw new CommandError(
          'BAD_REQUEST',
          `Field '${field}' is not a PASSWORD field on '${pluralName}'`,
        );
      }

      // Validate and parse the WHERE arg using the same schema as DB_LIST.
      const whereSchema = await buildWhereSchema({
        prisma: deps.prisma,
        projectId,
        pluralName,
      });
      const parsedWhere = whereSchema.parse(where) as
        | Record<string, Record<string, unknown>>
        | undefined;

      // Fetch the record including the PASSWORD hash (not filtered yet).
      const qb = knex(`${schemaName}.${pluralName}`);
      applyWhereToKnex(qb, parsedWhere);
      const rows = (await qb.select('*').limit(2)) as Array<
        Record<string, unknown>
      >;

      if (rows.length === 0) {
        throw new CommandError('UNAUTHORIZED', 'Invalid credentials');
      }
      if (rows.length > 1) {
        throw new CommandError(
          'BAD_REQUEST',
          `WHERE clause matched multiple records on '${pluralName}'`,
        );
      }

      const row = rows[0];
      const storedHash = row[field];
      if (typeof storedHash !== 'string') {
        throw new CommandError('UNAUTHORIZED', 'Invalid credentials');
      }

      const valid = await bcryptCompare(password, storedHash);
      if (!valid) {
        throw new CommandError('UNAUTHORIZED', 'Invalid credentials');
      }

      return projectRowToVisible(row, fields);
    },
  };
}
