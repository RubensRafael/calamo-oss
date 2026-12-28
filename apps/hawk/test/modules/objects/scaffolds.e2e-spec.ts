import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { ObjectsService } from '../../../src/modules/objects/objects.service';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';
import type { ProjectResourceContext } from '../../../src/modules/auth/resource-resolvers';

describe('Object scaffolds (#33)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let objectsService: ObjectsService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    objectsService = app.get(ObjectsService);
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function makeProjectCtx(slug: string): Promise<ProjectResourceContext> {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, { slug });
    const project = await dbManager.createProject(team.id);
    return {
      type: 'project',
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
  }

  it('auto-generates 5 CRUD actions with expected names on create', async () => {
    const ctx = await makeProjectCtx('scf-1');
    const obj = await objectsService.create(ctx, {
      name: 'widget',
      pluralName: 'widgets',
      singularLabel: 'Widget',
      pluralLabel: 'Widgets',
    });

    const actions = await prisma.actionDefinition.findMany({
      where: { projectId: obj.projectId },
      orderBy: { name: 'asc' },
    });
    const names = actions.map((a) => a.name).sort();
    expect(names).toEqual([
      'create_widget',
      'delete_widget_by_id',
      'get_widget_by_id',
      'list_widgets',
      'update_widget_by_id',
    ]);
  });

  it('scaffolds are non-internal and carry method + path', async () => {
    const ctx = await makeProjectCtx('scf-2');
    await objectsService.create(ctx, {
      name: 'widget',
      pluralName: 'widgets',
      singularLabel: 'Widget',
      pluralLabel: 'Widgets',
    });
    const actions = await prisma.actionDefinition.findMany({
      where: { projectId: ctx.projectId },
    });
    for (const a of actions) {
      expect(a.type).toBe('route');
      expect(a.method).not.toBeNull();
      expect(a.path).not.toBeNull();
    }
    const list = actions.find((a) => a.name === 'list_widgets');
    const create = actions.find((a) => a.name === 'create_widget');
    const getById = actions.find((a) => a.name === 'get_widget_by_id');
    const update = actions.find((a) => a.name === 'update_widget_by_id');
    const del = actions.find((a) => a.name === 'delete_widget_by_id');
    expect(list?.method).toBe('GET');
    expect(list?.path).toBe('/widgets');
    expect(create?.method).toBe('POST');
    expect(create?.path).toBe('/widgets');
    expect(getById?.method).toBe('GET');
    expect(getById?.path).toBe('/widgets/:id');
    expect(update?.method).toBe('PATCH');
    expect(update?.path).toBe('/widgets/:id');
    expect(del?.method).toBe('DELETE');
    expect(del?.path).toBe('/widgets/:id');
  });

  it('create scaffold references object:<plural>; update references partial:<plural>', async () => {
    const ctx = await makeProjectCtx('scf-3');
    await objectsService.create(ctx, {
      name: 'widget',
      pluralName: 'widgets',
      singularLabel: 'Widget',
      pluralLabel: 'Widgets',
    });
    const create = await prisma.actionDefinition.findFirst({
      where: { projectId: ctx.projectId, name: 'create_widget' },
    });
    const update = await prisma.actionDefinition.findFirst({
      where: { projectId: ctx.projectId, name: 'update_widget_by_id' },
    });
    const createInputs = create?.inputs as unknown as {
      name: string;
      type: string;
      primitiveSourceConfig?: { source: string; target: string };
    }[];
    const updateInputs = update?.inputs as unknown as {
      name: string;
      type: string;
      primitiveSourceConfig?: { source: string; target: string };
    }[];
    expect(createInputs.find((i) => i.name === 'body')?.type).toBe(
      'object:widgets',
    );
    expect(updateInputs.find((i) => i.name === 'body')?.type).toBe(
      'partial:widgets',
    );
    const updateIdInput = updateInputs.find((i) => i.name === 'id');
    expect(updateIdInput?.primitiveSourceConfig?.source).toBe('url');
    expect(updateIdInput?.primitiveSourceConfig?.target).toBe('id');
  });
});
