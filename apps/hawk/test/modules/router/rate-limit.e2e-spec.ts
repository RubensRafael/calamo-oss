import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { PROJECT_SLUG_HEADER } from '@calamo/shared';
import { createTestApp } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PLAN_LIMITS } from '@calamo/shared';
import type { ErrorEnvelope } from '@calamo/shared';
import { ObjectsService } from '../../../src/modules/objects/objects.service';

describe('Dynamic API rate limit', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let objectsService: ObjectsService;
  let originalLimit: number;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    objectsService = app.get(ObjectsService);
    // Shrink the per-minute ceiling so the test needs a handful of requests,
    // not the real 120. Restored in afterAll — the suite is serial.
    originalLimit = PLAN_LIMITS.BASE.maxRequestsPerMinute;
    PLAN_LIMITS.BASE.maxRequestsPerMinute = 2;
  });

  beforeEach(async () => {
    await dbManager.cleanDatabase();
  });

  afterAll(async () => {
    PLAN_LIMITS.BASE.maxRequestsPerMinute = originalLimit;
    await app.close();
  });

  async function setup() {
    const { user, token } = await dbManager.createUser();
    const team = await dbManager.createTeam(user.id, {
      slug: `rl${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    await objectsService.create(
      {
        type: 'project',
        teamId: team.id,
        projectId: project.id,
        neonDatabaseUrl: null,
        teamNeonDatabaseUrl: null,
        migrating: false,
      },
      {
        name: 'widget',
        pluralName: 'widgets',
        singularLabel: 'Widget',
        pluralLabel: 'Widgets',
      },
    );
    return { token, project };
  }

  it('returns 429 once the project exceeds its per-minute limit', async () => {
    const { token, project } = await setup();
    const hit = () =>
      request(app.getHttpServer())
        .get(`/api/widgets`)
        .set(PROJECT_SLUG_HEADER, project.slug)
        .set('Authorization', `Bearer ${token}`);

    await hit().expect(200);
    await hit().expect(200);

    const res = await hit().expect(429);
    expect((res.body as ErrorEnvelope).error.code).toBe('RATE_LIMITED');
  });
});
