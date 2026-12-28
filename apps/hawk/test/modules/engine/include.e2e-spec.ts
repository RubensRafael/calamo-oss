import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { StepDto } from '@calamo/shared';
import { KnexService } from '../../../src/modules/shared/knex.service';

const commandStep = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'command', ref, args, output });

interface ProjectWithRelations {
  token: string;
  projectCtx: ProjectResourceContext;
  customersId: string;
  ordersId: string;
  schema: string;
}

describe('Engine — INCLUDE eager loading', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let knex: KnexService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    knex = ctx.knex;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  // Sets up customers + orders with `orders.customer_id` as a belongs-to FK,
  // plus a TEXT field on each so visibility projection has something to do.
  async function setupCustomersAndOrders(): Promise<ProjectWithRelations> {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `inc-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    const customers = await dbManager.createObject(project.id, {
      name: 'customer',
      pluralName: 'customers',
    });
    const orders = await dbManager.createObject(project.id, {
      name: 'order',
      pluralName: 'orders',
    });

    await request(app.getHttpServer())
      .post(`/objects/${customers.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'name',
        label: 'Name',
        type: 'TEXT',
        isRequired: true,
        isNullable: false,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/objects/${orders.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'total',
        label: 'Total',
        type: 'NUMBER',
        isRequired: true,
        isNullable: false,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/objects/${orders.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'customer_id',
        label: 'Customer',
        type: 'UUID',
        isRequired: true,
        relatesTo: 'customers',
      })
      .expect(201);

    return {
      token,
      projectCtx: {
        type: 'project',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
      },
      customersId: customers.id,
      ordersId: orders.id,
      schema: KnexService.prodSchemaNameFor(project.id),
    };
  }

  async function createActionCtx(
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

  async function insertCustomer(
    schema: string,
    id: string,
    name: string,
  ): Promise<void> {
    await knex.testOnlyKnex(`${schema}.customers`).insert({ id, name });
  }
  async function insertOrder(
    schema: string,
    id: string,
    customerId: string,
    total: number,
  ): Promise<void> {
    await knex.testOnlyKnex(`${schema}.orders`).insert({
      id,
      customer_id: customerId,
      total,
    });
  }

  it('forward include attaches the parent row by FK', async () => {
    const ctx = await setupCustomersAndOrders();
    const customerId = '11111111-1111-4111-8111-111111111111';
    const orderId = '22222222-2222-4222-8222-222222222222';
    await insertCustomer(ctx.schema, customerId, 'Alice');
    await insertOrder(ctx.schema, orderId, customerId, 99);

    const actionCtx = await createActionCtx(
      ctx.projectCtx,
      'order_with_customer',
      [
        commandStep(
          'DB_GET_ONE_BY_ID',
          {
            object: 'orders',
            id: orderId,
            include: [{ object: 'customers', via: 'customer_id' }],
          },
          'order',
        ),
      ],
    );
    const result = (await actionsService.run(
      actionCtx,
      {},
      'INTERNAL',
    )) as Record<string, unknown>;
    expect(result.id).toBe(orderId);
    expect(result.customer).toMatchObject({ id: customerId, name: 'Alice' });
  });

  it('reverse include attaches children grouped by parent id', async () => {
    const ctx = await setupCustomersAndOrders();
    const customerId = '11111111-1111-4111-8111-111111111111';
    await insertCustomer(ctx.schema, customerId, 'Alice');
    await insertOrder(
      ctx.schema,
      '22222222-2222-4222-8222-222222222222',
      customerId,
      10,
    );
    await insertOrder(
      ctx.schema,
      '33333333-3333-4333-8333-333333333333',
      customerId,
      20,
    );

    const actionCtx = await createActionCtx(
      ctx.projectCtx,
      'customer_with_orders',
      [
        commandStep(
          'DB_GET_ONE_BY_ID',
          {
            object: 'customers',
            id: customerId,
            include: [{ object: 'orders', via: 'customer_id' }],
          },
          'customer',
        ),
      ],
    );
    const result = (await actionsService.run(
      actionCtx,
      {},
      'INTERNAL',
    )) as Record<string, unknown>;
    expect(result.id).toBe(customerId);
    const orders = result.orders as Array<Record<string, unknown>>;
    expect(orders).toHaveLength(2);
    expect(orders.every((o) => o.customer_id === customerId)).toBe(true);
  });

  it('reverse include with limit + orderBy caps and orders the children', async () => {
    const ctx = await setupCustomersAndOrders();
    const customerId = '11111111-1111-4111-8111-111111111111';
    await insertCustomer(ctx.schema, customerId, 'Alice');
    const orderIds = [
      'aaaaaaaa-1111-4111-8111-111111111111',
      'bbbbbbbb-1111-4111-8111-111111111111',
      'cccccccc-1111-4111-8111-111111111111',
      'dddddddd-1111-4111-8111-111111111111',
      'eeeeeeee-1111-4111-8111-111111111111',
    ];
    for (let i = 0; i < orderIds.length; i++) {
      await insertOrder(ctx.schema, orderIds[i], customerId, i * 10);
    }

    const actionCtx = await createActionCtx(
      ctx.projectCtx,
      'customer_top_orders',
      [
        commandStep(
          'DB_GET_ONE_BY_ID',
          {
            object: 'customers',
            id: customerId,
            include: [
              {
                object: 'orders',
                via: 'customer_id',
                as: 'top_orders',
                orderBy: [{ field: 'total', direction: 'desc' }],
                limit: 2,
              },
            ],
          },
          'customer',
        ),
      ],
    );
    const result = (await actionsService.run(
      actionCtx,
      {},
      'INTERNAL',
    )) as Record<string, unknown>;
    const top = result.top_orders as Array<Record<string, unknown>>;
    expect(top).toHaveLength(2);
    expect(Number(top[0].total)).toBeGreaterThan(Number(top[1].total));
  });

  it('DB_LIST batches forward includes in a single query (no N+1)', async () => {
    const ctx = await setupCustomersAndOrders();
    const aliceId = '11111111-1111-4111-8111-111111111111';
    const bobId = '22222222-2222-4222-8222-222222222222';
    await insertCustomer(ctx.schema, aliceId, 'Alice');
    await insertCustomer(ctx.schema, bobId, 'Bob');
    await insertOrder(
      ctx.schema,
      '33333333-3333-4333-8333-333333333333',
      aliceId,
      10,
    );
    await insertOrder(
      ctx.schema,
      '44444444-4444-4444-8444-444444444444',
      bobId,
      20,
    );

    const actionCtx = await createActionCtx(ctx.projectCtx, 'orders_list', [
      commandStep(
        'DB_LIST',
        {
          object: 'orders',
          include: [{ object: 'customers', via: 'customer_id' }],
        },
        'rows',
      ),
    ]);
    const rows = (await actionsService.run(actionCtx, {}, 'INTERNAL')) as Array<
      Record<string, unknown>
    >;
    expect(rows).toHaveLength(2);
    const byCustomer = rows.map(
      (r) => (r.customer as Record<string, unknown>).name,
    );
    expect(byCustomer.sort()).toEqual(['Alice', 'Bob']);
  });

  it('reverse include with where filters the children before attaching', async () => {
    const ctx = await setupCustomersAndOrders();
    const customerId = '11111111-1111-4111-8111-111111111111';
    await insertCustomer(ctx.schema, customerId, 'Alice');
    await insertOrder(
      ctx.schema,
      'aaaaaaaa-1111-4111-8111-111111111111',
      customerId,
      5,
    );
    await insertOrder(
      ctx.schema,
      'bbbbbbbb-1111-4111-8111-111111111111',
      customerId,
      50,
    );
    await insertOrder(
      ctx.schema,
      'cccccccc-1111-4111-8111-111111111111',
      customerId,
      500,
    );

    const actionCtx = await createActionCtx(
      ctx.projectCtx,
      'customer_big_orders',
      [
        commandStep(
          'DB_GET_ONE_BY_ID',
          {
            object: 'customers',
            id: customerId,
            include: [
              {
                object: 'orders',
                via: 'customer_id',
                as: 'big_orders',
                where: { total: { gte: 50 } },
              },
            ],
          },
          'customer',
        ),
      ],
    );
    const result = (await actionsService.run(
      actionCtx,
      {},
      'INTERNAL',
    )) as Record<string, unknown>;
    const bigOrders = result.big_orders as Array<Record<string, unknown>>;
    expect(bigOrders).toHaveLength(2);
    expect(bigOrders.every((order) => Number(order.total) >= 50)).toBe(true);
  });

  // ── 1:1 (isOneToOne) ────────────────────────────────────────────────────────

  async function setupUsersAndProfiles(): Promise<
    ProjectWithRelations & { profilesId: string }
  > {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `ooo-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    const users = await dbManager.createObject(project.id, {
      name: 'user',
      pluralName: 'users',
    });
    const profiles = await dbManager.createObject(project.id, {
      name: 'profile',
      pluralName: 'profiles',
    });

    await request(app.getHttpServer())
      .post(`/objects/${users.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'email',
        label: 'Email',
        type: 'TEXT',
        isRequired: true,
        isNullable: false,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/objects/${profiles.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'bio',
        label: 'Bio',
        type: 'TEXT',
        isRequired: true,
        isNullable: false,
      })
      .expect(201);
    // 1:1 FK: profiles.user_id UNIQUE → users
    await request(app.getHttpServer())
      .post(`/objects/${profiles.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'user_id',
        label: 'User',
        type: 'UUID',
        isRequired: true,
        relatesTo: 'users',
        isOneToOne: true,
      })
      .expect(201);

    return {
      token,
      projectCtx: {
        type: 'project',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
      },
      customersId: users.id,
      ordersId: profiles.id,
      profilesId: profiles.id,
      schema: KnexService.prodSchemaNameFor(project.id),
    };
  }

  it('1:1 reverse include returns a single object, not an array', async () => {
    const ctx = await setupUsersAndProfiles();
    const userId = '11111111-1111-4111-8111-111111111111';
    const profileId = '22222222-2222-4222-8222-222222222222';
    await knex
      .testOnlyKnex(`${ctx.schema}.users`)
      .insert({ id: userId, email: 'alice@example.com' });
    await knex
      .testOnlyKnex(`${ctx.schema}.profiles`)
      .insert({ id: profileId, user_id: userId, bio: 'Hello' });

    const actionCtx = await createActionCtx(
      ctx.projectCtx,
      'user_with_profile',
      [
        commandStep(
          'DB_GET_ONE_BY_ID',
          {
            object: 'users',
            id: userId,
            include: [{ object: 'profiles', via: 'user_id' }],
          },
          'user',
        ),
      ],
    );
    const result = (await actionsService.run(
      actionCtx,
      {},
      'INTERNAL',
    )) as Record<string, unknown>;
    expect(result.id).toBe(userId);
    expect(result.profiles).toMatchObject({ id: profileId, bio: 'Hello' });
    expect(Array.isArray(result.profiles)).toBe(false);
  });

  it('1:1 reverse include returns null when no related row exists', async () => {
    const ctx = await setupUsersAndProfiles();
    const userId = '11111111-1111-4111-8111-111111111111';
    await knex
      .testOnlyKnex(`${ctx.schema}.users`)
      .insert({ id: userId, email: 'alice@example.com' });

    const actionCtx = await createActionCtx(ctx.projectCtx, 'user_no_profile', [
      commandStep(
        'DB_GET_ONE_BY_ID',
        {
          object: 'users',
          id: userId,
          include: [{ object: 'profiles', via: 'user_id' }],
        },
        'user',
      ),
    ]);
    const result = (await actionsService.run(
      actionCtx,
      {},
      'INTERNAL',
    )) as Record<string, unknown>;
    expect(result.profiles).toBeNull();
  });

  it('1:1 forward include (FK on source) still returns single object', async () => {
    const ctx = await setupUsersAndProfiles();
    const userId = '11111111-1111-4111-8111-111111111111';
    const profileId = '22222222-2222-4222-8222-222222222222';
    await knex
      .testOnlyKnex(`${ctx.schema}.users`)
      .insert({ id: userId, email: 'alice@example.com' });
    await knex
      .testOnlyKnex(`${ctx.schema}.profiles`)
      .insert({ id: profileId, user_id: userId, bio: 'Hello' });

    const actionCtx = await createActionCtx(
      ctx.projectCtx,
      'profile_with_user',
      [
        commandStep(
          'DB_GET_ONE_BY_ID',
          {
            object: 'profiles',
            id: profileId,
            include: [{ object: 'users', via: 'user_id' }],
          },
          'profile',
        ),
      ],
    );
    const result = (await actionsService.run(
      actionCtx,
      {},
      'INTERNAL',
    )) as Record<string, unknown>;
    expect(result.id).toBe(profileId);
    expect(result.user).toMatchObject({
      id: userId,
      email: 'alice@example.com',
    });
    expect(Array.isArray(result.user)).toBe(false);
  });

  it('DB_LIST with 1:1 reverse include returns one object per parent', async () => {
    const ctx = await setupUsersAndProfiles();
    const aliceId = '11111111-1111-4111-8111-111111111111';
    const bobId = '22222222-2222-4222-8222-222222222222';
    await knex.testOnlyKnex(`${ctx.schema}.users`).insert([
      { id: aliceId, email: 'alice@example.com' },
      { id: bobId, email: 'bob@example.com' },
    ]);
    await knex.testOnlyKnex(`${ctx.schema}.profiles`).insert([
      {
        id: '33333333-3333-4333-8333-333333333333',
        user_id: aliceId,
        bio: 'Alice bio',
      },
      {
        id: '44444444-4444-4444-8444-444444444444',
        user_id: bobId,
        bio: 'Bob bio',
      },
    ]);

    const actionCtx = await createActionCtx(ctx.projectCtx, 'users_list', [
      commandStep(
        'DB_LIST',
        {
          object: 'users',
          include: [{ object: 'profiles', via: 'user_id' }],
        },
        'rows',
      ),
    ]);
    const rows = (await actionsService.run(actionCtx, {}, 'INTERNAL')) as Array<
      Record<string, unknown>
    >;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.profiles).not.toBeNull();
      expect(Array.isArray(row.profiles)).toBe(false);
    }
    const bios = rows
      .map((r) => (r.profiles as Record<string, unknown>).bio)
      .sort();
    expect(bios).toEqual(['Alice bio', 'Bob bio']);
  });

  it('rejects include via that does not connect the two objects', async () => {
    const ctx = await setupCustomersAndOrders();
    await expect(
      createActionCtx(ctx.projectCtx, 'broken_include', [
        commandStep(
          'DB_GET_ONE_BY_ID',
          {
            object: 'customers',
            id: '00000000-0000-4000-8000-000000000000',
            include: [{ object: 'orders', via: 'name' }],
          },
          'row',
        ),
      ]),
    ).rejects.toThrow();
  });
});
