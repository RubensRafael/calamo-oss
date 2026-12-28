import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { StepDto } from '@calamo/shared';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

const commandStep = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'command', ref, args, output });

async function setup(
  dbManager: TestDatabaseManager,
  actionsService: ActionsService,
) {
  const { user } = await dbManager.createUser();
  const team = await dbManager.createTeam(user.id, {
    slug: `proj-${Math.random().toString(36).slice(2, 8)}`,
  });
  const project = await dbManager.createProject(team.id);
  const obj = await dbManager.createObject(project.id, {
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
  return { team, project, obj, projectCtx, actionsService };
}

async function createActionCtx(
  actionsService: ActionsService,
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

describe('isVisible projection', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let knex: KnexService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    knex = ctx.knex;
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function seedWithHiddenField(
    objectId: string,
    project: { id: string },
    pluralName: string,
  ) {
    await Promise.all([
      prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'email',
          label: 'Email',
          type: 'TEXT',
          isRequired: true,
          isNullable: false,
          isVisible: true,
        },
      }),
      prisma.fieldDefinition.create({
        data: {
          objectId,
          name: 'secret_token',
          label: 'Secret',
          type: 'TEXT',
          isRequired: false,
          isNullable: true,
          isVisible: false,
        },
      }),
    ]);
    await knex.testOnlyKnex.schema
      .withSchema(KnexService.prodSchemaNameFor(project.id))
      .alterTable(pluralName, (table) => {
        table.text('email').notNullable();
        table.text('secret_token');
      });
  }

  it('DB_INSERT omits non-visible keys from the returned row', async () => {
    const { project, obj, projectCtx } = await setup(dbManager, actionsService);
    await seedWithHiddenField(obj.id, project, obj.pluralName);
    const ctx = await createActionCtx(
      actionsService,
      projectCtx,
      'insert_with_secret',
      [
        commandStep(
          'DB_INSERT',
          {
            object: 'customers',
            data: { email: 'a@x', secret_token: 'shh' },
          },
          'created',
        ),
      ],
    );
    const inserted = (await actionsService.run(ctx, {}, 'INTERNAL')) as Record<
      string,
      unknown
    >;
    expect(inserted.id).toBeDefined();
    expect(inserted.email).toBe('a@x');
    expect('secret_token' in inserted).toBe(false);
  });

  it('DB_GET_ONE_BY_ID projects the hidden key out', async () => {
    const { project, obj, projectCtx } = await setup(dbManager, actionsService);
    await seedWithHiddenField(obj.id, project, obj.pluralName);
    const insertCtx = await createActionCtx(
      actionsService,
      projectCtx,
      'insert_then_get',
      [
        commandStep(
          'DB_INSERT',
          {
            object: 'customers',
            data: { email: 'a@x', secret_token: 'shh' },
          },
          'created',
        ),
      ],
    );
    const inserted = (await actionsService.run(insertCtx, {}, 'INTERNAL')) as {
      id: string;
    };
    const getCtx = await createActionCtx(
      actionsService,
      projectCtx,
      'fetch_by_id',
      [
        commandStep(
          'DB_GET_ONE_BY_ID',
          { object: 'customers', id: inserted.id },
          'found',
        ),
      ],
    );
    const found = (await actionsService.run(getCtx, {}, 'INTERNAL')) as Record<
      string,
      unknown
    >;
    expect(found.email).toBe('a@x');
    expect('secret_token' in found).toBe(false);
  });

  it('DB_LIST projects every row', async () => {
    const { project, obj, projectCtx } = await setup(dbManager, actionsService);
    await seedWithHiddenField(obj.id, project, obj.pluralName);
    const insertCtx = await createActionCtx(
      actionsService,
      projectCtx,
      'seed_two',
      [
        commandStep(
          'DB_INSERT',
          { object: 'customers', data: { email: 'a@x', secret_token: 's1' } },
          'a',
        ),
        commandStep(
          'DB_INSERT',
          { object: 'customers', data: { email: 'b@x', secret_token: 's2' } },
          'b',
        ),
      ],
    );
    await actionsService.run(insertCtx, {}, 'INTERNAL');
    const listCtx = await createActionCtx(
      actionsService,
      projectCtx,
      'list_with_projection',
      [commandStep('DB_LIST', { object: 'customers' }, 'rows')],
    );
    const rows = (await actionsService.run(listCtx, {}, 'INTERNAL')) as Record<
      string,
      unknown
    >[];
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect('secret_token' in row).toBe(false);
    }
  });

  it('DB_DELETE returns the row with hidden key stripped', async () => {
    const { project, obj, projectCtx } = await setup(dbManager, actionsService);
    await seedWithHiddenField(obj.id, project, obj.pluralName);
    const insertCtx = await createActionCtx(
      actionsService,
      projectCtx,
      'insert_then_delete',
      [
        commandStep(
          'DB_INSERT',
          { object: 'customers', data: { email: 'a@x', secret_token: 's' } },
          'created',
        ),
      ],
    );
    const created = (await actionsService.run(insertCtx, {}, 'INTERNAL')) as {
      id: string;
    };
    const deleteCtx = await createActionCtx(
      actionsService,
      projectCtx,
      'delete_by_id',
      [
        commandStep(
          'DB_DELETE',
          { object: 'customers', id: created.id },
          'deleted',
        ),
      ],
    );
    const deleted = (await actionsService.run(
      deleteCtx,
      {},
      'INTERNAL',
    )) as Record<string, unknown>;
    expect(deleted.id).toBe(created.id);
    expect('secret_token' in deleted).toBe(false);
  });
});
