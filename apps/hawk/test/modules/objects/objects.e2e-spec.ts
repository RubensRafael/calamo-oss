import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Role } from '@calamo/db';
import type { ObjectResponseDto } from '@calamo/shared';
import { KnexService } from '../../../src/modules/shared/knex.service';

describe('Objects E2E', () => {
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

  describe('POST /projects/:projectId/objects', () => {
    it('creates an object and its physical table', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'obj-t1' });
      const project = await dbManager.createProject(team.id, 'obj-p1');

      const res = await request(app.getHttpServer())
        .post(`/projects/${project.id}/objects`)
        .set(authAs(token))
        .send({
          name: 'customer',
          pluralName: 'customers',
          singularLabel: 'Customer',
          pluralLabel: 'Customers',
        })
        .expect(201);

      const body = res.body as ObjectResponseDto;
      expect(body.pluralName).toBe('customers');

      const schema = KnexService.prodSchemaNameFor(project.id);
      expect(await dbManager.tableExists(schema, 'customers')).toBe(true);
    });

    it('rejects non-snake_case name', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'obj-t2' });
      const project = await dbManager.createProject(team.id, 'obj-p2');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/objects`)
        .set(authAs(token))
        .send({
          name: 'Customer',
          pluralName: 'customers',
          singularLabel: 'x',
          pluralLabel: 'y',
        })
        .expect(400);
    });

    it('rejects reserved word', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'obj-t3' });
      const project = await dbManager.createProject(team.id, 'obj-p3');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/objects`)
        .set(authAs(token))
        .send({
          name: 'user',
          pluralName: 'users',
          singularLabel: 'x',
          pluralLabel: 'y',
        })
        .expect(400);
    });

    it('rejects duplicate name in same project', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'obj-t4' });
      const project = await dbManager.createProject(team.id, 'obj-p4');
      await dbManager.createObject(project.id, {
        name: 'thing',
        pluralName: 'things',
      });

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/objects`)
        .set(authAs(token))
        .send({
          name: 'thing',
          pluralName: 'stuff',
          singularLabel: 'x',
          pluralLabel: 'y',
        })
        .expect(400);
    });

    it('rejects MEMBER role', async () => {
      const owner = await dbManager.createUser();
      const member = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, {
        slug: 'obj-t5',
      });
      await dbManager.addMember(member.user.id, team.id, Role.MEMBER);
      const project = await dbManager.createProject(team.id, 'obj-p5');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/objects`)
        .set(authAs(member.token))
        .send({
          name: 'foo',
          pluralName: 'foos',
          singularLabel: 'x',
          pluralLabel: 'y',
        })
        .expect(403);
    });
  });

  describe('PATCH /objects/:objectId', () => {
    it('updates labels without touching DDL', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'obj-t6' });
      const project = await dbManager.createProject(team.id, 'obj-p6');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      expect(await dbManager.tableExists(schema, obj.pluralName)).toBe(true);

      await request(app.getHttpServer())
        .patch(`/objects/${obj.id}`)
        .set(authAs(token))
        .send({ singularLabel: 'Renamed' })
        .expect(200);

      expect(await dbManager.tableExists(schema, obj.pluralName)).toBe(true);
    });

    it('silently ignores immutable fields sent in PATCH', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'obj-t7' });
      const project = await dbManager.createProject(team.id, 'obj-p7');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      // Sending `name`/`pluralName` is silently stripped by zod; no error,
      // and the physical table name is unchanged.
      await request(app.getHttpServer())
        .patch(`/objects/${obj.id}`)
        .set(authAs(token))
        .send({ name: 'new_name', pluralName: 'new_names' })
        .expect(200);

      expect(await dbManager.tableExists(schema, obj.pluralName)).toBe(true);
      expect(await dbManager.tableExists(schema, 'new_names')).toBe(false);
    });
  });

  describe('resource resolver', () => {
    it('returns 404 when object does not exist', async () => {
      const { token } = await dbManager.createUser();

      await request(app.getHttpServer())
        .get(`/objects/nonexistent-id`)
        .set(authAs(token))
        .expect(404);
    });
  });

  describe('DELETE /objects/:objectId', () => {
    it('drops the table', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'obj-t8' });
      const project = await dbManager.createProject(team.id, 'obj-p8');
      const obj = await dbManager.createObject(project.id);
      const schema = KnexService.prodSchemaNameFor(project.id);

      await request(app.getHttpServer())
        .delete(`/objects/${obj.id}`)
        .set(authAs(token))
        .expect(200);

      expect(await dbManager.tableExists(schema, obj.pluralName)).toBe(false);
    });
  });
});
