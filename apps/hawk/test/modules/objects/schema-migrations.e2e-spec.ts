import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Role } from '@calamo/db';
import type {
  ConfirmableResponseDto,
  FieldResponseDto,
  SchemaMigrationResponseDto,
} from '@calamo/shared';
import { KnexService } from '../../../src/modules/shared/knex.service';

describe('SchemaMigrations E2E', () => {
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

  async function setup(slug: string) {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, { slug });
    const project = await dbManager.createProject(team.id);
    const obj = await dbManager.createObject(project.id, {
      name: 'customer',
      pluralName: 'customers',
    });
    return { user, token, team, project, obj };
  }

  // ─── 1. addColumns → migration recorded ─────────────────────────────────────

  describe('addColumns records a migration', () => {
    it('records seq=1, correct description and SQL after adding a column', async () => {
      const { token, project, obj } = await setup('sm-t1');

      await request(app.getHttpServer())
        .post('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .send({ name: 'email', label: 'Email', type: 'TEXT', isRequired: true })
        .expect(201);

      const res = await request(app.getHttpServer())
        .get('/projects/' + project.id + '/schema-migrations')
        .set(authAs(token))
        .expect(200);

      const migrations = res.body as SchemaMigrationResponseDto[];
      expect(migrations).toHaveLength(1);
      expect(migrations[0].seq).toBe(1);
      expect(migrations[0].operation).toBe('addColumns');
      expect(migrations[0].description).toContain('email');
      expect(migrations[0].description).toContain('customers');
      expect(migrations[0].sql.toLowerCase()).toContain('add column');
      expect(migrations[0].reversible).toBe(true);
      expect(migrations[0].rolledBackAt).toBeNull();
    });
  });

  // ─── 2. dropColumns → seq=2; rollback recreates column ──────────────────────

  describe('dropColumns followed by rollback', () => {
    it('records seq=2 for dropColumns; rollback recreates column and sets rolledBackAt', async () => {
      const { token, project, obj } = await setup('sm-t2');
      const schema = KnexService.prodSchemaNameFor(project.id);

      // Add field via API → seq=1 (addColumns)
      const fieldRes = await request(app.getHttpServer())
        .post('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .send({ name: 'phone', label: 'Phone', type: 'TEXT', isNullable: true })
        .expect(201);
      const fieldId = (fieldRes.body as FieldResponseDto).id;

      // Drop field → seq=2 (dropColumns)
      await request(app.getHttpServer())
        .delete('/fields/' + fieldId)
        .set(authAs(token))
        .expect(200);

      const listRes = await request(app.getHttpServer())
        .get('/projects/' + project.id + '/schema-migrations')
        .set(authAs(token))
        .expect(200);

      const migrations = listRes.body as SchemaMigrationResponseDto[];
      const dropMigration = migrations.find(
        (m) => m.operation === 'dropColumns',
      );
      expect(dropMigration).toBeDefined();
      expect(dropMigration!.seq).toBe(2);
      expect(dropMigration!.reversible).toBe(true);

      // Rollback the latest (dropColumns) → should recreate phone column
      const rollbackRes = await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(token))
        .expect(200);

      const body =
        rollbackRes.body as ConfirmableResponseDto<SchemaMigrationResponseDto>;
      expect(body.requiresConfirmation).toBe(false);
      expect(body.data).not.toBeNull();
      expect(body.data!.rolledBackAt).not.toBeNull();
      expect(body.data!.operation).toBe('dropColumns');

      // Verify column exists again in the prod schema
      const colType = await dbManager.columnType(schema, 'customers', 'phone');
      expect(colType).toBe('text');

      // Verify FieldDefinition was restored in metadata
      const fieldsRes = await request(app.getHttpServer())
        .get('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .expect(200);
      const fields = fieldsRes.body as FieldResponseDto[];
      expect(fields.some((field) => field.name === 'phone')).toBe(true);
    });
  });

  // ─── 3. Rollback addColumns → removes FieldDefinition from metadata ────────

  describe('rollback addColumns removes field metadata', () => {
    it('field disappears from GET /objects/:id/fields after rollback', async () => {
      const { token, project, obj } = await setup('sm-t3a');

      const fieldRes = await request(app.getHttpServer())
        .post('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .send({
          name: 'nickname',
          label: 'Nickname',
          type: 'TEXT',
          isNullable: true,
        })
        .expect(201);
      const fieldId = (fieldRes.body as FieldResponseDto).id;

      // Field exists before rollback
      const beforeRes = await request(app.getHttpServer())
        .get('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .expect(200);
      expect(
        (beforeRes.body as FieldResponseDto[]).some(
          (field) => field.id === fieldId,
        ),
      ).toBe(true);

      await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(token))
        .expect(200);

      // Field must be gone after rollback
      const afterRes = await request(app.getHttpServer())
        .get('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .expect(200);
      expect(
        (afterRes.body as FieldResponseDto[]).some(
          (field) => field.id === fieldId,
        ),
      ).toBe(false);
    });
  });

  // ─── 5. Rollback addColumns with data → requiresConfirmation ─────────────

  describe('rollback addColumns when column has data', () => {
    it('returns requiresConfirmation; retry with token succeeds', async () => {
      const { token, project, obj } = await setup('sm-t3');
      const schema = KnexService.prodSchemaNameFor(project.id);
      const stagingSchema = KnexService.stagingSchemaNameFor(project.id);

      // Add column
      await request(app.getHttpServer())
        .post('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .send({
          name: 'score',
          label: 'Score',
          type: 'NUMBER',
          isNullable: true,
        })
        .expect(201);

      // Insert a row with data so the guard triggers
      await dbManager['prisma'].$executeRawUnsafe(
        'INSERT INTO "' +
          schema +
          '"."customers" (id, created_at, updated_at, score) VALUES (gen_random_uuid(), now(), now(), 42)',
      );
      await dbManager['prisma'].$executeRawUnsafe(
        'INSERT INTO "' +
          stagingSchema +
          '"."customers" (id, created_at, updated_at, score) VALUES (gen_random_uuid(), now(), now(), 42)',
      );

      // Rollback → should get requiresConfirmation
      const firstRollback = await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(token))
        .expect(200);

      const confirmBody =
        firstRollback.body as ConfirmableResponseDto<SchemaMigrationResponseDto>;
      expect(confirmBody.requiresConfirmation).toBe(true);
      expect(confirmBody.token).not.toBeNull();
      expect(confirmBody.warnings.length).toBeGreaterThan(0);

      // Retry with confirmation token → success
      const retryRes = await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(token))
        .set('X-Ddl-Confirm', confirmBody.token!)
        .expect(200);

      const retryBody =
        retryRes.body as ConfirmableResponseDto<SchemaMigrationResponseDto>;
      expect(retryBody.requiresConfirmation).toBe(false);
      expect(retryBody.data!.rolledBackAt).not.toBeNull();
    });
  });

  // ─── 6. Rollback createTable → 400 Non-reversible ───────────────────────────

  describe('rollback createTable', () => {
    it('returns 400 for non-reversible operation', async () => {
      const { token, project } = await setup('sm-t4');

      // Create a new object via API → records a createTable migration
      await request(app.getHttpServer())
        .post('/projects/' + project.id + '/objects')
        .set(authAs(token))
        .send({
          name: 'invoice',
          pluralName: 'invoices',
          singularLabel: 'Invoice',
          pluralLabel: 'Invoices',
        })
        .expect(201);

      // Rollback latest (createTable) → 400
      const res = await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(token))
        .expect(400);

      expect(JSON.stringify(res.body)).toMatch(/non-reversible|reversible/i);
    });
  });

  // ─── 7. Rollback when no active migration remains → 400 ─────────────────────

  describe('rollback when no active migration remains', () => {
    it('returns 400 when no active migration exists', async () => {
      const { token, project, obj } = await setup('sm-t5');

      // Add a field
      const fieldRes = await request(app.getHttpServer())
        .post('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .send({ name: 'bio', label: 'Bio', type: 'TEXT', isNullable: true })
        .expect(201);
      const fieldId = (fieldRes.body as FieldResponseDto).id;

      // Drop it
      await request(app.getHttpServer())
        .delete('/fields/' + fieldId)
        .set(authAs(token))
        .expect(200);

      // Rollback once (latest = dropColumns)
      await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(token))
        .expect(200);

      // Rollback again (latest = addColumns)
      await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(token))
        .expect(200);

      // No more active migrations left → 400
      await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(token))
        .expect(400);
    });
  });

  // ─── 8. list is ordered descending by seq ───────────────────────────────────

  describe('list schema migrations', () => {
    it('returns migrations ordered descending by seq', async () => {
      const { token, project, obj } = await setup('sm-t6');

      // Add two fields so we get seq=1 and seq=2
      await request(app.getHttpServer())
        .post('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .send({
          name: 'first_name',
          label: 'First Name',
          type: 'TEXT',
          isNullable: true,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/objects/' + obj.id + '/fields')
        .set(authAs(token))
        .send({
          name: 'last_name',
          label: 'Last Name',
          type: 'TEXT',
          isNullable: true,
        })
        .expect(201);

      const res = await request(app.getHttpServer())
        .get('/projects/' + project.id + '/schema-migrations')
        .set(authAs(token))
        .expect(200);

      const migrations = res.body as SchemaMigrationResponseDto[];
      expect(migrations.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < migrations.length; i++) {
        expect(migrations[i - 1].seq).toBeGreaterThan(migrations[i].seq);
      }
    });

    it('rejects unauthenticated requests', async () => {
      const { project } = await setup('sm-t7');
      await request(app.getHttpServer())
        .get('/projects/' + project.id + '/schema-migrations')
        .expect(401);
    });
  });

  // ─── 9. MEMBER can list but cannot rollback ──────────────────────────────────

  describe('role-based access', () => {
    it('allows MEMBER to list and denies rollback with 403', async () => {
      const owner = await dbManager.createUser();
      const member = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, { slug: 'sm-t8' });
      await dbManager.addMember(member.user.id, team.id, Role.MEMBER);
      const project = await dbManager.createProject(team.id);
      const obj = await dbManager.createObject(project.id, {
        name: 'order',
        pluralName: 'orders',
      });

      // Owner adds a field so there is an active migration.
      await request(app.getHttpServer())
        .post('/objects/' + obj.id + '/fields')
        .set(authAs(owner.token))
        .send({
          name: 'total',
          label: 'Total',
          type: 'NUMBER',
          isNullable: true,
        })
        .expect(201);

      // MEMBER can list.
      const listRes = await request(app.getHttpServer())
        .get('/projects/' + project.id + '/schema-migrations')
        .set(authAs(member.token))
        .expect(200);
      expect(
        (listRes.body as SchemaMigrationResponseDto[]).length,
      ).toBeGreaterThan(0);

      // MEMBER cannot rollback.
      await request(app.getHttpServer())
        .post('/projects/' + project.id + '/schema-migrations/rollback')
        .set(authAs(member.token))
        .expect(403);
    });
  });
});
