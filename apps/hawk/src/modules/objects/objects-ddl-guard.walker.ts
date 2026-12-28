import type { StepDto } from '@calamo/shared';
import type { OrderByInput } from 'src/modules/engine/order-by-schema';
import type { IncludeInput } from 'src/modules/engine/include-fetcher';

// WHERE format: { [fieldName]: { operator: value } } — field name is the outer key.
type WhereArg = Record<string, unknown>;

const BRANCH_ARGS = ['condition', 'then', 'else', 'body'] as const;

/**
 * Walks the step tree checking specific JSON paths where a field name appears
 * as a column reference: args.where keys, args.orderBy[*].field,
 * args.include[*].via, and recursively inside IF_ELSE branches and FOR_EACH body.
 */
export function stepsReferenceField(
  steps: StepDto[],
  fieldName: string,
): boolean {
  for (const step of steps) {
    const { args } = step;

    const where = args['where'] as WhereArg | undefined;
    if (
      where &&
      typeof where === 'object' &&
      !Array.isArray(where) &&
      fieldName in where
    ) {
      return true;
    }

    const orderBy = args['orderBy'] as OrderByInput | undefined;
    if (
      Array.isArray(orderBy) &&
      orderBy.some((entry) => entry.field === fieldName)
    ) {
      return true;
    }

    const include = args['include'] as IncludeInput | undefined;
    if (
      Array.isArray(include) &&
      include.some((entry) => entry.via === fieldName)
    ) {
      return true;
    }

    for (const branch of BRANCH_ARGS) {
      const nested = args[branch];
      if (
        Array.isArray(nested) &&
        stepsReferenceField(nested as StepDto[], fieldName)
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Walks the step tree checking args.object and args.include[*].object.
 */
export function stepsReferenceObject(
  steps: StepDto[],
  pluralName: string,
): boolean {
  for (const step of steps) {
    const { args } = step;

    if (args['object'] === pluralName) return true;

    const include = args['include'] as IncludeInput | undefined;
    if (
      Array.isArray(include) &&
      include.some((entry) => entry.object === pluralName)
    ) {
      return true;
    }

    for (const branch of BRANCH_ARGS) {
      const nested = args[branch];
      if (
        Array.isArray(nested) &&
        stepsReferenceObject(nested as StepDto[], pluralName)
      ) {
        return true;
      }
    }
  }
  return false;
}
