import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import request from 'supertest';
import { Role } from '@calamo/db';
import { createTestApp, authAs } from '../../test-setup';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

describe('MetaActions E2E', () => {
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

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id);
    const project = await dbManager.createProject(team.id);
    const object = await dbManager.createObject(project.id, {
      name: 'item',
      pluralName: 'items',
    });
    // Add a text field via the API so the DDL is fully applied.
    await request(app.getHttpServer())
      .post(`/objects/${object.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'title',
        label: 'Title',
        type: 'TEXT',
        isRequired: true,
        isCreatable: true,
        isUpdatable: true,
        isVisible: true,
        isNullable: false,
      })
      .expect(201);
    return { user, token, team, project, object };
  }

  describe('GET /objects/:objectId/records', () => {
    it('returns empty rows and total 0 when no records exist', async () => {
      const { token, object } = await setup();
      const res = await request(app.getHttpServer())
        .get(`/objects/${object.id}/records`)
        .set(authAs(token))
        .expect(200);
      const body = res.body as { rows: unknown[]; total: number };
      expect(body.rows).toEqual([]);
      expect(body.total).toBe(0);
    });

    it('returns rows and correct total after insert', async () => {
      const { token, object } = await setup();

      await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .set(authAs(token))
        .send({ data: { title: 'hello' } })
        .expect(201);

      const res = await request(app.getHttpServer())
        .get(`/objects/${object.id}/records`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as {
        rows: Record<string, unknown>[];
        total: number;
      };
      expect(body.rows).toHaveLength(1);
      expect(body.rows[0].title).toBe('hello');
      expect(typeof body.rows[0].id).toBe('string');
      expect(body.total).toBe(1);
    });

    it('paginates with limit and offset, total reflects full count', async () => {
      const { token, object } = await setup();

      for (const title of ['a', 'b', 'c']) {
        await request(app.getHttpServer())
          .post(`/objects/${object.id}/records`)
          .set(authAs(token))
          .send({ data: { title } })
          .expect(201);
      }

      const res = await request(app.getHttpServer())
        .get(`/objects/${object.id}/records?limit=2&offset=1`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as { rows: unknown[]; total: number };
      expect(body.rows).toHaveLength(2);
      expect(body.total).toBe(3);
    });

    it('filters by where eq', async () => {
      const { token, object } = await setup();

      for (const title of ['apple', 'banana', 'apricot']) {
        await request(app.getHttpServer())
          .post(`/objects/${object.id}/records`)
          .set(authAs(token))
          .send({ data: { title } })
          .expect(201);
      }

      const where = JSON.stringify({ title: { eq: 'banana' } });
      const res = await request(app.getHttpServer())
        .get(`/objects/${object.id}/records?where=${encodeURIComponent(where)}`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as {
        rows: Record<string, unknown>[];
        total: number;
      };
      expect(body.rows).toHaveLength(1);
      expect(body.rows[0].title).toBe('banana');
      expect(body.total).toBe(1);
    });

    it('filters by where contains', async () => {
      const { token, object } = await setup();

      for (const title of ['apple', 'banana', 'apricot']) {
        await request(app.getHttpServer())
          .post(`/objects/${object.id}/records`)
          .set(authAs(token))
          .send({ data: { title } })
          .expect(201);
      }

      const where = JSON.stringify({ title: { contains: 'ap' } });
      const res = await request(app.getHttpServer())
        .get(`/objects/${object.id}/records?where=${encodeURIComponent(where)}`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as {
        rows: Record<string, unknown>[];
        total: number;
      };
      expect(body.rows).toHaveLength(2);
      expect(body.total).toBe(2);
      const titles = body.rows.map((r) => r.title as string).sort();
      expect(titles).toEqual(['apple', 'apricot']);
    });

    it('returns empty rows when where matches nothing', async () => {
      const { token, object } = await setup();

      await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .set(authAs(token))
        .send({ data: { title: 'hello' } })
        .expect(201);

      const where = JSON.stringify({ title: { eq: 'nonexistent' } });
      const res = await request(app.getHttpServer())
        .get(`/objects/${object.id}/records?where=${encodeURIComponent(where)}`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as { rows: unknown[]; total: number };
      expect(body.rows).toHaveLength(0);
      expect(body.total).toBe(0);
    });

    it('ignores malformed where JSON and returns all records', async () => {
      const { token, object } = await setup();

      await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .set(authAs(token))
        .send({ data: { title: 'hello' } })
        .expect(201);

      const res = await request(app.getHttpServer())
        .get(`/objects/${object.id}/records?where=not-json`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as { rows: unknown[]; total: number };
      expect(body.rows).toHaveLength(1);
    });

    it('returns 401 without auth', async () => {
      const { object } = await setup();
      await request(app.getHttpServer())
        .get(`/objects/${object.id}/records`)
        .expect(401);
    });

    it('returns 403 for a user not in the team', async () => {
      const { object } = await setup();
      const { token: outsiderToken } = await dbManager.createUser();
      await request(app.getHttpServer())
        .get(`/objects/${object.id}/records`)
        .set(authAs(outsiderToken))
        .expect(403);
    });
  });

  describe('POST /objects/:objectId/records', () => {
    it('inserts a record and returns it', async () => {
      const { token, object } = await setup();

      const res = await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .set(authAs(token))
        .send({ data: { title: 'world' } })
        .expect(201);

      const row = res.body as Record<string, unknown>;
      expect(row.title).toBe('world');
      expect(typeof row.id).toBe('string');
    });

    it('rejects a missing required field', async () => {
      const { token, object } = await setup();

      const res = await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .set(authAs(token))
        .send({ data: {} })
        .expect(400);

      const body = res.body as { fields: Record<string, string[]> };
      expect(body.fields).toHaveProperty('title');
    });

    it('returns 403 for a MEMBER (non-admin)', async () => {
      const { object, team } = await setup();
      const { user: member, token: memberToken } = await dbManager.createUser();
      await dbManager.addMember(member.id, team.id, Role.MEMBER);

      await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .set(authAs(memberToken))
        .send({ data: { title: 'x' } })
        .expect(403);
    });

    it('returns 401 without auth', async () => {
      const { object } = await setup();
      await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .send({ data: { title: 'x' } })
        .expect(401);
    });
  });

  describe('PATCH /objects/:objectId/records/:recordId', () => {
    it('updates a record and returns it', async () => {
      const { token, object } = await setup();
      const createRes = await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .set(authAs(token))
        .send({ data: { title: 'before' } })
        .expect(201);
      const recordId = (createRes.body as Record<string, unknown>).id as string;

      const res = await request(app.getHttpServer())
        .patch(`/objects/${object.id}/records/${recordId}`)
        .set(authAs(token))
        .send({ data: { title: 'after' } })
        .expect(200);

      expect((res.body as Record<string, unknown>).title).toBe('after');
    });

    it('returns 404 for a non-existent record', async () => {
      const { token, object } = await setup();
      await request(app.getHttpServer())
        .patch(
          `/objects/${object.id}/records/00000000-0000-0000-0000-000000000000`,
        )
        .set(authAs(token))
        .send({ data: { title: 'x' } })
        .expect(404);
    });
  });

  describe('DELETE /objects/:objectId/records/:recordId', () => {
    it('deletes a record', async () => {
      const { token, object } = await setup();
      const createRes = await request(app.getHttpServer())
        .post(`/objects/${object.id}/records`)
        .set(authAs(token))
        .send({ data: { title: 'to-delete' } })
        .expect(201);
      const recordId = (createRes.body as Record<string, unknown>).id as string;

      await request(app.getHttpServer())
        .delete(`/objects/${object.id}/records/${recordId}`)
        .set(authAs(token))
        .expect(204);

      const listRes = await request(app.getHttpServer())
        .get(`/objects/${object.id}/records`)
        .set(authAs(token))
        .expect(200);
      const body = listRes.body as { rows: unknown[]; total: number };
      expect(body.rows).toHaveLength(0);
      expect(body.total).toBe(0);
    });

    it('returns 404 for a non-existent record', async () => {
      const { token, object } = await setup();
      await request(app.getHttpServer())
        .delete(
          `/objects/${object.id}/records/00000000-0000-0000-0000-000000000000`,
        )
        .set(authAs(token))
        .expect(404);
    });
  });

  it('does not record a UsageEvent when listing or inserting', async () => {
    const { token, object, project } = await setup();

    await request(app.getHttpServer())
      .get(`/objects/${object.id}/records`)
      .set(authAs(token))
      .expect(200);

    await request(app.getHttpServer())
      .post(`/objects/${object.id}/records`)
      .set(authAs(token))
      .send({ data: { title: 'billing-check' } })
      .expect(201);

    const count = await prisma.usageEvent.count({
      where: { projectId: project.id },
    });
    expect(count).toBe(0);
  });

  it('reads from prod schema, not staging', async () => {
    const { token, object, project } = await setup();
    const schemaName = KnexService.prodSchemaNameFor(project.id);

    const knexService = app.get(KnexService);
    await knexService.withProject(
      { id: project.id, neonDatabaseUrl: null },
      async (db) => {
        await db.knex(`${schemaName}.items`).insert({
          id: '00000000-0000-0000-0000-000000000001',
          title: 'prod-row',
        });
      },
    );

    const res = await request(app.getHttpServer())
      .get(`/objects/${object.id}/records`)
      .set(authAs(token))
      .expect(200);

    const body = res.body as { rows: Record<string, unknown>[]; total: number };
    expect(body.rows.some((r) => r.title === 'prod-row')).toBe(true);
  });
});
