import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { StepDto } from '@calamo/shared';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

const commandStep = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
  options?: Record<string, unknown>,
): StepDto => ({ kind: 'command', ref, args, output, options });

async function setup(
  dbManager: TestDatabaseManager,
  actionsService: ActionsService,
) {
  const { user } = await dbManager.createUser();
  const team = await dbManager.createTeam(user.id, {
    slug: `r-${Math.random().toString(36).slice(2, 8)}`,
  });
  const project = await dbManager.createProject(team.id);
  const obj = await dbManager.createObject(project.id, {
    name: 'customer',
    pluralName: 'customers',
  });
  const projectCtx: ProjectResourceContext = {
    type: 'project',
    teamId: team.id,
    projectId: project.id,
    neonDatabaseUrl: null,
    teamNeonDatabaseUrl: null,
    migrating: false,
  };
  return { team, project, obj, projectCtx, actionsService };
}

async function createActionCtx(
  actionsService: ActionsService,
  projectCtx: ProjectResourceContext,
  name: string,
  steps: StepDto[],
): Promise<ActionResourceContext> {
  const action = await actionsService.create(projectCtx, {
    name,
    inputs: [],
    steps,
  });
  return {
    type: 'action',
    teamId: projectCtx.teamId,
    projectId: projectCtx.projectId,
    neonDatabaseUrl: null,
    teamNeonDatabaseUrl: null,
    migrating: false,
    actionId: action.id,
    actionName: action.name,
  };
}

