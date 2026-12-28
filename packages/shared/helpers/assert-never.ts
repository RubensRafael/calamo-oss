/**
 * Use as the `default` arm of an exhaustive switch so TypeScript raises a
 * compile error when a new variant is added to a union without updating the
 * switch.
 *
 * @example
 * switch (fieldType) {
 *   case "TEXT": return z.string();
 *   case "NUMBER": return z.number();
 *   default: assertNever(fieldType);
 * }
 */
export function assertNever(value: never): never {
  throw new Error(`Unhandled variant: ${String(value)}`);
}
