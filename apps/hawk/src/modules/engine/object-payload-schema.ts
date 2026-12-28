import { z } from 'zod';
import type { ObjectPayloadMode } from '@calamo/shared';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import { fieldTypeZod } from './field-type-zod';

// Builds a zod schema for a payload matching an ObjectDefinition, used when
// an ActionInput has type `object:<pluralName>` or `partial:<pluralName>`.
//
// - Known keys are typed per their FieldDefinition (nullable if the column is).
// - mode 'strict' (`object:<X>`) enforces isRequired — the payload must carry
//   every required field. mode 'partial' (`partial:<X>`) makes every key
//   optional for patch/update flows.
// - Unknown keys pass through: DB_INSERT / DB_UPDATE drop them silently
//   against isCreatable / isUpdatable.
//
// If the object was deleted after the action was authored, return a permissive
// schema and let DB_INSERT / DB_UPDATE surface the concrete failure — cascade
// validation on schema change is tracked in #28.
export async function buildObjectPayloadSchema(args: {
  prisma: PrismaService;
  projectId: string;
  pluralName: string;
  mode: ObjectPayloadMode;
}): Promise<z.ZodTypeAny> {
  const object = await args.prisma.objectDefinition.findFirst({
    where: { projectId: args.projectId, pluralName: args.pluralName },
    select: { id: true },
  });
  if (!object) {
    return z.record(z.string(), z.unknown());
  }
  const fields = await args.prisma.fieldDefinition.findMany({
    where: { objectId: object.id },
    select: {
      name: true,
      type: true,
      isNullable: true,
      isRequired: true,
      enumValues: true,
    },
  });
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    const base = fieldTypeZod(f.type, { enumValues: f.enumValues });
    const nullableAware = f.isNullable ? base.nullable() : base;
    const mustBePresent = args.mode === 'strict' && f.isRequired;
    shape[f.name] = mustBePresent ? nullableAware : nullableAware.optional();
  }
  return z.object(shape).loose();
}
