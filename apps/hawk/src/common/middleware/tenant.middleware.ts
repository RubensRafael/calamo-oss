import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { TenantContextService } from 'src/modules/shared/tenant-context.service';

const PROJECT_PATH_REGEX =
  /^\/teams\/([^/]+)\/projects\/([^/]+)(?:\/([^/?]+))?/;

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  constructor(
    private prisma: PrismaService,
    private tenantContext: TenantContextService,
  ) {}

  async use(req: Request, _res: Response, next: NextFunction) {
    const match = req.path.match(PROJECT_PATH_REGEX);
    if (!match) {
      return next();
    }

    const [, teamId, projectId, trailing] = match;

    if (!trailing) {
      return next();
    }

    const project = await this.prisma.project.findFirst({
      where: { id: projectId, teamId },
      select: { id: true, teamId: true },
    });

    if (!project) {
      return next();
    }

    this.tenantContext.run(
      {
        projectId: project.id,
        schemaName: KnexService.prodSchemaNameFor(project.id),
        teamId: project.teamId,
      },
      () => next(),
    );
  }
}
