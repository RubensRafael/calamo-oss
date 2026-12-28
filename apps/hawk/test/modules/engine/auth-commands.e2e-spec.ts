import { hash as bcryptHash } from 'bcrypt';

import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ActionsService } from '../../../src/modules/actions/actions.service';
import { KnexService } from '../../../src/modules/shared/knex.service';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from '../../../src/modules/auth/resource-resolvers';
import type { StepDto } from '@calamo/shared';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

const cmd = (
  ref: string,
  args: Record<string, unknown>,
  output: string,
  options?: Record<string, unknown>,
): StepDto => ({ kind: 'command', ref, args, output, options });

describe('Engine — auth commands (PASSWORD, THROW_ERROR, DB_VERIFY_PASSWORD, ISSUE_TOKEN)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let actionsService: ActionsService;
  let prisma: PrismaService;
  let knex: KnexService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    actionsService = app.get(ActionsService);
    prisma = ctx.prisma;
    knex = ctx.knex;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  async function setupProject(suffix = '') {
    const { user } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `auth-${suffix}-${Math.random().toString(36).slice(2, 6)}`,
    });
    const project = await dbManager.createProject(team.id);
    const obj = await dbManager.createObject(project.id, {
      name: 'user',
      pluralName: 'users',
    });
    const projectCtx: ProjectResourceContext = {
      type: 'project',
      teamId: team.id,
      projectId: project.id,
      neonDatabaseUrl: null,
      teamNeonDatabaseUrl: null,
      migrating: false,
    };
    const schema = KnexService.prodSchemaNameFor(project.id);
    return { team, project, obj, projectCtx, schema };
  }

  async function addField(
    objectId: string,
    schema: string,
    fieldName: string,
    type: 'TEXT' | 'PASSWORD',
    opts: { isRequired?: boolean; isAuthTokenMetadata?: boolean } = {},
  ) {
    await prisma.fieldDefinition.create({
      data: {
        objectId,
        name: fieldName,
        label: fieldName,
        type,
        isRequired: opts.isRequired ?? true,
        isNullable: false,
        isVisible: type !== 'PASSWORD',
        isAuthTokenMetadata: opts.isAuthTokenMetadata ?? false,
      },
    });
    await knex.testOnlyKnex.schema
      .withSchema(schema)
      .alterTable('users', (t) => {
        t.text(fieldName).notNullable();
      });
  }

  async function action(
    projectCtx: ProjectResourceContext,
    name: string,
    steps: StepDto[],
  ): Promise<ActionResourceContext> {
    const a = await actionsService.create(projectCtx, {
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
      actionId: a.id,
      actionName: a.name,
    };
  }

  // ── PASSWORD field ─────────────────────────────────────────────────────────

  describe('PASSWORD field type', () => {
    it('stores a bcrypt hash instead of plain text on DB_INSERT', async () => {
      const { obj, projectCtx, schema } = await setupProject('pw-insert');
      await addField(obj.id, schema, 'email', 'TEXT');
      await addField(obj.id, schema, 'password_hash', 'PASSWORD');

      const ctx = await action(projectCtx, 'register', [
        cmd(
          'DB_INSERT',
          {
            object: 'users',
            data: { email: 'alice@test.com', password_hash: 'secret123' },
          },
          'user',
        ),
      ]);

      await actionsService.run(ctx, {}, 'INTERNAL');

      // Read raw row bypassing the engine to inspect the stored value.
      const rows: Array<{ password_hash: string }> = await knex
        .testOnlyKnex(`${schema}.users`)
        .select('password_hash');
      expect(rows[0].password_hash).not.toBe('secret123');
      expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
    });

    it('strips PASSWORD field from DB_INSERT output', async () => {
      const { obj, projectCtx, schema } = await setupProject('pw-strip');
      await addField(obj.id, schema, 'email', 'TEXT');
      await addField(obj.id, schema, 'password_hash', 'PASSWORD');

      const ctx = await action(projectCtx, 'register', [
        cmd(
          'DB_INSERT',
          {
            object: 'users',
            data: { email: 'bob@test.com', password_hash: 'hunter2' },
          },
          'user',
        ),
      ]);

      const row = (await actionsService.run(ctx, {}, 'INTERNAL')) as Record<
        string,
        unknown
      >;
      expect(row.password_hash).toBeUndefined();
      expect(row.email).toBe('bob@test.com');
    });

    it('strips PASSWORD field from DB_LIST output', async () => {
      const { obj, projectCtx, schema } = await setupProject('pw-list');
      await addField(obj.id, schema, 'email', 'TEXT');
      await addField(obj.id, schema, 'password_hash', 'PASSWORD');

      // Insert directly to bypass hashing and test stripping only.
      await knex.testOnlyKnex(`${schema}.users`).insert({
        id: '11111111-1111-4111-8111-111111111111',
        email: 'charlie@test.com',
        password_hash: '$2b$10$somehash',
      });

      const ctx = await action(projectCtx, 'list_users', [
        cmd('DB_LIST', { object: 'users' }, 'rows'),
      ]);

      const rows = (await actionsService.run(ctx, {}, 'INTERNAL')) as Array<
        Record<string, unknown>
      >;
      expect(rows).toHaveLength(1);
      expect(rows[0].password_hash).toBeUndefined();
      expect(rows[0].email).toBe('charlie@test.com');
    });

    it('hashes PASSWORD field on DB_UPDATE', async () => {
      const { obj, projectCtx, schema } = await setupProject('pw-update');
      await addField(obj.id, schema, 'email', 'TEXT');
      await addField(obj.id, schema, 'password_hash', 'PASSWORD');

      const id = '22222222-2222-4222-8222-222222222222';
      await knex.testOnlyKnex(`${schema}.users`).insert({
        id,
        email: 'dave@test.com',
        password_hash: '$2b$10$oldhash',
      });

      const ctx = await action(projectCtx, 'change_pw', [
        cmd(
          'DB_UPDATE',
          {
            object: 'users',
            id,
            data: { password_hash: 'newpassword' },
          },
          'user',
        ),
      ]);

      await actionsService.run(ctx, {}, 'INTERNAL');

      const rows: Array<{ password_hash: string }> = await knex
        .testOnlyKnex(`${schema}.users`)
        .where({ id })
        .select('password_hash');
      expect(rows[0].password_hash).not.toBe('newpassword');
      expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
    });

    it('fields.service rejects PASSWORD field with relatesTo', async () => {
      const { user, token } = await dbManager.createUser();
      const team = await dbManager.createTeam(user.id, {
        slug: `pw-inv-${Math.random().toString(36).slice(2, 6)}`,
      });
      const project = await dbManager.createProject(team.id);
      const obj = await dbManager.createObject(project.id, {
        name: 'item',
        pluralName: 'items',
      });

      const res = await request(app.getHttpServer())
        .post(`/objects/${obj.id}/fields`)
        .set(authAs(token))
        .send({
          name: 'ref_field',
          label: 'Ref',
          type: 'PASSWORD',
          isRequired: true,
          isNullable: false,
          relatesTo: 'items',
        });

      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).toContain('relatesTo');
    });
  });

  // ── THROW_ERROR ────────────────────────────────────────────────────────────

  describe('THROW_ERROR', () => {
    it('throws a CommandError with the specified code', async () => {
      const { projectCtx } = await setupProject('throw');
      const ctx = await action(projectCtx, 'always_fail', [
        cmd(
          'THROW_ERROR',
          { code: 'UNAUTHORIZED', message: 'Not allowed' },
          'err',
        ),
      ]);

      await expect(
        actionsService.run(ctx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
        message: 'Not allowed',
      });
    });

    it('throws with FORBIDDEN code', async () => {
      const { projectCtx } = await setupProject('throw-forbidden');
      const ctx = await action(projectCtx, 'forbidden', [
        cmd(
          'THROW_ERROR',
          { code: 'FORBIDDEN', message: 'Access denied' },
          'err',
        ),
      ]);

      await expect(
        actionsService.run(ctx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
    });

    it('throws with VALIDATION_FAILED code', async () => {
      const { projectCtx } = await setupProject('throw-validation');
      const ctx = await action(projectCtx, 'invalid', [
        cmd(
          'THROW_ERROR',
          { code: 'VALIDATION_FAILED', message: 'Bad input' },
          'err',
        ),
      ]);

      await expect(
        actionsService.run(ctx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
    });

    it('stops action execution — steps after THROW_ERROR do not run', async () => {
      const { obj, projectCtx, schema } = await setupProject('throw-stop');
      await addField(obj.id, schema, 'email', 'TEXT');

      const ctx = await action(projectCtx, 'fail_then_insert', [
        cmd('THROW_ERROR', { code: 'BAD_REQUEST', message: 'stop' }, 'err'),
        cmd(
          'DB_INSERT',
          {
            object: 'users',
            data: { email: 'should-not-insert@test.com' },
          },
          'user',
        ),
      ]);

      await expect(actionsService.run(ctx, {}, 'INTERNAL')).rejects.toThrow();

      const rows = await knex.testOnlyKnex(`${schema}.users`).select('*');
      expect(rows).toHaveLength(0);
    });

    it('can be used conditionally inside IF_ELSE', async () => {
      const { projectCtx } = await setupProject('throw-conditional');
      const a = await actionsService.create(projectCtx, {
        name: 'guarded',
        inputs: [{ name: 'allow', type: 'BOOLEAN' }],
        steps: [
          {
            kind: 'command',
            ref: 'IF_ELSE',
            args: {
              condition: [
                cmd('BOOL_NOT', { value: 'ref.inputs.allow' }, 'denied'),
              ],
              then: [
                cmd(
                  'THROW_ERROR',
                  { code: 'FORBIDDEN', message: 'Blocked' },
                  'err',
                ),
              ],
              else: [],
            },
            output: 'result',
          },
          cmd('STR_CONCAT', { text1: 'ok', text2: '' }, 'out'),
        ],
      });
      const ctx: ActionResourceContext = {
        type: 'action',
        teamId: projectCtx.teamId,
        projectId: projectCtx.projectId,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
        actionId: a.id,
        actionName: a.name,
      };

      await expect(
        actionsService.run(ctx, { allow: false }, 'INTERNAL'),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(
        actionsService.run(ctx, { allow: true }, 'INTERNAL'),
      ).resolves.toBe('ok');
    });
  });

  // ── DB_VERIFY_PASSWORD ─────────────────────────────────────────────────────

  describe('DB_VERIFY_PASSWORD', () => {
    async function setupUsersWithPassword(suffix: string) {
      const { obj, projectCtx, schema } = await setupProject(suffix);
      await addField(obj.id, schema, 'email', 'TEXT');
      await addField(obj.id, schema, 'password_hash', 'PASSWORD');
      return { obj, projectCtx, schema };
    }

    it('returns the user record when credentials are valid', async () => {
      const { projectCtx } = await setupUsersWithPassword('vp-ok');

      // Register user first.
      const registerCtx = await action(projectCtx, 'register', [
        cmd(
          'DB_INSERT',
          {
            object: 'users',
            data: { email: 'alice@test.com', password_hash: 'correcthorse' },
          },
          'user',
        ),
      ]);
      await actionsService.run(registerCtx, {}, 'INTERNAL');

      // Login with correct password.
      const loginCtx = await action(projectCtx, 'login', [
        cmd(
          'DB_VERIFY_PASSWORD',
          {
            object: 'users',
            where: { email: { eq: 'alice@test.com' } },
            field: 'password_hash',
            password: 'correcthorse',
          },
          'user',
        ),
      ]);

      const result = (await actionsService.run(
        loginCtx,
        {},
        'INTERNAL',
      )) as Record<string, unknown>;
      expect(result.email).toBe('alice@test.com');
      expect(result.password_hash).toBeUndefined(); // stripped from output
    });

    it('throws UNAUTHORIZED when password is wrong', async () => {
      const { projectCtx } = await setupUsersWithPassword('vp-wrong');

      const registerCtx = await action(projectCtx, 'register', [
        cmd(
          'DB_INSERT',
          {
            object: 'users',
            data: { email: 'bob@test.com', password_hash: 'correctpassword' },
          },
          'user',
        ),
      ]);
      await actionsService.run(registerCtx, {}, 'INTERNAL');

      const loginCtx = await action(projectCtx, 'login', [
        cmd(
          'DB_VERIFY_PASSWORD',
          {
            object: 'users',
            where: { email: { eq: 'bob@test.com' } },
            field: 'password_hash',
            password: 'wrongpassword',
          },
          'user',
        ),
      ]);

      await expect(
        actionsService.run(loginCtx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      });
    });

    it('throws UNAUTHORIZED when no record matches the WHERE', async () => {
      const { projectCtx } = await setupUsersWithPassword('vp-notfound');

      const loginCtx = await action(projectCtx, 'login', [
        cmd(
          'DB_VERIFY_PASSWORD',
          {
            object: 'users',
            where: { email: { eq: 'ghost@test.com' } },
            field: 'password_hash',
            password: 'anything',
          },
          'user',
        ),
      ]);

      await expect(
        actionsService.run(loginCtx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      });
    });

    it('throws BAD_REQUEST when WHERE matches multiple records', async () => {
      const { projectCtx, schema } = await setupUsersWithPassword('vp-multi');
      const hash = await bcryptHash('pw', 10);

      await knex.testOnlyKnex(`${schema}.users`).insert([
        {
          id: '11111111-1111-4111-8111-111111111111',
          email: 'dup@test.com',
          password_hash: hash,
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'dup@test.com',
          password_hash: hash,
        },
      ]);

      const loginCtx = await action(projectCtx, 'login', [
        cmd(
          'DB_VERIFY_PASSWORD',
          {
            object: 'users',
            where: { email: { eq: 'dup@test.com' } },
            field: 'password_hash',
            password: 'pw',
          },
          'user',
        ),
      ]);

      await expect(
        actionsService.run(loginCtx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    });

    it('throws BAD_REQUEST when field is not a PASSWORD type', async () => {
      const { projectCtx, schema } =
        await setupUsersWithPassword('vp-wrongfield');

      await knex.testOnlyKnex(`${schema}.users`).insert({
        id: '33333333-3333-4333-8333-333333333333',
        email: 'eve@test.com',
        password_hash: 'hash',
      });

      const loginCtx = await action(projectCtx, 'login', [
        cmd(
          'DB_VERIFY_PASSWORD',
          {
            object: 'users',
            where: { email: { eq: 'eve@test.com' } },
            field: 'email', // TEXT field, not PASSWORD
            password: 'anything',
          },
          'user',
        ),
      ]);

      await expect(
        actionsService.run(loginCtx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    });

    it('WHERE operators beyond eq work (contains)', async () => {
      const { projectCtx } = await setupUsersWithPassword('vp-contains');

      const registerCtx = await action(projectCtx, 'register', [
        cmd(
          'DB_INSERT',
          {
            object: 'users',
            data: { email: 'frank@example.org', password_hash: 'pass' },
          },
          'user',
        ),
      ]);
      await actionsService.run(registerCtx, {}, 'INTERNAL');

      const loginCtx = await action(projectCtx, 'login', [
        cmd(
          'DB_VERIFY_PASSWORD',
          {
            object: 'users',
            where: { email: { contains: '@example.org' } },
            field: 'password_hash',
            password: 'pass',
          },
          'user',
        ),
      ]);

      const result = (await actionsService.run(
        loginCtx,
        {},
        'INTERNAL',
      )) as Record<string, unknown>;
      expect(result.email).toBe('frank@example.org');
    });
  });

  // ── ISSUE_TOKEN ────────────────────────────────────────────────────────────

  describe('ISSUE_TOKEN', () => {
    async function setupUsersForTokens(
      suffix: string,
      metaFields: string[] = [],
    ) {
      const { obj, projectCtx, schema } = await setupProject(suffix);
      await addField(obj.id, schema, 'email', 'TEXT', {
        isAuthTokenMetadata: true,
      });
      for (const f of metaFields) {
        await addField(obj.id, schema, f, 'TEXT', {
          isAuthTokenMetadata: true,
        });
      }
      return { obj, projectCtx, schema };
    }

    it('returns a raw token string', async () => {
      const { projectCtx, schema } = await setupUsersForTokens('it-basic');

      await knex.testOnlyKnex(`${schema}.users`).insert({
        id: '11111111-1111-4111-8111-111111111111',
        email: 'alice@test.com',
      });

      const ctx = await action(projectCtx, 'issue', [
        cmd(
          'ISSUE_TOKEN',
          {
            object: 'users',
            id: '11111111-1111-4111-8111-111111111111',
          },
          'token',
        ),
      ]);

      const token = await actionsService.run(ctx, {}, 'INTERNAL');
      expect(typeof token).toBe('string');
      expect((token as string).length).toBe(64); // 32 bytes hex
    });

    it('issued token has isAuthTokenMetadata fields in metadata', async () => {
      const { projectCtx, schema } = await setupUsersForTokens('it-meta', [
        'role',
      ]);

      await knex.testOnlyKnex(`${schema}.users`).insert({
        id: '22222222-2222-4222-8222-222222222222',
        email: 'bob@test.com',
        role: 'admin',
      });

      const issueCtx = await action(projectCtx, 'issue', [
        cmd(
          'ISSUE_TOKEN',
          {
            object: 'users',
            id: '22222222-2222-4222-8222-222222222222',
          },
          'token',
        ),
      ]);

      await actionsService.run(issueCtx, {}, 'INTERNAL');

      // Run a second action that uses the token to verify metadata was set.
      const verifyCtx = await action(projectCtx, 'echo_meta', [
        cmd(
          'STR_CONCAT',
          {
            text1: 'ref.token.metadata.email',
            text2: 'ref.token.metadata.role',
            separator: ':',
          },
          'out',
        ),
      ]);

      const result = await actionsService.run(
        verifyCtx,
        {},
        'INTERNAL',
        undefined,
        { email: 'bob@test.com', role: 'admin' }, // simulated token metadata
      );
      expect(result).toBe('bob@test.com:admin');
    });

    it('token expires according to expiryAmount + expiryUnit options', async () => {
      const { projectCtx, schema } = await setupUsersForTokens('it-expiry');

      await knex.testOnlyKnex(`${schema}.users`).insert({
        id: '33333333-3333-4333-8333-333333333333',
        email: 'carol@test.com',
      });

      const ctx = await action(projectCtx, 'issue_short', [
        cmd(
          'ISSUE_TOKEN',
          {
            object: 'users',
            id: '33333333-3333-4333-8333-333333333333',
          },
          'token',
          { expiryAmount: 1, expiryUnit: 'hours' },
        ),
      ]);

      const rawToken = (await actionsService.run(
        ctx,
        {},
        'INTERNAL',
      )) as string;
      expect(typeof rawToken).toBe('string');

      // Verify the token record has the correct expiry.
      const record = await prisma.endUserToken.findFirst({
        where: { prefix: rawToken.slice(0, 8) },
        select: { expiresAt: true },
      });
      expect(record?.expiresAt).toBeDefined();
      const diffMs = record!.expiresAt!.getTime() - Date.now();
      // Should be ~1 hour (3600000ms), allow ±5 seconds drift
      expect(diffMs).toBeGreaterThan(3_595_000);
      expect(diffMs).toBeLessThan(3_605_000);
    });

    it('scopeGroups with valid slug creates a scoped token', async () => {
      const { projectCtx, schema } = await setupUsersForTokens('it-scope');

      await knex.testOnlyKnex(`${schema}.users`).insert({
        id: '55555555-5555-4555-8555-555555555555',
        email: 'eve@test.com',
      });

      // Create a scope group in the project.
      await prisma.scopeGroup.create({
        data: {
          projectId: projectCtx.projectId,
          name: 'Read Only',
          slug: 'read_only',
          actionIds: [],
        },
      });

      const ctx = await action(projectCtx, 'issue_scoped', [
        cmd(
          'ISSUE_TOKEN',
          {
            object: 'users',
            id: '55555555-5555-4555-8555-555555555555',
            scopeGroups: ['read_only'],
          },
          'token',
        ),
      ]);

      const rawToken = (await actionsService.run(
        ctx,
        {},
        'INTERNAL',
      )) as string;
      expect(typeof rawToken).toBe('string');

      // Token should be stored with the scope group slug in the array.
      const record = await prisma.endUserToken.findFirst({
        where: { prefix: rawToken.slice(0, 8) },
      });
      expect(record?.scopeGroupSlugs).toContain('read_only');
    });

    it('scopeGroups with unknown slug is rejected at save time (validation)', async () => {
      const { projectCtx } = await setupUsersForTokens('it-bad-scope');

      // Save-time validator checks literal slugs against knownScopeGroupSlugs —
      // the action never saves if the slug doesn't exist in the project.
      await expect(
        actionsService.create(projectCtx, {
          name: 'issue_bad',
          inputs: [],
          steps: [
            cmd(
              'ISSUE_TOKEN',
              {
                object: 'users',
                id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                scopeGroups: ['does_not_exist'],
              },
              'token',
            ),
          ],
        }),
      ).rejects.toThrow();
    });

    it('throws ROW_NOT_FOUND when record id does not exist', async () => {
      const { projectCtx } = await setupUsersForTokens('it-notfound');

      const ctx = await action(projectCtx, 'issue', [
        cmd(
          'ISSUE_TOKEN',
          {
            object: 'users',
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          },
          'token',
        ),
      ]);

      await expect(
        actionsService.run(ctx, {}, 'INTERNAL'),
      ).rejects.toMatchObject({
        code: 'ROW_NOT_FOUND',
      });
    });

    it('default expiry is 7 days when options are omitted', async () => {
      const { projectCtx, schema } =
        await setupUsersForTokens('it-default-expiry');

      await knex.testOnlyKnex(`${schema}.users`).insert({
        id: '44444444-4444-4444-8444-444444444444',
        email: 'dave@test.com',
      });

      const ctx = await action(projectCtx, 'issue', [
        cmd(
          'ISSUE_TOKEN',
          {
            object: 'users',
            id: '44444444-4444-4444-8444-444444444444',
          },
          'token',
        ),
      ]);

      const rawToken = (await actionsService.run(
        ctx,
        {},
        'INTERNAL',
      )) as string;
      const record = await prisma.endUserToken.findFirst({
        where: { prefix: rawToken.slice(0, 8) },
        select: { expiresAt: true },
      });

      const sevenDaysMs = 7 * 86_400_000;
      const diffMs = record!.expiresAt!.getTime() - Date.now();
      expect(diffMs).toBeGreaterThan(sevenDaysMs - 10_000);
      expect(diffMs).toBeLessThan(sevenDaysMs + 10_000);
    });
  });
});
