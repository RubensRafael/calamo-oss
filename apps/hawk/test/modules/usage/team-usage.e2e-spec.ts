import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { UsageService } from '../../../src/modules/usage/usage.service';
import type { TeamUsageDto } from '@calamo/shared';

describe('Team usage (project count)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let usageService: UsageService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    usageService = app.get(UsageService);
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
      slug: `tu-${Math.random().toString(36).slice(2, 8)}`,
    });
    return { token, team };
  }

  it('reports zero projects for a new team', async () => {
    const { team } = await setup();
    const summary = await usageService.getTeamSummary(team.id);
    expect(summary.projectCount).toBe(0);
  });

  it('counts the projects a team owns', async () => {
    const { team } = await setup();
    await dbManager.createProject(team.id);
    await dbManager.createProject(team.id);

    const summary = await usageService.getTeamSummary(team.id);
    expect(summary.projectCount).toBe(2);
  });

  it('exposes the count over GET /teams/:id/usage', async () => {
    const { team, token } = await setup();
    await dbManager.createProject(team.id);

    const res = await request(app.getHttpServer())
      .get(`/teams/${team.id}/usage`)
      .set(authAs(token))
      .expect(200);

    expect((res.body as TeamUsageDto).projectCount).toBe(1);
  });
});
