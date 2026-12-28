import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  DYNAMIC_API_TOKENS_SEGMENT,
  PROJECT_SLUG_HEADER,
} from '@calamo/shared';
import type { RunTokenResponseDto } from '@calamo/shared';
import { Role } from '@calamo/db';
import type { TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

describe('Run token', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let jwtService: JwtService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    jwtService = app.get(JwtService);
    prisma = ctx.prisma;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setupProject() {
    const owner = await dbManager.createUser();
    const team = await dbManager.createTeam(owner.user.id, {
      slug: `rt${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return { owner, team, project };
  }

  async function mintRunToken(projectId: string, sessionToken: string) {
    const res = await request(app.getHttpServer())
      .post(`/projects/${projectId}/run-token`)
      .set(authAs(sessionToken))
      .expect(200);
    return res.body as RunTokenResponseDto;
  }

  // The route does not need to exist: authorization runs before route matching,
  // so an allowed caller gets ROUTE_NOT_FOUND (404) and a rejected one 401/403.
  function callDynamicApi(
    slug: string,
    token: string,
    options: { path?: string; env?: 'staging' } = {},
  ) {
    return request(app.getHttpServer())
      .get(options.path ?? '/api/ghosts')
      .query(options.env ? { env: options.env } : {})
      .set(PROJECT_SLUG_HEADER, slug)
      .set('Authorization', `Bearer ${token}`);
  }

  describe('POST /projects/:projectId/run-token', () => {
    it('mints a token that expires in about a minute for a team member', async () => {
      const { owner, project } = await setupProject();
      const body = await mintRunToken(project.id, owner.token);

      expect(typeof body.token).toBe('string');
      const secondsLeft = (Date.parse(body.expiresAt) - Date.now()) / 1000;
      expect(secondsLeft).toBeGreaterThan(50);
      expect(secondsLeft).toBeLessThanOrEqual(60);
    });

    it('lets a plain MEMBER mint a token', async () => {
      const { team, project } = await setupProject();
      const member = await dbManager.createUser();
      await dbManager.addMember(member.user.id, team.id, Role.MEMBER);
      await mintRunToken(project.id, member.token);
    });

    it('rejects a user outside the project team with 403', async () => {
      const { project } = await setupProject();
      const outsider = await dbManager.createUser();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/run-token`)
        .set(authAs(outsider.token))
        .expect(403);
    });

    it('rejects an unauthenticated request with 401', async () => {
      const { project } = await setupProject();
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/run-token`)
        .expect(401);
    });

    it('does not accept a run token as credentials for minting another one', async () => {
      const { owner, project } = await setupProject();
      const { token } = await mintRunToken(project.id, owner.token);
      await request(app.getHttpServer())
        .post(`/projects/${project.id}/run-token`)
        .set(authAs(token))
        .expect(401);
    });
  });

  describe('using a run token', () => {
    it('authenticates the dynamic API of its own project, prod and staging', async () => {
      const { owner, project } = await setupProject();
      const { token } = await mintRunToken(project.id, owner.token);

      await callDynamicApi(project.slug, token).expect(404);
      await callDynamicApi(project.slug, token, { env: 'staging' }).expect(404);
    });

    it('is rejected on another project with 403', async () => {
      const { owner, project } = await setupProject();
      const other = await setupProject();
      const { token } = await mintRunToken(project.id, owner.token);

      await callDynamicApi(other.project.slug, token).expect(403);
    });

    it('is rejected on the dynamic API admin segments with 403', async () => {
      const { owner, project } = await setupProject();
      const { token } = await mintRunToken(project.id, owner.token);

      await callDynamicApi(project.slug, token, {
        path: `/api/${DYNAMIC_API_TOKENS_SEGMENT}`,
      }).expect(403);
    });

    it('is rejected on dashboard endpoints with 401', async () => {
      const { owner, project } = await setupProject();
      const { token } = await mintRunToken(project.id, owner.token);

      await request(app.getHttpServer())
        .get('/auth/me')
        .set(authAs(token))
        .expect(401);
      await request(app.getHttpServer())
        .get(`/projects/${project.id}`)
        .set(authAs(token))
        .expect(401);
    });

    it('is rejected once expired with 401', async () => {
      const { owner, project } = await setupProject();
      const expired = await jwtService.signAsync(
        { id: owner.user.id, purpose: 'run', projectId: project.id },
        { expiresIn: -10 },
      );

      await callDynamicApi(project.slug, expired).expect(401);
    });

    it('is rejected when the purpose is unknown with 403', async () => {
      const { owner, project } = await setupProject();
      const token = await jwtService.signAsync({
        id: owner.user.id,
        purpose: 'something-else',
        projectId: project.id,
      });

      await callDynamicApi(project.slug, token).expect(403);
    });

    it('stops working when the user is removed from the team', async () => {
      const { team, project } = await setupProject();
      const member = await dbManager.createUser();
      await dbManager.addMember(member.user.id, team.id, Role.MEMBER);
      const { token } = await mintRunToken(project.id, member.token);
      await callDynamicApi(project.slug, token).expect(404);

      await prisma.teamMember.deleteMany({ where: { userId: member.user.id } });
      await callDynamicApi(project.slug, token).expect(403);
    });
  });
});
