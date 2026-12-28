import type { TestContext, TestDatabaseManager } from '../../test-setup';
import { createTestApp, authAs } from '../../test-setup';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PrismaService } from '../../../src/modules/shared/prisma.service';
import { UsageService } from '../../../src/modules/usage/usage.service';
import type { UsageTimelineDto } from '@calamo/shared';

describe('Usage timeline (rate over time)', () => {
  let app: INestApplication<App>;
  let dbManager: TestDatabaseManager;
  let prisma: PrismaService;
  let usageService: UsageService;

  beforeAll(async () => {
    const ctx: TestContext = await createTestApp();
    app = ctx.app;
    dbManager = ctx.dbManager;
    prisma = app.get(PrismaService);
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
      slug: `tl-${Math.random().toString(36).slice(2, 8)}`,
    });
    const project = await dbManager.createProject(team.id);
    return { token, team, project };
  }

  function emit(
    teamId: string,
    projectId: string,
    occurredAt: string,
  ): Promise<unknown> {
    return prisma.usageEvent.create({
      data: {
        teamId,
        projectId,
        actionId: 'a',
        source: 'API',
        env: 'PROD',
        occurredAt: new Date(occurredAt),
      },
    });
  }

  const countAt = (timeline: UsageTimelineDto, iso: string): number =>
    timeline.buckets.find((bucket) => bucket.bucket === iso)?.count ?? 0;

  it('buckets events by hour', async () => {
    const { team, project } = await setup();
    await emit(team.id, project.id, '2026-03-15T10:00:00Z');
    await emit(team.id, project.id, '2026-03-15T10:30:00Z');
    await emit(team.id, project.id, '2026-03-15T11:15:00Z');

    const timeline = await usageService.getProjectTimeline(project.id, {
      granularity: 'hour',
      from: new Date('2026-03-15T00:00:00Z'),
      to: new Date('2026-03-16T00:00:00Z'),
    });

    expect(timeline.buckets).toHaveLength(2);
    expect(countAt(timeline, '2026-03-15T10:00:00.000Z')).toBe(2);
    expect(countAt(timeline, '2026-03-15T11:00:00.000Z')).toBe(1);
  });

  it('buckets events by minute', async () => {
    const { team, project } = await setup();
    await emit(team.id, project.id, '2026-03-15T10:00:10Z');
    await emit(team.id, project.id, '2026-03-15T10:00:50Z');
    await emit(team.id, project.id, '2026-03-15T10:01:05Z');

    const timeline = await usageService.getProjectTimeline(project.id, {
      granularity: 'minute',
      from: new Date('2026-03-15T10:00:00Z'),
      to: new Date('2026-03-15T10:05:00Z'),
    });

    expect(countAt(timeline, '2026-03-15T10:00:00.000Z')).toBe(2);
    expect(countAt(timeline, '2026-03-15T10:01:00.000Z')).toBe(1);
  });

  it('excludes events outside the range', async () => {
    const { team, project } = await setup();
    await emit(team.id, project.id, '2026-03-14T23:00:00Z'); // before from
    await emit(team.id, project.id, '2026-03-15T10:00:00Z'); // in range

    const timeline = await usageService.getProjectTimeline(project.id, {
      granularity: 'hour',
      from: new Date('2026-03-15T00:00:00Z'),
      to: new Date('2026-03-16T00:00:00Z'),
    });

    expect(timeline.buckets).toHaveLength(1);
    expect(countAt(timeline, '2026-03-15T10:00:00.000Z')).toBe(1);
  });

  it('exposes the timeline over GET /projects/:id/usage/timeline', async () => {
    const { team, project, token } = await setup();
    await emit(team.id, project.id, '2026-03-15T10:00:00Z');
    await emit(team.id, project.id, '2026-03-15T10:45:00Z');

    const res = await request(app.getHttpServer())
      .get(`/projects/${project.id}/usage/timeline`)
      .query({
        granularity: 'hour',
        from: '2026-03-15T00:00:00Z',
        to: '2026-03-16T00:00:00Z',
      })
      .set(authAs(token))
      .expect(200);

    const body = res.body as UsageTimelineDto;
    expect(body.granularity).toBe('hour');
    expect(body.buckets).toHaveLength(1);
    expect(body.buckets[0].count).toBe(2);
  });

  it('buckets events by day', async () => {
    const { team, project } = await setup();
    await emit(team.id, project.id, '2026-03-15T08:00:00Z');
    await emit(team.id, project.id, '2026-03-15T20:00:00Z');
    await emit(team.id, project.id, '2026-03-16T09:00:00Z');

    const timeline = await usageService.getProjectTimeline(project.id, {
      granularity: 'day',
      from: new Date('2026-03-15T00:00:00Z'),
      to: new Date('2026-03-17T00:00:00Z'),
    });

    expect(timeline.buckets).toHaveLength(2);
    expect(countAt(timeline, '2026-03-15T00:00:00.000Z')).toBe(2);
    expect(countAt(timeline, '2026-03-16T00:00:00.000Z')).toBe(1);
  });

  it('excludes events at or after `to` (half-open range)', async () => {
    const { team, project } = await setup();
    await emit(team.id, project.id, '2026-03-15T10:00:00Z'); // in range
    await emit(team.id, project.id, '2026-03-16T00:00:00Z'); // == to, excluded

    const timeline = await usageService.getProjectTimeline(project.id, {
      granularity: 'hour',
      from: new Date('2026-03-15T00:00:00Z'),
      to: new Date('2026-03-16T00:00:00Z'),
    });

    expect(timeline.buckets).toHaveLength(1);
    expect(countAt(timeline, '2026-03-15T10:00:00.000Z')).toBe(1);
  });

  it('counts only events from the queried project', async () => {
    const { team, project } = await setup();
    const other = await dbManager.createProject(team.id);
    await emit(team.id, project.id, '2026-03-15T10:00:00Z');
    await emit(team.id, other.id, '2026-03-15T10:00:00Z');
    await emit(team.id, other.id, '2026-03-15T10:30:00Z');

    const timeline = await usageService.getProjectTimeline(project.id, {
      granularity: 'hour',
      from: new Date('2026-03-15T00:00:00Z'),
      to: new Date('2026-03-16T00:00:00Z'),
    });

    expect(timeline.buckets).toHaveLength(1);
    expect(countAt(timeline, '2026-03-15T10:00:00.000Z')).toBe(1);
  });

  it('returns no buckets when the range is empty', async () => {
    const { project } = await setup();
    const timeline = await usageService.getProjectTimeline(project.id, {
      granularity: 'hour',
      from: new Date('2026-03-15T00:00:00Z'),
      to: new Date('2026-03-16T00:00:00Z'),
    });
    expect(timeline.buckets).toEqual([]);
  });

  it('applies default range and granularity when omitted', async () => {
    const { team, project, token } = await setup();
    await emit(team.id, project.id, new Date().toISOString());

    const res = await request(app.getHttpServer())
      .get(`/projects/${project.id}/usage/timeline`)
      .set(authAs(token))
      .expect(200);

    const body = res.body as UsageTimelineDto;
    expect(body.granularity).toBe('hour');
    expect(body.buckets).toHaveLength(1);
    expect(body.buckets[0].count).toBe(1);
  });
});
