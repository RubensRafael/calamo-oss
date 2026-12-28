import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ObjectsService } from '../../../src/modules/objects/objects.service';
import { FieldsService } from '../../../src/modules/objects/fields.service';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type { ConfirmableResponseDto, FieldResponseDto } from '@calamo/shared';

describe('DdlGuardService — pre-flight checks for destructive DDL', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let objectsService: ObjectsService;
  let fieldsService: FieldsService;
  let actionsService: ActionsService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    objectsService = app.get(ObjectsService);
    fieldsService = app.get(FieldsService);
    actionsService = app.get(ActionsService);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setupWidget() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `g${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);

    const obj = await objectsService.create(
      {
        type: 'project',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
      },
      {
        name: 'widget',
        pluralName: 'widgets',
        singularLabel: 'Widget',
        pluralLabel: 'Widgets',
      },
    );

    const nameField = await fieldsService.create(
      {
        type: 'object',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        objectId: obj.id,
        pluralName: obj.pluralName,
      },
      {
        name: 'name',
        label: 'Name',
        type: 'TEXT',
        isRequired: true,
        isNullable: false,
      },
    );

    return { user, team, project, obj, nameField, token };
  }

  // ─── guardAddNotNullColumn ────────────────────────────────────────────────

  describe('guardAddNotNullColumn', () => {
    it('blocks NOT NULL column when table has rows', async () => {
      const { project, obj, token } = await setupWidget();

      await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Alpha' })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'score',
          label: 'Score',
          type: 'NUMBER',
          isRequired: true,
          isNullable: false,
        })
        .expect(409);

      expect(JSON.stringify(res.body)).toContain('NOT NULL');
    });

    it('allows NOT NULL column when table is empty', async () => {
      const { obj, token } = await setupWidget();

      await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'score',
          label: 'Score',
          type: 'NUMBER',
          isRequired: true,
          isNullable: false,
        })
        .expect(201);
    });
  });

  // ─── guardDropColumn ──────────────────────────────────────────────────────

  describe('guardDropColumn', () => {
    it('returns requiresConfirmation with data-loss warning when column has non-null rows', async () => {
      const { project, nameField, token } = await setupWidget();

      await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Beta' })
        .expect(201);

      const res = await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as ConfirmableResponseDto<FieldResponseDto>;
      expect(body.requiresConfirmation).toBe(true);
      expect(body.token).toBeTruthy();
      expect(body.data).toBeNull();
      expect(body.warnings).toEqual(
        expect.arrayContaining([expect.stringContaining('non-null rows')]),
      );
    });

    it('executes drop when confirmation token is provided', async () => {
      const { project, nameField, token } = await setupWidget();

      await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Beta' })
        .expect(201);

      // First request — get confirmation token
      const confirmRes = await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .expect(200);

      const confirmBody =
        confirmRes.body as ConfirmableResponseDto<FieldResponseDto>;
      expect(confirmBody.requiresConfirmation).toBe(true);
      const confirmToken = confirmBody.token!;

      // Second request — confirm with token
      const dropRes = await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .set('X-Ddl-Confirm', confirmToken)
        .expect(200);

      const dropBody = dropRes.body as ConfirmableResponseDto<FieldResponseDto>;
      expect(dropBody.requiresConfirmation).toBe(false);
      expect(dropBody.data).toBeTruthy();
      expect(dropBody.data!.id).toBe(nameField.id);
    });

    it('rejects a tampered confirmation token', async () => {
      const { project, nameField, token } = await setupWidget();

      await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Beta' })
        .expect(201);

      await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .set('X-Ddl-Confirm', 'payload.badsig')
        .expect(401);
    });

    it('rejects a token issued for a different field', async () => {
      const { team, project, obj, nameField, token } = await setupWidget();

      // Create a second field to get a token for it
      const otherField = await fieldsService.create(
        {
          type: 'object',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: obj.id,
          pluralName: obj.pluralName,
        },
        {
          name: 'code',
          label: 'Code',
          type: 'TEXT',
          isNullable: true,
        },
      );

      // Insert a row so nameField generates a token
      await request(app.getHttpServer())
        .post(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Beta' })
        .expect(201);

      const confirmRes = await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .expect(200);

      const { token: tokenForName } = confirmRes.body as { token: string };

      // Try to use nameField's token to drop otherField — must be rejected
      await request(app.getHttpServer())
        .delete(`/fields/${otherField.id}`)
        .set(authAs(token))
        .set('X-Ddl-Confirm', tokenForName)
        .expect(404);
    });

    it('allows drop when column has no data', async () => {
      const { nameField, token } = await setupWidget();

      const res = await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as ConfirmableResponseDto<FieldResponseDto>;
      expect(body.requiresConfirmation).toBe(false);
      expect(body.data).toBeTruthy();
      expect(body.data!.id).toBe(nameField.id);
    });

    it('includes FK-removal warning when dropping a relatesTo field that has data', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `fk${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);

      const customers = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'customer',
          pluralName: 'customers',
          singularLabel: 'Customer',
          pluralLabel: 'Customers',
        },
      );

      await fieldsService.create(
        {
          type: 'object',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: customers.id,
          pluralName: customers.pluralName,
        },
        {
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
          isNullable: false,
        },
      );

      const shipments = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'shipment',
          pluralName: 'shipments',
          singularLabel: 'Shipment',
          pluralLabel: 'Shipments',
        },
      );

      const fkField = await fieldsService.create(
        {
          type: 'object',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: shipments.id,
          pluralName: shipments.pluralName,
        },
        {
          name: 'customer_id',
          label: 'Customer',
          type: 'UUID',
          isNullable: true,
          relatesTo: 'customers',
        },
      );

      // Insert a customer and a shipment referencing it
      const custRes = await request(app.getHttpServer())
        .post(`/api/customers`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'alice@example.com' })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/shipments`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`)
        .send({
          customer_id: (custRes.body as { data: Record<string, string> }).data
            .id,
        })
        .expect(201);

      const res = await request(app.getHttpServer())
        .delete(`/fields/${fkField.id}`)
        .set(authAs(token))
        .expect(200);

      const fkBody = res.body as ConfirmableResponseDto<FieldResponseDto>;
      expect(fkBody.requiresConfirmation).toBe(true);
      const warnings = fkBody.warnings;
      expect(warnings.some((w) => w.includes('non-null rows'))).toBe(true);
      expect(warnings.some((w) => w.includes('foreign key'))).toBe(true);
    });

    it('includes only FK-removal warning when dropping a relatesTo field with no data', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `fk${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);

      await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'customer',
          pluralName: 'customers',
          singularLabel: 'Customer',
          pluralLabel: 'Customers',
        },
      );

      const shipments = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'shipment',
          pluralName: 'shipments',
          singularLabel: 'Shipment',
          pluralLabel: 'Shipments',
        },
      );

      const fkField = await fieldsService.create(
        {
          type: 'object',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: shipments.id,
          pluralName: shipments.pluralName,
        },
        {
          name: 'customer_id',
          label: 'Customer',
          type: 'UUID',
          isNullable: true,
          relatesTo: 'customers',
        },
      );

      const res = await request(app.getHttpServer())
        .delete(`/fields/${fkField.id}`)
        .set(authAs(token))
        .expect(200);

      const noDataBody = res.body as ConfirmableResponseDto<FieldResponseDto>;
      expect(noDataBody.requiresConfirmation).toBe(true);
      const noDataWarnings = noDataBody.warnings;
      expect(noDataWarnings.some((w) => w.includes('foreign key'))).toBe(true);
      expect(noDataWarnings.some((w) => w.includes('non-null rows'))).toBe(
        false,
      );
    });

    it('hard-blocks drop when an action references the field in WHERE', async () => {
      const { team, project, nameField, token } = await setupWidget();

      await actionsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'find_by_name',
          inputs: [{ name: 'q', type: 'TEXT' }],
          steps: [
            {
              kind: 'command',
              ref: 'DB_LIST',
              args: {
                object: 'widgets',
                where: { name: { contains: 'ref.inputs.q' } },
              },
              output: 'results',
            },
          ],
        },
      );

      const res = await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .expect(409);

      expect(JSON.stringify(res.body)).toContain('find_by_name');
    });

    it('hard-blocks drop when an action references the field in ORDER_BY', async () => {
      const { team, project, nameField, token } = await setupWidget();

      await actionsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'list_sorted',
          inputs: [],
          steps: [
            {
              kind: 'command',
              ref: 'DB_LIST',
              args: {
                object: 'widgets',
                orderBy: [{ field: 'name', direction: 'asc' }],
              },
              output: 'results',
            },
          ],
        },
      );

      const res = await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .expect(409);

      expect(JSON.stringify(res.body)).toContain('list_sorted');
    });

    it('hard-blocks drop when an action references the field in INCLUDE via', async () => {
      const { team, project, obj, token } = await setupWidget();

      await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'store',
          pluralName: 'stores',
          singularLabel: 'Store',
          pluralLabel: 'Stores',
        },
      );

      const fkField = await fieldsService.create(
        {
          type: 'object',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: obj.id,
          pluralName: obj.pluralName,
        },
        {
          name: 'store_id',
          label: 'Store',
          type: 'UUID',
          isNullable: true,
          relatesTo: 'stores',
        },
      );

      await actionsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'widgets_with_store',
          inputs: [],
          steps: [
            {
              kind: 'command',
              ref: 'DB_LIST',
              args: {
                object: 'widgets',
                include: [{ object: 'stores', via: 'store_id' }],
              },
              output: 'results',
            },
          ],
        },
      );

      const res = await request(app.getHttpServer())
        .delete(`/fields/${fkField.id}`)
        .set(authAs(token))
        .expect(409);

      expect(JSON.stringify(res.body)).toContain('widgets_with_store');
    });

    it('hard-blocks drop when the field is referenced inside an IF_ELSE branch', async () => {
      const { team, project, nameField, token } = await setupWidget();

      await actionsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'conditional_search',
          inputs: [{ name: 'q', type: 'TEXT' }],
          steps: [
            {
              kind: 'command',
              ref: 'IF_ELSE',
              args: {
                condition: [
                  {
                    kind: 'command',
                    ref: 'IS_NOT_NULL',
                    args: { value: 'ref.inputs.q' },
                    output: 'has_q',
                  },
                ],
                then: [
                  {
                    kind: 'command',
                    ref: 'DB_LIST',
                    args: {
                      object: 'widgets',
                      where: { name: { contains: 'ref.inputs.q' } },
                    },
                    output: 'results',
                  },
                ],
                else: [],
              },
              output: 'branch',
            },
          ],
        },
      );

      const res = await request(app.getHttpServer())
        .delete(`/fields/${nameField.id}`)
        .set(authAs(token))
        .expect(409);

      expect(JSON.stringify(res.body)).toContain('conditional_search');
    });
  });

  // ─── guardDropTable ───────────────────────────────────────────────────────

  describe('guardDropTable', () => {
    it('blocks drop when another object has a FK pointing here', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `h${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);

      const customers = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'customer',
          pluralName: 'customers',
          singularLabel: 'Customer',
          pluralLabel: 'Customers',
        },
      );

      const invoices = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'invoice',
          pluralName: 'invoices',
          singularLabel: 'Invoice',
          pluralLabel: 'Invoices',
        },
      );

      await fieldsService.create(
        {
          type: 'object',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: invoices.id,
          pluralName: invoices.pluralName,
        },
        {
          name: 'customer_id',
          label: 'Customer',
          type: 'UUID',
          isNullable: true,
          relatesTo: 'customers',
        },
      );

      const res = await request(app.getHttpServer())
        .delete(`/objects/${customers.id}`)
        .set(authAs(token))
        .expect(409);

      expect(JSON.stringify(res.body)).toContain('invoices.customer_id');
    });

    it('blocks drop when a non-scaffold action references the object', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `ha${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);

      const customers = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'customer',
          pluralName: 'customers',
          singularLabel: 'Customer',
          pluralLabel: 'Customers',
        },
      );

      await actionsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'customer_report',
          inputs: [],
          steps: [
            {
              kind: 'command',
              ref: 'DB_LIST',
              args: { object: 'customers' },
              output: 'results',
            },
          ],
        },
      );

      const res = await request(app.getHttpServer())
        .delete(`/objects/${customers.id}`)
        .set(authAs(token))
        .expect(409);

      expect(JSON.stringify(res.body)).toContain('customer_report');
    });

    it('allows drop after the referencing field is removed', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `i${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);

      const customers = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'customer',
          pluralName: 'customers',
          singularLabel: 'Customer',
          pluralLabel: 'Customers',
        },
      );

      const invoices = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'invoice',
          pluralName: 'invoices',
          singularLabel: 'Invoice',
          pluralLabel: 'Invoices',
        },
      );

      const fkField = await fieldsService.create(
        {
          type: 'object',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: invoices.id,
          pluralName: invoices.pluralName,
        },
        {
          name: 'customer_id',
          label: 'Customer',
          type: 'UUID',
          isNullable: true,
          relatesTo: 'customers',
        },
      );

      // FK field with no data still triggers FK-removal warning — needs 2-step confirm
      const fkConfirmRes = await request(app.getHttpServer())
        .delete(`/fields/${fkField.id}`)
        .set(authAs(token))
        .expect(200);

      const fkConfirmBody =
        fkConfirmRes.body as ConfirmableResponseDto<FieldResponseDto>;
      expect(fkConfirmBody.requiresConfirmation).toBe(true);

      await request(app.getHttpServer())
        .delete(`/fields/${fkField.id}`)
        .set(authAs(token))
        .set('X-Ddl-Confirm', fkConfirmBody.token!)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/objects/${customers.id}`)
        .set(authAs(token))
        .expect(200);
    });

    it('does not block drop due to the object own scaffold actions', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `sc${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);

      const customers = await objectsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'customer',
          pluralName: 'customers',
          singularLabel: 'Customer',
          pluralLabel: 'Customers',
        },
      );

      // No external actions — only scaffold actions exist, which reference 'customers' themselves
      await request(app.getHttpServer())
        .delete(`/objects/${customers.id}`)
        .set(authAs(token))
        .expect(200);
    });
  });
});
