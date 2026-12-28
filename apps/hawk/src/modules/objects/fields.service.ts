import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import {
  FieldResponseDto,
  IncomingRelationDto,
  CreateFieldSchema,
  ConfirmableResponseDto,
} from '@calamo/shared';
import type {
  CreateFieldInput,
  FieldDefaultValue,
  UpdateFieldDto,
} from '@calamo/shared';
import { Prisma } from '@calamo/db';
import type { FieldType, OnDeleteBehavior } from '@calamo/db';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { ConfirmationTokenService } from 'src/modules/shared/confirmation-token.service';
import { fieldTypeZod } from 'src/modules/engine/field-type-zod';
import type {
  FieldResourceContext,
  ObjectResourceContext,
  ProjectResourceContext,
} from 'src/modules/auth/resource-resolvers';
import { FieldsErr, SimpleErr } from 'src/errors/err';
import { ObjectsDdlService } from './objects-ddl.service';
import type { FieldRestoreSpec } from './schema-migrations.service';
import { DdlGuardService } from './objects-ddl-guard.service';
import { sanitizeRealName } from './object-name';
import { SchemaMigrationsService } from './schema-migrations.service';

interface FieldInvariants {
  type: FieldType;
  isNullable: boolean;
  isRequired: boolean;
  isCreatable: boolean;
  hasDefault: boolean;
  numberDisplayPrecision: number | null | undefined;
  relatesTo: string | null | undefined;
  isOneToOne: boolean;
  enumValues: string[] | undefined;
  onDelete?: OnDeleteBehavior;
}

/**
 * Resolved `defaultValue` from a request: not provided (leave as-is),
 * explicitly cleared (→ null), or set to a validated scalar. Modeling the three
 * states explicitly avoids the undefined-vs-null guessing at every call site.
 */
type DefaultChange =
  | { provided: false }
  | { provided: true; clear: true }
  | { provided: true; clear: false; value: string | number };