describe('Non-trivial reads (operators, orderBy, offset, FIND_FIRST, COUNT)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let knex: KnexService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    knex = ctx.knex;
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  // Seeds the customers table with email (TEXT), name (TEXT), balance (NUMBER nullable),
  // and inserts a deterministic set of rows used across the tests below.
  async function seedCustomers(
    objectId: string,
    schemaName: string,
    pluralName: string,
  ) {
    await Promise.all([
      prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
          isNullable: false,
        },
      }),
      prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'name',
          label: 'Name',
          type: 'TEXT',
          isRequired: true,
          isNullable: false,
        },
      }),
      prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'balance',
          label: 'Balance',
          type: 'NUMBER',
          isRequired: false,
          isNullable: true,
        },
      }),
    ]);
    await knex.testOnlyKnex.schema
      .withSchema(schemaName)
      .alterTable(pluralName, (t) => {
        t.text('email').notNullable();
        t.text('name').notNullable();
        t.decimal('balance', 18, 4).nullable();
      });
    await knex.testOnlyKnex(`${schemaName}.${pluralName}`).insert([
      {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'alice@acme.dev',
        name: 'Alice',
        balance: 100,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'bob@acme.dev',
        name: 'Bob',
        balance: 200,
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        email: 'carol@example.com',
        name: 'Carol',
        balance: null,
      },
    ]);
  }

  describe('DB_LIST — where operators', () => {
    it('eq filters to a single row', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(actionsService, projectCtx, 'list', [
        commandStep(
          'DB_LIST',
          {
            object: 'customers',
            where: { email: { eq: 'alice@acme.dev' } },
          },
          'rows',
        ),
      ]);
      const rows = (await actionsService.run(ctx, {}, 'INTERNAL')) as {
        name: string;
      }[];
      expect(rows).toHaveLength(1);
      expect(rows[0].name).toBe('Alice');
    });

    it('contains is case-insensitive', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(actionsService, projectCtx, 'list', [
        commandStep(
          'DB_LIST',
          {
            object: 'customers',
            where: { email: { contains: 'ACME' } },
          },
          'rows',
        ),
      ]);
      const rows = (await actionsService.run(ctx, {}, 'INTERNAL')) as {
        name: string;
      }[];
      expect(rows.map((r) => r.name).sort()).toEqual(['Alice', 'Bob']);
    });

    it('gte on NUMBER filters above threshold', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(actionsService, projectCtx, 'list', [
        commandStep(
          'DB_LIST',
          {
            object: 'customers',
            where: { balance: { gte: 200 } },
          },
          'rows',
        ),
      ]);
      const rows = (await actionsService.run(ctx, {}, 'INTERNAL')) as {
        name: string;
      }[];
      expect(rows.map((r) => r.name)).toEqual(['Bob']);
    });

    it('is_null returns rows with null balance', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(actionsService, projectCtx, 'list', [
        commandStep(
          'DB_LIST',
          {
            object: 'customers',
            where: { balance: { is_null: true } },
          },
          'rows',
        ),
      ]);
      const rows = (await actionsService.run(ctx, {}, 'INTERNAL')) as {
        name: string;
      }[];
      expect(rows.map((r) => r.name)).toEqual(['Carol']);
    });

    it('in matches multiple values', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(actionsService, projectCtx, 'list', [
        commandStep(
          'DB_LIST',
          {
            object: 'customers',
            where: { name: { in: ['Alice', 'Carol'] } },
          },
          'rows',
        ),
      ]);
      const rows = (await actionsService.run(ctx, {}, 'INTERNAL')) as {
        name: string;
      }[];
      expect(rows.map((r) => r.name).sort()).toEqual(['Alice', 'Carol']);
    });
  });

  describe('DB_LIST — orderBy + offset', () => {
    it('orders by name asc and applies offset', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(actionsService, projectCtx, 'list', [
        commandStep(
          'DB_LIST',
          {
            object: 'customers',
            orderBy: [{ field: 'name', direction: 'asc' }],
            offset: 1,
            limit: 10,
          },
          'rows',
        ),
      ]);
      const rows = (await actionsService.run(ctx, {}, 'INTERNAL')) as {
        name: string;
      }[];
      expect(rows.map((r) => r.name)).toEqual(['Bob', 'Carol']);
    });
  });

  describe('DB_FIND_FIRST', () => {
    it('returns the first matching row given orderBy', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(actionsService, projectCtx, 'find', [
        commandStep(
          'DB_FIND_FIRST',
          {
            object: 'customers',
            orderBy: [{ field: 'name', direction: 'desc' }],
          },
          'row',
        ),
      ]);
      const row = (await actionsService.run(ctx, {}, 'INTERNAL')) as {
        name: string;
      };
      expect(row.name).toBe('Carol');
    });

    it('throws ROW_NOT_FOUND when nothing matches and throwIfMissing default', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(
        actionsService,
        projectCtx,
        'find_missing',
        [
          commandStep(
            'DB_FIND_FIRST',
            {
              object: 'customers',
              where: { email: { eq: 'nobody@nowhere.dev' } },
            },
            'row',
          ),
        ],
      );
      await expect(
        actionsService.run(ctx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'ROW_NOT_FOUND',
      });
    });

    it('returns null when missing and throwIfMissing=false', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(
        actionsService,
        projectCtx,
        'find_optional',
        [
          commandStep(
            'DB_FIND_FIRST',
            {
              object: 'customers',
              where: { email: { eq: 'nobody@nowhere.dev' } },
            },
            'row',
            { throwIfMissing: false },
          ),
        ],
      );
      const result = await actionsService.run(ctx, {}, 'INTERNAL');
      expect(result).toBeNull();
    });
  });

  describe('DB_COUNT', () => {
    it('counts all rows when where is omitted', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(actionsService, projectCtx, 'count', [
        commandStep('DB_COUNT', { object: 'customers' }, 'total'),
      ]);
      const total = await actionsService.run(ctx, {}, 'INTERNAL');
      expect(total).toBe(3);
    });

    it('counts filtered rows', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomers(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(
        actionsService,
        projectCtx,
        'count_filtered',
        [
          commandStep(
            'DB_COUNT',
            {
              object: 'customers',
              where: { balance: { is_null: false } },
            },
            'total',
          ),
        ],
      );
      const total = await actionsService.run(ctx, {}, 'INTERNAL');
      expect(total).toBe(2);
    });
  });

  describe('DB_FIND_ONE', () => {
    async function seedWithUniqueEmail(
      objectId: string,
      schemaName: string,
      pluralName: string,
    ) {
      await prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
          isNullable: false,
          isUnique: true,
        },
      });
      await knex.testOnlyKnex.schema
        .withSchema(schemaName)
        .alterTable(pluralName, (t) => {
          t.text('email').notNullable().unique();
        });
      await knex.testOnlyKnex(`${schemaName}.${pluralName}`).insert({
        id: '11111111-1111-4111-8111-111111111111',
        email: 'alice@acme.dev',
      });
    }

    it('returns the matching row when found', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedWithUniqueEmail(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(
        actionsService,
        projectCtx,
        'find_one',
        [
          commandStep(
            'DB_FIND_ONE',
            { object: 'customers', where: { email: { eq: 'alice@acme.dev' } } },
            'row',
          ),
        ],
      );
      const row = (await actionsService.run(ctx, {}, 'INTERNAL')) as {
        email: string;
      };
      expect(row.email).toBe('alice@acme.dev');
    });

    it('throws ROW_NOT_FOUND when no match (throwIfMissing default)', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedWithUniqueEmail(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(
        actionsService,
        projectCtx,
        'find_one_missing',
        [
          commandStep(
            'DB_FIND_ONE',
            {
              object: 'customers',
              where: { email: { eq: 'nobody@nowhere.dev' } },
            },
            'row',
          ),
        ],
      );
      await expect(
        actionsService.run(ctx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'ROW_NOT_FOUND',
      });
    });

    it('returns null when no match and throwIfMissing is false', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedWithUniqueEmail(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );
      const ctx = await createActionCtx(
        actionsService,
        projectCtx,
        'find_one_nullable',
        [
          commandStep(
            'DB_FIND_ONE',
            {
              object: 'customers',
              where: { email: { eq: 'nobody@nowhere.dev' } },
            },
            'row',
            { throwIfMissing: false },
          ),
        ],
      );
      const result = await actionsService.run(ctx, {}, 'INTERNAL');
      expect(result).toBeNull();
    });
  });
});
