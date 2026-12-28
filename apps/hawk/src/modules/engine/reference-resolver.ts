import { REF_PREFIX } from '@calamo/shared';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function lookupPath(root: unknown, path: string[]): unknown {
  let current: unknown = root;
  for (const key of path) {
    if (current == null) return undefined;
    if (Array.isArray(current)) {
      const idx = Number(key);
      if (!Number.isInteger(idx)) return undefined;
      current = current[idx];
      continue;
    }
    if (typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/**
 * Recursively resolves reference strings within a value using a provided context object.
 *
 * This function traverses through strings, arrays, and plain objects, replacing any string
 * values that start with the reference prefix with their corresponding values from the context.
 *
 * @param value - The value to process. Can be a string, array, object, or any other type.
 * @param context - The context object used to look up reference values by path.
 * @returns A new value with all references resolved. If the input is not a reference string,
 *          arrays and objects are recursively processed, while primitives are returned unchanged.
 *
 * @example
 * // With REF_PREFIX = '$'
 * const context = { user: { name: 'John', age: 30 } };
 * resolveReferences('$user.name', context); // Returns: 'John'
 * resolveReferences(['$user.name', { ref: '$user.age' }], context);
 * // Returns: ['John', { ref: 30 }]
 *
 * @remarks
 * - Reference strings must start with the REF_PREFIX constant
 * - Paths are split by dots (.) to navigate nested properties
 * - Arrays are mapped recursively to resolve references in each element
 * - Plain objects are iterated and their values are recursively resolved
 * - Non-reference strings and primitives are returned as-is
 */
export function resolveReferences(value: unknown, context: object): unknown {
  if (typeof value === 'string' && value.startsWith(REF_PREFIX)) {
    const path = value.slice(REF_PREFIX.length).split('.');
    return lookupPath(context, path);
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveReferences(item, context));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      out[key] = resolveReferences(inner, context);
    }
    return out;
  }
  return value;
}
