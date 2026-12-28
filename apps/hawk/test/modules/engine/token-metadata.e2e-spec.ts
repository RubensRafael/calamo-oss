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
import type { Knex } from 'knex';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

const cmd = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'command', ref, args, output });

describe('Engine — ref.token.metadata.*', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  async function setupProject() {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `tkm-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    const obj = await dbManager.createObject(project.id, {
      name: 'order',
      pluralName: 'orders',
    });
    const projectCtx: ProjectResourceContext = {
      type: 'project',
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
    const schema = KnexService.prodSchemaNameFor(project.id);
    return { team, project, obj, projectCtx, schema };
  }

  async function addTextField(
    objectId: string,
    schema: string,
    pluralName: string,
    fieldName: string,
    isRequired = true,
    isNullable = false,
  ) {
    await prisma.fieldDefinition.create({
      data: {
        objectId,
        name: fieldName,
        label: fieldName,
        type: 'TEXT',
        isRequired,
        isNullable,
      },
    });
    await dbManager['knex'].testOnlyKnex.schema
      .withSchema(schema)
      .alterTable(pluralName, (t: Knex.AlterTableBuilder) => {
        const col = t.text(fieldName);
        if (isRequired && !isNullable) col.notNullable();
        else col.nullable();
      });
  }

  async function action(
    projectCtx: ProjectResourceContext,
    name: string,
    steps: StepDto[],
  ): Promise<ActionResourceContext> {
    const a = await actionsService.create(projectCtx, {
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
      actionId: a.id,
      actionName: a.name,
    };
  }

  // ── Tests ──────────────────────────────────────────────────────────────────

  it('ref.token.metadata.* resolves to the token metadata value at runtime', async () => {
    const { obj, projectCtx, schema } = await setupProject();
    await addTextField(obj.id, schema, 'orders', 'label');

    // Action echoes the token metadata value via STR_CONCAT
    const ctx = await action(projectCtx, 'echo_meta', [
      cmd(
        'STR_CONCAT',
        {
          text1: 'ref.token.metadata.userId',
          text2: 'order',
          separator: '-',
        },
        'label',
      ),
    ]);

    const result = await actionsService.run(ctx, {}, 'INTERNAL', undefined, {
      userId: 'user-42',
      role: 'customer',
    });
    expect(result).toBe('user-42-order');
  });

  it('ref.token.metadata.* resolves to undefined when no token — commands that require TEXT reject it', async () => {
    const { projectCtx } = await setupProject();
    const ctx = await action(projectCtx, 'echo_null', [
      cmd(
        'STR_CONCAT',
        { text1: 'ref.token.metadata.userId', text2: 'suffix' },
        'out',
      ),
    ]);

    // token is null → path resolves to undefined → STR_CONCAT zText schema rejects it
    await expect(
      actionsService.run(ctx, {}, 'INTERNAL', undefined, undefined),
    ).rejects.toThrow();
  });

  it('ref.token.metadata.* filters DB_LIST by user-owned records', async () => {
    const { obj, projectCtx, schema } = await setupProject();
    await addTextField(obj.id, schema, 'orders', 'title');
    await addTextField(obj.id, schema, 'orders', 'user_id');

    // Seed: two orders for user-1, one for user-2
    const knex = dbManager['knex'];
    await knex.testOnlyKnex(`${schema}.orders`).insert([
      {
        id: '11111111-1111-4111-8111-111111111111',
        title: 'Alpha',
        user_id: 'user-1',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        title: 'Beta',
        user_id: 'user-1',
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        title: 'Gamma',
        user_id: 'user-2',
      },
    ]);

    const ctx = await action(projectCtx, 'my_orders', [
      cmd(
        'DB_LIST',
        {
          object: 'orders',
          where: { user_id: { eq: 'ref.token.metadata.userId' } },
        },
        'rows',
      ),
    ]);

    const rows = (await actionsService.run(ctx, {}, 'INTERNAL', undefined, {
      userId: 'user-1',
    })) as Array<Record<string, unknown>>;

    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.user_id === 'user-1')).toBe(true);
  });

  it('ref.token.metadata.* in DB_INSERT sets field from token', async () => {
    const { obj, projectCtx, schema } = await setupProject();
    await addTextField(obj.id, schema, 'orders', 'title');
    await addTextField(obj.id, schema, 'orders', 'created_by');

    const ctx = await action(projectCtx, 'create_order', [
      cmd(
        'DB_INSERT',
        {
          object: 'orders',
          data: {
            title: 'New order',
            created_by: 'ref.token.metadata.userId',
          },
        },
        'row',
      ),
    ]);

    const row = (await actionsService.run(ctx, {}, 'INTERNAL', undefined, {
      userId: 'user-99',
    })) as Record<string, unknown>;

    expect(row.created_by).toBe('user-99');
    expect(row.title).toBe('New order');
  });

  it('nested ref.token.metadata path resolves deeply', async () => {
    const { projectCtx } = await setupProject();
    const ctx = await action(projectCtx, 'echo_nested', [
      cmd(
        'STR_CONCAT',
        {
          text1: 'ref.token.metadata.address.city',
          text2: '',
        },
        'city',
      ),
    ]);

    const result = await actionsService.run(ctx, {}, 'INTERNAL', undefined, {
      address: { city: 'São Paulo', country: 'BR' },
    });
    expect(result).toBe('São Paulo');
  });

  it('multiple ref.token.metadata fields in one action', async () => {
    const { obj, projectCtx, schema } = await setupProject();
    await addTextField(obj.id, schema, 'orders', 'owner_id');
    await addTextField(obj.id, schema, 'orders', 'owner_role');

    const ctx = await action(projectCtx, 'tagged_insert', [
      cmd(
        'DB_INSERT',
        {
          object: 'orders',
          data: {
            owner_id: 'ref.token.metadata.userId',
            owner_role: 'ref.token.metadata.role',
          },
        },
        'row',
      ),
    ]);

    const row = (await actionsService.run(ctx, {}, 'INTERNAL', undefined, {
      userId: 'u-7',
      role: 'admin',
    })) as Record<string, unknown>;

    expect(row.owner_id).toBe('u-7');
    expect(row.owner_role).toBe('admin');
  });

  it('ref.token.metadata.* and ref.inputs.* can be mixed in the same action', async () => {
    const { projectCtx } = await setupProject();
    const a = await actionsService.create(projectCtx, {
      name: 'mixed_refs',
      inputs: [{ name: 'suffix', type: 'TEXT' }],
      steps: [
        cmd(
          'STR_CONCAT',
          {
            text1: 'ref.token.metadata.userId',
            text2: 'ref.inputs.suffix',
            separator: '-',
          },
          'result',
        ),
      ],
    });
    const ctx: ActionResourceContext = {
      type: 'action',
      teamId: projectCtx.teamId,
      projectId: projectCtx.projectId,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
      actionId: a.id,
      actionName: a.name,
    };

    const result = await actionsService.run(
      ctx,
      { suffix: 'session' },
      'INTERNAL',
      undefined,
      { userId: 'alice' },
    );
    expect(result).toBe('alice-session');
  });

  it('ref.token.metadata.* used in DB_LIST where + DB_GET_ONE_BY_ID chain', async () => {
    const { obj, projectCtx, schema } = await setupProject();
    await addTextField(obj.id, schema, 'orders', 'title');
    await addTextField(obj.id, schema, 'orders', 'user_id');

    const knex = dbManager['knex'];
    const orderId = '44444444-4444-4444-8444-444444444444';
    await knex.testOnlyKnex(`${schema}.orders`).insert([
      { id: orderId, title: 'My Order', user_id: 'owner-1' },
      {
        id: '55555555-5555-4555-8555-555555555555',
        title: 'Other',
        user_id: 'owner-2',
      },
    ]);

    // Step 1: list user's orders, step 2: get first one by ID
    const ctx = await action(projectCtx, 'first_order', [
      cmd(
        'DB_LIST',
        {
          object: 'orders',
          where: { user_id: { eq: 'ref.token.metadata.userId' } },
          orderBy: [{ field: 'title', direction: 'asc' }],
          limit: 1,
        },
        'rows',
      ),
      cmd(
        'DB_GET_ONE_BY_ID',
        {
          object: 'orders',
          id: 'ref.outputs.rows.0.id',
        },
        'order',
      ),
    ]);

    const order = (await actionsService.run(ctx, {}, 'INTERNAL', undefined, {
      userId: 'owner-1',
    })) as Record<string, unknown>;

    expect(order.id).toBe(orderId);
    expect(order.user_id).toBe('owner-1');
  });
});
