/**
 * Read-only audit: validates every action of every project against the
 * shared validator. Exit code = number of failing actions (0 = clean).
 *
 * Local: DATABASE_URL=... npm run audit:actions -w hawk
 * CI:    .github/workflows/audit-actions.yml on staging/production push.
 */

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@calamo/db';
import {
  CommandCatalogItemDto,
  validateActionShape,
  type ActionInputDto,
  type ObjectFieldRef,
  type StepDto,
  type ValidatableAction,
  type ValidationContext,
} from '@calamo/shared';
import { coreCommands } from '../src/modules/engine/commands';

interface FailureRecord {
  projectSlug: string;
  actionName: string;
  field: string;
  message: string;
}

async function main(): Promise<number> {
  // eslint-disable-next-line no-restricted-syntax
  if (!process.env.DATABASE_URL) {
    console.error(
      'audit-actions: DATABASE_URL is required. Configure the secret before pushing to staging/production.',
    );
    return 1;
  }

  const prisma = new PrismaClient({
    // eslint-disable-next-line no-restricted-syntax
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  const failures: FailureRecord[] = [];
  try {
    const projects = await prisma.project.findMany({
      select: { id: true, slug: true },
    });
    for (const project of projects) {
      failures.push(...(await auditProject(prisma, project)));
    }
  } finally {
    await prisma.$disconnect();
  }

  for (const f of failures) {
    console.log(`[${f.projectSlug}] ${f.actionName}: ${f.field}: ${f.message}`);
  }
  if (failures.length === 0) {
    console.log('audit-actions: 0 failing actions');
  }
  return failures.length;
}

async function auditProject(
  prisma: PrismaClient,
  project: { id: string; slug: string },
): Promise<FailureRecord[]> {
  const [actions, objects] = await Promise.all([
    prisma.actionDefinition.findMany({
      where: { projectId: project.id },
      select: {
        name: true,
        type: true,
        method: true,
        path: true,
        inputs: true,
        steps: true,
      },
    }),
    prisma.objectDefinition.findMany({
      where: { projectId: project.id },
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
  ]);

  const objectFields = new Map<string, ObjectFieldRef[]>();
  for (const obj of objects) {
    objectFields.set(obj.pluralName, obj.fields);
  }
  const knownPlurals = new Set(objects.map((o) => o.pluralName));
  const commandsCatalog = Object.values(coreCommands).map(
    (handler) =>
      new CommandCatalogItemDto({
        name: handler.name,
        description: handler.catalog.description,
        args: handler.catalog.args,
        returns: handler.catalog.returns,
      }),
  );

  const failures: FailureRecord[] = [];
  for (const action of actions) {
    const validatable: ValidatableAction = {
      name: action.name,
      type: action.type,
      method: action.method,
      path: action.path,
      inputs: (action.inputs as ActionInputDto[] | null) ?? [],
      steps: (action.steps as StepDto[] | null) ?? [],
    };
    const ctx: ValidationContext = {
      siblingActions: actions
        .filter((a) => a.name !== action.name)
        .map((a) => ({
          name: a.name,
          type: a.type,
          inputs: (a.inputs as ActionInputDto[] | null) ?? [],
          steps: (a.steps as StepDto[] | null) ?? [],
        })),
      commandsCatalog,
      knownPlurals,
      objectFields,
      selfName: action.name,
    };
    const errors = validateActionShape(validatable, ctx);
    for (const err of errors) {
      failures.push({
        projectSlug: project.slug,
        actionName: action.name,
        field: err.field,
        message: err.message,
      });
    }
  }
  return failures;
}

main()
  .then((code) => {
    process.exit(code);
  })
  .catch((err) => {
    console.error('audit-actions: unexpected failure', err);
    process.exit(255);
  });
