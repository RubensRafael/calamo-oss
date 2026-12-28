import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { EmailService } from 'src/modules/email/email.service';

const CONCURRENCY = 20;

@Injectable()
export class StagingClearService {
  private readonly logger = new Logger('StagingClearService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly knex: KnexService,
    private readonly email: EmailService,
  ) {}

  @Cron(CronExpression.EVERY_WEEK)
  async clearAllStagingSchemas(): Promise<void> {
    const projects = await this.prisma.project.findMany({
      select: {
        id: true,
        neonDatabaseUrl: true,
        team: { select: { neonDatabaseUrl: true } },
        objects: { select: { pluralName: true } },
      },
    });

    this.logger.log(`Clearing staging schemas for ${projects.length} projects`);

    let cleared = 0;
    let failed = 0;

    for (let offset = 0; offset < projects.length; offset += CONCURRENCY) {
      const batch = projects.slice(offset, offset + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map((project) => this.clearProject(project)),
      );
      for (const result of results) {
        if (result.status === 'fulfilled') {
          cleared++;
        } else {
          failed++;
          this.logger.error('Failed to clear staging schema', result.reason);
        }
      }
      const batchFailures = results.filter((r) => r.status === 'rejected');
      if (batchFailures.length > 0) {
        await this.email.sendStagingClearFailureAlert(
          batchFailures.length,
          batch.length,
          batchFailures[0].reason,
        );
      }
    }

    this.logger.log(`Staging clear done: ${cleared} cleared, ${failed} failed`);
  }

  private async clearProject(project: {
    id: string;
    neonDatabaseUrl: string | null;
    team: { neonDatabaseUrl: string | null };
    objects: { pluralName: string }[];
  }): Promise<void> {
    if (project.objects.length === 0) return;

    await this.knex.withProject(
      { ...project, teamNeonDatabaseUrl: project.team.neonDatabaseUrl },
      async (db) => {
        const tables = project.objects
          .map((obj) => `"${db.stagingSchemaName}"."${obj.pluralName}"`)
          .join(', ');

        await db.knex.raw(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
      },
    );
  }
}
