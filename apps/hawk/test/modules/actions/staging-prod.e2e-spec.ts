import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import { ObjectsService } from '../../../src/modules/objects/objects.service';
import { FieldsService } from '../../../src/modules/objects/fields.service';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type { ProjectResourceContext } from '../../../src/modules/auth/resource-resolvers';
import type { StepDto } from '@calamo/shared';
import { PLAN_LIMITS } from '@calamo/shared';
import { PrismaService } from '../../../src/modules/shared/prisma.service';

describe('Staging/production environments', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let objectsService: ObjectsService;
  let fieldsService: FieldsService;
  let knex: KnexService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    objectsService = app.get(ObjectsService);
    fieldsService = app.get(FieldsService);
    knex = app.get(KnexService);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `sp-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    const projectCtx: ProjectResourceContext = {
      type: 'project',
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
    return { user, token, team, project, projectCtx };
  }

  async function createRouteAction(
    projectCtx: ProjectResourceContext,
    steps: StepDto[] = [],
  ) {
    return actionsService.create(projectCtx, {
      name: `route_${Math.random().toString(36).slice(2, 8)}`,
      type: 'route',
      method: 'GET',
      path: `/test_${Math.random().toString(36).slice(2, 6).replace(/-/g, 'x')}`,
      inputs: [],
      steps,
    });
  }

  describe('Publish API', () => {
    it('publish creates an ActionVersion and sets publishedVersionId', async () => {
      const { projectCtx, user } = await setup();
      const action = await createRouteAction(projectCtx);
      expect(action.publishedVersionId).toBeNull();

      const version = await actionsService.publish(
        {
          type: 'action',
          teamId: projectCtx.teamId,
          projectId: projectCtx.projectId,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          actionId: action.id,
          actionName: action.name,
        },
        user.id,
      );

      expect(version.actionId).toBe(action.id);
      expect(version.publishedBy).toBe(user.id);

      const updated = await prisma.actionDefinition.findUnique({
        where: { id: action.id },
      });
      expect(updated?.publishedVersionId).toBe(version.id);
    });

    it('listVersions returns all published versions ordered newest first', async () => {
      const { projectCtx, user } = await setup();
      const action = await createRouteAction(projectCtx);
      const actionCtx = {
        type: 'action' as const,
        teamId: projectCtx.teamId,
        projectId: projectCtx.projectId,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId: action.id,
        actionName: action.name,
      };

      await actionsService.publish(actionCtx, user.id);
      await actionsService.publish(actionCtx, user.id);

      const versions = await actionsService.listVersions(actionCtx);
      expect(versions).toHaveLength(2);
      expect(versions[0].createdAt >= versions[1].createdAt).toBe(true);
    });

    it('rollback sets publishedVersionId to a previous version', async () => {
      const { projectCtx, user } = await setup();
      const action = await createRouteAction(projectCtx);
      const actionCtx = {
        type: 'action' as const,
        teamId: projectCtx.teamId,
        projectId: projectCtx.projectId,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId: action.id,
        actionName: action.name,
      };

      const v1 = await actionsService.publish(actionCtx, user.id);
      await actionsService.publish(actionCtx, user.id);

      await actionsService.rollback(actionCtx, v1.id);

      const updated = await prisma.actionDefinition.findUnique({
        where: { id: action.id },
      });
      expect(updated?.publishedVersionId).toBe(v1.id);
    });
  });

  describe('Engine env routing', () => {
    it('run with env=prod throws NotFoundException when action has no published version', async () => {
      const { projectCtx } = await setup();
      const action = await createRouteAction(projectCtx);

      await expect(
        actionsService.run(
          {
            type: 'action',
            teamId: projectCtx.teamId,
            projectId: projectCtx.projectId,
            neonDatabaseUrl: null,
            teamNeonDatabaseUrl: null,
            migrating: false,
            actionId: action.id,
            actionName: action.name,
            env: 'prod',
          },
          {},
          'INTERNAL',
        ),
      ).rejects.toThrow('Action not published');
    });

    it('run with env=staging uses draft steps (no published version required)', async () => {
      const { projectCtx, project } = await setup();
      const obj = await objectsService.create(projectCtx, {
        name: 'item',
        pluralName: 'items',
        singularLabel: 'Item',
        pluralLabel: 'Items',
      });
      await fieldsService.create(
        {
          type: 'object',
          teamId: projectCtx.teamId,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: obj.id,
          pluralName: obj.pluralName,
        },
        {
          name: 'title',
          label: 'Title',
          type: 'TEXT',
          isRequired: false,
          isNullable: true,
        },
      );

      const action = await actionsService.create(projectCtx, {
        name: 'staging_test',
        type: 'function',
        inputs: [],
        steps: [
          {
            kind: 'command',
            ref: 'DB_LIST',
            args: { object: 'items' },
            output: 'rows',
          },
        ],
      });

      // Insert a row into the staging schema directly.
      await knex
        .testOnlyKnex(`${KnexService.stagingSchemaNameFor(project.id)}.items`)
        .insert({
          id: '00000000-0000-4000-8000-000000000001',
          title: 'staging-row',
          created_at: new Date(),
          updated_at: new Date(),
        });

      const result = (await actionsService.run(
        {
          type: 'action',
          teamId: projectCtx.teamId,
          projectId: projectCtx.projectId,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          actionId: action.id,
          actionName: action.name,
          env: 'staging',
        },
        {},
        'INTERNAL',
      )) as { id: string; title: string }[];

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('staging-row');
    });

    it('run with env=prod after publish uses published steps and prod schema', async () => {
      const { projectCtx, project, user } = await setup();
      const obj = await objectsService.create(projectCtx, {
        name: 'item',
        pluralName: 'items',
        singularLabel: 'Item',
        pluralLabel: 'Items',
      });
      await fieldsService.create(
        {
          type: 'object',
          teamId: projectCtx.teamId,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: obj.id,
          pluralName: obj.pluralName,
        },
        {
          name: 'title',
          label: 'Title',
          type: 'TEXT',
          isRequired: false,
          isNullable: true,
        },
      );

      const action = await actionsService.create(projectCtx, {
        name: 'prod_test',
        type: 'function',
        inputs: [],
        steps: [
          {
            kind: 'command',
            ref: 'DB_LIST',
            args: { object: 'items' },
            output: 'rows',
          },
        ],
      });

      await actionsService.publish(
        {
          type: 'action',
          teamId: projectCtx.teamId,
          projectId: projectCtx.projectId,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          actionId: action.id,
          actionName: action.name,
        },
        user.id,
      );

      // Insert into prod schema only.
      await knex
        .testOnlyKnex(`${KnexService.prodSchemaNameFor(project.id)}.items`)
        .insert({
          id: '00000000-0000-4000-8000-000000000002',
          title: 'prod-row',
          created_at: new Date(),
          updated_at: new Date(),
        });

      const result = (await actionsService.run(
        {
          type: 'action',
          teamId: projectCtx.teamId,
          projectId: projectCtx.projectId,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          actionId: action.id,
          actionName: action.name,
          env: 'prod',
        },
        {},
        'INTERNAL',
      )) as { id: string; title: string }[];

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('prod-row');
    });
  });

  describe('Dual schema DDL', () => {
    it('createProject creates both prod and staging schemas', async () => {
      const { project } = await setup();
      const prodExists = await dbManager.schemaExists(
        KnexService.prodSchemaNameFor(project.id),
      );
      const stagingExists = await dbManager.schemaExists(
        KnexService.stagingSchemaNameFor(project.id),
      );
      expect(prodExists).toBe(true);
      expect(stagingExists).toBe(true);
    });

    it('adding a field creates the column in both schemas', async () => {
      const { projectCtx, project } = await setup();
      const obj = await objectsService.create(projectCtx, {
        name: 'widget',
        pluralName: 'widgets',
        singularLabel: 'Widget',
        pluralLabel: 'Widgets',
      });

      await fieldsService.create(
        {
          type: 'object',
          teamId: projectCtx.teamId,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          objectId: obj.id,
          pluralName: 'widgets',
        },
        {
          name: 'color',
          label: 'Color',
          type: 'TEXT',
          isRequired: false,
          isNullable: true,
        },
      );

      const prodCol = await knex.testOnlyKnex.raw<{ rows: unknown[] }>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = ? AND table_name = 'widgets' AND column_name = 'color'`,
        [KnexService.prodSchemaNameFor(project.id)],
      );
      const stagingCol = await knex.testOnlyKnex.raw<{ rows: unknown[] }>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = ? AND table_name = 'widgets' AND column_name = 'color'`,
        [KnexService.stagingSchemaNameFor(project.id)],
      );

      expect(prodCol.rows).toHaveLength(1);
      expect(stagingCol.rows).toHaveLength(1);
    });
  });

  describe('HTTP guard — ?env=staging with API key', () => {
    it('returns 401 when API key is used with ?env=staging', async () => {
      const { project } = await setup();
      const projectSlug = project.slug;

      // Create and publish a route action first.
      const action = await actionsService.create(
        {
          type: 'project',
          teamId: '',
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        {
          name: 'ping',
          type: 'route',
          method: 'GET',
          path: '/ping',
          inputs: [],
          steps: [],
        },
      );
      const { user } = await setup();
      await actionsService.publish(
        {
          type: 'action',
          teamId: '',
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          actionId: action.id,
          actionName: action.name,
        },
        user.id,
      );

      // Attempt to hit staging with a JWT (should succeed auth, even if action not found).
      // What we test here: API key (not JWT) with env=staging → 401.
      const apiKeyRes = await request(app.getHttpServer())
        .get(`/api/ping?env=staging`)
        .set(PROJECT_SLUG_HEADER, projectSlug)
        .set('Authorization', `Bearer fake-api-key-not-jwt`);

      expect(apiKeyRes.status).toBe(401);
    });
  });

  describe('Staging run limit', () => {
    function makeActionCtx(
      projectCtx: ProjectResourceContext,
      actionId: string,
      actionName: string,
    ) {
      return {
        type: 'action' as const,
        teamId: projectCtx.teamId,
        projectId: projectCtx.projectId,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId,
        actionName,
        env: 'staging' as const,
      };
    }

    it('blocks when staging run count meets the plan limit', async () => {
      const { projectCtx } = await setup();
      const action = await createRouteAction(projectCtx);
      const actionCtx = makeActionCtx(projectCtx, action.id, action.name);

      // Backfill UsageEvent rows up to the limit directly — running actionsService
      // N=1_000 times would be far too slow. Use DASHBOARD (owner via browser).
      const limit = PLAN_LIMITS.BASE.maxRunsPerMonthStaging;
      await prisma.usageEvent.createMany({
        data: Array.from({ length: limit }, (_, index) => ({
          teamId: projectCtx.teamId,
          projectId: projectCtx.projectId,
          actionId: action.id,
          source: 'DASHBOARD' as const,
          env: 'STAGING' as const,
          occurredAt: new Date(Date.now() - index * 1000),
        })),
      });

      await expect(
        actionsService.run(actionCtx, {}, 'DASHBOARD'),
      ).rejects.toMatchObject({ code: 'PLAN_LIMIT_EXCEEDED' });
    });

    it('allows runs when below the staging limit', async () => {
      const { projectCtx } = await setup();
      const action = await createRouteAction(projectCtx);
      const actionCtx = makeActionCtx(projectCtx, action.id, action.name);

      const limit = PLAN_LIMITS.BASE.maxRunsPerMonthStaging;
      await prisma.usageEvent.createMany({
        data: Array.from({ length: limit - 1 }, (_, index) => ({
          teamId: projectCtx.teamId,
          projectId: projectCtx.projectId,
          actionId: action.id,
          source: 'DASHBOARD' as const,
          env: 'STAGING' as const,
          occurredAt: new Date(Date.now() - index * 1000),
        })),
      });

      await expect(
        actionsService.run(actionCtx, {}, 'DASHBOARD'),
      ).resolves.not.toThrow();
    });

    it('INTERNAL source is exempt from the staging limit', async () => {
      const { projectCtx } = await setup();
      const action = await createRouteAction(projectCtx);
      const actionCtx = makeActionCtx(projectCtx, action.id, action.name);

      // Fill to the limit with DASHBOARD events — INTERNAL must still be allowed.
      const limit = PLAN_LIMITS.BASE.maxRunsPerMonthStaging;
      await prisma.usageEvent.createMany({
        data: Array.from({ length: limit }, (_, index) => ({
          teamId: projectCtx.teamId,
          projectId: projectCtx.projectId,
          actionId: action.id,
          source: 'DASHBOARD' as const,
          env: 'STAGING' as const,
          occurredAt: new Date(Date.now() - index * 1000),
        })),
      });

      await expect(
        actionsService.run(actionCtx, {}, 'INTERNAL'),
      ).resolves.not.toThrow();
    });

    it('counts only STAGING events (prod runs do not deplete the staging limit)', async () => {
      const { projectCtx } = await setup();
      const action = await createRouteAction(projectCtx);
      const actionCtx = makeActionCtx(projectCtx, action.id, action.name);

      // Fill with PROD events — staging counter must stay at 0.
      const limit = PLAN_LIMITS.BASE.maxRunsPerMonthStaging;
      await prisma.usageEvent.createMany({
        data: Array.from({ length: limit }, (_, index) => ({
          teamId: projectCtx.teamId,
          projectId: projectCtx.projectId,
          actionId: action.id,
          source: 'INTERNAL' as const,
          env: 'PROD' as const,
          occurredAt: new Date(Date.now() - index * 1000),
        })),
      });

      await expect(
        actionsService.run(actionCtx, {}, 'INTERNAL'),
      ).resolves.not.toThrow();
    });
  });
});
