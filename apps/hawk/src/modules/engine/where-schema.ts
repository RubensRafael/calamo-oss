import { z } from 'zod';
import type { FieldType } from '@calamo/db';
import { OPERATORS_BY_FIELD_TYPE } from '@calamo/shared';
import type { OperatorSpec } from '@calamo/shared';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import { fieldTypeZod } from './field-type-zod';

/** Zod for a single operator's operand, dispatched on its `valueKind`. */
function operatorValueZod(
  spec: OperatorSpec,
  primitiveZod: z.ZodTypeAny,
): z.ZodTypeAny {
  switch (spec.valueKind) {
    case 'single':
      return primitiveZod;
    case 'list':
      return z.array(primitiveZod);
    case 'boolean':
      return z.boolean();
  }
}

/** Per-field operator object shape, with each allowed operator optional. */
function buildOperatorObjectShape(
  fieldType: FieldType,
  primitiveZod: z.ZodTypeAny,
): Record<string, z.ZodTypeAny> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const op of OPERATORS_BY_FIELD_TYPE[fieldType]) {
    shape[op.name] = operatorValueZod(op, primitiveZod).optional();
  }
  return shape;
}

/**
 * Zod for a `where` arg validated against an object's FieldDefinitions.
 * Both levels are strict — silently ignoring a typo'd field/operator key
 * would widen the filter, returning more rows than intended.
 */
export async function buildWhereSchema(args: {
  prisma: PrismaService;
  projectId: string;
  pluralName: string;
}): Promise<z.ZodTypeAny> {
  const object = await args.prisma.objectDefinition.findFirst({
    where: { projectId: args.projectId, pluralName: args.pluralName },
    select: {
      fields: { select: { name: true, type: true, enumValues: true } },
    },
  });
  if (!object) {
    return z.record(z.string(), z.unknown());
  }
  const fields = object.fields;
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    const primitiveZod = fieldTypeZod(f.type, { enumValues: f.enumValues });
    shape[f.name] = z
      .object(buildOperatorObjectShape(f.type, primitiveZod))
      .strict()
      .refine(
        (v) => Object.keys(v).length > 0,
        'where field needs at least one operator',
      )
      .optional();
  }
  return z.object(shape).strict();
}
