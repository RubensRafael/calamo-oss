import { z } from 'zod';
import type { Knex } from 'knex';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import { CommandError } from './command-error';
import { buildWhereSchema } from './where-schema';
import { applyWhereToKnex } from './where-knex';
import { orderBySchema } from './order-by-schema';
import { optionalLimitSchema } from './pagination-schema';
import { projectRowToVisible } from './commands/db-helpers';

/**
 * Eager-loading spec for one related-object fetch. `direction` is detected
 * at runtime from the FK metadata (no client-side flag).
 */
export const includeSchema = z
  .array(
    z.object({
      object: z.string().min(1),
      via: z.string().min(1),
      as: z.string().min(1).optional(),
      // where and orderBy are validated per-target at runtime via
      // buildWhereSchema / orderBySchema; static zod stays loose so it
      // doesn't pretend to enforce field-level constraints up front.
      where: z.unknown().optional(),
      orderBy: z.unknown().optional(),
      limit: optionalLimitSchema,
    }),
  )
  .default([]);

export type IncludeInput = z.infer<typeof includeSchema>;

interface ApplyIncludesArgs {
  rows: Array<Record<string, unknown>>;
  sourcePlural: string;
  includes: IncludeInput;
  prisma: PrismaService;
  knex: Knex;
  projectId: string;
  schemaName: string;
}

/**
 * Returns a new array of rows with related rows attached under each include's
 * `as` key. Inputs are not mutated.
 *
 * Forward (FK on source): one row per parent; reverse (FK on target): array.
 * Each include runs as a single batched query — `WHERE id IN (...)` for
 * forward, `WHERE via IN (...)` for reverse. `limit` is interpreted as a
 * global cap on the batch (not per-parent).
 */
export async function applyIncludes(
  args: ApplyIncludesArgs,
): Promise<Array<Record<string, unknown>>> {
  if (args.includes.length === 0 || args.rows.length === 0) {
    return args.rows.map((row) => ({ ...row }));
  }

  const sourceObj = await args.prisma.objectDefinition.findFirst({
    where: { projectId: args.projectId, pluralName: args.sourcePlural },
    select: {
      fields: { select: { name: true, relatesTo: true, isOneToOne: true } },
    },
  });
  const sourceFields = sourceObj?.fields ?? [];

  // Shallow-clone each input row so we can safely add include keys without
  // touching the caller's references.
  const enriched = args.rows.map((row) => ({ ...row }));

  for (const includeEntry of args.includes) {
    const target = await args.prisma.objectDefinition.findFirst({
      where: { projectId: args.projectId, pluralName: includeEntry.object },
      select: {
        fields: {
          select: {
            name: true,
            isVisible: true,
            relatesTo: true,
            isOneToOne: true,
          },
        },
      },
    });
    if (!target) {
      throw new CommandError(
        'BAD_REQUEST',
        `Unknown include object '${includeEntry.object}'`,
        { details: { include: includeEntry } },
      );
    }

    const forwardField = sourceFields.find(
      (field) =>
        field.name === includeEntry.via &&
        field.relatesTo === includeEntry.object,
    );
    const reverseField = target.fields.find(
      (field) =>
        field.name === includeEntry.via &&
        field.relatesTo === args.sourcePlural,
    );

    const whereSchema = await buildWhereSchema({
      prisma: args.prisma,
      projectId: args.projectId,
      pluralName: includeEntry.object,
    });
    const where = whereSchema.parse(includeEntry.where ?? {}) as
      | Record<string, Record<string, unknown>>
      | undefined;
    const orderBy = orderBySchema.parse(includeEntry.orderBy ?? []);
    const tableRef = `${args.schemaName}.${includeEntry.object}`;

    if (forwardField) {
      const key = includeEntry.as ?? includeEntry.via.replace(/_id$/, '');
      const ids = uniqueDefined(enriched.map((row) => row[includeEntry.via]));
      if (ids.length === 0) {
        for (const row of enriched) row[key] = null;
        continue;
      }
      const qb = args.knex(tableRef);
      qb.whereIn('id', ids as string[]);
      applyWhereToKnex(qb, where);
      for (const orderEntry of orderBy) {
        qb.orderBy(orderEntry.field, orderEntry.direction);
      }
      if (includeEntry.limit !== undefined) qb.limit(includeEntry.limit);
      const related = (await qb) as Array<Record<string, unknown>>;
      const byId = new Map<unknown, Record<string, unknown>>();
      for (const relatedRow of related) {
        byId.set(relatedRow.id, projectRowToVisible(relatedRow, target.fields));
      }
      for (const row of enriched) {
        row[key] = byId.get(row[includeEntry.via]) ?? null;
      }
      continue;
    }

    if (reverseField) {
      const key = includeEntry.as ?? includeEntry.object;
      const parentIds = uniqueDefined(enriched.map((row) => row.id));
      if (parentIds.length === 0) {
        for (const row of enriched)
          row[key] = reverseField.isOneToOne ? null : [];
        continue;
      }
      const qb = args.knex(tableRef);
      qb.whereIn(includeEntry.via, parentIds as string[]);
      applyWhereToKnex(qb, where);
      for (const orderEntry of orderBy) {
        qb.orderBy(orderEntry.field, orderEntry.direction);
      }
      if (includeEntry.limit !== undefined) qb.limit(includeEntry.limit);
      const related = (await qb) as Array<Record<string, unknown>>;
      if (reverseField.isOneToOne) {
        const byParentId = new Map<unknown, Record<string, unknown>>();
        for (const relatedRow of related) {
          byParentId.set(
            relatedRow[includeEntry.via],
            projectRowToVisible(relatedRow, target.fields),
          );
        }
        for (const row of enriched) {
          row[key] = byParentId.get(row.id) ?? null;
        }
      } else {
        const grouped = new Map<unknown, Array<Record<string, unknown>>>();
        for (const relatedRow of related) {
          const parentId = relatedRow[includeEntry.via];
          const bucket = grouped.get(parentId) ?? [];
          bucket.push(projectRowToVisible(relatedRow, target.fields));
          grouped.set(parentId, bucket);
        }
        for (const row of enriched) {
          row[key] = grouped.get(row.id) ?? [];
        }
      }
      continue;
    }

    throw new CommandError(
      'BAD_REQUEST',
      `Include via '${includeEntry.via}' doesn't connect '${args.sourcePlural}' and '${includeEntry.object}' as a foreign key`,
      { details: { include: includeEntry, source: args.sourcePlural } },
    );
  }

  return enriched;
}

function uniqueDefined<T>(values: T[]): T[] {
  const set = new Set<T>();
  for (const value of values) {
    if (value !== null && value !== undefined) set.add(value);
  }
  return Array.from(set);
}
