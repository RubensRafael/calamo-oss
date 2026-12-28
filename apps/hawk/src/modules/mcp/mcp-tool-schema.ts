import type { ActionInputDto, PrimitiveInputType } from '@calamo/shared';
import {
  assertNever,
  extractObjectTypeName,
  isObjectShapedInputType,
  isPartialInputType,
} from '@calamo/shared';
import type { FieldDefinition } from '@calamo/db';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { CLEAR_FLAG_PREFIX } from './mcp-input-normalizer';

type JsonSchemaProperty = {
  type: string;
  format?: string;
  description?: string;
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
};

export type McpToolInputSchema = Tool['inputSchema'];
export type ObjectFieldsMap = Map<string, FieldDefinition[]>;

function fieldTypeToJsonSchema(
  type: FieldDefinition['type'],
): JsonSchemaProperty {
  switch (type) {
    case 'NUMBER':
      return { type: 'number' };
    case 'UUID':
      return { type: 'string', format: 'uuid' };
    case 'DATETIME':
      return { type: 'string', format: 'date-time' };
    case 'TEXT':
    case 'ENUM':
    case 'PASSWORD':
      return { type: 'string' };
    default:
      assertNever(type);
  }
}

function primitiveInputTypeToJsonSchema(
  type: PrimitiveInputType,
): JsonSchemaProperty {
  switch (type) {
    case 'NUMBER':
      return { type: 'number' };
    case 'BOOLEAN':
      return { type: 'boolean' };
    case 'UUID':
      return { type: 'string', format: 'uuid' };
    case 'TEXT':
      return { type: 'string' };
    default:
      assertNever(type);
  }
}

export function buildToolInputSchema(
  inputs: ActionInputDto[],
  objectFields: ObjectFieldsMap,
): McpToolInputSchema {
  const properties: Record<string, JsonSchemaProperty> = {};
  const required: string[] = [];

  for (const input of inputs) {
    if (isObjectShapedInputType(input.type)) {
      const plural = extractObjectTypeName(input.type);
      const fields = objectFields.get(plural) ?? [];
      const isPartial = isPartialInputType(input.type);

      const objProps: Record<string, JsonSchemaProperty> = {};
      const objRequired: string[] = [];

      for (const field of fields) {
        objProps[field.name] = fieldTypeToJsonSchema(field.type);
        if (!isPartial && !field.isNullable) {
          objRequired.push(field.name);
        }
        if (isPartial && field.isNullable) {
          objProps[`${CLEAR_FLAG_PREFIX}${field.name}`] = {
            type: 'boolean',
            description: `Set to true to remove the value of ${field.name}.`,
          };
        }
      }

      const schema: JsonSchemaProperty = {
        type: 'object',
        properties: objProps,
      };
      if (objRequired.length > 0) schema.required = objRequired;
      properties[input.name] = schema;
    } else {
      properties[input.name] = primitiveInputTypeToJsonSchema(input.type);
    }

    const isRequired = input.primitiveInputValidation?.required !== false;
    if (isRequired && !isObjectShapedInputType(input.type)) {
      required.push(input.name);
    }
  }

  return { type: 'object', properties, required };
}
