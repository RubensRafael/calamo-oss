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
    slug: `cmd-${Math.random().toString(36).slice(2, 8)}`,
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

describe('DB commands (INSERT, GET, LIST, UPDATE, DELETE)', () => {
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

  describe('DB_INSERT + DB_GET_ONE + DB_LIST', () => {
    async function seedFieldsOn(objectId: string) {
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
      ]);
    }

    async function addColumnsOn(schemaName: string, pluralName: string) {
      await knex.testOnlyKnex.schema
        .withSchema(schemaName)
        .alterTable(pluralName, (table) => {
          table.text('email').notNullable();
          table.text('name').notNullable();
        });
    }

    it('inserts a row and retrieves it via DB_GET_ONE_BY_ID', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedFieldsOn(obj.id);
      await addColumnsOn(
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );

      const insertCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'insert_customer',
        [
          commandStep(
            'DB_INSERT',
            {
              object: 'customers',
              data: { email: 'a@example.com', name: 'Alice' },
            },
            'created',
          ),
        ],
      );
      const inserted = (await actionsService.run(
        insertCtx,
        {},
        'INTERNAL',
      )) as {
        id: string;
        email: string;
        name: string;
      };
      expect(inserted.email).toBe('a@example.com');
      expect(inserted.id).toBeDefined();

      const getCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'get_customer',
        [
          commandStep(
            'DB_GET_ONE_BY_ID',
            { object: 'customers', id: inserted.id },
            'found',
          ),
        ],
      );
      const found = (await actionsService.run(getCtx, {}, 'INTERNAL')) as {
        name: string;
      } | null;
      expect(found?.name).toBe('Alice');
    });

    it('DB_LIST returns rows up to the limit', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedFieldsOn(obj.id);
      await addColumnsOn(
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );

      const insertCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'seed_customers',
        [
          commandStep(
            'DB_INSERT',
            { object: 'customers', data: { email: 'a@x', name: 'A' } },
            'a',
          ),
          commandStep(
            'DB_INSERT',
            { object: 'customers', data: { email: 'b@x', name: 'B' } },
            'b',
          ),
        ],
      );
      await actionsService.run(insertCtx, {}, 'INTERNAL');

      const listCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'list_customers',
        [commandStep('DB_LIST', { object: 'customers' }, 'rows')],
      );
      const rows = (await actionsService.run(
        listCtx,
        {},
        'INTERNAL',
      )) as unknown[];
      expect(rows).toHaveLength(2);
    });

    it('silently drops unknown keys in DB_INSERT data', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedFieldsOn(obj.id);
      await addColumnsOn(
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );

      const insertCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'strip_unknown_insert',
        [
          commandStep(
            'DB_INSERT',
            {
              object: 'customers',
              data: { email: 'a@x', name: 'A', not_a_field: 'x' },
            },
            'inserted',
          ),
        ],
      );
      const inserted = (await actionsService.run(
        insertCtx,
        {},
        'INTERNAL',
      )) as Record<string, unknown>;
      expect(inserted.email).toBe('a@x');
      expect(inserted.name).toBe('A');
      // The unknown key is dropped — it never reaches the physical table.
      expect('not_a_field' in inserted).toBe(false);
    });

    it('rejects DB_INSERT missing a required field', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedFieldsOn(obj.id);
      await addColumnsOn(
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );

      const insertCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'incomplete_insert',
        [
          commandStep(
            'DB_INSERT',
            { object: 'customers', data: { email: 'a@x' } },
            'x',
          ),
        ],
      );
      await expect(
        actionsService.run(insertCtx, {}, 'INTERNAL'),
      ).rejects.toThrow(/Missing required fields/);
    });

    it('DB_INSERT silently drops keys whose field is not creatable', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedFieldsOn(obj.id);
      // Server-managed field — not settable by the client.
      await prisma.fieldDefinition.create({
        data: {
          objectId: obj.id,
          name: 'created_by',
          label: 'Created by',
          type: 'TEXT',
          isRequired: false,
          isNullable: true,
          isCreatable: false,
        },
      });
      await knex.testOnlyKnex.schema
        .withSchema(KnexService.prodSchemaNameFor(project.id))
        .alterTable(obj.pluralName, (table) => {
          table.text('email').notNullable();
          table.text('name').notNullable();
          table.text('created_by');
        });

      const insertCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'insert_with_spoof',
        [
          commandStep(
            'DB_INSERT',
            {
              object: 'customers',
              data: {
                email: 'a@x',
                name: 'A',
                created_by: 'hacker@evil.com',
              },
            },
            'inserted',
          ),
        ],
      );
      const inserted = (await actionsService.run(
        insertCtx,
        {},
        'INTERNAL',
      )) as Record<string, unknown>;
      // The client tried to spoof `created_by` but it was dropped silently.
      expect(inserted.email).toBe('a@x');
      expect(inserted.created_by).toBeNull();
    });
  });

  describe('DB_UPDATE', () => {
    async function seedCustomerFields(objectId: string) {
      await prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
          isNullable: false,
        },
      });
      await prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'name',
          label: 'Name',
          type: 'TEXT',
          isRequired: true,
          isNullable: false,
        },
      });
      await prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'sku',
          label: 'SKU',
          type: 'TEXT',
          isUpdatable: false, // set-once after create
          isRequired: false,
          isNullable: true,
        },
      });
    }

    async function addCustomerColumns(schemaName: string, pluralName: string) {
      await knex.testOnlyKnex.schema
        .withSchema(schemaName)
        .alterTable(pluralName, (table) => {
          table.text('email').notNullable();
          table.text('name').notNullable();
          table.text('sku');
        });
    }

    it('updates a subset of fields; unknown and non-updatable keys are dropped', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomerFields(obj.id);
      await addCustomerColumns(
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );

      const insertCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'insert_for_update',
        [
          commandStep(
            'DB_INSERT',
            {
              object: 'customers',
              data: { email: 'a@x', name: 'A', sku: 'sku-001' },
            },
            'created',
          ),
        ],
      );
      const inserted = (await actionsService.run(
        insertCtx,
        {},
        'INTERNAL',
      )) as {
        id: string;
      };

      const updateCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'update_customer',
        [
          commandStep(
            'DB_UPDATE',
            {
              object: 'customers',
              id: inserted.id,
              data: {
                name: 'A renamed',
                sku: 'sku-002', // non-updatable — dropped
                not_a_field: 'x', // unknown — dropped
              },
            },
            'updated',
          ),
        ],
      );
      const updated = (await actionsService.run(
        updateCtx,
        {},
        'INTERNAL',
      )) as Record<string, unknown>;
      expect(updated.name).toBe('A renamed');
      expect(updated.sku).toBe('sku-001'); // not overwritten
      expect('not_a_field' in updated).toBe(false);
    });

    it('throws CommandError when row not found', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedCustomerFields(obj.id);
      await addCustomerColumns(
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );

      const updateCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'update_missing',
        [
          commandStep(
            'DB_UPDATE',
            {
              object: 'customers',
              id: '00000000-0000-4000-8000-000000000000',
              data: { name: 'A' },
            },
            'updated',
          ),
        ],
      );
      await expect(
        actionsService.run(updateCtx, {}, 'INTERNAL'),
      ).rejects.toThrow(/Row not found/);
    });
  });

  describe('DB_DELETE', () => {
    async function seedMinimal(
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
        },
      });
      await knex.testOnlyKnex.schema
        .withSchema(schemaName)
        .alterTable(pluralName, (table) => {
          table.text('email').notNullable();
        });
    }

    it('deletes a row by id and returns the deleted record', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedMinimal(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );

      const insertCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'insert_for_delete',
        [
          commandStep(
            'DB_INSERT',
            { object: 'customers', data: { email: 'a@x' } },
            'created',
          ),
        ],
      );
      const inserted = (await actionsService.run(
        insertCtx,
        {},
        'INTERNAL',
      )) as {
        id: string;
      };

      const deleteCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'delete_customer',
        [
          commandStep(
            'DB_DELETE',
            { object: 'customers', id: inserted.id },
            'deleted',
          ),
        ],
      );
      const deleted = (await actionsService.run(
        deleteCtx,
        {},
        'INTERNAL',
      )) as Record<string, unknown>;
      expect(deleted.id).toBe(inserted.id);
      expect(deleted.email).toBe('a@x');

      // Confirm the row is gone.
      const getCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'get_gone_customer',
        [
          commandStep(
            'DB_GET_ONE_BY_ID',
            { object: 'customers', id: inserted.id },
            'found',
            { throwIfMissing: false },
          ),
        ],
      );
      const found = await actionsService.run(getCtx, {}, 'INTERNAL');
      expect(found).toBeNull();
    });

    it('throws CommandError when row not found', async () => {
      const { project, obj, projectCtx } = await setup(
        dbManager,
        actionsService,
      );
      await seedMinimal(
        obj.id,
        KnexService.prodSchemaNameFor(project.id),
        obj.pluralName,
      );

      const deleteCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'delete_missing',
        [
          commandStep(
            'DB_DELETE',
            {
              object: 'customers',
              id: '00000000-0000-4000-8000-000000000000',
            },
            'deleted',
          ),
        ],
      );
      await expect(
        actionsService.run(deleteCtx, {}, 'INTERNAL'),
      ).rejects.toThrow(/Row not found/);
    });

    it('throws FK_VIOLATION when another row references the record', async () => {
      const {
        project,
        obj: customersObj,
        projectCtx,
      } = await setup(dbManager, actionsService);
      const schema = KnexService.prodSchemaNameFor(project.id);

      const ordersObj = await dbManager.createObject(project.id, {
        name: 'order',
        pluralName: 'orders',
      });

      await prisma.fieldDefinition.create({
        data: {
          objectId: ordersObj.id,
          name: 'customer_id',
          label: 'Customer',
          type: 'UUID',
          isNullable: true,
          relatesTo: customersObj.pluralName,
        },
      });

      await knex.testOnlyKnex.schema
        .withSchema(schema)
        .alterTable(ordersObj.pluralName, (table) => {
          table.uuid('customer_id').nullable();
          table
            .foreign(
              'customer_id',
              `${ordersObj.pluralName}_customer_id_foreign`,
            )
            .references('id')
            .inTable(`${schema}.${customersObj.pluralName}`)
            .onDelete('RESTRICT');
        });

      const [customer] = (await knex
        .testOnlyKnex(`${schema}.${customersObj.pluralName}`)
        .insert({
          id: knex.testOnlyKnex.raw('gen_random_uuid()'),
          created_at: knex.testOnlyKnex.raw('now()'),
          updated_at: knex.testOnlyKnex.raw('now()'),
        })
        .returning<{ id: string }[]>('id')) as [{ id: string }];

      await knex.testOnlyKnex(`${schema}.${ordersObj.pluralName}`).insert({
        id: knex.testOnlyKnex.raw('gen_random_uuid()'),
        created_at: knex.testOnlyKnex.raw('now()'),
        updated_at: knex.testOnlyKnex.raw('now()'),
        customer_id: customer.id,
      });

      const deleteCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'delete_referenced_customer',
        [
          commandStep(
            'DB_DELETE',
            { object: customersObj.pluralName, id: customer.id },
            'deleted',
          ),
        ],
      );
      await expect(
        actionsService.run(deleteCtx, {}, 'INTERNAL'),
      ).rejects.toThrow(/FK_VIOLATION|foreign key/i);
    });

    it('allows delete after the referencing row is removed', async () => {
      const {
        project,
        obj: customersObj,
        projectCtx,
      } = await setup(dbManager, actionsService);
      const schema = KnexService.prodSchemaNameFor(project.id);

      const ordersObj = await dbManager.createObject(project.id, {
        name: 'order',
        pluralName: 'orders',
      });
      await prisma.fieldDefinition.create({
        data: {
          objectId: ordersObj.id,
          name: 'customer_id',
          label: 'Customer',
          type: 'UUID',
          isNullable: true,
          relatesTo: customersObj.pluralName,
        },
      });
      await knex.testOnlyKnex.schema
        .withSchema(schema)
        .alterTable(ordersObj.pluralName, (table) => {
          table.uuid('customer_id').nullable();
          table
            .foreign(
              'customer_id',
              `${ordersObj.pluralName}_customer_id_foreign`,
            )
            .references('id')
            .inTable(`${schema}.${customersObj.pluralName}`)
            .onDelete('RESTRICT');
        });

      const [customer] = (await knex
        .testOnlyKnex(`${schema}.${customersObj.pluralName}`)
        .insert({
          id: knex.testOnlyKnex.raw('gen_random_uuid()'),
          created_at: knex.testOnlyKnex.raw('now()'),
          updated_at: knex.testOnlyKnex.raw('now()'),
        })
        .returning<{ id: string }[]>('id')) as [{ id: string }];

      const [order] = (await knex
        .testOnlyKnex(`${schema}.${ordersObj.pluralName}`)
        .insert({
          id: knex.testOnlyKnex.raw('gen_random_uuid()'),
          created_at: knex.testOnlyKnex.raw('now()'),
          updated_at: knex.testOnlyKnex.raw('now()'),
          customer_id: customer.id,
        })
        .returning<{ id: string }[]>('id')) as [{ id: string }];

      await knex
        .testOnlyKnex(`${schema}.${ordersObj.pluralName}`)
        .where({ id: order.id })
        .delete();

      const deleteCtx = await createActionCtx(
        actionsService,
        projectCtx,
        'delete_free_customer',
        [
          commandStep(
            'DB_DELETE',
            { object: customersObj.pluralName, id: customer.id },
            'deleted',
          ),
        ],
      );
      const deleted = (await actionsService.run(deleteCtx, {}, 'INTERNAL')) as {
        id: string;
      };
      expect(deleted.id).toBe(customer.id);
    });
  });

  describe('object:<X> input payload validation', () => {
    async function seedCustomerFields(objectId: string) {
      await prisma.fieldDefinition.createMany({
        data: [
          {
            objectId,
            name: 'email',
            label: 'Email',
            type: 'TEXT',
            isRequired: true,
            isNullable: false,
          },
          {
            objectId,
            name: 'age',
            label: 'Age',
            type: 'NUMBER',
            isRequired: false,
            isNullable: true,
          },
        ],
      });
    }

    async function createObjectPayloadAction(
      projectCtx: ProjectResourceContext,
      name: string,
      type: 'object:customers' | 'partial:customers' = 'object:customers',
    ): Promise<ActionResourceContext> {
      const action = await actionsService.create(projectCtx, {
        name,
        inputs: [{ name: 'payload', type }],
        steps: [],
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

    it('accepts known keys of correct types with required field present', async () => {
      const { obj, projectCtx } = await setup(dbManager, actionsService);
      await seedCustomerFields(obj.id);
      const ctx = await createObjectPayloadAction(projectCtx, 'accept_ok');
      await expect(
        actionsService.run(
          ctx,
          { payload: { email: 'a@x', age: 30 } },
          'INTERNAL',
        ),
      ).resolves.toBeUndefined();
    });

    it('rejects a known key with the wrong primitive type', async () => {
      const { obj, projectCtx } = await setup(dbManager, actionsService);
      await seedCustomerFields(obj.id);
      const ctx = await createObjectPayloadAction(
        projectCtx,
        'reject_bad_type',
      );
      await expect(
        actionsService.run(ctx, { payload: { email: 123 } }, 'INTERNAL'),
      ).rejects.toThrow();
    });

    it('allows unknown keys (commands filter downstream)', async () => {
      const { obj, projectCtx } = await setup(dbManager, actionsService);
      await seedCustomerFields(obj.id);
      const ctx = await createObjectPayloadAction(projectCtx, 'allow_unknown');
      await expect(
        actionsService.run(
          ctx,
          {
            payload: { email: 'a@x', not_a_field: 'x' },
          },
          'INTERNAL',
        ),
      ).resolves.toBeUndefined();
    });

    it('rejects object:<X> payload missing a required field', async () => {
      const { obj, projectCtx } = await setup(dbManager, actionsService);
      await seedCustomerFields(obj.id);
      const ctx = await createObjectPayloadAction(
        projectCtx,
        'reject_missing_required',
      );
      await expect(
        actionsService.run(ctx, { payload: { age: 30 } }, 'INTERNAL'),
      ).rejects.toThrow();
    });

    it('partial:<X> accepts a payload missing required fields', async () => {
      const { obj, projectCtx } = await setup(dbManager, actionsService);
      await seedCustomerFields(obj.id);
      const ctx = await createObjectPayloadAction(
        projectCtx,
        'partial_accepts_missing',
        'partial:customers',
      );
      await expect(
        actionsService.run(ctx, { payload: { age: 30 } }, 'INTERNAL'),
      ).resolves.toBeUndefined();
    });

    it('partial:<X> still rejects a known key with wrong type', async () => {
      const { obj, projectCtx } = await setup(dbManager, actionsService);
      await seedCustomerFields(obj.id);
      const ctx = await createObjectPayloadAction(
        projectCtx,
        'partial_rejects_bad_type',
        'partial:customers',
      );
      await expect(
        actionsService.run(ctx, { payload: { email: 123 } }, 'INTERNAL'),
      ).rejects.toThrow();
    });

    it('allows null for nullable fields, rejects null for non-nullable', async () => {
      const { obj, projectCtx } = await setup(dbManager, actionsService);
      await seedCustomerFields(obj.id);
      const ctx = await createObjectPayloadAction(projectCtx, 'nullability');
      await expect(
        actionsService.run(
          ctx,
          { payload: { email: 'a@x', age: null } },
          'INTERNAL',
        ),
      ).resolves.toBeUndefined();
      await expect(
        actionsService.run(ctx, { payload: { email: null } }, 'INTERNAL'),
      ).rejects.toThrow();
    });
  });
});
