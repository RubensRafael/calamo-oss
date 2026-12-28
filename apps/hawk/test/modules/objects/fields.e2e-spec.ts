import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Role } from '@calamo/db';
import type { FieldResponseDto } from '@calamo/shared';
import { KnexService } from '../../../src/modules/shared/knex.service';

describe('Fields E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /objects/:objectId/fields', () => {
    it('creates a NOT NULL TEXT field and adds the column', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t1' });
      const project = await dbManager.createProject(team.id, 'fld-p1');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(201);

      const type = await dbManager.columnType(schema, obj.pluralName, 'email');
      expect(type).toBe('text');
      const nullable = await dbManager.columnIsNullable(
        schema,
        obj.pluralName,
        'email',
      );
      expect(nullable).toBe(false);
    });

    it('creates a NULLABLE field when isNullable=true', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-tn' });
      const project = await dbManager.createProject(team.id, 'fld-pn');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'nickname',
          label: 'Nickname',
          type: 'TEXT',
          isNullable: true,
        })
        .expect(201);

      const nullable = await dbManager.columnIsNullable(
        schema,
        obj.pluralName,
        'nickname',
      );
      expect(nullable).toBe(true);
    });

    it('rejects isNullable=false without isRequired=true', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-req' });
      const project = await dbManager.createProject(team.id, 'fld-req-p');
      const obj = await dbManager.createObject(project.id);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({ name: 'email', label: 'Email', type: 'TEXT' })
        .expect(400);
    });

    it('rejects isRequired=true combined with isCreatable=false', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-cr' });
      const project = await dbManager.createProject(team.id, 'fld-cr-p');
      const obj = await dbManager.createObject(project.id);

      // Without defaultValue (#18) this combo has no way to satisfy itself —
      // required at create but client can't set it and server has no fallback.
      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'owner_id',
          label: 'Owner',
          type: 'UUID',
          isRequired: true,
          isCreatable: false,
          isNullable: true,
        })
        .expect(400);
    });

    it('creates a field with isCreatable=false when not required', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-cr2' });
      const project = await dbManager.createProject(team.id, 'fld-cr2-p');
      const obj = await dbManager.createObject(project.id);

      const res = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'created_by',
          label: 'Created by',
          type: 'TEXT',
          isRequired: false,
          isCreatable: false,
          isUpdatable: false,
          isNullable: true,
        })
        .expect(201);

      const body = res.body as FieldResponseDto;
      expect(body.isCreatable).toBe(false);
      expect(body.isUpdatable).toBe(false);
    });

    it('creates a NUMBER field as NUMERIC(38,10)', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-num' });
      const project = await dbManager.createProject(team.id, 'fld-num-p');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'price',
          label: 'Price',
          type: 'NUMBER',
          isRequired: true,
          numberDisplayPrecision: 2,
        })
        .expect(201);

      const precision = await dbManager.numericPrecision(
        schema,
        obj.pluralName,
        'price',
      );
      expect(precision).toEqual({ precision: 38, scale: 10 });
    });

    it('rejects numberDisplayPrecision on non-NUMBER field', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-bad' });
      const project = await dbManager.createProject(team.id, 'fld-bad-p');
      const obj = await dbManager.createObject(project.id);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'label',
          label: 'Label',
          type: 'TEXT',
          isRequired: true,
          numberDisplayPrecision: 2,
        })
        .expect(400);
    });

    it('rejects non-snake_case name', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t2' });
      const project = await dbManager.createProject(team.id, 'fld-p2');
      const obj = await dbManager.createObject(project.id);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({ name: 'Email', label: 'x', type: 'TEXT', isRequired: true })
        .expect(400);
    });

    it('rejects duplicate name in same object', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t3' });
      const project = await dbManager.createProject(team.id, 'fld-p3');
      const obj = await dbManager.createObject(project.id);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'email',
          label: 'Email 2',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(400);
    });

    it('rejects MEMBER role', async () => {
      const owner = await dbManager.createUser();
      const member = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, {
        slug: 'fld-t4',
      });
      await dbManager.addMember(member.user.id, team.id, Role.MEMBER);
      const project = await dbManager.createProject(team.id, 'fld-p4');
      const obj = await dbManager.createObject(project.id);

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(member.token))
        .send({
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(403);
    });
  });

  describe('PATCH /fields/:fieldId', () => {
    it('updates label and flags without touching DDL', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t5' });
      const project = await dbManager.createProject(team.id, 'fld-p5');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      const created = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(201);
      const fieldId = (created.body as FieldResponseDto).id;

      await request(app.getHttpServer())
        .patch(`/fields/${fieldId}`)
        .set(authAs(token))
        .send({ label: 'E-mail', isRequired: true })
        .expect(200);

      const type = await dbManager.columnType(schema, obj.pluralName, 'email');
      expect(type).toBe('text');
    });

    it('rejects isRequired=false on a NOT NULL field', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-nn' });
      const project = await dbManager.createProject(team.id, 'fld-nn-p');
      const obj = await dbManager.createObject(project.id);

      const created = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(201);
      const fieldId = (created.body as FieldResponseDto).id;

      await request(app.getHttpServer())
        .patch(`/fields/${fieldId}`)
        .set(authAs(token))
        .send({ isRequired: false })
        .expect(400);
    });

    it('silently ignores immutable fields sent in PATCH', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t6' });
      const project = await dbManager.createProject(team.id, 'fld-p6');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      const created = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(201);
      const fieldId = (created.body as FieldResponseDto).id;

      // Sending `type` or `name` in PATCH is silently stripped by zod;
      // no error, and the physical column is unchanged.
      await request(app.getHttpServer())
        .patch(`/fields/${fieldId}`)
        .set(authAs(token))
        .send({ type: 'NUMBER', name: 'renamed', label: 'E-mail' })
        .expect(200);

      const type = await dbManager.columnType(schema, obj.pluralName, 'email');
      expect(type).toBe('text');

      // Confirm no column named `renamed` was created.
      const renamedType = await dbManager.columnType(
        schema,
        obj.pluralName,
        'renamed',
      );
      expect(renamedType).toBeNull();
    });

    it('updates isVisible to false', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t10' });
      const project = await dbManager.createProject(team.id, 'fld-p10');
      const obj = await dbManager.createObject(project.id);

      const created = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({ name: 'note', label: 'Note', type: 'TEXT', isNullable: true })
        .expect(201);
      const fieldId = (created.body as FieldResponseDto).id;

      const res = await request(app.getHttpServer())
        .patch(`/fields/${fieldId}`)
        .set(authAs(token))
        .send({ isVisible: false })
        .expect(200);

      expect((res.body as FieldResponseDto).isVisible).toBe(false);
    });

    it('updates isCreatable and isUpdatable to false on nullable field', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t11' });
      const project = await dbManager.createProject(team.id, 'fld-p11');
      const obj = await dbManager.createObject(project.id);

      const created = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({ name: 'note', label: 'Note', type: 'TEXT', isNullable: true })
        .expect(201);
      const fieldId = (created.body as FieldResponseDto).id;

      const res = await request(app.getHttpServer())
        .patch(`/fields/${fieldId}`)
        .set(authAs(token))
        .send({ isCreatable: false, isUpdatable: false })
        .expect(200);

      const body = res.body as FieldResponseDto;
      expect(body.isCreatable).toBe(false);
      expect(body.isUpdatable).toBe(false);
    });

    it('updates numberDisplayPrecision on NUMBER field', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t12' });
      const project = await dbManager.createProject(team.id, 'fld-p12');
      const obj = await dbManager.createObject(project.id);

      const created = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'price',
          label: 'Price',
          type: 'NUMBER',
          isRequired: true,
          numberDisplayPrecision: 2,
        })
        .expect(201);
      const fieldId = (created.body as FieldResponseDto).id;

      const res = await request(app.getHttpServer())
        .patch(`/fields/${fieldId}`)
        .set(authAs(token))
        .send({ numberDisplayPrecision: 4 })
        .expect(200);

      expect((res.body as FieldResponseDto).numberDisplayPrecision).toBe(4);
    });
  });

  describe('resource resolver', () => {
    it('returns 404 when field does not exist', async () => {
      const { token } = await dbManager.createUser();

      await request(app.getHttpServer())
        .get(`/fields/nonexistent-id`)
        .set(authAs(token))
        .expect(404);
    });
  });

  describe('DELETE /fields/:fieldId', () => {
    it('drops the column', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t7' });
      const project = await dbManager.createProject(team.id, 'fld-p7');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      const created = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(201);
      const fieldId = (created.body as FieldResponseDto).id;

      await request(app.getHttpServer())
        .delete(`/fields/${fieldId}`)
        .set(authAs(token))
        .expect(200);

      const type = await dbManager.columnType(schema, obj.pluralName, 'email');
      expect(type).toBeNull();
    });
  });

  describe('GET /projects/:projectId/object-fields', () => {
    it('returns fields keyed by plural name across all objects in the project', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t8' });
      const project = await dbManager.createProject(team.id, 'fld-p8');
      const obj1 = await dbManager.createObject(project.id, {
        name: 'customer',
        pluralName: 'customers',
      });
      const obj2 = await dbManager.createObject(project.id, {
        name: 'order',
        pluralName: 'orders',
      });

      await request(app.getHttpServer())
        .post(`/objects/${obj1.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/objects/${obj2.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'total',
          label: 'Total',
          type: 'NUMBER',
          isRequired: true,
        })
        .expect(201);

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}/object-fields`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as Record<
        string,
        Array<{ name: string; type: string }>
      >;
      expect(Object.keys(body).sort()).toEqual(['customers', 'orders']);
      expect(
        body.customers.some((f) => f.name === 'email' && f.type === 'TEXT'),
      ).toBe(true);
      expect(
        body.orders.some((f) => f.name === 'total' && f.type === 'NUMBER'),
      ).toBe(true);
    });

    it('rejects unauthenticated requests', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'fld-t9' });
      const project = await dbManager.createProject(team.id, 'fld-p9');

      await request(app.getHttpServer())
        .get(`/projects/${project.id}/object-fields`)
        .expect(401);
    });
  });
});
