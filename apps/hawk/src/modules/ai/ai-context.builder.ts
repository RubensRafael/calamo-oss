import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { coreCommands } from 'src/modules/engine/commands';
import type { AiIntentValue, PageContext } from './ai.types';
import { AiIntent } from './ai.types';

const STEP_INTENTS = new Set<AiIntentValue>([
  AiIntent.ADD_STEP,
  AiIntent.UPDATE_STEP,
  AiIntent.ADD_INPUT,
]);
const FIELD_INTENTS = new Set<AiIntentValue>([
  AiIntent.ADD_FIELD,
  AiIntent.EDIT_FIELD,
  AiIntent.DELETE_FIELD,
]);

@Injectable()
export class AiContextBuilder {
  constructor(private readonly prisma: PrismaService) {}

  async build(
    projectId: string,
    intent: AiIntentValue,
    pageContext?: PageContext,
  ): Promise<string> {
    const lines: string[] = [];

    if (STEP_INTENTS.has(intent) && pageContext?.type === 'action') {
      await this.buildActionContext(projectId, pageContext.actionId, lines);
    } else if (FIELD_INTENTS.has(intent) && pageContext?.type === 'object') {
      await this.buildObjectContext(projectId, pageContext.objectId, lines);
    } else if (intent === AiIntent.CREATE_OBJECT) {
      await this.buildObjectListContext(projectId, lines);
    } else {
      await this.buildObjectListContext(projectId, lines);
    }

    return lines.join('\n');
  }

  private async buildActionContext(
    projectId: string,
    actionId: string,
    lines: string[],
  ) {
    const objects = await this.prisma.objectDefinition.findMany({
      where: { projectId },
      select: { pluralName: true, singularLabel: true },
      orderBy: { createdAt: 'asc' },
    });
    if (objects.length > 0) {
      lines.push('== Project objects (use pluralName in DB commands) ==');
      for (const obj of objects) {
        lines.push(`  ${obj.pluralName} (${obj.singularLabel})`);
      }
      lines.push('');
    }

    const action = await this.prisma.actionDefinition.findUnique({
      where: { id: actionId },
      select: {
        name: true,
        type: true,
        method: true,
        path: true,
        steps: true,
        inputs: true,
      },
    });
    if (!action) return;

    const route =
      action.type === 'route' && action.method && action.path
        ? ` ${action.method} ${action.path}`
        : '';
    lines.push(`== Action: ${action.name}${route} ==`);

    const inputs = (action.inputs ?? []) as Array<{
      name: string;
      type: string;
    }>;
    if (inputs.length > 0) {
      lines.push(
        `inputs: ${inputs.map((inp) => `${inp.name}:${inp.type}`).join(', ')}`,
      );
    }

    lines.push('');
    lines.push('Steps:');
    const steps = (action.steps ?? []) as Array<{
      kind: string;
      ref: string;
      output: string;
      args?: Record<string, unknown>;
      options?: Record<string, unknown>;
    }>;
    if (steps.length === 0) {
      lines.push('  (none yet)');
    } else {
      for (const step of steps) {
        const opts = step.options
          ? ` options=${JSON.stringify(step.options)}`
          : '';
        lines.push(
          `  ${step.output} = ${step.ref}(${JSON.stringify(step.args ?? {})})${opts}`,
        );
      }
    }

    lines.push('');
    lines.push('== Commands ==');
    for (const handler of Object.values(coreCommands)) {
      const { catalog } = handler;
      const argList = catalog.args
        .map((arg) => `${arg.name}:${arg.type}${arg.required ? '!' : ''}`)
        .join(', ');
      lines.push(`${handler.name} — ${catalog.description ?? ''}`);
      lines.push(`  args: ${argList || '(none)'}`);
      if (catalog.options && catalog.options.length > 0) {
        const optList = catalog.options
          .map(
            (opt) =>
              `${opt.name}:${opt.type}${opt.required ? '!' : ''}${opt.default !== undefined ? `=${JSON.stringify(opt.default)}` : ''}`,
          )
          .join(', ');
        lines.push(`  options: ${optList}`);
      }
    }
    lines.push('');
    lines.push('Arg type notes:');
    lines.push(
      '  STEP_SEQUENCE: array of step objects e.g. [{"kind":"command","ref":"IS_NOT_NULL","args":{"value":"ref.outputs.x"},"output":"check"}]',
    );
    lines.push(
      '  WHERE: {"field":{"eq":"ref.inputs.val"}} — for filtering rows. Omit entirely when no filter is needed.',
    );
    lines.push('  ORDER_BY: [{"field":"name","direction":"asc"}]');
    lines.push(
      '  INCLUDE: for eager-loading RELATED objects via a foreign-key field (like a JOIN). NOT for filtering. Format: [{"object":"related_plural","via":"fk_field_name"}]. Omit when not fetching relations.',
    );
  }

  private async buildObjectContext(
    projectId: string,
    objectId: string,
    lines: string[],
  ) {
    const obj = await this.prisma.objectDefinition.findUnique({
      where: { id: objectId },
      include: { fields: { orderBy: { createdAt: 'asc' } } },
    });
    if (!obj) return;

    lines.push(`== Object: ${obj.pluralName} ==`);
    lines.push('Fields:');
    for (const field of obj.fields) {
      const extras: string[] = [field.type];
      if (field.type === 'ENUM' && field.enumValues.length > 0)
        extras.push(`values=[${field.enumValues.join(',')}]`);
      if (field.isRequired) extras.push('required');
      if (field.isUnique) extras.push('unique');
      if (!field.isUpdatable) extras.push('not updatable');
      if (field.relatesTo) extras.push(`→ ${field.relatesTo}`);
      if (field.defaultValue !== null)
        extras.push(`default=${JSON.stringify(field.defaultValue)}`);
      lines.push(`  - ${field.name}: ${extras.join(', ')}`);
    }

    const siblings = await this.prisma.objectDefinition.findMany({
      where: { projectId, NOT: { id: objectId } },
      select: { pluralName: true },
    });
    if (siblings.length > 0) {
      lines.push('');
      lines.push(
        `Other objects (for relatesTo): ${siblings.map((s) => s.pluralName).join(', ')}`,
      );
    }
  }

  private async buildObjectListContext(projectId: string, lines: string[]) {
    const objects = await this.prisma.objectDefinition.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
      select: { pluralName: true, name: true },
    });
    lines.push('== Objects ==');
    if (objects.length === 0) {
      lines.push('(none yet)');
    } else {
      for (const obj of objects) {
        lines.push(`  ${obj.pluralName} (${obj.name})`);
      }
    }
  }
}
