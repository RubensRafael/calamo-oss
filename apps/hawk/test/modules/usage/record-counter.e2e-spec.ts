import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import { UsageService } from '../../../src/modules/usage/usage.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { RecordUsageDto, StepDto } from '@calamo/shared';

const commandStep = (ref: string, args: Record<string, unknown>): StepDto => ({
  kind: 'command',
  ref,
  args,
  output: 'out',
});

describe('Record counter (_usage)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let usageService: UsageService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    usageService = app.get(UsageService);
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
      slug: `rc-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    await dbManager.createObject(project.id, {
      name: 'customer',
      pluralName: 'customers',
    });
    const projectCtx: ProjectResourceContext = {
      type: 'project',
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
    return { token, project, projectCtx };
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

  const insertSteps = [
    commandStep('DB_INSERT', { object: 'customers', data: {} }),
  ];

  function count(projectId: string): Promise<number> {
    return usageService
      .getProjectRecordCount({ id: projectId, neonDatabaseUrl: null })
      .then((dto) => dto.rowCount);
  }

  it('starts at zero for a fresh project', async () => {
    const { project } = await setup();
    expect(await count(project.id)).toBe(0);
  });

  it('increments on insert and decrements on delete', async () => {
    const { project, projectCtx } = await setup();
    const insert = await actionCtx(projectCtx, 'ins', insertSteps);

    await actionsService.run(insert, {}, 'INTERNAL');
    const second = (await actionsService.run(insert, {}, 'INTERNAL')) as {
      id: string;
    };
    await actionsService.run(insert, {}, 'INTERNAL');
    expect(await count(project.id)).toBe(3);

    const del = await actionCtx(projectCtx, 'del', [
      commandStep('DB_DELETE', { object: 'customers', id: second.id }),
    ]);
    await actionsService.run(del, {}, 'INTERNAL');
    expect(await count(project.id)).toBe(2);
  });

  it('leaves the count unchanged when a delete finds no row (atomic rollback)', async () => {
    const { project, projectCtx } = await setup();
    const insert = await actionCtx(projectCtx, 'ins', insertSteps);
    await actionsService.run(insert, {}, 'INTERNAL');

    const del = await actionCtx(projectCtx, 'del', [
      commandStep('DB_DELETE', {
        object: 'customers',
        id: '00000000-0000-0000-0000-000000000000',
      }),
    ]);
    await expect(actionsService.run(del, {}, 'INTERNAL')).rejects.toThrow();

    expect(await count(project.id)).toBe(1);
  });

  it('does not count staging inserts against the prod counter', async () => {
    const { project, projectCtx } = await setup();
    const insert = await actionCtx(projectCtx, 'ins', insertSteps);

    await actionsService.run({ ...insert, env: 'staging' }, {}, 'INTERNAL');
    await actionsService.run(insert, {}, 'INTERNAL');

    expect(await count(project.id)).toBe(1);
  });

  it('exposes the count over GET /projects/:id/usage/records', async () => {
    const { project, projectCtx, token } = await setup();
    const insert = await actionCtx(projectCtx, 'ins', insertSteps);
    await actionsService.run(insert, {}, 'INTERNAL');
    await actionsService.run(insert, {}, 'INTERNAL');

    const res = await request(app.getHttpServer())
      .get(`/projects/${project.id}/usage/records`)
      .set(authAs(token))
      .expect(200);

    expect((res.body as RecordUsageDto).rowCount).toBe(2);
  });
});
