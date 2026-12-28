import { z } from 'zod';
import { zodEnumFromValues } from './arg-schemas';
import type { KnexService } from 'src/modules/shared/knex.service';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import type { EndUserTokensService } from 'src/modules/end-user-tokens/end-user-tokens.service';
import type { CommandHandler } from '../command.types';
import { CommandError } from '../command-error';
import { resolveObjectTable, resolveScopeGroups } from './db-helpers';

const TIME_UNITS = ['minutes', 'hours', 'days', 'weeks'] as const;
type TimeUnit = (typeof TIME_UNITS)[number];

const UNIT_TO_MS: Record<TimeUnit, number> = {
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
  weeks: 604_800_000,
};

const argsSchema = z.object({
  object: z.string().min(1),
  id: z.string().uuid(),
  /** Scope group slugs. Pass one item for a single scope; multi-scope support in MCP-3.2. */
  scopeGroups: z.array(z.string().min(1)).optional(),
});

export function makeIssueTokenHandler(deps: {
  knex: KnexService;
  prisma: PrismaService;
  tenantContext: TenantContextService;
  endUserTokens: EndUserTokensService;
}): CommandHandler {
  return {
    name: 'ISSUE_TOKEN',
    argsSchema,
    catalog: {
      description:
        'Issues an end-user token for a record. Fields marked isAuthTokenMetadata are included in token.metadata.',
      args: [
        { name: 'object', type: 'OBJECT_TYPE', required: true },
        { name: 'id', type: 'UUID', required: true },
        {
          name: 'scopeGroups',
          type: 'LIST_OF_SCOPE_GROUP_TYPE',
          required: false,
          description:
            'Scope groups that restrict which routes this token can call. Pass one item for a single scope. Leave empty for full access.',
        },
      ],
      returns: { type: 'TEXT' },
      options: [
        {
          name: 'expiryAmount',
          type: 'NUMBER',
          required: false,
          default: 7,
          description: 'Number of time units until token expires',
        },
        {
          name: 'expiryUnit',
          type: 'ENUM',
          required: false,
          default: 'days',
          description: 'Time unit for expiry',
          enumOptions: TIME_UNITS.map((u) => ({
            value: u,
            label: u.charAt(0).toUpperCase() + u.slice(1),
          })),
        },
      ],
    },
    execute: async (args, context, options) => {
      const { object, id, scopeGroups } = argsSchema.parse(args);
      const optionsSchema = z.object({
        expiryAmount: z.number().optional().default(7),
        expiryUnit: zodEnumFromValues(TIME_UNITS).optional().default('days'),
      });
      const { expiryAmount, expiryUnit } = optionsSchema.parse(options) as {
        expiryAmount: number;
        expiryUnit: TimeUnit;
      };

      const ctx = deps.tenantContext.require();
      const { objectId, pluralName, schemaName, knex } =
        await resolveObjectTable(
          {
            object,
            prisma: deps.prisma,
            tenantContext: deps.tenantContext,
          },
          context,
        );

      // Validate all slugs exist in one query; throws BAD_REQUEST listing unknowns.
      await resolveScopeGroups(scopeGroups ?? [], ctx.projectId, deps.prisma);

      // Fetch isAuthTokenMetadata fields and their values from the record.
      const metaFields = await deps.prisma.fieldDefinition.findMany({
        where: { objectId, isAuthTokenMetadata: true },
        select: { name: true },
      });

      let metadata: Record<string, unknown> | undefined;
      if (metaFields.length > 0) {
        const rows = await knex(`${schemaName}.${pluralName}`)
          .where({ id })
          .select(metaFields.map((f) => f.name));

        if (rows.length === 0) {
          throw new CommandError(
            'ROW_NOT_FOUND',
            `Record '${id}' not found in '${pluralName}'`,
          );
        }
        metadata = rows[0] as Record<string, unknown>;
      } else {
        // Even without metadata fields we need to verify the record exists.
        const exists = await knex(`${schemaName}.${pluralName}`)
          .where({ id })
          .count('* as n')
          .first();
        if (Number((exists as unknown as { n: string | number }).n) === 0) {
          throw new CommandError(
            'ROW_NOT_FOUND',
            `Record '${id}' not found in '${pluralName}'`,
          );
        }
      }

      const expiresAt = new Date(
        Date.now() + expiryAmount * UNIT_TO_MS[expiryUnit],
      );
      const result = await deps.endUserTokens.create(
        ctx.projectId,
        {
          name: `${pluralName}:${id}`,
          expiresAt,
          scopeGroups: scopeGroups ?? [],
          metadata,
        },
        'command',
      );

      return result.token;
    },
  };
}
