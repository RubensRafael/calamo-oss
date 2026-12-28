import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Role } from '@calamo/db';
import type {
  ActionInputDto,
  ActionResponseDto,
  CreateActionDto,
  StepDto,
} from '@calamo/shared';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import type { ActionResourceContext } from '../../../src/modules/auth/resource-resolvers';
import type { CommandHandler } from '../../../src/modules/engine/command.types';
import { coreCommands } from '../../../src/modules/engine/commands';
import { PrismaService } from '../../../src/modules/shared/prisma.service';
import type { Prisma } from '@calamo/db';

const TEST_ECHO = 'TEST_ECHO';
const TEST_ADD = 'TEST_ADD';

const stubCatalog = {
  description: 'test',
  args: [],
  returns: { type: 'UNKNOWN' as const },
};

const testEcho: CommandHandler = {
  name: TEST_ECHO,
  catalog: stubCatalog,
  execute: (args) => Promise.resolve({ value: args.value }),
};

const testAdd: CommandHandler = {
  name: TEST_ADD,
  catalog: stubCatalog,
  execute: (args) => {
    const a = Number(args.a ?? 0);
    const b = Number(args.b ?? 0);
    return Promise.resolve({ value: a + b });
  },
};

const commandStep = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'command', ref, args, output });

const actionStep = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
): StepDto => ({ kind: 'action', ref, args, output });

