import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { planLimits, type StepDto } from '@calamo/shared';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import { ProjectsService } from '../../../src/modules/projects/projects.service';
import { UsageService } from '../../../src/modules/usage/usage.service';
import { KnexService } from '../../../src/modules/shared/knex.service';
import { PrismaService } from '../../../src/modules/shared/prisma.service';
import {
  RECORD_COUNTER_TABLE,
  ROW_COUNT_COLUMN,
} from '../../../src/modules/shared/helpers/knex-record-counter';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';

const BASE = planLimits('BASE');

const insertStep: StepDto = {
  kind: 'command',
  ref: 'DB_INSERT',
  args: { object: 'customers', data: {} },
  output: 'out',
};
const computeStep: StepDto = {
  kind: 'command',
  ref: 'STR_CONCAT',
  args: { text1: 'a', text2: 'b' },
  output: 'out',
};

describe('Plan enforcement', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let projectsService: ProjectsService;
  let usageService: UsageService;
  let knex: KnexService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    projectsService = app.get(ProjectsService);
    usageService = app.get(UsageService);
    knex = app.get(KnexService);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  async function team() {
    const { user } = await dbManager.createUser();
    return dbManager.createTeam(user.id, {
      slug: `pe-${Math.random().toString(36).slice(2, 8)}`,
    });
  }

  async function project(teamId: string) {
    const proj = await dbManager.createProject(teamId);
    await dbManager.createObject(proj.id, {
      name: 'customer',
      pluralName: 'customers',
    });
    const projectCtx: ProjectResourceContext = {
      type: 'project',
      teamId,
      projectId: proj.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
    return { proj, projectCtx };
  }

  async function actionCtx(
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

  describe('projects limit (per team)', () => {
    it('blocks creating past the plan limit and is plan-driven', async () => {
      const t = await team();

      // BASE allows maxProjects; the next create is rejected.
      for (let i = 0; i < BASE.maxProjects; i++) {
        await projectsService.create(t.id, `${t.slug}-p${i}`);
      }
      await expect(
        projectsService.create(t.id, `${t.slug}-over`),
      ).rejects.toMatchObject({ status: 403 });

      // Upgrading the team's plan raises the ceiling.
      await prisma.team.update({ where: { id: t.id }, data: { plan: 'PRO' } });
      await expect(
        projectsService.create(t.id, `${t.slug}-pro`),
      ).resolves.toBeDefined();
    });
  });

  describe('records limit (per project)', () => {
    it('blocks DB_INSERT once the project hits its record limit', async () => {
      const t = await team();
      const { proj, projectCtx } = await project(t.id);
      const ctx = await actionCtx(projectCtx, 'ins', [insertStep]);

      // Fresh project: insert succeeds.
      await expect(
        actionsService.run(ctx, {}, 'INTERNAL'),
      ).resolves.toBeDefined();

      // Force the counter to the limit; the next insert is rejected.
      const schema = KnexService.prodSchemaNameFor(proj.id);
      await knex
        .testOnlyKnex(`${schema}.${RECORD_COUNTER_TABLE}`)
        .update({ [ROW_COUNT_COLUMN]: BASE.maxRecordsPerProject });

      await expect(
        actionsService.run(ctx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({ code: 'PLAN_LIMIT_EXCEEDED' });
    });
  });

  describe('runs limit (per project, consumer traffic only)', () => {
    it('counts only consumer runs (API/END_USER/MCP)', async () => {
      const t = await team();
      const { proj } = await project(t.id);
      await prisma.usageEvent.createMany({
        data: (
          ['API', 'END_USER', 'MCP', 'DASHBOARD', 'INTERNAL'] as const
        ).map((source) => ({
          teamId: t.id,
          projectId: proj.id,
          actionId: 'a',
          source,
          env: 'PROD' as const,
        })),
      });

      expect(await usageService.countConsumerRunsThisPeriod(proj.id)).toBe(3);
    });

    it('blocks a consumer run at the limit but never an owner DASHBOARD run', async () => {
      const t = await team();
      const { projectCtx } = await project(t.id);
      const ctx = await actionCtx(projectCtx, 'compute', [computeStep]);

      jest
        .spyOn(usageService, 'countConsumerRunsThisPeriod')
        .mockResolvedValue(BASE.maxRunsPerMonthPerProject);

      await expect(actionsService.run(ctx, {}, 'API')).rejects.toMatchObject({
        code: 'PLAN_LIMIT_EXCEEDED',
      });
      await expect(actionsService.run(ctx, {}, 'DASHBOARD')).resolves.toBe(
        'ab',
      );
    });
  });
});
