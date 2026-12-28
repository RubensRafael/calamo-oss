import { Injectable, Logger } from '@nestjs/common';
import type { ActionDefinition, RunSource } from '@calamo/db';
import { isProjectMigrating } from 'src/modules/plan-migration/plan-migration.types';
import type {
  ActionInputDto,
  HttpMethodDto,
  PrimitiveSourceConfig,
} from '@calamo/shared';
import {
  extractObjectTypeName,
  HttpMethodSchema,
  isObjectInputType,
  isObjectShapedInputType,
  isRouteAction,
} from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { ActionsService } from 'src/modules/actions/actions.service';
import type { PathMatch } from './path-matcher';
import { matchPath } from './path-matcher';
import { RouterError } from './router-error';
import type { DynamicApiAuthType } from './dynamic-api-auth.guard';

const RUN_SOURCE_BY_AUTH: Record<DynamicApiAuthType, RunSource> = {
  dashboard: 'DASHBOARD',
  api: 'API',
  'end-user': 'END_USER',
};

export interface DispatchRequest {
  projectId: string;
  env: 'staging' | 'prod';
  authType: DynamicApiAuthType;
  method: HttpMethodDto;
  urlPath: string;
  query: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  /**
   * When set (end-user token with a scope group), only actions whose ID is in
   * this list may be dispatched. Undefined means no scope restriction.
   */
  scopeGroupActionIds?: string[] | null;
  /** Metadata from the end-user token; injected as ref.token.metadata.* in the engine. */
  tokenMetadata?: unknown;
}

@Injectable()
export class RouterService {
  private readonly logger = new Logger('DynamicApi');

  constructor(
    private readonly prisma: PrismaService,
    private readonly actionsService: ActionsService,
  ) {}

  async dispatch(req: DispatchRequest): Promise<unknown> {
    // Defensive: per-verb controller registrations should already filter PUT
    // / OPTIONS / HEAD before this point, but a future @All catchall might
    // not — refuse anything that isn't one of the four HTTP methods we model.
    if (!HttpMethodSchema.safeParse(req.method).success) {
      throw new RouterError('Route not found');
    }

    const candidates = await this.prisma.actionDefinition.findMany({
      where: {
        type: 'route',
        method: req.method,
        projectId: req.projectId,
      },
      include: {
        project: {
          select: {
            teamId: true,
            neonDatabaseUrl: true,
            migrationStatus: true,
            team: { select: { neonDatabaseUrl: true } },
          },
        },
        publishedVersion: true,
      },
    });

    const routes = candidates.filter(isRouteAction).map((candidate) => ({
      action: candidate,
      match: matchPath(candidate.path, req.urlPath),
    }));
    const matched = routes.find(
      (entry): entry is typeof entry & { match: PathMatch } =>
        entry.match !== null,
    );
    if (!matched) {
      throw new RouterError('Route not found');
    }
    const { action, match } = matched;

    if (req.env === 'prod' && !action.publishedVersionId) {
      throw new RouterError('Route not found');
    }

    if (
      req.scopeGroupActionIds !== undefined &&
      req.scopeGroupActionIds !== null &&
      !req.scopeGroupActionIds.includes(action.id)
    ) {
      throw new RouterError('Access denied by token scope', 'FORBIDDEN');
    }

    const rawInputs = this.buildInputsFromRequest(action, match.params, req);
    const strippedInputs = await this.applyBodyProjection(action, rawInputs);

    this.logger.debug(`${req.method} ${req.urlPath} → ${action.name}`);
    return this.actionsService.run(
      {
        type: 'action',
        teamId: action.project?.teamId ?? '',
        projectId: action.projectId,
        neonDatabaseUrl: action.project?.neonDatabaseUrl ?? null,
        teamNeonDatabaseUrl: action.project?.team?.neonDatabaseUrl ?? null,
        migrating: isProjectMigrating(action.project?.migrationStatus),
        actionId: action.id,
        actionName: action.name,
        env: req.env,
      },
      strippedInputs,
      RUN_SOURCE_BY_AUTH[req.authType],
      action.publishedVersion ?? undefined,
      req.tokenMetadata,
    );
  }

  // url/query/header values arrive as strings; coerce primitives so the
  // runner's zod parse accepts `"42"` for a NUMBER input.
  private buildInputsFromRequest(
    action: ActionDefinition,
    urlParams: Record<string, string>,
    req: DispatchRequest,
  ): Record<string, unknown> {
    const declared = (action.inputs as unknown as ActionInputDto[]) ?? [];
    const body = (req.body ?? {}) as Record<string, unknown>;
    const out: Record<string, unknown> = {};

    for (const input of declared) {
      // primitiveSourceConfig is optional at the DTO; when omitted, default
      // to body + input name as the wire key.
      const config: PrimitiveSourceConfig = input.primitiveSourceConfig ?? {
        source: 'body',
        target: input.name,
      };
      const { source, target } = config;
      let raw: unknown;
      if (source === 'url') {
        raw = urlParams[target];
      } else if (source === 'query') {
        raw = req.query[target];
      } else if (source === 'header') {
        raw = req.headers[target.toLowerCase()];
      } else if (isObjectShapedInputType(input.type)) {
        raw = body;
      } else {
        raw = body[target];
      }
      if (raw === undefined) continue;
      out[input.name] = coercePrimitive(input.type, raw);
    }
    return out;
  }

  // Strips non-creatable (object:) / non-updatable (partial:) keys before
  // the action sees the body. DB_INSERT/UPDATE still filter — defense in depth.
  private async applyBodyProjection(
    action: ActionDefinition,
    inputs: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const declared = (action.inputs as unknown as ActionInputDto[]) ?? [];
    const out: Record<string, unknown> = { ...inputs };

    for (const input of declared) {
      if (!isObjectShapedInputType(input.type)) continue;
      const current = out[input.name];
      if (!current || typeof current !== 'object' || Array.isArray(current)) {
        continue;
      }
      const target = await this.prisma.objectDefinition.findFirst({
        where: {
          projectId: action.projectId,
          pluralName: extractObjectTypeName(input.type),
        },
        select: {
          fields: {
            select: { name: true, isCreatable: true, isUpdatable: true },
          },
        },
      });
      if (!target) continue;
      const allowedKeys = new Set(
        target.fields
          .filter((field) =>
            isObjectInputType(input.type)
              ? field.isCreatable
              : field.isUpdatable,
          )
          .map((field) => field.name),
      );
      const filtered: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(
        current as Record<string, unknown>,
      )) {
        if (allowedKeys.has(key)) filtered[key] = value;
      }
      out[input.name] = filtered;
    }
    return out;
  }
}

function coercePrimitive(type: string, raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  switch (type) {
    case 'NUMBER': {
      const n = Number(raw);
      return Number.isFinite(n) ? n : raw;
    }
    case 'BOOLEAN':
      return raw === 'true' ? true : raw === 'false' ? false : raw;
    case 'TEXT':
    case 'UUID':
    default:
      return raw;
  }
}
