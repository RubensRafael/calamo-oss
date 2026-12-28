import { HttpStatus, Injectable } from '@nestjs/common';
import type { StepDto } from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import type { ProjectDb } from 'src/modules/shared/knex.service';
import { SimpleErr } from 'src/errors/err';
import {
  stepsReferenceField,
  stepsReferenceObject,
} from './objects-ddl-guard.walker';

@Injectable()
export class DdlGuardService {
  constructor(private readonly prisma: PrismaService) {}

  async guardAddNotNullColumn(
    db: ProjectDb,
    pluralName: string,
  ): Promise<void> {
    const result = (await db
      .knex(`${db.prodSchemaName}.${pluralName}`)
      .count<{ count: string | number }[]>({ count: '*' })) as {
      count: string | number;
    }[];
    const count = Number(result[0]?.count ?? 0);
    if (count > 0) {
      throw SimpleErr(
        `Cannot add NOT NULL column to '${pluralName}' — table has ${count} rows. Add the column as nullable first, backfill, then add the constraint.`,
        HttpStatus.CONFLICT,
      );
    }
  }

  /**
   * Counts NULL rows across both schemas for a column about to get a NOT NULL
   * constraint. The ALTER runs on prod + staging, so a null in either blocks it
   * unless the caller backfills first.
   */
  async countNullColumn(
    db: ProjectDb,
    pluralName: string,
    fieldName: string,
  ): Promise<number> {
    let total = 0;
    for (const schemaName of db.schemaNames) {
      const result = (await db
        .knex(`${schemaName}.${pluralName}`)
        .whereNull(fieldName)
        .count<{ count: string | number }[]>({ count: '*' })) as {
        count: string | number;
      }[];
      total += Number(result[0]?.count ?? 0);
    }
    return total;
  }

  // Returns warnings when the column has data (caller decides to generate confirmation
  // token). Throws immediately when action steps reference the field — that is a hard
  // block because proceeding would cause runtime failures, not just data loss.
  async guardDropColumn(
    db: ProjectDb,
    projectId: string,
    pluralName: string,
    fieldName: string,
  ): Promise<{ warnings: string[] } | null> {
    // Hard block: action steps reference this field by walking specific JSON paths.
    const allActions = await this.prisma.actionDefinition.findMany({
      where: { projectId },
      select: { name: true, steps: true },
    });
    const referencingActions = allActions.filter((action) =>
      stepsReferenceField(action.steps as StepDto[], fieldName),
    );
    if (referencingActions.length > 0) {
      throw SimpleErr(
        `Cannot drop column '${fieldName}' from '${pluralName}' — referenced in actions: ${referencingActions.map((action) => action.name).join(', ')}.`,
        HttpStatus.CONFLICT,
      );
    }

    // Soft block: data loss. Caller returns a confirmation token instead of throwing.
    const result = (await db
      .knex(`${db.prodSchemaName}.${pluralName}`)
      .whereNotNull(fieldName)
      .count<{ count: string | number }[]>({ count: '*' })) as {
      count: string | number;
    }[];
    const dataCount = Number(result[0]?.count ?? 0);

    const fieldDef = await this.prisma.fieldDefinition.findFirst({
      where: { object: { projectId, pluralName }, name: fieldName },
      select: { relatesTo: true },
    });

    const warnings: string[] = [];
    if (dataCount > 0) {
      warnings.push(
        `column has ${dataCount} non-null rows — data will be permanently lost`,
      );
    }
    if (fieldDef?.relatesTo) {
      warnings.push(
        `field is a foreign key to '${fieldDef.relatesTo}' — the relation will be removed along with the column`,
      );
    }

    return warnings.length > 0 ? { warnings } : null;
  }

  /**
   * Returns the number of distinct values in the prod schema column that appear
   * more than once. A non-zero result means a UNIQUE constraint would fail.
   */
  async countDuplicatesForUnique(
    db: ProjectDb,
    pluralName: string,
    fieldName: string,
  ): Promise<number> {
    const result = await db.knex
      .count<{ count: string | number }[]>({ count: '*' })
      .from(
        db
          .knex(`${db.prodSchemaName}.${pluralName}`)
          .select(fieldName)
          .whereNotNull(fieldName)
          .groupBy(fieldName)
          .havingRaw('count(*) > 1')
          .as('dups'),
      );
    return Number(result[0]?.count ?? 0);
  }

  /**
   * Returns the number of rows in the prod schema whose column value is not
   * in `allowedValues`. Used to guard removing enum values.
   */
  async countOrphanedEnumValues(
    db: ProjectDb,
    pluralName: string,
    fieldName: string,
    allowedValues: string[],
  ): Promise<number> {
    const result = (await db
      .knex(`${db.prodSchemaName}.${pluralName}`)
      .whereNotNull(fieldName)
      .whereNotIn(fieldName, allowedValues)
      .count<{ count: string | number }[]>({ count: '*' })) as {
      count: string | number;
    }[];
    return Number(result[0]?.count ?? 0);
  }

  // excludeActionNames: scaffold actions for the object being deleted reference
  // the pluralName themselves — exclude them so they don't block the drop.
  async guardDropTable(
    projectId: string,
    pluralName: string,
    excludeActionNames: string[] = [],
  ): Promise<void> {
    const dependents = await this.prisma.fieldDefinition.findMany({
      where: { object: { projectId }, relatesTo: pluralName },
      include: { object: { select: { pluralName: true } } },
    });
    if (dependents.length > 0) {
      const refs = dependents
        .map((field) => `${field.object.pluralName}.${field.name}`)
        .join(', ');
      throw SimpleErr(
        `Cannot delete '${pluralName}' — fields reference it as a foreign key: ${refs}. Remove those fields first.`,
        HttpStatus.CONFLICT,
      );
    }

    const allActions = await this.prisma.actionDefinition.findMany({
      where: {
        projectId,
        name: excludeActionNames.length
          ? { notIn: excludeActionNames }
          : undefined,
      },
      select: { name: true, steps: true },
    });
    const referencingActions = allActions.filter((action) =>
      stepsReferenceObject(action.steps as StepDto[], pluralName),
    );
    if (referencingActions.length > 0) {
      throw SimpleErr(
        `Cannot delete '${pluralName}' — referenced in actions: ${referencingActions.map((action) => action.name).join(', ')}.`,
        HttpStatus.CONFLICT,
      );
    }
  }
}
