import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { PlanTier, RunEnv, RunSource } from '@calamo/db';
import type { UsageGranularity } from '@calamo/shared';
import {
  RecordUsageDto,
  TeamUsageDto,
  UsageSummaryDto,
  UsageTimelineDto,
  planLimits,
} from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { readRecordCount } from 'src/modules/shared/helpers/knex-record-counter';

export interface UsageRunEvent {
  teamId: string;
  projectId: string;
  actionId: string;
  source: RunSource;
  /** Which schema the run touched — staging vs prod. Independent of source. */
  env: RunEnv;
}

function startOfCurrentMonthUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

@Injectable()
export class UsageService {
  private readonly logger = new Logger('UsageService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly knex: KnexService,
  ) {}

  private async planForTeam(teamId: string): Promise<PlanTier> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { plan: true },
    });
    if (!team) {
      throw new NotFoundException('Team not found');
    }
    return team.plan;
  }

  private async planForProject(projectId: string): Promise<PlanTier> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { team: { select: { plan: true } } },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return project.team.plan;
  }

  /**
   * Records one action invocation as a UsageEvent. Awaited but non-fatal: the
   * caller awaits so the event is durable before responding, but a failed write
   * is logged and swallowed — it must never break the action it measures.
   */
  async recordRun(event: UsageRunEvent): Promise<void> {
    await this.prisma.usageEvent
      .create({ data: event })
      .catch((error: unknown) => {
        this.logger.error(
          `Failed to record usage event for project ${event.projectId}`,
          error instanceof Error ? error.stack : String(error),
        );
      });
  }

  /**
   * Run summary for a project within a period, split by source and by env.
   * `periodStart` defaults to the calendar month but is a parameter so the
   * billing layer can later drive it from the team's subscription cycle.
   */
  async getProjectSummary(projectId: string): Promise<UsageSummaryDto> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        team: { select: { stripePeriodStart: true, stripePeriodEnd: true } },
      },
    });
    const periodStart =
      project?.team.stripePeriodStart ?? startOfCurrentMonthUtc();
    const periodEnd = project?.team.stripePeriodEnd ?? null;
    const groups = await this.prisma.usageEvent.groupBy({
      by: ['source', 'env'],
      where: { projectId, occurredAt: { gte: periodStart } },
      _count: { _all: true },
    });
    const { maxRunsPerMonthPerProject } = planLimits(
      await this.planForProject(projectId),
    );

    return new UsageSummaryDto(
      periodStart,
      groups.map((group) => ({
        source: group.source,
        env: group.env,
        count: group._count._all,
      })),
      maxRunsPerMonthPerProject,
      periodEnd,
    );
  }

  /** Run volume bucketed over time for a project (the rate timeline data). */
  async getProjectTimeline(
    projectId: string,
    opts: { granularity: UsageGranularity; from: Date; to: Date },
  ): Promise<UsageTimelineDto> {
    const { granularity, from, to } = opts;
    // `granularity` is a whitelisted enum bound as a parameter, never interpolated.
    const rows = await this.prisma.$queryRaw<{ bucket: Date; count: number }[]>`
      SELECT date_trunc(${granularity}, "occurredAt") AS bucket, count(*)::int AS count
      FROM "UsageEvent"
      WHERE "projectId" = ${projectId}
        AND "occurredAt" >= ${from}
        AND "occurredAt" < ${to}
      GROUP BY bucket
      ORDER BY bucket ASC
    `;
    return new UsageTimelineDto(
      granularity,
      from,
      to,
      rows.map((row) => ({
        bucket: row.bucket.toISOString(),
        count: row.count,
      })),
    );
  }

  /**
   * Consumer runs for a project in the current period — the number the runs
   * limit is checked against. Excludes the owner's own DASHBOARD/INTERNAL runs.
   */
  async countConsumerRunsThisPeriod(
    projectId: string,
    periodStart: Date = startOfCurrentMonthUtc(),
  ): Promise<number> {
    return this.prisma.usageEvent.count({
      where: {
        projectId,
        occurredAt: { gte: periodStart },
        source: { in: ['API', 'END_USER', 'MCP'] },
      },
    });
  }

  /**
   * Staging runs for a project in the current month — checked against
   * `maxRunsPerMonthStaging`. Counts all sources (the guard applies to
   * consumer traffic, but staging is a sandbox so we count everything).
   */
  async countStagingRunsThisMonth(
    projectId: string,
    periodStart: Date = startOfCurrentMonthUtc(),
  ): Promise<number> {
    return this.prisma.usageEvent.count({
      where: {
        projectId,
        env: 'STAGING',
        occurredAt: { gte: periodStart },
      },
    });
  }

  /** Team-level usage: how many projects the team owns + its plan/limit. */
  async getTeamSummary(teamId: string): Promise<TeamUsageDto> {
    const projectCount = await this.prisma.project.count({ where: { teamId } });
    const plan = await this.planForTeam(teamId);
    return new TeamUsageDto(projectCount, plan, planLimits(plan).maxProjects);
  }

  /** Live record count for a project, read from the prod schema counter. */
  async getProjectRecordCount(project: {
    id: string;
    neonDatabaseUrl: string | null;
    teamNeonDatabaseUrl?: string | null;
  }): Promise<RecordUsageDto> {
    const rowCount = await this.knex.withProject(project, (db) =>
      readRecordCount(db.knex, db.prodSchemaName),
    );
    const { maxRecordsPerProject } = planLimits(
      await this.planForProject(project.id),
    );
    return new RecordUsageDto(rowCount, maxRecordsPerProject);
  }
}