@Injectable()
export class FieldsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knex: KnexService,
    private readonly ddl: ObjectsDdlService,
    private readonly guard: DdlGuardService,
    private readonly confirmationToken: ConfirmationTokenService,
    private readonly migrations: SchemaMigrationsService,
  ) {}

  async listByObject(ctx: ObjectResourceContext): Promise<FieldResponseDto[]> {
    const fields = await this.prisma.fieldDefinition.findMany({
      where: { objectId: ctx.objectId },
      orderBy: { createdAt: 'asc' },
    });
    return fields.map((f) => new FieldResponseDto(f));
  }

  /** Returns every field in the project, keyed by object plural. */
  async listByProject(
    ctx: ProjectResourceContext,
  ): Promise<Record<string, FieldResponseDto[]>> {
    const objects = await this.prisma.objectDefinition.findMany({
      where: { projectId: ctx.projectId },
      select: {
        pluralName: true,
        fields: { orderBy: { createdAt: 'asc' } },
      },
    });
    const result: Record<string, FieldResponseDto[]> = {};
    for (const obj of objects) {
      result[obj.pluralName] = obj.fields.map((f) => new FieldResponseDto(f));
    }
    return result;
  }

  async listIncomingRelations(
    ctx: ObjectResourceContext,
  ): Promise<IncomingRelationDto[]> {
    const fields = await this.prisma.fieldDefinition.findMany({
      where: {
        relatesTo: ctx.pluralName,
        object: { projectId: ctx.projectId },
      },
      include: {
        object: { select: { id: true, name: true, pluralName: true } },
      },
    });
    return fields.map((f) => ({
      objectId: f.object.id,
      objectName: f.object.name,
      pluralName: f.object.pluralName,
      fieldId: f.id,
      fieldName: f.name,
      fieldLabel: f.label,
      isOneToOne: f.isOneToOne,
    }));
  }

  async findById(ctx: FieldResourceContext): Promise<FieldResponseDto> {
    const field = await this.prisma.fieldDefinition.findUnique({
      where: { id: ctx.fieldId },
    });
    if (!field) {
      throw new NotFoundException('Field not found');
    }
    return new FieldResponseDto(field);
  }

  async create(
    ctx: ObjectResourceContext,
    input: CreateFieldInput,
  ): Promise<FieldResponseDto> {
    const dto = CreateFieldSchema.parse(input);
    const { objectId, projectId, pluralName } = ctx;
    const name = sanitizeRealName(dto.name, 'name');

    const isNullable = dto.isNullable ?? false;
    const isRequired = dto.isRequired ?? false;
    const isCreatable = dto.isCreatable ?? true;
    const isOneToOne = dto.isOneToOne ?? false;
    const isAuthTokenMetadata = dto.isAuthTokenMetadata ?? false;
    const defaultChange = this.coerceDefaultValue(
      dto.type,
      dto.enumValues,
      dto.relatesTo,
      dto.defaultValue,
    );
    const existing = await this.prisma.fieldDefinition.findFirst({
      where: { objectId, name },
    });
    if (existing) {
      throw FieldsErr({ name: 'Already in use for this object' });
    }

    const isUnique = dto.isUnique ?? false;
    const enumValues = dto.type === 'ENUM' ? (dto.enumValues ?? []) : [];

    this.validateFieldInvariants({
      type: dto.type,
      isNullable,
      isRequired,
      isCreatable,
      hasDefault: defaultChange.provided && !defaultChange.clear,
      numberDisplayPrecision: dto.numberDisplayPrecision,
      relatesTo: dto.relatesTo,
      isOneToOne,
      enumValues: dto.enumValues,
      onDelete: dto.onDelete,
    });

    // Confirm the relation target exists in the same project before any DDL
    // runs. Postgres would also reject the constraint, but the message is
    // clearer when we surface it as a per-field error.
    if (dto.relatesTo) {
      const target = await this.prisma.objectDefinition.findFirst({
        where: { projectId, pluralName: dto.relatesTo },
        select: { id: true },
      });
      if (!target) {
        throw FieldsErr({
          relatesTo: `Unknown object '${dto.relatesTo}' in this project`,
        });
      }
    }

    await this.knex.withProject(
      {
        id: ctx.projectId,
        neonDatabaseUrl: ctx.neonDatabaseUrl,
        teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      },
      async (db) => {
        // DDL first — failure here means nothing is written to Prisma.
        if (!isNullable) await this.guard.guardAddNotNullColumn(db, pluralName);
        return this.ddl.addColumns(db, pluralName, [
          {
            name,
            type: dto.type,
            isNullable,
            // isOneToOne implies UNIQUE on the FK column.
            isUnique: isUnique || isOneToOne,
            relatesTo: dto.relatesTo,
            onDelete: dto.onDelete,
            enumValues,
          },
        ]);
      },
    );

    const field = await this.prisma.fieldDefinition.create({
      data: {
        objectId,
        name,
        label: dto.label,
        type: dto.type,
        // PASSWORD fields are never visible — hashes must not leak into responses.
        isVisible: dto.type === 'PASSWORD' ? false : (dto.isVisible ?? true),
        isCreatable,
        isUpdatable: dto.isUpdatable ?? true,
        isRequired,
        isNullable,
        isUnique,
        isOneToOne,
        onDelete: dto.onDelete,
        isAuthTokenMetadata,
        numberDisplayPrecision: dto.numberDisplayPrecision,
        relatesTo: dto.relatesTo,
        enumValues,
        // Omit when there's no default → column stays NULL (no sentinel needed
        // on create; DbNull is only for explicitly clearing on update).
        ...(defaultChange.provided &&
          !defaultChange.clear && { defaultValue: defaultChange.value }),
        validations: dto.validations ?? Prisma.JsonNull,
      },
    });

    await this.migrations.record({
      kind: 'addColumns',
      projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      tableName: pluralName,
      fields: [
        {
          name,
          type: dto.type,
          isNullable,
          isUnique: isUnique || isOneToOne,
          relatesTo: dto.relatesTo,
          onDelete: dto.onDelete,
          enumValues,
        },
      ],
    });

    return new FieldResponseDto(field);
  }

  async update(
    ctx: FieldResourceContext,
    dto: UpdateFieldDto,
  ): Promise<FieldResponseDto> {
    const current = await this.prisma.fieldDefinition.findUnique({
      where: { id: ctx.fieldId },
    });
    if (!current) {
      throw new NotFoundException('Field not found');
    }

    const enumValues =
      current.enumValues.length > 0 ? current.enumValues : undefined;
    const change = this.coerceDefaultValue(
      current.type,
      enumValues,
      current.relatesTo,
      dto.defaultValue,
    );
    // The default the field will have after this update — the only spot that
    // still needs a null check, since "no default" is a real state.
    const effectiveDefault: FieldDefaultValue = !change.provided
      ? ((current.defaultValue ?? null) as FieldDefaultValue)
      : change.clear
        ? null
        : change.value;
    const targetIsNullable = dto.isNullable ?? current.isNullable;

    this.validateFieldInvariants({
      type: current.type,
      isNullable: targetIsNullable,
      isRequired: dto.isRequired ?? current.isRequired,
      isCreatable: dto.isCreatable ?? current.isCreatable,
      hasDefault: effectiveDefault !== null,
      numberDisplayPrecision:
        dto.numberDisplayPrecision ?? current.numberDisplayPrecision,
      relatesTo: current.relatesTo,
      isOneToOne: current.isOneToOne,
      enumValues,
      // Pass only the explicit patch value — current.onDelete defaults to RESTRICT
      // for all fields, so the merged value would always trigger the non-FK guard.
      onDelete: dto.onDelete,
    });

    const projectRef = {
      id: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
    };

    const isTogglingNullability =
      dto.isNullable !== undefined && dto.isNullable !== current.isNullable;
    const isBecomingNotNull = isTogglingNullability && !targetIsNullable;

    const isTogglingUnique =
      dto.isUnique !== undefined && dto.isUnique !== current.isUnique;

    const isUpdatingEnumValues =
      dto.enumValues !== undefined &&
      JSON.stringify([...dto.enumValues].sort()) !==
        JSON.stringify([...current.enumValues].sort());

    const isChangingOnDelete =
      dto.onDelete !== undefined && dto.onDelete !== current.onDelete;

    if (isUpdatingEnumValues && current.type !== 'ENUM') {
      throw SimpleErr(
        `Cannot set enumValues on a ${current.type} field.`,
        HttpStatus.BAD_REQUEST,
      );
    }
    if (isChangingOnDelete && !current.relatesTo) {
      throw SimpleErr(
        `Cannot set onDelete on a field without relatesTo.`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const needsDdl =
      isTogglingNullability ||
      isTogglingUnique ||
      isUpdatingEnumValues ||
      isChangingOnDelete;
    if (needsDdl) {
      await this.knex.withProject(projectRef, async (db) => {
        // --- guards (all before any DDL) ---
        if (isTogglingNullability && isBecomingNotNull) {
          if (effectiveDefault !== null) {
            await this.ddl.backfillNulls(
              db,
              ctx.pluralName,
              current.name,
              effectiveDefault,
            );
          } else {
            const nulls = await this.guard.countNullColumn(
              db,
              ctx.pluralName,
              current.name,
            );
            if (nulls > 0) {
              throw SimpleErr(
                `Cannot set '${current.name}' NOT NULL — ${nulls} null rows and no defaultValue to backfill.`,
                HttpStatus.CONFLICT,
              );
            }
          }
        }
        if (isTogglingUnique && dto.isUnique) {
          const dupes = await this.guard.countDuplicatesForUnique(
            db,
            ctx.pluralName,
            current.name,
          );
          if (dupes > 0) {
            throw SimpleErr(
              `Cannot add UNIQUE constraint to '${current.name}' — ${dupes} duplicate value group(s) exist.`,
              HttpStatus.CONFLICT,
            );
          }
        }
        if (isUpdatingEnumValues) {
          const orphans = await this.guard.countOrphanedEnumValues(
            db,
            ctx.pluralName,
            current.name,
            dto.enumValues!,
          );
          if (orphans > 0) {
            throw SimpleErr(
              `Cannot remove enum values — ${orphans} row(s) hold values not in the new list.`,
              HttpStatus.CONFLICT,
            );
          }
        }

        // --- DDL ---
        if (isTogglingNullability) {
          await this.ddl.alterColumnNullability(
            db,
            ctx.pluralName,
            current.name,
            targetIsNullable,
          );
        }
        if (isTogglingUnique) {
          await this.ddl.alterUniqueConstraint(
            db,
            ctx.pluralName,
            current.name,
            dto.isUnique!,
          );
        }
        if (isUpdatingEnumValues) {
          await this.ddl.alterEnumConstraint(
            db,
            ctx.pluralName,
            current.name,
            dto.enumValues!,
          );
        }
        if (isChangingOnDelete) {
          await this.ddl.alterFkOnDelete(
            db,
            ctx.pluralName,
            current.name,
            current.relatesTo!,
            dto.onDelete!,
          );
        }
      });

      if (isTogglingNullability) {
        await this.migrations.record({
          kind: 'alterNullability',
          projectId: ctx.projectId,
          neonDatabaseUrl: ctx.neonDatabaseUrl,
          tableName: ctx.pluralName,
          fieldName: current.name,
          fromNullable: current.isNullable,
          toNullable: targetIsNullable,
        });
      }
      if (isTogglingUnique) {
        await this.migrations.record({
          kind: 'alterUnique',
          projectId: ctx.projectId,
          neonDatabaseUrl: ctx.neonDatabaseUrl,
          tableName: ctx.pluralName,
          fieldName: current.name,
          toUnique: dto.isUnique!,
        });
      }
      if (isUpdatingEnumValues) {
        await this.migrations.record({
          kind: 'alterEnumValues',
          projectId: ctx.projectId,
          neonDatabaseUrl: ctx.neonDatabaseUrl,
          tableName: ctx.pluralName,
          fieldName: current.name,
          fromValues: current.enumValues,
          toValues: dto.enumValues!,
        });
      }
      if (isChangingOnDelete) {
        await this.migrations.record({
          kind: 'alterFkOnDelete',
          projectId: ctx.projectId,
          neonDatabaseUrl: ctx.neonDatabaseUrl,
          tableName: ctx.pluralName,
          fieldName: current.name,
          relatesTo: current.relatesTo!,
          fromBehavior: current.onDelete,
          toBehavior: dto.onDelete!,
        });
      }
    }

    const updated = await this.prisma.fieldDefinition.update({
      where: { id: ctx.fieldId },
      data: {
        label: dto.label,
        isVisible: dto.isVisible,
        isCreatable: dto.isCreatable,
        isUpdatable: dto.isUpdatable,
        isRequired: dto.isRequired,
        numberDisplayPrecision: dto.numberDisplayPrecision,
        ...(dto.isNullable !== undefined && { isNullable: dto.isNullable }),
        ...(isTogglingUnique && { isUnique: dto.isUnique }),
        ...(isUpdatingEnumValues && { enumValues: dto.enumValues }),
        ...(isChangingOnDelete && { onDelete: dto.onDelete }),
        ...(change.provided && {
          defaultValue: change.clear ? Prisma.DbNull : change.value,
        }),
        ...(dto.validations !== undefined && {
          validations: dto.validations ?? Prisma.JsonNull,
        }),
      },
    });
    return new FieldResponseDto(updated);
  }

  async remove(
    ctx: FieldResourceContext,
    confirmToken?: string,
  ): Promise<ConfirmableResponseDto<FieldResponseDto>> {
    const { projectId, pluralName } = ctx;
    const field = await this.prisma.fieldDefinition.findUnique({
      where: { id: ctx.fieldId },
    });
    if (!field) {
      throw new NotFoundException('Field not found');
    }

    if (confirmToken) {
      const op = this.confirmationToken.verify(confirmToken);
      if (op.kind !== 'DROP_COLUMN' || op.fieldId !== field.id) {
        throw new NotFoundException('Field not found');
      }
    }

    // Build spec for rollback record after the guard passes.
    const fieldSpec: FieldRestoreSpec = {
      name: field.name,
      type: field.type,
      isNullable: field.isNullable,
      isUnique: field.isUnique,
      isOneToOne: field.isOneToOne,
      isAuthTokenMetadata: field.isAuthTokenMetadata,
      relatesTo: field.relatesTo,
      enumValues: field.enumValues,
      label: field.label,
      isVisible: field.isVisible,
      isCreatable: field.isCreatable,
      isUpdatable: field.isUpdatable,
      isRequired: field.isRequired,
      numberDisplayPrecision: field.numberDisplayPrecision,
      validations: field.validations,
      defaultValue: field.defaultValue,
      onDelete: field.onDelete,
    };

    const blocked = await this.knex.withProject(
      {
        id: ctx.projectId,
        neonDatabaseUrl: ctx.neonDatabaseUrl,
        teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      },
      async (db) => {
        if (!confirmToken) {
          const guardResult = await this.guard.guardDropColumn(
            db,
            projectId,
            pluralName,
            field.name,
          );
          if (guardResult) return guardResult;
        }
        // DDL first — drop the column before removing metadata.
        await this.ddl.dropColumns(db, pluralName, [field.name]);
        return null;
      },
    );

    if (blocked) {
      const token = this.confirmationToken.sign({
        kind: 'DROP_COLUMN',
        fieldId: field.id,
      });
      return ConfirmableResponseDto.confirm(token, blocked.warnings);
    }

    const removed = await this.prisma.fieldDefinition.delete({
      where: { id: ctx.fieldId },
    });

    await this.migrations.record({
      kind: 'dropColumns',
      projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      tableName: pluralName,
      fields: [fieldSpec],
    });

    return ConfirmableResponseDto.ok(new FieldResponseDto(removed));
  }

  /**
   * Coerces a raw default against the field type. Returns `undefined` when not
   * provided, `null` to clear, or the validated scalar. Rejected on PASSWORD and
   * relation fields, and when it doesn't match the type / ENUM values.
   */
  private coerceDefaultValue(
    type: FieldType,
    enumValues: string[] | undefined,
    relatesTo: string | null | undefined,
    raw: string | number | null | undefined,
  ): DefaultChange {
    if (raw === undefined) return { provided: false };
    if (raw === null) return { provided: true, clear: true };
    if (type === 'PASSWORD') {
      throw FieldsErr({
        defaultValue: 'defaultValue is not allowed on PASSWORD fields',
      });
    }
    if (relatesTo) {
      throw FieldsErr({
        defaultValue: 'defaultValue is not allowed on relation fields',
      });
    }
    const parsed = fieldTypeZod(type, { enumValues }).safeParse(raw);
    if (!parsed.success) {
      throw FieldsErr({
        defaultValue:
          type === 'ENUM' && enumValues
            ? `defaultValue must be one of: ${enumValues.join(', ')}`
            : `defaultValue does not match field type ${type}`,
      });
    }
    return {
      provided: true,
      clear: false,
      value: parsed.data as string | number,
    };
  }

  // Cross-flag rules for a field. Keep all rules here so create/update share
  // one enforcement path.
  private validateFieldInvariants(inv: FieldInvariants): void {
    if (
      typeof inv.numberDisplayPrecision === 'number' &&
      inv.type !== 'NUMBER'
    ) {
      throw FieldsErr({
        numberDisplayPrecision:
          'numberDisplayPrecision is only allowed when type is NUMBER',
      });
    }
    if (!inv.isNullable && !inv.isRequired && !inv.hasDefault) {
      throw FieldsErr({
        isRequired:
          'isRequired must be true or a defaultValue must be set when isNullable is false',
      });
    }
    if (inv.isRequired && !inv.isCreatable) {
      throw FieldsErr({
        isCreatable: 'a required field must be creatable',
      });
    }
    if (inv.relatesTo && inv.type !== 'UUID') {
      throw FieldsErr({
        relatesTo: 'relatesTo is only allowed when type is UUID',
      });
    }
    if (inv.isOneToOne && !inv.relatesTo) {
      throw FieldsErr({
        isOneToOne: 'isOneToOne is only allowed when relatesTo is set',
      });
    }
    if (
      inv.type === 'ENUM' &&
      (!inv.enumValues || inv.enumValues.length === 0)
    ) {
      throw FieldsErr({
        enumValues:
          'enumValues is required and must be non-empty when type is ENUM',
      });
    }
    if (inv.type !== 'ENUM' && inv.enumValues && inv.enumValues.length > 0) {
      throw FieldsErr({
        enumValues: 'enumValues is only allowed when type is ENUM',
      });
    }
    if (inv.type === 'PASSWORD' && inv.relatesTo) {
      throw FieldsErr({
        relatesTo: 'relatesTo is not allowed on PASSWORD fields',
      });
    }
    if (inv.onDelete && !inv.relatesTo) {
      throw FieldsErr({
        onDelete:
          'onDelete is only allowed on FK fields (relatesTo is required)',
      });
    }
    if (inv.onDelete === 'SET_NULL' && !inv.isNullable) {
      throw FieldsErr({
        onDelete: 'SET_NULL requires the field to be nullable',
      });
    }
  }
}
