import type { Knex } from 'knex';

type WhereInput = Record<string, Record<string, unknown>>;

/**
 * Mutates the query builder in place with the parsed `where` (operator-aware,
 * post-zod). Field names and operator names are pre-validated upstream;
 * unknown ops fall through silently.
 */
export function applyWhereToKnex(
  qb: Knex.QueryBuilder,
  where: WhereInput | undefined,
): void {
  if (!where) return;
  for (const [field, opObject] of Object.entries(where)) {
    if (!opObject || typeof opObject !== 'object') continue;
    for (const [op, opValue] of Object.entries(opObject)) {
      switch (op) {
        case 'eq':
          qb.where(field, opValue as never);
          break;
        case 'neq':
          qb.whereNot(field, opValue as never);
          break;
        case 'in':
          qb.whereIn(field, opValue as readonly never[]);
          break;
        case 'nin':
          qb.whereNotIn(field, opValue as readonly never[]);
          break;
        case 'is_null':
          if (opValue === true) qb.whereNull(field);
          else qb.whereNotNull(field);
          break;
        case 'gt':
          qb.where(field, '>', opValue as never);
          break;
        case 'gte':
          qb.where(field, '>=', opValue as never);
          break;
        case 'lt':
          qb.where(field, '<', opValue as never);
          break;
        case 'lte':
          qb.where(field, '<=', opValue as never);
          break;
        case 'contains':
          qb.where(field, 'ilike', `%${String(opValue)}%`);
          break;
        case 'starts_with':
          qb.where(field, 'ilike', `${String(opValue)}%`);
          break;
        case 'ends_with':
          qb.where(field, 'ilike', `%${String(opValue)}`);
          break;
      }
    }
  }
}
