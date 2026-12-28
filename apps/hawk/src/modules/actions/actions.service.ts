import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@calamo/db';
import type { ActionVersion, PlanTier, RunSource } from '@calamo/db';
import {
  ActionResponseDto,
  ActionVersionResponseDto,
  CommandCatalogItemDto,
  CreateActionSchema,
  isConsumerSource,
  planLimits,
  validateActionShape,
} from '@calamo/shared';
import type {
  ActionInputDto,
  ActionType,
  CreateActionInput,
  HttpMethodDto,
  ObjectFieldRef,
  StepDto,
  UpdateActionDto,
  ValidatableAction,
  ValidationError,
} from '@calamo/shared';
import { PATH_PARAM_PATTERN } from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { FieldsErr } from 'src/errors/err';
import type {
  ActionResourceContext,
  ProjectResourceContext,
} from 'src/modules/auth/resource-resolvers';
import { ActionRunner } from 'src/modules/engine/action-runner.service';
import { coreCommands } from 'src/modules/engine/commands';
import { CommandError } from 'src/modules/engine/command-error';
import { UsageService } from 'src/modules/usage/usage.service';
import { RunLogProducerService } from 'src/modules/run-log/run-log-producer.service';
import { TeamAccessService } from 'src/modules/billing/team-access.service';
import {
  UsageMeterService,
  type BillableTeam,
} from 'src/modules/billing/usage-meter.service';
import type { StepLogEntry } from 'src/modules/run-log/run-log.types';
import { createId } from '@paralleldrive/cuid2';

