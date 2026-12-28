import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';
import { createHash, randomBytes } from 'crypto';
import type {
  ApiKeyResponseDto,
  CreateApiKeyResponseDto,
  CreateEndUserTokenResponseDto,
} from '@calamo/shared';

describe('ProjectAuth — OAuth .well-known and /auth endpoints', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setup() {
    const { user, token: dashboardToken } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `pa-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return { dashboardToken, project };
  }

  async function createApiKey(
    projectId: string,
    dashboardToken: string,
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post(`/projects/${projectId}/api-keys`)
      .set(authAs(dashboardToken))
      .send({ label: 'test-key' })
      .expect(201);
    return (res.body as CreateApiKeyResponseDto).token;
  }

  async function createEndUserToken(
    projectSlug: string,
    dashboardToken: string,
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post(`/api/_tokens`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .set('Authorization', `Bearer ${dashboardToken}`)
      .send({ name: 'test-token' })
      .expect(201);
    return (res.body as CreateEndUserTokenResponseDto).token;
  }

  function pkce(): { verifier: string; challenge: string } {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    return { verifier, challenge };
  }

  async function doAuthorize(
    projectSlug: string,
    endUserToken: string,
    redirectUri: string,
    challenge: string,
  ): Promise<string> {
    const res = await request(app.getHttpServer())
      .post(`/authorize`)
      .set(PROJECT_SLUG_HEADER, projectSlug)
      .type('form')
      .send({
        token: endUserToken,
        redirect_uri: redirectUri,
        state: 'st123',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        response_type: 'code',
      })
      .expect(302);

    const location = res.headers['location'];
    const url = new URL(location);
    return url.searchParams.get('code') ?? '';
  }

  // ── .well-known ─────────────────────────────────────────────────────────────

  describe('GET /.well-known/oauth-protected-resource', () => {
    it('returns PRM document with resource and authorization_servers', async () => {
      const { project } = await setup();
      const res = await request(app.getHttpServer())
        .get(`/.well-known/oauth-protected-resource`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .expect(200);

      const body = res.body as {
        resource: string;
        authorization_servers: string[];
      };
      expect(body.resource).toContain(`${project.slug}.`);
      expect(body.resource).toContain('/api');
      expect(body.authorization_servers).toHaveLength(1);
      expect(body.authorization_servers[0]).toContain(`${project.slug}.`);
    });
  });

  describe('GET /.well-known/oauth-authorization-server', () => {
    it('returns auth server metadata with all required endpoints', async () => {
      const { project } = await setup();
      const res = await request(app.getHttpServer())
        .get(`/.well-known/oauth-authorization-server`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .expect(200);

      const body = res.body as {
        authorization_endpoint: string;
        token_endpoint: string;
        registration_endpoint: string;
        code_challenge_methods_supported: string[];
        token_endpoint_auth_methods_supported: string[];
      };
      expect(body.authorization_endpoint).toContain('/authorize');
      expect(body.token_endpoint).toContain('/token');
      expect(body.registration_endpoint).toContain('/register');
      expect(body.code_challenge_methods_supported).toContain('S256');
      expect(body.code_challenge_methods_supported).toContain('plain');
      // Public client: no secret required (default would be client_secret_basic).
      expect(body.token_endpoint_auth_methods_supported).toEqual(['none']);
    });
  });

  // ── DCR ─────────────────────────────────────────────────────────────────────

  describe('POST /register', () => {
    it('returns a client_id without persisting', async () => {
      const { project } = await setup();
      const res = await request(app.getHttpServer())
        .post(`/register`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          client_name: 'My MCP Client',
          redirect_uris: ['http://localhost:3000/callback'],
        })
        .expect(201);

      const body = res.body as { client_id: string; client_name: string };
      expect(typeof body.client_id).toBe('string');
      expect(body.client_id.length).toBeGreaterThan(0);
    });
  });

  // ── /authorize ─────────────────────────────────────────────────────────

  describe('GET /authorize', () => {
    it('renders HTML form', async () => {
      const { project } = await setup();
      const res = await request(app.getHttpServer())
        .get(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .query({
          client_id: 'test',
          redirect_uri: 'http://localhost:3000/callback',
          state: 'abc',
          code_challenge: 'challenge123',
          code_challenge_method: 'S256',
          response_type: 'code',
        })
        .expect(200);

      expect(res.headers['content-type']).toMatch(/text\/html/);
      expect(res.text).toContain('<form');
      expect(res.text).toContain('type="hidden" name="code_challenge"');
    });
  });

  describe('POST /authorize', () => {
    it('redirects with JWT-code and state on valid token', async () => {
      const { dashboardToken, project } = await setup();
      const endUserToken = await createEndUserToken(
        project.slug,
        dashboardToken,
      );
      const { challenge } = pkce();

      const res = await request(app.getHttpServer())
        .post(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .type('form')
        .send({
          token: endUserToken,
          redirect_uri: 'http://localhost:3000/callback',
          state: 'st999',
          code_challenge: challenge,
          code_challenge_method: 'S256',
          response_type: 'code',
        })
        .expect(302);

      const location = res.headers['location'];
      expect(location).toContain('http://localhost:3000/callback');
      const url = new URL(location);
      expect(url.searchParams.get('code')).toBeTruthy();
      expect(url.searchParams.get('state')).toBe('st999');
    });

    it('accepts an API key and redirects with code', async () => {
      const { dashboardToken, project } = await setup();
      const apiKey = await createApiKey(project.id, dashboardToken);
      const { challenge } = pkce();

      const res = await request(app.getHttpServer())
        .post(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .type('form')
        .send({
          token: apiKey,
          redirect_uri: 'http://localhost:3000/callback',
          state: 'st-api',
          code_challenge: challenge,
          code_challenge_method: 'S256',
          response_type: 'code',
        })
        .expect(302);

      const url = new URL(res.headers['location']);
      expect(url.searchParams.get('code')).toBeTruthy();
      expect(url.searchParams.get('state')).toBe('st-api');
    });

    it('rejects invalid token with 422', async () => {
      const { project } = await setup();
      const { challenge } = pkce();

      await request(app.getHttpServer())
        .post(`/authorize`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .type('form')
        .send({
          token: 'definitely-not-a-valid-token',
          redirect_uri: 'http://localhost:3000/callback',
          state: '',
          code_challenge: challenge,
          code_challenge_method: 'S256',
          response_type: 'code',
        })
        .expect(422);
    });
  });

  // ── /token ─────────────────────────────────────────────────────────────

  describe('POST /token', () => {
    it('returns access_token with correct verifier', async () => {
      const { dashboardToken, project } = await setup();
      const endUserToken = await createEndUserToken(
        project.slug,
        dashboardToken,
      );
      const { verifier, challenge } = pkce();
      const redirectUri = 'http://localhost:3000/callback';
      const code = await doAuthorize(
        project.slug,
        endUserToken,
        redirectUri,
        challenge,
      );

      const res = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
        })
        .expect(200);

      const body = res.body as { access_token: string; token_type: string };
      expect(typeof body.access_token).toBe('string');
      expect(body.access_token.length).toBe(64);
      expect(body.token_type).toBe('Bearer');
    });

    it('returns the API key itself as access_token when authorized with API key', async () => {
      const { dashboardToken, project } = await setup();
      const apiKey = await createApiKey(project.id, dashboardToken);
      const { verifier, challenge } = pkce();
      const redirectUri = 'http://localhost:3000/callback';
      const code = await doAuthorize(
        project.slug,
        apiKey,
        redirectUri,
        challenge,
      );

      const res = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
        })
        .expect(200);

      const { access_token } = res.body as { access_token: string };
      expect(access_token).toBe(apiKey);
    });

    it('API key OAuth token authenticates dynamic API calls', async () => {
      const { dashboardToken, project } = await setup();
      const apiKey = await createApiKey(project.id, dashboardToken);
      const { verifier, challenge } = pkce();
      const redirectUri = 'http://localhost:3000/callback';
      const code = await doAuthorize(
        project.slug,
        apiKey,
        redirectUri,
        challenge,
      );

      const tokenRes = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
        })
        .expect(200);

      const { access_token } = tokenRes.body as { access_token: string };

      const apiRes = await request(app.getHttpServer())
        .get(`/api/anything`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${access_token}`);

      expect(apiRes.status).not.toBe(401);
      expect(apiRes.status).not.toBe(403);
    });

    it('rejects revoked API key at token exchange with 400 invalid_grant', async () => {
      const { dashboardToken, project } = await setup();
      const apiKey = await createApiKey(project.id, dashboardToken);
      const { verifier, challenge } = pkce();
      const redirectUri = 'http://localhost:3000/callback';
      const code = await doAuthorize(
        project.slug,
        apiKey,
        redirectUri,
        challenge,
      );

      // Revoke the API key: list keys, then delete the first one
      const listRes = await request(app.getHttpServer())
        .get(`/projects/${project.id}/api-keys`)
        .set(authAs(dashboardToken))
        .expect(200);
      const keys = listRes.body as ApiKeyResponseDto[];
      await request(app.getHttpServer())
        .delete(`/projects/${project.id}/api-keys/${keys[0].id}`)
        .set(authAs(dashboardToken))
        .expect(200);

      const res = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
        })
        .expect(400);

      expect((res.body as { error: string }).error).toBe('invalid_grant');
    });

    it('rejects wrong verifier with 400 invalid_grant', async () => {
      const { dashboardToken, project } = await setup();
      const endUserToken = await createEndUserToken(
        project.slug,
        dashboardToken,
      );
      const { challenge } = pkce();
      const redirectUri = 'http://localhost:3000/callback';
      const code = await doAuthorize(
        project.slug,
        endUserToken,
        redirectUri,
        challenge,
      );

      const res = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: 'wrong-verifier',
          redirect_uri: redirectUri,
        })
        .expect(400);

      expect((res.body as { error: string }).error).toBe('invalid_grant');
    });

    it('rejects tampered code with 400 invalid_grant', async () => {
      const { project } = await setup();
      const { verifier } = pkce();

      const res = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code: 'tampered.code.value',
          code_verifier: verifier,
          redirect_uri: 'http://localhost:3000/callback',
        })
        .expect(400);

      expect((res.body as { error: string }).error).toBe('invalid_grant');
    });

    it('rejects redirect_uri mismatch with 400 invalid_grant', async () => {
      const { dashboardToken, project } = await setup();
      const endUserToken = await createEndUserToken(
        project.slug,
        dashboardToken,
      );
      const { verifier, challenge } = pkce();
      const code = await doAuthorize(
        project.slug,
        endUserToken,
        'http://localhost:3000/callback',
        challenge,
      );

      const res = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: 'http://evil.com/callback',
        })
        .expect(400);

      expect((res.body as { error: string }).error).toBe('invalid_grant');
    });

    it('access_token created via OAuth has source "oauth" in DB', async () => {
      const { dashboardToken, project } = await setup();
      const endUserToken = await createEndUserToken(
        project.slug,
        dashboardToken,
      );
      const { verifier, challenge } = pkce();
      const redirectUri = 'http://localhost:3000/callback';
      const code = await doAuthorize(
        project.slug,
        endUserToken,
        redirectUri,
        challenge,
      );

      const res = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
        })
        .expect(200);

      const { access_token } = res.body as { access_token: string };

      const record = await prisma.endUserToken.findFirst({
        where: { prefix: access_token.slice(0, 8) },
        select: { source: true },
      });
      expect(record?.source).toBe('oauth');
    });

    it('access_token from OAuth authenticates subsequent dynamic API calls', async () => {
      const { dashboardToken, project } = await setup();
      const endUserToken = await createEndUserToken(
        project.slug,
        dashboardToken,
      );
      const { verifier, challenge } = pkce();
      const redirectUri = 'http://localhost:3000/callback';
      const code = await doAuthorize(
        project.slug,
        endUserToken,
        redirectUri,
        challenge,
      );

      const tokenRes = await request(app.getHttpServer())
        .post(`/token`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .send({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
        })
        .expect(200);

      const { access_token } = tokenRes.body as { access_token: string };

      // Use the OAuth token to hit a dynamic API endpoint (no objects, so 404 is fine — not 401/403).
      const apiRes = await request(app.getHttpServer())
        .get(`/api/anything`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${access_token}`);

      expect(apiRes.status).not.toBe(401);
      expect(apiRes.status).not.toBe(403);
    });
  });

  // ── 401 WWW-Authenticate ────────────────────────────────────────────────────

  describe('dynamic API 401 includes WWW-Authenticate', () => {
    it('unauthenticated request returns WWW-Authenticate with resource_metadata', async () => {
      const { project } = await setup();
      const res = await request(app.getHttpServer())
        .get(`/api/anything`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .expect(401);

      const wwwAuth = res.headers['www-authenticate'];
      expect(wwwAuth).toContain('Bearer realm="mcp"');
      expect(wwwAuth).toContain('resource_metadata');
      expect(wwwAuth).toContain('.well-known/oauth-protected-resource');
    });
  });
});
