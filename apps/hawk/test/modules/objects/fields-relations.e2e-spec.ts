import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';
import type { Knex } from 'knex';

interface FieldResponseBody {
  id: string;
  relatesTo: string | null;
}

describe('Fields E2E — relations (relatesTo + FK)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;
  let knex: Knex;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
    knex = ctx.knex.testOnlyKnex;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function fkConstraintCount(
    schema: string,
    table: string,
    column: string,
  ): Promise<number> {
    const rows = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT COUNT(*)::bigint AS count
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
       WHERE tc.constraint_type = 'FOREIGN KEY'
         AND tc.table_schema = $1
         AND tc.table_name = $2
         AND kcu.column_name = $3`,
      schema,
      table,
      column,
    );
    return Number(rows[0]?.count ?? 0);
  }

  async function setupTwoObjects() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `rel-${Math.random().toString(36).slice(2, 8)}`,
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
    return {
      token,
      project,
      customers,
      orders,
      schema: KnexService.prodSchemaNameFor(project.id),
    };
  }

  it('creates a relation field and emits a Postgres FK constraint', async () => {
    const { token, orders, schema } = await setupTwoObjects();

    const res = await request(app.getHttpServer())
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

    expect((res.body as FieldResponseBody).relatesTo).toBe('customers');
    const count = await fkConstraintCount(schema, 'orders', 'customer_id');
    expect(count).toBe(1);
  });

  it('rejects relatesTo on a non-UUID field', async () => {
    const { token, orders } = await setupTwoObjects();

    await request(app.getHttpServer())
      .post(`/objects/${orders.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'customer_label',
        label: 'Customer',
        type: 'TEXT',
        isRequired: true,
        relatesTo: 'customers',
      })
      .expect(400);
  });

  it('rejects relatesTo pointing at an unknown plural', async () => {
    const { token, orders } = await setupTwoObjects();

    await request(app.getHttpServer())
      .post(`/objects/${orders.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'phantom_id',
        label: 'Phantom',
        type: 'UUID',
        isRequired: true,
        relatesTo: 'phantoms',
      })
      .expect(400);
  });

  it('blocks inserting a row with a dangling FK reference', async () => {
    const { token, orders, schema } = await setupTwoObjects();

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

    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "${schema}"."orders" (id, customer_id) VALUES ($1, $2)`,
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222', // no matching customer row
      ),
    ).rejects.toMatchObject({ code: 'P2010' }); // Prisma raw query wraps PG error
    // (P2010 = "Raw query failed"; actual PG code 23503 nested inside)
  });

  it('blocks deleting a row that is referenced by a child', async () => {
    const { token, orders, schema } = await setupTwoObjects();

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

    const customerId = '11111111-1111-4111-8111-111111111111';
    const orderId = '22222222-2222-4222-8222-222222222222';
    await knex(`${schema}.customers`).insert({ id: customerId });
    await knex(`${schema}.orders`).insert({
      id: orderId,
      customer_id: customerId,
    });

    await expect(
      knex(`${schema}.customers`).where({ id: customerId }).delete(),
    ).rejects.toThrow();
  });

  it('exposes relatesTo in the GET fields response', async () => {
    const { token, orders } = await setupTwoObjects();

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

    const res = await request(app.getHttpServer())
      .get(`/objects/${orders.id}/fields`)
      .set(authAs(token))
      .expect(200);

    const fields = res.body as Array<FieldResponseBody & { name: string }>;
    const fk = fields.find((f) => f.name === 'customer_id');
    expect(fk?.relatesTo).toBe('customers');
  });
});