@Injectable()
export class ActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: ActionRunner,
    private readonly usage: UsageService,
    private readonly runLogProducer: RunLogProducerService,
    private readonly teamAccess: TeamAccessService,
    private readonly usageMeter: UsageMeterService,
  ) {}

  async listByProject(
    ctx: ProjectResourceContext,
  ): Promise<ActionResponseDto[]> {
    const actions = await this.prisma.actionDefinition.findMany({
      where: { projectId: ctx.projectId },
      orderBy: { createdAt: 'asc' },
    });
    return actions.map((a) => new ActionResponseDto(a));
  }

  async findById(ctx: ActionResourceContext): Promise<ActionResponseDto> {
    const action = await this.prisma.actionDefinition.findUnique({
      where: { id: ctx.actionId },
    });
    if (!action) {
      throw new NotFoundException('Action not found');
    }
    return new ActionResponseDto(action);
  }

  async create(
    ctx: ProjectResourceContext,
    input: CreateActionInput,
  ): Promise<ActionResponseDto> {
    const dto = CreateActionSchema.parse(input);
    const existing = await this.prisma.actionDefinition.findFirst({
      where: { projectId: ctx.projectId, name: dto.name },
    });
    if (existing) {
      throw FieldsErr({ name: 'Already in use for this project' });
    }
    const type: ActionType = dto.type ?? 'function';
    await this.runSharedValidation({
      action: {
        name: dto.name,
        type,
        method: dto.method ?? null,
        path: dto.path ?? null,
        inputs: dto.inputs,
        steps: dto.steps,
      },
      projectId: ctx.projectId,
      selfActionId: undefined,
    });
    if (type === 'route') {
      await this.validateRouteCollision({
        projectId: ctx.projectId,
        method: dto.method!,
        path: dto.path!,
      });
    }
    const action = await this.prisma.actionDefinition.create({
      data: {
        projectId: ctx.projectId,
        name: dto.name,
        description: dto.description,
        type,
        method: dto.method,
        path: dto.path,
        inputs: dto.inputs,
        steps: dto.steps as unknown as Prisma.InputJsonValue,
      },
    });
    return new ActionResponseDto(action);
  }

  async update(
    ctx: ActionResourceContext,
    dto: UpdateActionDto,
  ): Promise<ActionResponseDto> {
    const current = await this.prisma.actionDefinition.findUnique({
      where: { id: ctx.actionId },
    });
    if (!current) {
      throw new NotFoundException('Action not found');
    }
    if (dto.name && dto.name !== current.name) {
      const collision = await this.prisma.actionDefinition.findFirst({
        where: { projectId: ctx.projectId, name: dto.name },
      });
      if (collision) {
        throw FieldsErr({ name: 'Already in use for this project' });
      }
    }
    const nextName = dto.name ?? current.name;
    const nextInputs =
      dto.inputs ?? (current.inputs as unknown as ActionInputDto[]);
    const nextSteps =
      dto.steps ?? (current.steps as unknown as ActionInputDto[] as never[]);
    const nextType: ActionType = dto.type ?? current.type;
    const nextMethod = dto.method ?? current.method ?? null;
    const nextPath = dto.path ?? current.path;
    await this.runSharedValidation({
      action: {
        name: nextName,
        type: nextType,
        method: nextMethod,
        path: nextPath,
        inputs: nextInputs,
        steps: nextSteps,
      },
      projectId: ctx.projectId,
      selfActionId: ctx.actionId,
    });
    if (
      nextType === 'route' &&
      (dto.method !== undefined ||
        dto.path !== undefined ||
        dto.type === 'route')
    ) {
      await this.validateRouteCollision({
        projectId: ctx.projectId,
        method: nextMethod!,
        path: nextPath!,
        selfActionId: ctx.actionId,
      });
    }
    const updated = await this.prisma.actionDefinition.update({
      where: { id: ctx.actionId },
      data: {
        name: dto.name,
        description: dto.description,
        type: dto.type,
        method: dto.method,
        path: dto.path,
        inputs: dto.inputs,
        steps: dto.steps as unknown as Prisma.InputJsonValue | undefined,
      },
    });
    return new ActionResponseDto(updated);
  }

  async remove(ctx: ActionResourceContext): Promise<ActionResponseDto> {
    const removed = await this.prisma.actionDefinition.delete({
      where: { id: ctx.actionId },
    });
    return new ActionResponseDto(removed);
  }

  async publish(
    ctx: ActionResourceContext,
    userId: string,
  ): Promise<ActionVersionResponseDto> {
    const action = await this.prisma.actionDefinition.findUnique({
      where: { id: ctx.actionId },
    });
    if (!action) throw new NotFoundException('Action not found');

    const actionRefs = this.collectTopLevelAndNestedActionRefs(
      action.steps as unknown as StepDto[],
    );
    if (actionRefs.length > 0) {
      const unpublished = await this.prisma.actionDefinition.findMany({
        where: {
          projectId: ctx.projectId,
          name: { in: actionRefs },
          publishedVersionId: null,
        },
        select: { name: true },
      });
      if (unpublished.length > 0) {
        const names = unpublished.map((def) => def.name).join(', ');
        throw new BadRequestException(
          `Cannot publish: the following function actions have no published version: ${names}`,
        );
      }
    }

    const version = await this.prisma.$transaction(async (tx) => {
      const created = await tx.actionVersion.create({
        data: {
          actionId: action.id,
          steps: action.steps as Prisma.InputJsonValue,
          inputs: action.inputs as Prisma.InputJsonValue,
          publishedBy: userId,
        },
      });
      await tx.actionDefinition.update({
        where: { id: action.id },
        data: { publishedVersionId: created.id },
      });
      return created;
    });
    return new ActionVersionResponseDto(version);
  }

  async listVersions(
    ctx: ActionResourceContext,
  ): Promise<ActionVersionResponseDto[]> {
    const versions = await this.prisma.actionVersion.findMany({
      where: { actionId: ctx.actionId },
      orderBy: { createdAt: 'desc' },
    });
    return versions.map((version) => new ActionVersionResponseDto(version));
  }

  async rollback(
    ctx: ActionResourceContext,
    versionId: string,
  ): Promise<ActionVersionResponseDto> {
    const version = await this.prisma.actionVersion.findFirst({
      where: { id: versionId, actionId: ctx.actionId },
    });
    if (!version) throw new NotFoundException('Version not found');

    await this.prisma.actionDefinition.update({
      where: { id: ctx.actionId },
      data: { publishedVersionId: version.id },
    });
    return new ActionVersionResponseDto(version);
  }

  async restoreDraft(
    ctx: ActionResourceContext,
    versionId: string,
  ): Promise<ActionResponseDto> {
    const version = await this.prisma.actionVersion.findFirst({
      where: { id: versionId, actionId: ctx.actionId },
    });
    if (!version) throw new NotFoundException('Version not found');

    const updated = await this.prisma.actionDefinition.update({
      where: { id: ctx.actionId },
      data: {
        steps: version.steps as Prisma.InputJsonValue,
        inputs: version.inputs as Prisma.InputJsonValue,
      },
    });
    return new ActionResponseDto(updated);
  }

  async run(
    ctx: ActionResourceContext,
    inputs: Record<string, unknown>,
    source: RunSource,
    publishedVersion?: ActionVersion,
    tokenMetadata?: unknown,
  ): Promise<unknown> {
    const action = await this.prisma.actionDefinition.findUnique({
      where: { id: ctx.actionId },
      include: { publishedVersion: true },
    });
    if (!action) {
      throw new NotFoundException('Action not found');
    }

    const isConsumer = isConsumerSource(source);
    const isStagingRun = ctx.env === 'staging' && source !== 'INTERNAL';

    const team = await this.prisma.team.findUnique({
      where: { id: ctx.teamId },
      select: {
        plan: true,
        subscriptionStatus: true,
        stripeCustomerId: true,
        stripePeriodStart: true,
      },
    });
    if (!team) {
      throw new CommandError(
        'INTERNAL_ERROR',
        `Team '${ctx.teamId}' not found`,
      );
    }
    // Block all non-INTERNAL runs when the team has no active access.
    if (source !== 'INTERNAL') {
      const access = await this.teamAccess.evaluate(ctx.teamId);
      if (!access.hasAccess) {
        throw new CommandError(
          'SUBSCRIPTION_INACTIVE',
          'This project is not active. The team must subscribe to keep serving requests.',
          { details: { reason: access.reason } },
        );
      }
    }
    // Plan limit (runs, per-project): only consumer traffic counts.
    if (isConsumer)
      await this.assertRunLimit(
        ctx,
        team.plan,
        team.stripePeriodStart ?? undefined,
      );
    // Staging limit: DASHBOARD + consumer sources count; INTERNAL is exempt.
    if (isStagingRun) await this.assertStagingRunLimit(ctx, team.plan);
    // Block prod runs while the project is being migrated between plan tiers.
    // Staging runs are allowed — staging data is ephemeral and not migrated.
    if (ctx.migrating && ctx.env !== 'staging') {
      throw new CommandError(
        'PROJECT_MIGRATING',
        'This project is temporarily read-only while its data is being migrated.',
      );
    }

    // HTTP router always passes 'staging' or 'prod' (resolved by the auth guard).
    // Internal callers (MCP, direct service calls) omit env and get draft + prod schema.
    let version: ActionVersion | null = null;
    if (ctx.env === 'prod') {
      version = publishedVersion ?? action.publishedVersion ?? null;
      if (!version) {
        throw new NotFoundException('Action not published');
      }
    }

    const startedAt = Date.now();
    const logRun = ctx.env === 'prod' && source !== 'INTERNAL';
    const steps: StepLogEntry[] | undefined = logRun ? [] : undefined;
    const runId = logRun ? createId() : '';

    try {
      const result = await this.runner.run(
        action,
        inputs,
        ctx,
        version,
        tokenMetadata,
        logRun ? steps : undefined,
      );
      await this.recordUsage(ctx, source, team);
      if (logRun) {
        await this.enqueueRunLog({
          runId,
          ctx,
          source,
          action,
          inputs,
          startedAt,
          steps,
          status: 'success',
          consumerError: null,
          internalError: null,
        });
      }
      return result;
    } catch (error) {
      // A run is billable usage when we served it: success or a consumer-fault
      // error (CommandError — validation, UNAUTHORIZED, etc.). Our own crashes
      // (anything else) are not usage and are left to the future logs path.
      if (error instanceof CommandError) {
        await this.recordUsage(ctx, source, team);
        if (logRun) {
          await this.enqueueRunLog({
            runId,
            ctx,
            source,
            action,
            inputs,
            startedAt,
            steps,
            status: 'consumer_error',
            consumerError: { code: error.code, message: error.message },
            internalError: null,
          });
        }
      } else if (logRun) {
        await this.enqueueRunLog({
          runId,
          ctx,
          source,
          action,
          inputs,
          startedAt,
          steps,
          status: 'internal_error',
          consumerError: null,
          internalError: {
            code: 'INTERNAL_ERROR',
            message: error instanceof Error ? error.message : String(error),
            stack: error instanceof Error ? error.stack : undefined,
          },
        });
      }
      throw error;
    }
  }

  private async enqueueRunLog(params: {
    runId: string;
    ctx: ActionResourceContext;
    source: RunSource;
    action: { id: string };
    inputs: Record<string, unknown>;
    startedAt: number;
    steps: StepLogEntry[] | undefined;
    status: 'success' | 'consumer_error' | 'internal_error';
    consumerError: { code: string; message: string } | null;
    internalError: { code: string; message: string; stack?: string } | null;
  }): Promise<void> {
    await this.runLogProducer.enqueue({
      runId: params.runId,
      teamId: params.ctx.teamId,
      projectId: params.ctx.projectId,
      actionId: params.ctx.actionId,
      source: params.source,
      env: 'PROD',
      status: params.status,
      startedAt: params.startedAt,
      durationMs: Date.now() - params.startedAt,
      inputs: params.inputs,
      steps: params.steps ?? [],
      consumerError: params.consumerError,
      internalError: params.internalError,
    });
  }

  private async assertRunLimit(
    ctx: ActionResourceContext,
    plan: PlanTier,
    periodStart?: Date,
  ): Promise<void> {
    // PRO is metered billing — overage is charged, not blocked.
    if (plan !== 'BASE') return;
    const { maxRunsPerMonthPerProject } = planLimits(plan);
    // COUNT on the hot path — fine at current scale; cache/Redis when it grows.
    const used = await this.usage.countConsumerRunsThisPeriod(
      ctx.projectId,
      periodStart,
    );
    if (used >= maxRunsPerMonthPerProject) {
      throw new CommandError(
        'PLAN_LIMIT_EXCEEDED',
        `Run limit reached for your plan (${used}/${maxRunsPerMonthPerProject}).`,
        {
          details: {
            limit: 'runs',
            current: used,
            max: maxRunsPerMonthPerProject,
          },
        },
      );
    }
  }

  private async assertStagingRunLimit(
    ctx: ActionResourceContext,
    plan: PlanTier,
  ): Promise<void> {
    const { maxRunsPerMonthStaging } = planLimits(plan);
    const used = await this.usage.countStagingRunsThisMonth(ctx.projectId);
    if (used >= maxRunsPerMonthStaging) {
      throw new CommandError(
        'PLAN_LIMIT_EXCEEDED',
        `Staging run limit reached (${used}/${maxRunsPerMonthStaging}).`,
        {
          details: {
            limit: 'staging_runs',
            current: used,
            max: maxRunsPerMonthStaging,
          },
        },
      );
    }
  }

  private async recordUsage(
    ctx: ActionResourceContext,
    source: RunSource,
    billableTeam: BillableTeam | null,
  ): Promise<void> {
    if (source === 'INTERNAL') return;
    // Two different audiences, two different filters:
    //  - recordRun: internal telemetry / usage dashboard → every non-INTERNAL
    //    source (incl. DASHBOARD) and every team (incl. BASE/trial).
    //  - the Stripe meter: billable overage → only consumer traffic
    //    (API/END_USER/MCP, no DASHBOARD) and only a paying PRO team.
    await this.usage.recordRun({
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      actionId: ctx.actionId,
      source,
      env: ctx.env === 'staging' ? 'STAGING' : 'PROD',
    });
    if (isConsumerSource(source) && billableTeam) {
      await this.usageMeter.reportRun(billableTeam);
    }
  }

  // Single entry point for shape validation: fetches the project's siblings,
  // catalog, and plurals, then runs the shared `validateActionShape`. Throws
  // FieldsErr with all errors in one go (frontend can also call the shared
  // helper for inline errors before submit).
  private async runSharedValidation(input: {
    action: ValidatableAction;
    projectId: string;
    selfActionId: string | undefined;
  }): Promise<void> {
    const [siblings, objects, scopeGroups] = await Promise.all([
      this.prisma.actionDefinition.findMany({
        where: {
          projectId: input.projectId,
          ...(input.selfActionId ? { NOT: { id: input.selfActionId } } : {}),
        },
        select: { name: true, type: true, inputs: true, steps: true },
      }),
      this.prisma.objectDefinition.findMany({
        where: { projectId: input.projectId },
        select: {
          pluralName: true,
          fields: {
            select: {
              name: true,
              type: true,
              isCreatable: true,
              isUpdatable: true,
              isRequired: true,
              isNullable: true,
              isUnique: true,
              relatesTo: true,
              enumValues: true,
            },
          },
        },
      }),
      this.prisma.scopeGroup.findMany({
        where: { projectId: input.projectId },
        select: { slug: true },
      }),
    ]);
    const objectFields = new Map<string, ObjectFieldRef[]>();
    for (const obj of objects) {
      objectFields.set(obj.pluralName, obj.fields);
    }
    const ctx = {
      siblingActions: siblings.map((a) => ({
        name: a.name,
        type: a.type,
        inputs: (a.inputs as ActionInputDto[] | null) ?? [],
        steps: (a.steps as StepDto[] | null) ?? [],
      })),
      commandsCatalog: Object.values(coreCommands).map(
        (handler) =>
          new CommandCatalogItemDto({
            name: handler.name,
            description: handler.catalog.description,
            args: handler.catalog.args,
            returns: handler.catalog.returns,
            options: handler.catalog.options,
          }),
      ),
      knownPlurals: new Set(objects.map((o) => o.pluralName)),
      knownScopeGroupSlugs: new Set(scopeGroups.map((g) => g.slug)),
      objectFields,
      selfName: input.action.name,
    };
    const errors = validateActionShape(input.action, ctx);
    if (errors.length > 0) throwFieldsFromErrors(errors);
  }

  // Rejects a route that collides with another non-internal action in the
  // same team. Paths normalized (:name → :_) so /:id and /:uuid clash.
  private async validateRouteCollision(input: {
    projectId: string;
    method: HttpMethodDto;
    path: string;
    selfActionId?: string;
  }): Promise<void> {
    const project = await this.prisma.project.findUnique({
      where: { id: input.projectId },
      select: { teamId: true },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    const candidates = await this.prisma.actionDefinition.findMany({
      where: {
        type: 'route',
        method: input.method,
        project: { teamId: project.teamId },
        ...(input.selfActionId ? { NOT: { id: input.selfActionId } } : {}),
      },
      select: { id: true, name: true, path: true },
    });
    const normalize = (path: string) => path.replace(PATH_PARAM_PATTERN, ':_');
    const targetNormalized = normalize(input.path);
    const clash = candidates.find(
      (candidate) =>
        candidate.path !== null &&
        normalize(candidate.path) === targetNormalized,
    );
    if (clash) {
      throw FieldsErr({
        path: `Route ${input.method} ${input.path} collides with action '${clash.name}' in this team`,
      });
    }
  }

  private collectTopLevelAndNestedActionRefs(steps: StepDto[]): string[] {
    const refs: string[] = [];
    for (const step of steps) {
      if (step.kind === 'action') {
        refs.push(step.ref);
      }
      // Recurse into any nested step sequences in the args, to cover cases like IF_ELSE and FOR_EACH
      for (const val of Object.values(step.args)) {
        if (Array.isArray(val)) {
          refs.push(
            ...this.collectTopLevelAndNestedActionRefs(val as StepDto[]),
          );
        }
      }
    }
    return refs;
  }
}

// Maps shared ValidationError list into the FieldsErr shape used across the
// API layer. Multiple errors on the same field collapse into the first
// message — the frontend already shows them inline via the shared validator
// before submit.
function throwFieldsFromErrors(errors: ValidationError[]): never {
  const fields: Record<string, string> = {};
  for (const err of errors) {
    if (!(err.field in fields)) fields[err.field] = err.message;
  }
  throw FieldsErr(fields);
}
