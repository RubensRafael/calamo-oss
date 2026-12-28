import type { Prisma } from '@calamo/db';
import type { CreateActionDto } from '@calamo/shared';

// The 5 default CRUD actions materialized for every ObjectDefinition. They
// live as regular actions — user can edit or delete freely. Schema-aware
// commands keep them stable across field add/remove without regeneration.
export function buildScaffoldActions(args: {
  singularName: string;
  pluralName: string;
}): CreateActionDto[] {
  const { singularName, pluralName } = args;
  const base = `/${pluralName}`;
  const byId = `${base}/:id`;

  return [
    {
      name: `list_${pluralName}`,
      type: 'route',
      method: 'GET',
      path: base,
      inputs: [],
      steps: [
        {
          kind: 'command',
          ref: 'DB_LIST',
          args: { object: pluralName },
          output: 'rows',
        },
      ],
    },
    {
      name: `get_${singularName}_by_id`,
      type: 'route',
      method: 'GET',
      path: byId,
      inputs: [
        {
          name: 'id',
          type: 'UUID',
          primitiveSourceConfig: { source: 'url', target: 'id' },
        },
      ],
      steps: [
        {
          kind: 'command',
          ref: 'DB_GET_ONE_BY_ID',
          args: { object: pluralName, id: 'ref.inputs.id' },
          output: 'row',
        },
      ],
    },
    {
      name: `create_${singularName}`,
      type: 'route',
      method: 'POST',
      path: base,
      inputs: [{ name: 'body', type: `object:${pluralName}` }],
      steps: [
        {
          kind: 'command',
          ref: 'DB_INSERT',
          args: { object: pluralName, data: 'ref.inputs.body' },
          output: 'created',
        },
      ],
    },
    {
      name: `update_${singularName}_by_id`,
      type: 'route',
      method: 'PATCH',
      path: byId,
      inputs: [
        {
          name: 'id',
          type: 'UUID',
          primitiveSourceConfig: { source: 'url', target: 'id' },
        },
        { name: 'body', type: `partial:${pluralName}` },
      ],
      steps: [
        {
          kind: 'command',
          ref: 'DB_UPDATE',
          args: {
            object: pluralName,
            id: 'ref.inputs.id',
            data: 'ref.inputs.body',
          },
          output: 'updated',
        },
      ],
    },
    {
      name: `delete_${singularName}_by_id`,
      type: 'route',
      method: 'DELETE',
      path: byId,
      inputs: [
        {
          name: 'id',
          type: 'UUID',
          primitiveSourceConfig: { source: 'url', target: 'id' },
        },
      ],
      steps: [
        {
          kind: 'command',
          ref: 'DB_DELETE',
          args: { object: pluralName, id: 'ref.inputs.id' },
          output: 'deleted',
        },
      ],
    },
  ];
}

// CreateActionDto → Prisma createMany input adapter.
export function toActionCreateManyInput(
  scaffold: CreateActionDto,
  projectId: string,
): Prisma.ActionDefinitionCreateManyInput {
  return {
    projectId,
    name: scaffold.name,
    type: scaffold.type ?? 'function',
    method: scaffold.method,
    path: scaffold.path,
    inputs: scaffold.inputs,
    steps: scaffold.steps as unknown as Prisma.InputJsonValue,
  };
}
