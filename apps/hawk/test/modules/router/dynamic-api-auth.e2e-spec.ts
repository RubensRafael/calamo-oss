import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import type { ErrorEnvelope } from '@calamo/shared';
import { Role } from '@calamo/db';
import type { TestDatabaseManager } from '../../test-setup';
import { createTestApp } from '../../test-setup';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

describe('Dynamic API dashboard JWT authorization', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;

  beforeAll(async () => {
    const ctx = await createTestApp();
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

  async function setupProject() {
    const owner = await dbManager.createUser();
    const team = await dbManager.createTeam(owner.user.id, {
      slug: `da${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return { owner, team, project };
  }

  // The route does not need to exist: authorization runs before route matching,
  // so an allowed caller gets ROUTE_NOT_FOUND (404) and a rejected one gets 403.
  function call(slug: string, token: string, env?: 'staging') {
    return request(app.getHttpServer())
      .get('/api/ghosts')
      .query(env ? { env } : {})
      .set(PROJECT_SLUG_HEADER, slug)
      .set('Authorization', `Bearer ${token}`);
  }

  it('lets a team member reach the project API', async () => {
    const { owner, project } = await setupProject();
    await call(project.slug, owner.token).expect(404);
  });

  it('lets a plain MEMBER reach the project API', async () => {
    const { team, project } = await setupProject();
    const member = await dbManager.createUser();
    await dbManager.addMember(member.user.id, team.id, Role.MEMBER);
    await call(project.slug, member.token).expect(404);
  });

  it('rejects a valid JWT from a user outside the project team with 403', async () => {
    const { project } = await setupProject();
    const outsider = await dbManager.createUser();
    const res = await call(project.slug, outsider.token).expect(403);
    expect((res.body as ErrorEnvelope).error.code).toBe('FORBIDDEN');
  });

  it('rejects an outsider JWT on staging with 403', async () => {
    const { project } = await setupProject();
    const outsider = await dbManager.createUser();
    await call(project.slug, outsider.token, 'staging').expect(403);
  });

  it('rejects a member of another team with 403', async () => {
    const { project } = await setupProject();
    const other = await setupProject();
    await call(project.slug, other.owner.token).expect(403);
  });

  it('rejects a JWT whose user was deleted with 403', async () => {
    const { owner, project } = await setupProject();
    await prisma.user.delete({ where: { id: owner.user.id } });
    await call(project.slug, owner.token).expect(403);
  });

  it('rejects a former member after removal from the team', async () => {
    const { team, project } = await setupProject();
    const member = await dbManager.createUser();
    await dbManager.addMember(member.user.id, team.id, Role.MEMBER);
    await call(project.slug, member.token).expect(404);
    await prisma.teamMember.deleteMany({ where: { userId: member.user.id } });
    await call(project.slug, member.token).expect(403);
  });
});
