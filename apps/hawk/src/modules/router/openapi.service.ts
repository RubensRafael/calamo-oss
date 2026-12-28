import { Injectable, NotFoundException } from '@nestjs/common';
import type { ActionInputDto, PrimitiveInputType } from '@calamo/shared';
import {
  assertNever,
  extractObjectTypeName,
  isObjectInputType,
  isObjectShapedInputType,
  isRouteAction,
} from '@calamo/shared';
import type { FieldType } from '@calamo/db';
import { PrismaService } from 'src/modules/shared/prisma.service';

type OaSchema = {
  type: string;
  format?: string;
  properties?: Record<string, OaSchema>;
  required?: string[];
};

type OaParameter = {
  name: string;
  in: 'path' | 'query' | 'header';
  required: boolean;
  schema: OaSchema;
};

type OaOperation = {
  operationId: string;
  summary?: string;
  parameters: OaParameter[];
  requestBody?: {
    required: true;
    content: { 'application/json': { schema: OaSchema } };
  };
  responses: { '200': { description: string } };
};

export type OpenApiDocument = {
  openapi: '3.1.0';
  info: { title: string; version: string };
  paths: Record<string, Record<string, OaOperation>>;
};

function primitiveSchema(type: PrimitiveInputType): OaSchema {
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

function fieldSchema(type: FieldType): OaSchema {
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

/** Converts `:param` path segment syntax to `{param}` (OpenAPI style). */
function toOpenApiPath(path: string): string {
  return path.replace(/:([a-z][a-z0-9_]*)/g, '{$1}');
}

@Injectable()
export class OpenApiService {
  constructor(private readonly prisma: PrismaService) {}

  async buildSpec(projectSlug: string): Promise<OpenApiDocument> {
    const project = await this.prisma.project.findFirst({
      where: { slug: projectSlug },
      include: {
        actions: { where: { type: 'route' } },
        objects: {
          include: {
            fields: {
              select: {
                name: true,
                type: true,
                isRequired: true,
                isCreatable: true,
                isUpdatable: true,
              },
            },
          },
        },
      },
    });

    if (!project) throw new NotFoundException('Project not found');

    const objectsByPlural = new Map(
      project.objects.map((obj) => [obj.pluralName, obj]),
    );

    const paths: Record<string, Record<string, OaOperation>> = {};

    for (const action of project.actions.filter(isRouteAction)) {
      const inputs = (action.inputs as unknown as ActionInputDto[]) ?? [];
      const oaPath = toOpenApiPath(action.path);
      const method = action.method.toLowerCase();

      const pathParams: OaParameter[] = [];
      const queryParams: OaParameter[] = [];
      const headerParams: OaParameter[] = [];
      const bodyInputs: ActionInputDto[] = [];

      for (const input of inputs) {
        const source = input.primitiveSourceConfig?.source ?? 'body';
        const target = input.primitiveSourceConfig?.target ?? input.name;
        const required = input.primitiveInputValidation?.required ?? true;

        if (source === 'url') {
          if (isObjectShapedInputType(input.type)) continue;
          pathParams.push({
            name: target,
            in: 'path',
            required: true,
            schema: primitiveSchema(input.type),
          });
        } else if (source === 'query') {
          queryParams.push({
            name: target,
            in: 'query',
            required,
            schema: isObjectShapedInputType(input.type)
              ? { type: 'object' }
              : primitiveSchema(input.type),
          });
        } else if (source === 'header') {
          headerParams.push({
            name: target,
            in: 'header',
            required,
            schema: isObjectShapedInputType(input.type)
              ? { type: 'string' }
              : primitiveSchema(input.type),
          });
        } else {
          bodyInputs.push(input);
        }
      }

      const operation: OaOperation = {
        operationId: action.name,
        ...(action.description ? { summary: action.description } : {}),
        parameters: [...pathParams, ...queryParams, ...headerParams],
        responses: { '200': { description: 'Success' } },
      };

      if (bodyInputs.length > 0) {
        const properties: Record<string, OaSchema> = {};
        const required: string[] = [];

        for (const input of bodyInputs) {
          const target = input.primitiveSourceConfig?.target ?? input.name;

          if (isObjectShapedInputType(input.type)) {
            const pluralName = extractObjectTypeName(input.type);
            const objDef = objectsByPlural.get(pluralName);
            if (objDef) {
              const isStrict = isObjectInputType(input.type);
              const eligibleFields = objDef.fields.filter((field) =>
                isStrict ? field.isCreatable : field.isUpdatable,
              );
              properties[target] = {
                type: 'object',
                properties: Object.fromEntries(
                  eligibleFields.map((field) => [
                    field.name,
                    fieldSchema(field.type),
                  ]),
                ),
                required: isStrict
                  ? eligibleFields
                      .filter((field) => field.isRequired)
                      .map((field) => field.name)
                  : [],
              };
            } else {
              properties[target] = { type: 'object' };
            }
            // object-shaped inputs are always treated as required at the body level
            required.push(target);
          } else {
            properties[target] = primitiveSchema(input.type);
            const inputRequired =
              input.primitiveInputValidation?.required ?? true;
            if (inputRequired) required.push(target);
          }
        }

        operation.requestBody = {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties,
                ...(required.length > 0 ? { required } : {}),
              },
            },
          },
        };
      }

      if (!paths[oaPath]) paths[oaPath] = {};
      paths[oaPath][method] = operation;
    }

    return {
      openapi: '3.1.0',
      info: { title: `${projectSlug} API`, version: '1' },
      paths,
    };
  }
}
