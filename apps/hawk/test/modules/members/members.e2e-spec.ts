import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { PrismaService } from '../../../src/modules/shared/prisma.service';

describe('Members E2E', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let dbManager: TestDatabaseManager;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    prisma = ctx.prisma;
    dbManager = ctx.dbManager;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /teams/:teamId/members/leave', () => {
    it('removes the caller from the team', async () => {
      const owner = await dbManager.createUser();
      const leaver = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, { slug: 'lv' });
      await dbManager.addMember(leaver.user.id, team.id);

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/members/leave`)
        .set(authAs(leaver.token))
        .expect(201);

      const remaining = await prisma.teamMember.findFirst({
        where: { userId: leaver.user.id, teamId: team.id },
      });
      expect(remaining).toBeNull();
    });

    it('returns 403 for a non-member', async () => {
      const owner = await dbManager.createUser();
      const outsider = await dbManager.createUser();
      const team = await dbManager.createTeam(owner.user.id, { slug: 'lv2' });

      await request(app.getHttpServer())
        .post(`/teams/${team.id}/members/leave`)
        .set(authAs(outsider.token))
        .expect(403);
    });
  });
});
