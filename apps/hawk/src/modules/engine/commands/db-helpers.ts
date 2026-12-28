import type { Knex } from 'knex';
import { planLimits } from '@calamo/shared';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import type { TenantContextService } from 'src/modules/shared/tenant-context.service';
import { readRecordCount } from 'src/modules/shared/helpers/knex-record-counter';
import type { CommandExecutionContext } from '../command.types';
import { CommandError } from '../command-error';

/**
 * Enforces the team plan's per-project record limit before an insert, reading
 * the project's `_usage` counter. A small overshoot under concurrency is fine.
 */
export async function assertRecordLimit(deps: {
  prisma: PrismaService;
  knex: Knex;
  schemaName: string;
  teamId: string;
}): Promise<void> {
  const team = await deps.prisma.team.findUnique({
    where: { id: deps.teamId },
    select: { plan: true },
  });
  if (!team) {
    throw new CommandError('INTERNAL_ERROR', `Team '${deps.teamId}' not found`);
  }
  // PRO is metered billing — overage is charged, not blocked.
  if (team.plan !== 'BASE') return;
  const { maxRecordsPerProject } = planLimits(team.plan);
  const current = await readRecordCount(deps.knex, deps.schemaName);
  if (current >= maxRecordsPerProject) {
    throw new CommandError(
      'PLAN_LIMIT_EXCEEDED',
      `Record limit reached for your plan (${current}/${maxRecordsPerProject}).`,
      { details: { limit: 'records', current, max: maxRecordsPerProject } },
    );
  }
}

// Resolves the dynamic table for a command's `object` argument. Relies on the
// tenant context being set (ActionRunner wraps execution in TenantContextService.run).
export async function resolveObjectTable(
  deps: {
    object: string;
    prisma: PrismaService;
    tenantContext: TenantContextService;
  },
  context: CommandExecutionContext,
) {
  const ctx = deps.tenantContext.require();
  const def = await deps.prisma.objectDefinition.findFirst({
    where: { projectId: ctx.projectId, pluralName: deps.object },
    select: { id: true, pluralName: true },
  });
  if (!def) {
    throw new CommandError(
      'BAD_REQUEST',
      `Unknown object '${deps.object}' in this project`,
      { details: { object: deps.object } },
    );
  }
  return {
    schemaName: ctx.schemaName,
    pluralName: def.pluralName,
    objectId: def.id,
    projectId: ctx.projectId,
    knex: context.knex,
  };
}

/**
 * Resolves one or more scope group slugs in a single query.
 * Throws BAD_REQUEST listing every slug that was not found.
 */
export async function resolveScopeGroups(
  slugs: string[],
  projectId: string,
  prisma: PrismaService,
): Promise<Array<{ id: string; slug: string; actionIds: string[] }>> {
  if (slugs.length === 0) return [];
  const found = await prisma.scopeGroup.findMany({
    where: { projectId, slug: { in: slugs } },
    select: { id: true, slug: true, actionIds: true },
  });
  const foundSlugs = new Set(found.map((g) => g.slug));
  const missing = slugs.filter((s) => !foundSlugs.has(s));
  if (missing.length > 0) {
    throw new CommandError(
      'BAD_REQUEST',
      `Scope group${missing.length > 1 ? 's' : ''} not found in this project: ${missing.join(', ')}`,
      { details: { missing } },
    );
  }
  return found;
}

// Validates that each key exists as a FieldDefinition on the object. Prevents
// commands from reading arbitrary columns (SQL injection boundary). Used by
// read commands; DB_INSERT filters unknown keys instead of rejecting.
export async function validateFieldKeys(
  prisma: PrismaService,
  input: { pluralName: string; keys: string[] },
): Promise<void> {
  if (input.keys.length === 0) return;
  const object = await prisma.objectDefinition.findFirst({
    where: { pluralName: input.pluralName },
    select: { id: true },
  });
  if (!object) {
    throw new CommandError(
      'BAD_REQUEST',
      `Object '${input.pluralName}' not found`,
      { details: { object: input.pluralName } },
    );
  }
  const fields = await prisma.fieldDefinition.findMany({
    where: { objectId: object.id, name: { in: input.keys } },
    select: { name: true },
  });
  const known = new Set(fields.map((f) => f.name));
  const unknown = input.keys.filter((k) => !known.has(k));
  if (unknown.length > 0) {
    throw new CommandError(
      'VALIDATION_FAILED',
      `Unknown fields on '${input.pluralName}': ${unknown.join(', ')}`,
      { details: { object: input.pluralName, unknown } },
    );
  }
}

// Strips keys with isVisible=false or type=PASSWORD from a row; id is always kept.
export function projectRowToVisible(
  row: Record<string, unknown>,
  fields: { name: string; isVisible: boolean; type?: string }[],
): Record<string, unknown> {
  const visibleNames = new Set(
    fields
      .filter((field) => field.isVisible && field.type !== 'PASSWORD')
      .map((field) => field.name),
  );
  const projected: Record<string, unknown> = {};
  if ('id' in row) projected.id = row.id;
  for (const [key, value] of Object.entries(row)) {
    if (visibleNames.has(key)) projected[key] = value;
  }
  return projected;
}
