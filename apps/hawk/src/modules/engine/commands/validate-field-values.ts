import type { FieldType } from '@calamo/db';
import type { FieldValidations } from '@calamo/shared';
import { CommandError } from '../command-error';

export interface FieldValidationSpec {
  name: string;
  type: FieldType;
  validations: unknown;
}

export function assertFieldValuesValid(
  data: Record<string, unknown>,
  fields: FieldValidationSpec[],
  pluralName: string,
): void {
  const errors: Record<string, string[]> = {};

  for (const field of fields) {
    const value = data[field.name];
    if (value === undefined || value === null) continue;

    const v = field.validations as FieldValidations | null;
    if (!v) continue;

    const fieldErrors: string[] = [];

    if (field.type === 'NUMBER' && typeof value === 'number') {
      if (v.min !== undefined && value < v.min)
        fieldErrors.push(`Must be at least ${v.min}`);
      if (v.max !== undefined && value > v.max)
        fieldErrors.push(`Must be at most ${v.max}`);
    }

    if (field.type === 'TEXT' && typeof value === 'string') {
      if (v.minLength !== undefined && value.length < v.minLength)
        fieldErrors.push(`Must be at least ${v.minLength} characters`);
      if (v.maxLength !== undefined && value.length > v.maxLength)
        fieldErrors.push(`Must be at most ${v.maxLength} characters`);
      if (v.allowedValues !== undefined && !v.allowedValues.includes(value))
        fieldErrors.push(`Must be one of: ${v.allowedValues.join(', ')}`);
    }

    if (fieldErrors.length > 0) errors[field.name] = fieldErrors;
  }

  if (Object.keys(errors).length > 0) {
    throw new CommandError(
      'VALIDATION_FAILED',
      `Validation failed on '${pluralName}'`,
      { fields: errors, details: { object: pluralName } },
    );
  }
}