describe('Actions E2E', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    prisma = app.get(PrismaService);

    coreCommands[TEST_ECHO] = testEcho;
    coreCommands[TEST_ADD] = testAdd;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    delete coreCommands[TEST_ECHO];
    delete coreCommands[TEST_ADD];
    await app.close();
  });

  describe('POST /projects/:projectId/actions', () => {
    it('creates an action with typed inputs and steps', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t1' });
      const project = await dbManager.createProject(team.id, 'act-p1');

      const res = await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'greet',
          inputs: [{ name: 'name', type: 'TEXT' }],
          steps: [commandStep(TEST_ECHO, { value: 'ref.inputs.name' }, 'out')],
        })
        .expect(201);

      const body = res.body as ActionResponseDto;
      expect(body.name).toBe('greet');
      expect(body.inputs).toEqual([{ name: 'name', type: 'TEXT' }]);
      expect(body.steps).toHaveLength(1);
    });

    it('rejects non-snake_case name', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t2' });
      const project = await dbManager.createProject(team.id, 'act-p2');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'Greet', steps: [] })
        .expect(400);
    });

    it('rejects duplicate input names', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-ti' });
      const project = await dbManager.createProject(team.id, 'act-pi');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'dup_inputs',
          inputs: [
            { name: 'x', type: 'TEXT' },
            {
              name: 'x',
              type: 'NUMBER',
              primitiveInputValidation: { required: false },
            },
          ],
          steps: [],
        })
        .expect(400);
    });

    it('rejects duplicate step output', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t3' });
      const project = await dbManager.createProject(team.id, 'act-p3');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'dup',
          steps: [
            commandStep(TEST_ECHO, { value: 1 }, 'same'),
            commandStep(TEST_ECHO, { value: 2 }, 'same'),
          ],
        })
        .expect(400);
    });

    it('rejects duplicate action name in project', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t4' });
      const project = await dbManager.createProject(team.id, 'act-p4');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'dup_name', steps: [] })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'dup_name', steps: [] })
        .expect(400);
    });

    it('rejects MEMBER role', async () => {
      const owner = await dbManager.createUser();
      const member = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, {
        slug: 'act-t5',
      });
      await dbManager.addMember(member.user.id, team.id, Role.MEMBER);
      const project = await dbManager.createProject(team.id, 'act-p5');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(member.token))
        .send({ name: 'nope', steps: [] })
        .expect(403);
    });
  });

  describe('GET /projects/:projectId/actions', () => {
    it('lists actions for the project', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t6' });
      const project = await dbManager.createProject(team.id, 'act-p6');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'one', steps: [] })
        .expect(201);

      const res = await request(app.getHttpServer())
        .get(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .expect(200);

      const body = res.body as ActionResponseDto[];
      expect(body).toHaveLength(1);
      expect(body[0].name).toBe('one');
    });
  });

  describe('PATCH /actions/:actionId', () => {
    it('updates steps and type', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t7' });
      const project = await dbManager.createProject(team.id, 'act-p7');

      const created = await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'editable', steps: [] })
        .expect(201);
      const id = (created.body as ActionResponseDto).id;

      const res = await request(app.getHttpServer())
        .patch(`/actions/${id}`)
        .set(authAs(token))
        .send({
          type: 'route',
          method: 'POST',
          path: '/editable',
          steps: [commandStep(TEST_ECHO, { value: 42 }, 'result')],
        })
        .expect(200);

      const body = res.body as ActionResponseDto;
      expect(body.type).toBe('route');
      expect(body.steps).toHaveLength(1);
    });

    it('renames the action via PATCH', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t8' });
      const project = await dbManager.createProject(team.id, 'act-p8');

      const created = await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'old_name', steps: [] })
        .expect(201);
      const id = (created.body as ActionResponseDto).id;

      const res = await request(app.getHttpServer())
        .patch(`/actions/${id}`)
        .set(authAs(token))
        .send({ name: 'renamed' })
        .expect(200);

      expect((res.body as ActionResponseDto).name).toBe('renamed');
    });

    it('rejects PATCH name colliding with another action in the project', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t9' });
      const project = await dbManager.createProject(team.id, 'act-p9');

      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'taken', steps: [] })
        .expect(201);

      const other = await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'other', steps: [] })
        .expect(201);
      const otherId = (other.body as ActionResponseDto).id;

      await request(app.getHttpServer())
        .patch(`/actions/${otherId}`)
        .set(authAs(token))
        .send({ name: 'taken' })
        .expect(400);
    });
  });

  describe('DELETE /actions/:actionId', () => {
    it('deletes the action', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-t9' });
      const project = await dbManager.createProject(team.id, 'act-p9');

      const created = await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'to_delete', steps: [] })
        .expect(201);
      const id = (created.body as ActionResponseDto).id;

      await request(app.getHttpServer())
        .delete(`/actions/${id}`)
        .set(authAs(token))
        .expect(200);

      await request(app.getHttpServer())
        .get(`/actions/${id}`)
        .set(authAs(token))
        .expect(404);
    });
  });

  describe('ActionsService.run (internal consumer API)', () => {
    async function createAction(
      dto: Omit<CreateActionDto, 'inputs'> & { inputs?: ActionInputDto[] },
    ): Promise<ActionResourceContext & { projectId: string }> {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `run-t-${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);
      const action = await actionsService.create(
        {
          type: 'project',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        { ...dto, inputs: dto.inputs ?? [] },
      );
      return {
        type: 'action',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId: action.id,
        actionName: action.name,
      };
    }

    async function addAction(
      projectId: string,
      teamId: string,
      dto: Omit<CreateActionDto, 'inputs'> & { inputs?: ActionInputDto[] },
    ) {
      return actionsService.create(
        {
          type: 'project',
          teamId,
          projectId,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
        },
        { ...dto, inputs: dto.inputs ?? [] },
      );
    }

    it('returns the last step output', async () => {
      const ctx = await createAction({
        name: 'last_wins',
        steps: [
          commandStep(TEST_ADD, { a: 2, b: 3 }, 'sum'),
          commandStep(TEST_ECHO, { value: 'ref.outputs.sum' }, 'out'),
        ],
      });
      const result = await actionsService.run(ctx, {}, 'INTERNAL');
      expect(result).toEqual({ value: { value: 5 } });
    });

    it('validates declared inputs at entry (missing required)', async () => {
      const ctx = await createAction({
        name: 'needs_name',
        inputs: [{ name: 'user_name', type: 'TEXT' }],
        steps: [
          commandStep(TEST_ECHO, { value: 'ref.inputs.user_name' }, 'out'),
        ],
      });
      await expect(actionsService.run(ctx, {}, 'INTERNAL')).rejects.toThrow();
    });

    it('validates declared inputs at entry (wrong type)', async () => {
      const ctx = await createAction({
        name: 'needs_number',
        inputs: [{ name: 'count', type: 'NUMBER' }],
        steps: [commandStep(TEST_ECHO, { value: 'ref.inputs.count' }, 'out')],
      });
      await expect(
        actionsService.run(ctx, { count: 'not-a-number' }, 'INTERNAL'),
      ).rejects.toThrow();
    });

    it('resolves ref.inputs.<name> via deep lookup', async () => {
      const ctx = await createAction({
        name: 'deep_ref',
        inputs: [{ name: 'who', type: 'TEXT' }],
        steps: [commandStep(TEST_ECHO, { value: 'ref.inputs.who' }, 'out')],
      });
      const result = await actionsService.run(
        ctx,
        { who: 'alice' },
        'INTERNAL',
      );
      expect(result).toEqual({ value: 'alice' });
    });

    it('returns undefined when the action has no steps', async () => {
      const ctx = await createAction({ name: 'noop', steps: [] });
      const result = await actionsService.run(ctx, {}, 'INTERNAL');
      expect(result).toBeUndefined();
    });

    it('invokes another action as a step (kind=action)', async () => {
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-nest' });
      const project = await dbManager.createProject(team.id);

      // Inner action: echoes the `value` input.
      await addAction(project.id, team.id, {
        name: 'inner',
        inputs: [{ name: 'value', type: 'TEXT' }],
        steps: [commandStep(TEST_ECHO, { value: 'ref.inputs.value' }, 'out')],
      });

      // Outer action: calls `inner` with a literal, returns its result.
      const outer = await addAction(project.id, team.id, {
        name: 'outer',
        steps: [actionStep('inner', { value: 'hello' }, 'nested')],
      });

      const ctx: ActionResourceContext = {
        type: 'action',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId: outer.id,
        actionName: outer.name,
      };
      const result = await actionsService.run(ctx, {}, 'INTERNAL');
      expect(result).toEqual({ value: 'hello' });
    });

    it('detects indirect action cycles (A → B → A) at runtime as a safety net', async () => {
      // Save-time validation now blocks indirect cycles, so we bypass it
      // via direct prisma writes to verify the runner's safety-net check
      // (defends against race conditions, manual SQL, scaffold bugs).
      //
      // We create the project row directly (no tenant schema DDL) because the
      // runner only queries Prisma metadata tables — it never touches the
      // tenant Postgres schema — so skipping createProject() avoids the slow
      // CREATE SCHEMA that would otherwise eat into this test's time budget.
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-cyc' });
      const project = await prisma.project.create({
        data: {
          teamId: team.id,
          slug: `proj-cyc-${Math.random().toString(36).slice(2, 8)}`,
        },
      });

      const a = await prisma.actionDefinition.create({
        data: {
          projectId: project.id,
          name: 'a_cycle',
          type: 'function',
          inputs: [],
          steps: [
            actionStep('b_cycle', {}, 'x'),
          ] as unknown as Prisma.InputJsonValue,
        },
      });
      await prisma.actionDefinition.create({
        data: {
          projectId: project.id,
          name: 'b_cycle',
          type: 'function',
          inputs: [],
          steps: [
            actionStep('a_cycle', {}, 'x'),
          ] as unknown as Prisma.InputJsonValue,
        },
      });

      const ctx: ActionResourceContext = {
        type: 'action',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId: a.id,
        actionName: a.name,
      };
      await expect(actionsService.run(ctx, {}, 'INTERNAL')).rejects.toThrow(
        /cycle detected/,
      );
    }, 60_000);

    it('blocks indirect cycles at save-time when authored via the API', async () => {
      // Companion to the runtime safety-net test above — verifies the
      // public service path catches A → B → A when updating in sequence.
      const { user } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, { slug: 'act-cyc-2' });
      const project = await dbManager.createProject(team.id);

      const a = await addAction(project.id, team.id, {
        name: 'a_cycle',
        steps: [],
      });
      await addAction(project.id, team.id, {
        name: 'b_cycle',
        steps: [actionStep('a_cycle', {}, 'x')],
      });

      const updatePromise = actionsService.update(
        {
          type: 'action',
          teamId: team.id,
          projectId: project.id,
          neonDatabaseUrl: null,
          teamNeonDatabaseUrl: null,
          migrating: false,
          actionId: a.id,
          actionName: a.name,
        },
        { steps: [actionStep('b_cycle', {}, 'x')] },
      );
      await expect(updatePromise).rejects.toMatchObject({
        fields: { 'steps.0.ref': [expect.stringMatching(/loops back/)] },
      });
    });
  });

  describe('save-time ref validation', () => {
    async function makeProjectCtx() {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `val-${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);
      return { project, token };
    }

    it('rejects create with unknown command ref (400)', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'bad_cmd',
          steps: [commandStep('NOT_REGISTERED', {}, 'x')],
        })
        .expect(400);
    });

    it('rejects create with unknown action ref (400)', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'bad_action',
          steps: [actionStep('missing_action', {}, 'x')],
        })
        .expect(400);
    });

    it('rejects create with self-reference (400)', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'selfcall',
          steps: [actionStep('selfcall', {}, 'x')],
        })
        .expect(400);
    });

    it('rejects update introducing unknown command (400)', async () => {
      const { project, token } = await makeProjectCtx();
      const created = await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({ name: 'ok', steps: [] })
        .expect(201);
      const id = (created.body as ActionResponseDto).id;

      await request(app.getHttpServer())
        .patch(`/actions/${id}`)
        .set(authAs(token))
        .send({ steps: [commandStep('NOT_REGISTERED', {}, 'x')] })
        .expect(400);
    });

    it('accepts create when all refs resolve', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'valid',
          steps: [commandStep('STR_UPPER', { value: 'hi' }, 'loud')],
        })
        .expect(201);
    });

    it('rejects create with object:<name> input referencing a missing object (400)', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'missing_object_ref',
          inputs: [{ name: 'payload', type: 'object:nonexistent_ones' }],
          steps: [],
        })
        .expect(400);
    });

    it('accepts create when object:<name> input references an existing object', async () => {
      const { project, token } = await makeProjectCtx();
      await dbManager.createObject(project.id, {
        name: 'widget',
        pluralName: 'widgets',
      });
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'takes_widget',
          inputs: [{ name: 'payload', type: 'object:widgets' }],
          steps: [],
        })
        .expect(201);
    });

    it('accepts create with partial:<name> input', async () => {
      const { project, token } = await makeProjectCtx();
      await dbManager.createObject(project.id, {
        name: 'widget',
        pluralName: 'widgets',
      });
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'patches_widget',
          inputs: [{ name: 'payload', type: 'partial:widgets' }],
          steps: [],
        })
        .expect(201);
    });
  });

  describe('route validation (type=route)', () => {
    async function makeProjectCtx() {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `r${Math.random().toString(36).slice(2, 8)}`,
      });
      const project = await dbManager.createProject(team.id);
      return { user, token, team, project };
    }

    it('rejects type=route without method and path (400)', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'no_route',
          type: 'route',
          steps: [],
        })
        .expect(400);
    });

    it('accepts path with unused params (no url-sourced input required)', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'unused_url_param',
          type: 'route',
          method: 'GET',
          path: '/widgets/:id',
          steps: [],
        })
        .expect(201);
    });

    it('rejects url-sourced input without matching path param (400)', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'orphan_url_input',
          type: 'route',
          method: 'GET',
          path: '/widgets',
          inputs: [
            {
              name: 'id',
              type: 'UUID',
              primitiveSourceConfig: { source: 'url', target: 'id' },
            },
          ],
          steps: [],
        })
        .expect(400);
    });

    it('rejects url-sourced input with object-shaped type (400)', async () => {
      const { project, token } = await makeProjectCtx();
      await dbManager.createObject(project.id, {
        name: 'widget',
        pluralName: 'widgets',
      });
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'bad_url_shape',
          type: 'route',
          method: 'POST',
          path: '/widgets/:payload',
          inputs: [
            {
              name: 'payload',
              type: 'object:widgets',
              primitiveSourceConfig: { source: 'url', target: 'payload' },
            },
          ],
          steps: [],
        })
        .expect(400);
    });

    it('rejects GET with object-shaped body input (400)', async () => {
      const { project, token } = await makeProjectCtx();
      await dbManager.createObject(project.id, {
        name: 'widget',
        pluralName: 'widgets',
      });
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'get_with_body',
          type: 'route',
          method: 'GET',
          path: '/widgets',
          inputs: [{ name: 'payload', type: 'object:widgets' }],
          steps: [],
        })
        .expect(400);
    });

    it('accepts a valid POST route with object body + url params', async () => {
      const { project, token } = await makeProjectCtx();
      await dbManager.createObject(project.id, {
        name: 'widget',
        pluralName: 'widgets',
      });
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'create_widget',
          type: 'route',
          method: 'POST',
          path: '/widgets',
          inputs: [{ name: 'body', type: 'object:widgets' }],
          steps: [],
        })
        .expect(201);
    });

    it('rejects a second public action with the same method + path in the same team', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'first',
          type: 'route',
          method: 'GET',
          path: '/things',
          steps: [],
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'second',
          type: 'route',
          method: 'GET',
          path: '/things',
          steps: [],
        })
        .expect(400);
    });

    it('treats :foo and :bar as colliding (normalized path)', async () => {
      const { project, token } = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'by_id',
          type: 'route',
          method: 'GET',
          path: '/things/:id',
          inputs: [
            {
              name: 'id',
              type: 'UUID',
              primitiveSourceConfig: { source: 'url', target: 'id' },
            },
          ],
          steps: [],
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/actions`)
        .set(authAs(token))
        .send({
          name: 'by_uuid',
          type: 'route',
          method: 'GET',
          path: '/things/:uuid',
          inputs: [
            {
              name: 'uuid',
              type: 'UUID',
              primitiveSourceConfig: { source: 'url', target: 'uuid' },
            },
          ],
          steps: [],
        })
        .expect(400);
    });

    it('allows the same method + path across different teams', async () => {
      const a = await makeProjectCtx();
      const b = await makeProjectCtx();
      await request(app.getHttpServer())
        .post(`/projects/${a.project.id}/actions`)
        .set(authAs(a.token))
        .send({
          name: 'shared_path',
          type: 'route',
          method: 'GET',
          path: '/same',
          steps: [],
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/projects/${b.project.id}/actions`)
        .set(authAs(b.token))
        .send({
          name: 'shared_path',
          type: 'route',
          method: 'GET',
          path: '/same',
          steps: [],
        })
        .expect(201);
    });
  });

  describe('resource resolver', () => {
    it('returns 404 when action does not exist', async () => {
      const { token } = await dbManager.createUser();

      await request(app.getHttpServer())
        .get(`/actions/nonexistent-id`)
        .set(authAs(token))
        .expect(404);
    });

    it('returns 403 when user is not a member of the action’s team', async () => {
      const a = await dbManager.createUser();
      const b = await dbManager.createUser();
      const teamA = await dbManager.createTeam(a.user.id, { slug: 'act-x1' });
      await dbManager.createTeam(b.user.id, { slug: 'act-x2' });
      const projectA = await dbManager.createProject(teamA.id, 'act-x-p');

      const created = await request(app.getHttpServer())
        .post(`/projects/${projectA.id}/actions`)
        .set(authAs(a.token))
        .send({ name: 'secret', steps: [] })
        .expect(201);
      const id = (created.body as ActionResponseDto).id;

      await request(app.getHttpServer())
        .get(`/actions/${id}`)
        .set(authAs(b.token))
        .expect(403);
    });
  });
});
