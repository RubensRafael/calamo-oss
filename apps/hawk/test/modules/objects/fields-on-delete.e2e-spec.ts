import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { ErrorEnvelope, ObjectResponseDto } from '@calamo/shared';

describe('Fields E2E — ON DELETE behavior', () => {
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

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id);
    const project = await dbManager.createProject(team.id);

    // Use the HTTP endpoint so ObjectsService.create() runs and generates scaffold actions
    const parentRes = await request(app.getHttpServer())
      .post(`/projects/${project.id}/objects`)
      .set(authAs(token))
      .send({
        name: 'author',
        pluralName: 'authors',
        singularLabel: 'Author',
        pluralLabel: 'Authors',
      })
      .expect(201);
    const parent = parentRes.body as ObjectResponseDto;

    const childRes = await request(app.getHttpServer())
      .post(`/projects/${project.id}/objects`)
      .set(authAs(token))
      .send({
        name: 'post',
        pluralName: 'posts',
        singularLabel: 'Post',
        pluralLabel: 'Posts',
      })
      .expect(201);
    const child = childRes.body as ObjectResponseDto;

    await request(app.getHttpServer())
      .post(`/objects/${parent.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'name',
        label: 'Name',
        type: 'TEXT',
        isNullable: false,
        isRequired: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/objects/${child.id}/fields`)
      .set(authAs(token))
      .send({
        name: 'title',
        label: 'Title',
        type: 'TEXT',
        isNullable: false,
        isRequired: true,
      })
      .expect(201);

    return { token, project, parent, child };
  }

  function createField(
    token: string,
    objectId: string,
    body: Record<string, unknown>,
  ) {
    return request(app.getHttpServer())
      .post(`/objects/${objectId}/fields`)
      .set(authAs(token))
      .send(body);
  }

  function createRecord(
    token: string,
    projectSlug: string,
    pluralName: string,
    data: Record<string, unknown>,
  ) {
    return request(app.getHttpServer())
      .post(`/api/${pluralName}`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send(data);
  }

  function deleteRecord(
    token: string,
    projectSlug: string,
    pluralName: string,
    id: string,
  ) {
    return request(app.getHttpServer())
      .delete(`/api/${pluralName}/${id}`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`);
  }

  function listRecords(token: string, projectSlug: string, pluralName: string) {
    return request(app.getHttpServer())
      .get(`/api/${pluralName}`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`);
  }

  // ── runtime behavior ───────────────────────────────────────────────────────

  it('CASCADE: deleting parent removes child records', async () => {
    const { token, project, parent, child } = await setup();

    await createField(token, child.id, {
      name: 'author_id',
      label: 'Author',
      type: 'UUID',
      isNullable: true,
      relatesTo: parent.pluralName,
      onDelete: 'CASCADE',
    }).expect(201);

    const authorRes = await createRecord(
      token,
      project.slug,
      parent.pluralName,
      {
        name: 'Alice',
      },
    ).expect(201);
    const authorId = (authorRes.body as { data: { id: string } }).data.id;

    await createRecord(token, project.slug, child.pluralName, {
      title: 'Post 1',
      author_id: authorId,
    }).expect(201);
    await createRecord(token, project.slug, child.pluralName, {
      title: 'Post 2',
      author_id: authorId,
    }).expect(201);

    await deleteRecord(token, project.slug, parent.pluralName, authorId).expect(
      200,
    );

    const listRes = await listRecords(
      token,
      project.slug,
      child.pluralName,
    ).expect(200);
    expect((listRes.body as { data: unknown[] }).data).toHaveLength(0);
  });

  it('SET_NULL: deleting parent nullifies the FK column on child records', async () => {
    const { token, project, parent, child } = await setup();

    await createField(token, child.id, {
      name: 'author_id',
      label: 'Author',
      type: 'UUID',
      isNullable: true,
      relatesTo: parent.pluralName,
      onDelete: 'SET_NULL',
    }).expect(201);

    const authorRes = await createRecord(
      token,
      project.slug,
      parent.pluralName,
      {
        name: 'Bob',
      },
    ).expect(201);
    const authorId = (authorRes.body as { data: { id: string } }).data.id;

    await createRecord(token, project.slug, child.pluralName, {
      title: 'Post A',
      author_id: authorId,
    }).expect(201);

    await deleteRecord(token, project.slug, parent.pluralName, authorId).expect(
      200,
    );

    const listRes = await listRecords(
      token,
      project.slug,
      child.pluralName,
    ).expect(200);
    const rows = (listRes.body as { data: Record<string, unknown>[] }).data;
    expect(rows).toHaveLength(1);
    expect(rows[0].author_id).toBeNull();
  });

  it('RESTRICT: deleting parent is blocked when child records exist', async () => {
    const { token, project, parent, child } = await setup();

    await createField(token, child.id, {
      name: 'author_id',
      label: 'Author',
      type: 'UUID',
      isNullable: true,
      relatesTo: parent.pluralName,
    }).expect(201);

    const authorRes = await createRecord(
      token,
      project.slug,
      parent.pluralName,
      {
        name: 'Carol',
      },
    ).expect(201);
    const authorId = (authorRes.body as { data: { id: string } }).data.id;

    await createRecord(token, project.slug, child.pluralName, {
      title: 'Blocked post',
      author_id: authorId,
    }).expect(201);

    const deleteRes = await deleteRecord(
      token,
      project.slug,
      parent.pluralName,
      authorId,
    ).expect(409);
    expect((deleteRes.body as ErrorEnvelope).error.code).toBe('FK_VIOLATION');
    expect((deleteRes.body as ErrorEnvelope).error.message).toMatch(
      /foreign key constraint/i,
    );

    const listRes = await listRecords(
      token,
      project.slug,
      parent.pluralName,
    ).expect(200);
    expect((listRes.body as { data: unknown[] }).data).toHaveLength(1);
  });

  it('RESTRICT: deleting parent succeeds when no child records reference it', async () => {
    const { token, project, parent, child } = await setup();

    await createField(token, child.id, {
      name: 'author_id',
      label: 'Author',
      type: 'UUID',
      isNullable: true,
      relatesTo: parent.pluralName,
    }).expect(201);

    const authorRes = await createRecord(
      token,
      project.slug,
      parent.pluralName,
      {
        name: 'Dave',
      },
    ).expect(201);
    const authorId = (authorRes.body as { data: { id: string } }).data.id;

    await deleteRecord(token, project.slug, parent.pluralName, authorId).expect(
      200,
    );
  });

  // ── update onDelete and verify new behavior ────────────────────────────────

  it('after updating onDelete RESTRICT→CASCADE, deleting parent removes child', async () => {
    const { token, project, parent, child } = await setup();

    const fieldRes = await createField(token, child.id, {
      name: 'author_id',
      label: 'Author',
      type: 'UUID',
      isNullable: true,
      relatesTo: parent.pluralName,
    }).expect(201);
    const fieldId = (fieldRes.body as { id: string }).id;

    await request(app.getHttpServer())
      .patch(`/fields/${fieldId}`)
      .set(authAs(token))
      .send({ onDelete: 'CASCADE' })
      .expect(200);

    const authorRes = await createRecord(
      token,
      project.slug,
      parent.pluralName,
      {
        name: 'Eve',
      },
    ).expect(201);
    const authorId = (authorRes.body as { data: { id: string } }).data.id;

    await createRecord(token, project.slug, child.pluralName, {
      title: 'Post to cascade',
      author_id: authorId,
    }).expect(201);

    await deleteRecord(token, project.slug, parent.pluralName, authorId).expect(
      200,
    );

    const listRes = await listRecords(
      token,
      project.slug,
      child.pluralName,
    ).expect(200);
    expect((listRes.body as { data: unknown[] }).data).toHaveLength(0);
  });

  it('after updating onDelete CASCADE→RESTRICT, deleting parent is blocked', async () => {
    const { token, project, parent, child } = await setup();

    const fieldRes = await createField(token, child.id, {
      name: 'author_id',
      label: 'Author',
      type: 'UUID',
      isNullable: true,
      relatesTo: parent.pluralName,
      onDelete: 'CASCADE',
    }).expect(201);
    const fieldId = (fieldRes.body as { id: string }).id;

    await request(app.getHttpServer())
      .patch(`/fields/${fieldId}`)
      .set(authAs(token))
      .send({ onDelete: 'RESTRICT' })
      .expect(200);

    const authorRes = await createRecord(
      token,
      project.slug,
      parent.pluralName,
      {
        name: 'Frank',
      },
    ).expect(201);
    const authorId = (authorRes.body as { data: { id: string } }).data.id;

    await createRecord(token, project.slug, child.pluralName, {
      title: 'Post to block',
      author_id: authorId,
    }).expect(201);

    await deleteRecord(token, project.slug, parent.pluralName, authorId).expect(
      409,
    );
  });

  it('after updating onDelete RESTRICT→SET_NULL, deleting parent nullifies FK', async () => {
    const { token, project, parent, child } = await setup();

    const fieldRes = await createField(token, child.id, {
      name: 'author_id',
      label: 'Author',
      type: 'UUID',
      isNullable: true,
      relatesTo: parent.pluralName,
    }).expect(201);
    const fieldId = (fieldRes.body as { id: string }).id;

    await request(app.getHttpServer())
      .patch(`/fields/${fieldId}`)
      .set(authAs(token))
      .send({ onDelete: 'SET_NULL' })
      .expect(200);

    const authorRes = await createRecord(
      token,
      project.slug,
      parent.pluralName,
      {
        name: 'Grace',
      },
    ).expect(201);
    const authorId = (authorRes.body as { data: { id: string } }).data.id;

    await createRecord(token, project.slug, child.pluralName, {
      title: 'Post to null',
      author_id: authorId,
    }).expect(201);

    await deleteRecord(token, project.slug, parent.pluralName, authorId).expect(
      200,
    );

    const listRes = await listRecords(
      token,
      project.slug,
      child.pluralName,
    ).expect(200);
    const rows = (listRes.body as { data: Record<string, unknown>[] }).data;
    expect(rows).toHaveLength(1);
    expect(rows[0].author_id).toBeNull();
  });

  // ── validation errors ──────────────────────────────────────────────────────

  it('rejects SET_NULL on a non-nullable FK field', async () => {
    const { token, parent, child } = await setup();

    await createField(token, child.id, {
      name: 'author_id',
      label: 'Author',
      type: 'UUID',
      isNullable: false,
      relatesTo: parent.pluralName,
      onDelete: 'SET_NULL',
    }).expect(400);
  });

  it('rejects onDelete on a non-FK field', async () => {
    const { token, child } = await setup();

    await createField(token, child.id, {
      name: 'title2',
      label: 'Title 2',
      type: 'TEXT',
      isNullable: true,
      onDelete: 'CASCADE',
    }).expect(400);
  });
});
