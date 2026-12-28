import type { INestApplication } from '@nestjs/common';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import type { App } from 'supertest/types';
import request from 'supertest';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import { ObjectsService } from '../../../src/modules/objects/objects.service';
import { FieldsService } from '../../../src/modules/objects/fields.service';

type McpBody = { result?: unknown; error?: { code: number; message: string } };

describe('MCP server (e2e)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let objectsService: ObjectsService;
  let fieldsService: FieldsService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    objectsService = app.get(ObjectsService);
    fieldsService = app.get(FieldsService);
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
      slug: `mcp-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    const projectCtx = {
      type: 'project' as const,
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };

    // objectsService.create auto-generates scaffold route actions:
    // list_widgets, create_widget, update_widget_by_id, delete_widget_by_id
    const obj = await objectsService.create(projectCtx, {
      name: 'widget',
      pluralName: 'widgets',
      singularLabel: 'Widget',
      pluralLabel: 'Widgets',
    });

    await fieldsService.create(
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

    return { project, token };
  }

  function mcp(
    projectSlug: string,
    token: string,
    method: string,
    params?: unknown,
  ) {
    return request(app.getHttpServer())
      .post(`/mcp`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${token}`)
      .send({ jsonrpc: '2.0', id: 1, method, params });
  }

  // ── initialize ───────────────────────────────────────────────────────────

  it('initialize returns server info and capabilities', async () => {
    const { project, token } = await setup();
    const res = await mcp(project.slug, token, 'initialize').expect(200);
    const { result } = res.body as McpBody;
    const init = result as {
      protocolVersion: string;
      serverInfo: { name: string };
      capabilities: { tools: object };
    };
    expect(init.serverInfo.name).toBe('calamo-mcp');
    expect(init.capabilities.tools).toBeDefined();
    expect(typeof init.protocolVersion).toBe('string');
  });

  // ── tools/list ───────────────────────────────────────────────────────────

  it('tools/list returns scaffold route actions as tools', async () => {
    const { project, token } = await setup();
    const res = await mcp(project.slug, token, 'tools/list').expect(200);
    const { result } = res.body as McpBody;
    const { tools } = result as { tools: Array<{ name: string }> };
    const names = tools.map((tool) => tool.name);
    expect(names).toContain('list_widgets');
    expect(names).toContain('create_widget');
  });

  it('tools/list includes inputSchema with object properties for create', async () => {
    const { project, token } = await setup();
    const res = await mcp(project.slug, token, 'tools/list').expect(200);
    const { result } = res.body as McpBody;
    const { tools } = result as {
      tools: Array<{
        name: string;
        inputSchema: { type: string; properties: Record<string, object> };
      }>;
    };
    const create = tools.find((tool) => tool.name === 'create_widget')!;
    expect(create.inputSchema.type).toBe('object');
    expect(create.inputSchema.properties['body']).toBeDefined();
  });

  // ── tools/call ───────────────────────────────────────────────────────────

  it('tools/call list_widgets returns empty array initially', async () => {
    const { project, token } = await setup();
    const res = await mcp(project.slug, token, 'tools/call', {
      name: 'list_widgets',
      arguments: {},
    }).expect(200);
    const { result } = res.body as McpBody;
    const { content } = result as {
      content: Array<{ type: string; text: string }>;
    };
    expect(content[0].type).toBe('text');
    expect(JSON.parse(content[0].text)).toEqual([]);
  });

  it('tools/call create_widget inserts a row and returns it', async () => {
    const { project, token } = await setup();
    const res = await mcp(project.slug, token, 'tools/call', {
      name: 'create_widget',
      arguments: { body: { name: 'Alpha' } },
    }).expect(200);
    const { result } = res.body as McpBody;
    const { content, isError } = result as {
      content: Array<{ text: string }>;
      isError?: boolean;
    };
    expect(isError).toBeUndefined();
    const row = JSON.parse(content[0].text) as { name: string; id: string };
    expect(row.name).toBe('Alpha');
    expect(typeof row.id).toBe('string');
  });

  it('tools/call with missing required field returns isError:true', async () => {
    const { project, token } = await setup();
    const res = await mcp(project.slug, token, 'tools/call', {
      name: 'create_widget',
      arguments: { body: {} },
    }).expect(200);
    const { result } = res.body as McpBody;
    const { isError } = result as { isError: boolean };
    expect(isError).toBe(true);
  });

  it('tools/call unknown tool returns JSON-RPC error', async () => {
    const { project, token } = await setup();
    const res = await mcp(project.slug, token, 'tools/call', {
      name: 'nonexistent_tool',
      arguments: {},
    }).expect(200);
    const body = res.body as McpBody;
    expect(body.error).toBeDefined();
    expect(body.result).toBeUndefined();
  });

  // ── unknown method ────────────────────────────────────────────────────────

  it('unknown method returns JSON-RPC error', async () => {
    const { project, token } = await setup();
    const res = await mcp(project.slug, token, 'unknown/method').expect(200);
    const body = res.body as McpBody;
    expect(body.error).toBeDefined();
    expect(body.result).toBeUndefined();
  });

  // ── auth ──────────────────────────────────────────────────────────────────

  it('missing auth returns 401', async () => {
    const { project } = await setup();
    await request(app.getHttpServer())
      .post(`/mcp`)
      .set(PROJECT_SLUG_HEADER, project.slug)
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
      .expect(401);
  });
});
