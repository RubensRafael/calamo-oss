import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { ProjectAuthConfigDto } from '@calamo/shared';

describe('ProjectAuthConfig — GET/PATCH /projects/:id/auth-config and authorize HTML', () => {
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

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `pac-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return { token, project };
  }

  function getConfig(projectId: string, token: string) {
    return request(app.getHttpServer())
      .get(`/projects/${projectId}/auth-config`)
      .set(authAs(token));
  }

  function patchConfig(
    projectId: string,
    token: string,
    body: Record<string, unknown>,
  ) {
    return request(app.getHttpServer())
      .patch(`/projects/${projectId}/auth-config`)
      .set(authAs(token))
      .send(body);
  }

  // ── GET ─────────────────────────────────────────────────────────────────────

  describe('GET /projects/:id/auth-config', () => {
    it('returns null defaults when no config exists', async () => {
      const { token, project } = await setup();
      const res = await getConfig(project.id, token).expect(200);

      const body = res.body as ProjectAuthConfigDto;
      expect(body.logoUrl).toBeNull();
      expect(body.primaryColor).toBeNull();
      expect(body.instructionText).toBeNull();
    });

    it('returns saved config after upsert', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        primaryColor: '#ff0000',
        instructionText: 'Find your token in settings.',
      }).expect(200);

      const res = await getConfig(project.id, token).expect(200);
      const body = res.body as ProjectAuthConfigDto;
      expect(body.primaryColor).toBe('#ff0000');
      expect(body.instructionText).toBe('Find your token in settings.');
    });

    it('requires authentication', async () => {
      const { project } = await setup();
      await request(app.getHttpServer())
        .get(`/projects/${project.id}/auth-config`)
        .expect(401);
    });
  });

  // ── PATCH ────────────────────────────────────────────────────────────────────

  describe('PATCH /projects/:id/auth-config', () => {
    it('creates config on first call', async () => {
      const { token, project } = await setup();
      const res = await patchConfig(project.id, token, {
        primaryColor: '#05df72',
        instructionText: 'Go to your profile page.',
      }).expect(200);

      const body = res.body as ProjectAuthConfigDto;
      expect(body.primaryColor).toBe('#05df72');
      expect(body.instructionText).toBe('Go to your profile page.');
      expect(body.logoUrl).toBeNull();
    });

    it('patches only provided fields on subsequent calls', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        primaryColor: '#05df72',
        instructionText: 'Original instructions.',
      }).expect(200);

      await patchConfig(project.id, token, {
        primaryColor: '#ff0000',
      }).expect(200);

      const res = await getConfig(project.id, token).expect(200);
      const body = res.body as ProjectAuthConfigDto;
      expect(body.primaryColor).toBe('#ff0000');
      // instructionText not sent → unchanged
      expect(body.instructionText).toBe('Original instructions.');
    });

    it('accepts null to clear a field', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        instructionText: 'Some text.',
      }).expect(200);

      await patchConfig(project.id, token, {
        instructionText: null,
      }).expect(200);

      const res = await getConfig(project.id, token).expect(200);
      expect((res.body as ProjectAuthConfigDto).instructionText).toBeNull();
    });

    it('rejects invalid primaryColor (not 6-digit hex)', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        primaryColor: 'green',
      }).expect(400);
    });

    it('rejects logoUrl without https', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        logoUrl: 'http://example.com/logo.png',
      }).expect(400);
    });

    it('rejects logoUrl without image extension', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        logoUrl: 'https://example.com/logo',
      }).expect(400);
    });

    it('accepts valid logoUrl', async () => {
      const { token, project } = await setup();
      const res = await patchConfig(project.id, token, {
        logoUrl: 'https://example.com/logo.png',
      }).expect(200);

      expect((res.body as ProjectAuthConfigDto).logoUrl).toBe(
        'https://example.com/logo.png',
      );
    });

    it('rejects instructionText over 500 chars', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        instructionText: 'a'.repeat(501),
      }).expect(400);
    });

    it('requires OWNER role', async () => {
      const { project } = await setup();
      const { token: memberToken } = await dbManager.createUser();
      await request(app.getHttpServer())
        .patch(`/projects/${project.id}/auth-config`)
        .set(authAs(memberToken))
        .send({ primaryColor: '#ff0000' })
        .expect(403);
    });
  });

  // ── HTML reflect ─────────────────────────────────────────────────────────────

  describe('GET /:slug/authorize — HTML reflects config', () => {
    const authorizeQuery = {
      client_id: 'test',
      redirect_uri: 'http://localhost:3000/callback',
      state: 'abc',
      code_challenge: 'challenge123',
      code_challenge_method: 'S256',
      response_type: 'code',
    };

    it('renders default primary color when no config set', async () => {
      const { project } = await setup();
      const res = await request(app.getHttpServer())
        .get(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .query(authorizeQuery)
        .expect(200);

      expect(res.text).toContain('#05df72');
    });

    it('renders custom primaryColor in HTML', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, { primaryColor: '#ff0000' });

      const res = await request(app.getHttpServer())
        .get(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .query(authorizeQuery)
        .expect(200);

      expect(res.text).toContain('#ff0000');
      expect(res.text).not.toContain('#05df72');
    });

    it('renders custom instructionText in HTML', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        instructionText: 'Go to your profile to find the token.',
      });

      const res = await request(app.getHttpServer())
        .get(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .query(authorizeQuery)
        .expect(200);

      expect(res.text).toContain('Go to your profile to find the token.');
    });

    it('renders custom logoUrl as img tag', async () => {
      const { token, project } = await setup();
      await patchConfig(project.id, token, {
        logoUrl: 'https://example.com/logo.png',
      });

      const res = await request(app.getHttpServer())
        .get(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .query(authorizeQuery)
        .expect(200);

      expect(res.text).toContain('<img');
      expect(res.text).toContain('https://example.com/logo.png');
    });

    it('renders default SVG icon when no logoUrl set', async () => {
      const { project } = await setup();
      const res = await request(app.getHttpServer())
        .get(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .query(authorizeQuery)
        .expect(200);

      expect(res.text).toContain('logo-default');
      expect(res.text).not.toContain('<img');
    });
  });
});
