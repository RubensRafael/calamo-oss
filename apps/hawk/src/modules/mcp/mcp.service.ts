import { Injectable, Logger } from '@nestjs/common';
import type { ActionDefinition, RunSource } from '@calamo/db';
import { isProjectMigrating } from 'src/modules/plan-migration/plan-migration.types';
import type { ActionInputDto } from '@calamo/shared';
import {
  extractObjectTypeName,
  isObjectShapedInputType,
  isPartialInputType,
  isRouteAction,
} from '@calamo/shared';
import type {
  CallToolResult,
  InitializeResult,
  JSONRPCRequest,
  ListToolsResult,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import {
  ErrorCode,
  LATEST_PROTOCOL_VERSION,
} from '@modelcontextprotocol/sdk/types.js';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { ActionsService } from 'src/modules/actions/actions.service';
import { CommandError } from 'src/modules/engine/command-error';
import { RouterError } from 'src/modules/router/router-error';
import type { ObjectFieldsMap } from './mcp-tool-schema';
import { buildToolInputSchema } from './mcp-tool-schema';
import { applyClearFlags, normalizeInputs } from './mcp-input-normalizer';

const SERVER_INFO = { name: 'calamo-mcp', version: '1.0.0' };

type JsonRpcOk = {
  jsonrpc: '2.0';
  id: string | number | null;
  result: unknown;
};
type JsonRpcErr = {
  jsonrpc: '2.0';
  id: string | number | null;
  error: { code: number; message: string };
};
type JsonRpcResponse = JsonRpcOk | JsonRpcErr;

@Injectable()
export class McpService {
  private readonly logger = new Logger('MCP');

  constructor(
    private readonly prisma: PrismaService,
    private readonly actionsService: ActionsService,
  ) {}

  async handle(
    projectId: string,
    body: unknown,
    scopeGroupActionIds: string[] | null,
  ): Promise<JsonRpcResponse> {
    const req = body as JSONRPCRequest;
    const id = req?.id ?? null;
    const method = req?.method ?? 'unknown';

    this.logger.debug(`→ ${method} ${JSON.stringify(req.params ?? {})}`);

    try {
      const result = await this.dispatch(
        projectId,
        method,
        req.params,
        scopeGroupActionIds,
      );
      this.logger.debug(`← ${method} ok ${JSON.stringify(result)}`);
      return { jsonrpc: '2.0', id, result };
    } catch (err) {
      if (err instanceof RouterError) {
        this.logger.warn(`← ${method} ${err.code}: ${err.message}`);
        return {
          jsonrpc: '2.0',
          id,
          error: { code: ErrorCode.MethodNotFound, message: err.message },
        };
      }
      if (err instanceof CommandError) {
        this.logger.warn(`← ${method} ${err.code}: ${err.message}`);
        return {
          jsonrpc: '2.0',
          id,
          error: { code: ErrorCode.InternalError, message: err.message },
        };
      }
      const message = err instanceof Error ? err.message : 'Internal error';
      this.logger.error(
        `← ${method} unexpected: ${message}`,
        err instanceof Error ? err.stack : undefined,
      );
      return {
        jsonrpc: '2.0',
        id,
        error: { code: ErrorCode.InternalError, message },
      };
    }
  }

  private async dispatch(
    projectId: string,
    method: string,
    params: unknown,
    scopeGroupActionIds: string[] | null,
  ): Promise<InitializeResult | ListToolsResult | CallToolResult> {
    switch (method) {
      case 'initialize':
        return this.initialize();
      case 'tools/list':
        return await this.toolsList(projectId, scopeGroupActionIds);
      case 'tools/call':
        return await this.toolsCall(projectId, params, scopeGroupActionIds);
      default:
        throw new RouterError(`Method not found: ${method}`, 'ROUTE_NOT_FOUND');
    }
  }

  private initialize(): InitializeResult {
    return {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    };
  }

  private async toolsList(
    projectId: string,
    scopeGroupActionIds: string[] | null,
  ): Promise<ListToolsResult> {
    const actions = await this.prisma.actionDefinition.findMany({
      where: {
        type: 'route',
        projectId,
        NOT: { publishedVersionId: null },
        ...(scopeGroupActionIds && { id: { in: scopeGroupActionIds } }),
      },
      include: { publishedVersion: true },
    });

    const routeActions = actions.filter(isRouteAction);
    const objectFields = await this.fetchObjectFields(projectId, routeActions);

    const tools: Tool[] = routeActions.map((action) => {
      const inputs =
        (action.publishedVersion?.inputs as unknown as ActionInputDto[]) ?? [];
      return {
        name: action.name,
        description: action.description ?? action.name,
        inputSchema: buildToolInputSchema(inputs, objectFields),
      };
    });

    return { tools };
  }

  private async toolsCall(
    projectId: string,
    params: unknown,
    scopeGroupActionIds: string[] | null,
  ): Promise<CallToolResult> {
    const { name, arguments: args } = params as {
      name: string;
      arguments?: Record<string, unknown>;
    };

    const action = await this.prisma.actionDefinition.findFirst({
      where: {
        name,
        type: 'route',
        projectId,
        NOT: { publishedVersionId: null },
        ...(scopeGroupActionIds && { id: { in: scopeGroupActionIds } }),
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
    if (!action) {
      throw new RouterError(`Tool not found: ${name}`, 'ROUTE_NOT_FOUND');
    }

    const declaredInputs = (action.inputs as unknown as ActionInputDto[]) ?? [];
    const objectFields = await this.fetchObjectFields(projectId, [action]);

    const processed: Record<string, unknown> = { ...(args ?? {}) };
    for (const input of declaredInputs) {
      if (!isPartialInputType(input.type)) continue;
      const val = processed[input.name];
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const plural = extractObjectTypeName(input.type);
      const nullableNames = new Set(
        (objectFields.get(plural) ?? [])
          .filter((field) => field.isNullable)
          .map((field) => field.name),
      );
      processed[input.name] = applyClearFlags(
        val as Record<string, unknown>,
        nullableNames,
      );
    }

    const inputs = normalizeInputs(processed);

    this.logger.debug(`tools/call ${name} inputs: ${JSON.stringify(inputs)}`);
    try {
      const mcpSource: RunSource = 'MCP';
      const result = await this.actionsService.run(
        {
          type: 'action',
          teamId: action.project.teamId,
          projectId: action.projectId,
          neonDatabaseUrl: action.project.neonDatabaseUrl,
          teamNeonDatabaseUrl: action.project.team.neonDatabaseUrl,
          migrating: isProjectMigrating(action.project.migrationStatus),
          actionId: action.id,
          actionName: action.name,
          env: 'prod',
        },
        inputs,
        mcpSource,
        action.publishedVersion ?? undefined,
      );
      this.logger.debug(`tools/call ${name} result: ${JSON.stringify(result)}`);
      return { content: [{ type: 'text', text: JSON.stringify(result) }] };
    } catch (err) {
      if (err instanceof CommandError) {
        this.logger.warn(`tools/call ${name} ${err.code}: ${err.message}`);
        return {
          content: [{ type: 'text', text: err.message }],
          isError: true,
        };
      }
      throw err;
    }
  }

  /** Fetches fields only for the object plurals referenced by the given actions' inputs, avoiding a full project scan. */
  private async fetchObjectFields(
    projectId: string,
    actions: ActionDefinition[],
  ): Promise<ObjectFieldsMap> {
    const plurals = new Set<string>();
    for (const action of actions) {
      const inputs = (action.inputs as unknown as ActionInputDto[]) ?? [];
      for (const input of inputs) {
        if (isObjectShapedInputType(input.type)) {
          plurals.add(extractObjectTypeName(input.type));
        }
      }
    }
    if (plurals.size === 0) return new Map();

    const objects = await this.prisma.objectDefinition.findMany({
      where: { pluralName: { in: [...plurals] }, projectId },
      include: { fields: true },
    });

    return new Map(objects.map((obj) => [obj.pluralName, obj.fields]));
  }
}
