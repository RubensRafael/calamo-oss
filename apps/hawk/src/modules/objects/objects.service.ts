import { Injectable, NotFoundException } from '@nestjs/common';
import { ObjectResponseDto, CreateObjectSchema } from '@calamo/shared';
import type { CreateObjectInput, UpdateObjectDto } from '@calamo/shared';
import { Prisma } from '@calamo/db';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import type {
  ObjectResourceContext,
  ProjectResourceContext,
} from 'src/modules/auth/resource-resolvers';
import { FieldsErr } from 'src/errors/err';
import { ObjectsDdlService } from './objects-ddl.service';
import { DdlGuardService } from './objects-ddl-guard.service';
import { sanitizeRealName } from './object-name';
import { buildScaffoldActions, toActionCreateManyInput } from './scaffolds';
import { SchemaMigrationsService } from './schema-migrations.service';

@Injectable()
export class ObjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knex: KnexService,
    private readonly ddl: ObjectsDdlService,
    private readonly guard: DdlGuardService,
    private readonly migrations: SchemaMigrationsService,
  ) {}

  async listByProject(
    ctx: ProjectResourceContext,
  ): Promise<ObjectResponseDto[]> {
    const objects = await this.prisma.objectDefinition.findMany({
      where: { projectId: ctx.projectId },
      orderBy: { createdAt: 'asc' },
    });
    return objects.map((o) => new ObjectResponseDto(o));
  }

  async findById(ctx: ObjectResourceContext): Promise<ObjectResponseDto> {
    const object = await this.prisma.objectDefinition.findUnique({
      where: { id: ctx.objectId },
    });
    if (!object) {
      throw new NotFoundException('Object not found');
    }
    return new ObjectResponseDto(object);
  }

  async create(
    ctx: ProjectResourceContext,
    input: CreateObjectInput,
  ): Promise<ObjectResponseDto> {
    const dto = CreateObjectSchema.parse(input);
    const { projectId } = ctx;
    const name = sanitizeRealName(dto.name, 'name');
    const pluralName = sanitizeRealName(dto.pluralName, 'pluralName');

    const existing = await this.prisma.objectDefinition.findFirst({
      where: {
        projectId,
        OR: [{ name }, { pluralName }],
      },
    });
    if (existing) {
      if (existing.name === name) {
        throw FieldsErr({ name: 'Already in use for this project' });
      }
      throw FieldsErr({ pluralName: 'Already in use for this project' });
    }

    await this.knex.withProject(
      {
        id: ctx.projectId,
        neonDatabaseUrl: ctx.neonDatabaseUrl,
        teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      },
      // DDL first — if it fails there's nothing to roll back in Prisma.
      (db) => this.ddl.createTable(db, pluralName),
    );

    const object = await this.prisma.objectDefinition.create({
      data: {
        projectId,
        name,
        pluralName,
        singularLabel: dto.singularLabel,
        pluralLabel: dto.pluralLabel,
      },
    });

    const scaffolds = buildScaffoldActions({
      singularName: name,
      pluralName,
    });
    await this.prisma.actionDefinition.createMany({
      data: scaffolds.map((s) => toActionCreateManyInput(s, projectId)),
    });

    // Auto-publish scaffold actions so they're immediately accessible via ?env=prod.
    const created = await this.prisma.actionDefinition.findMany({
      where: { projectId, name: { in: scaffolds.map((s) => s.name) } },
      select: { id: true, steps: true, inputs: true },
    });
    await this.prisma.$transaction(async (tx) => {
      for (const action of created) {
        const version = await tx.actionVersion.create({
          data: {
            actionId: action.id,
            steps: action.steps as Prisma.InputJsonValue,
            inputs: action.inputs as Prisma.InputJsonValue,
            publishedBy: 'system',
          },
        });
        await tx.actionDefinition.update({
          where: { id: action.id },
          data: { publishedVersionId: version.id },
        });
      }
    });

    await this.migrations.record({
      kind: 'createTable',
      projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      tableName: pluralName,
    });

    return new ObjectResponseDto(object);
  }

  async update(
    ctx: ObjectResourceContext,
    dto: UpdateObjectDto,
  ): Promise<ObjectResponseDto> {
    const updated = await this.prisma.objectDefinition.update({
      where: { id: ctx.objectId },
      data: {
        singularLabel: dto.singularLabel,
        pluralLabel: dto.pluralLabel,
      },
    });
    return new ObjectResponseDto(updated);
  }

  async remove(ctx: ObjectResourceContext): Promise<ObjectResponseDto> {
    const { projectId, pluralName, objectId } = ctx;
    const object = await this.prisma.objectDefinition.findUniqueOrThrow({
      where: { id: objectId },
    });
    const scaffoldNames = [
      `list_${pluralName}`,
      `get_${object.name}_by_id`,
      `create_${object.name}`,
      `update_${object.name}_by_id`,
      `delete_${object.name}_by_id`,
    ];
    await this.guard.guardDropTable(projectId, pluralName, scaffoldNames);
    await this.prisma.actionDefinition.deleteMany({
      where: { projectId, name: { in: scaffoldNames } },
    });

    await this.knex.withProject(
      {
        id: ctx.projectId,
        neonDatabaseUrl: ctx.neonDatabaseUrl,
        teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      },
      // DDL first — drop the physical table before removing the metadata row.
      (db) => this.ddl.dropTable(db, pluralName),
    );

    const removed = await this.prisma.objectDefinition.delete({
      where: { id: objectId },
    });

    await this.migrations.record({
      kind: 'dropTable',
      projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      tableName: pluralName,
    });

    return new ObjectResponseDto(removed);
  }
}
