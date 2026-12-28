import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

interface FieldResponseBody {
  id: string;
  isUnique: boolean;
}

describe('Fields E2E — unique constraints (isUnique)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function uniqueConstraintCount(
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
       WHERE tc.constraint_type = 'UNIQUE'
         AND tc.table_schema = $1
         AND tc.table_name = $2
         AND kcu.column_name = $3`,
      schema,
      table,
      column,
    );
    return Number(rows[0]?.count ?? 0);
  }

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `uniq-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    const object = await dbManager.createObject(project.id, {
      name: 'customer',
      pluralName: 'customers',
    });
    return {
      token,
      project,
      object,
      schema: KnexService.prodSchemaNameFor(project.id),
    };
  }

  it('creates a field with isUnique and emits a Postgres UNIQUE constraint', async () => {
    const { token, object, schema } = await setup();

    const res = await request(app.getHttpServer())
      .post(`/objects/${object.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'email',
        label: 'Email',
        type: 'TEXT',
        isRequired: true,
        isUnique: true,
      })
      .expect(201);

    expect((res.body as FieldResponseBody).isUnique).toBe(true);
    const count = await uniqueConstraintCount(schema, 'customers', 'email');
    expect(count).toBe(1);
  });

  it('returns isUnique: false when not set', async () => {
    const { token, object } = await setup();

    const res = await request(app.getHttpServer())
      .post(`/objects/${object.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'email',
        label: 'Email',
        type: 'TEXT',
        isRequired: true,
      })
      .expect(201);

    expect((res.body as FieldResponseBody).isUnique).toBe(false);
  });

  it('rejects duplicate values when isUnique is set', async () => {
    const { token, object, schema } = await setup();

    const fieldRes = await request(app.getHttpServer())
      .post(`/objects/${object.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'email',
        label: 'Email',
        type: 'TEXT',
        isRequired: true,
        isUnique: true,
      })
      .expect(201);

    expect((fieldRes.body as FieldResponseBody).isUnique).toBe(true);

    await prisma.$executeRawUnsafe(
      `INSERT INTO "${schema}"."customers" (id, email) VALUES ($1, $2)`,
      '11111111-1111-4111-8111-111111111111',
      'alice@example.com',
    );

    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "${schema}"."customers" (id, email) VALUES ($1, $2)`,
        '22222222-2222-4222-8222-222222222222',
        'alice@example.com',
      ),
    ).rejects.toMatchObject({ code: 'P2010' });
  });

  it('exposes isUnique in GET fields response', async () => {
    const { token, object } = await setup();

    await request(app.getHttpServer())
      .post(`/objects/${object.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'code',
        label: 'Code',
        type: 'TEXT',
        isRequired: true,
        isUnique: true,
      })
      .expect(201);

    const listRes = await request(app.getHttpServer())
      .get(`/objects/${object.id}/fields`)
      .set(authAs(token))
      .expect(200);

    const fields = listRes.body as FieldResponseBody[];
    const codeField = fields.find((field) => field.id !== undefined);
    expect(codeField?.isUnique).toBe(true);
  });
});
