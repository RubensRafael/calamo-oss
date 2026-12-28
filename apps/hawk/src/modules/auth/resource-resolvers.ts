import { NotFoundException } from '@nestjs/common';
import type { Role } from '@calamo/db';
import type { PrismaService } from 'src/modules/shared/prisma.service';
import { isProjectMigrating } from 'src/modules/plan-migration/plan-migration.types';

export type ResourceType = 'team' | 'project' | 'object' | 'field' | 'action';

export interface TeamResourceContext {
  type: 'team';
  teamId: string;
}

export interface ProjectResourceContext {
  type: 'project';
  teamId: string;
  projectId: string;
  neonDatabaseUrl: string | null;
  teamNeonDatabaseUrl: string | null;
  migrating: boolean;
}

export interface ObjectResourceContext {
  type: 'object';
  teamId: string;
  projectId: string;
  neonDatabaseUrl: string | null;
  teamNeonDatabaseUrl: string | null;
  migrating: boolean;
  objectId: string;
  pluralName: string;
}

export interface FieldResourceContext {
  type: 'field';
  teamId: string;
  projectId: string;
  neonDatabaseUrl: string | null;
  teamNeonDatabaseUrl: string | null;
  migrating: boolean;
  objectId: string;
  fieldId: string;
  pluralName: string;
}

export interface ActionResourceContext {
  type: 'action';
  teamId: string;
  projectId: string;
  neonDatabaseUrl: string | null;
  teamNeonDatabaseUrl: string | null;
  migrating: boolean;
  actionId: string;
  actionName: string;
  env?: 'staging' | 'prod';
}

export type ResourceContext =
  | TeamResourceContext
  | ProjectResourceContext
  | ObjectResourceContext
  | FieldResourceContext
  | ActionResourceContext;

export type Resolver = (
  prisma: PrismaService,
  id: string,
) => Promise<ResourceContext>;

export const resolvers: Record<ResourceType, Resolver> = {
  team: async (prisma, id) => {
    const team = await prisma.team.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!team) {
      throw new NotFoundException('Team not found');
    }
    return { type: 'team', teamId: id };
  },
  project: async (prisma, id) => {
    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        teamId: true,
        neonDatabaseUrl: true,
        migrationStatus: true,
        team: { select: { neonDatabaseUrl: true } },
      },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return {
      type: 'project',
      teamId: project.teamId,
      projectId: id,
      neonDatabaseUrl: project.neonDatabaseUrl,
      teamNeonDatabaseUrl: project.team.neonDatabaseUrl,
      migrating: isProjectMigrating(project.migrationStatus),
    };
  },
  object: async (prisma, id) => {
    const object = await prisma.objectDefinition.findUnique({
      where: { id },
      select: {
        projectId: true,
        pluralName: true,
        project: {
          select: {
            teamId: true,
            neonDatabaseUrl: true,
            migrationStatus: true,
            team: { select: { neonDatabaseUrl: true } },
          },
        },
      },
    });
    if (!object) {
      throw new NotFoundException('Object not found');
    }
    return {
      type: 'object',
      teamId: object.project.teamId,
      projectId: object.projectId,
      neonDatabaseUrl: object.project.neonDatabaseUrl,
      teamNeonDatabaseUrl: object.project.team.neonDatabaseUrl,
      migrating: isProjectMigrating(object.project.migrationStatus),
      objectId: id,
      pluralName: object.pluralName,
    };
  },
  field: async (prisma, id) => {
    const field = await prisma.fieldDefinition.findUnique({
      where: { id },
      select: {
        objectId: true,
        object: {
          select: {
            projectId: true,
            pluralName: true,
            project: {
              select: {
                teamId: true,
                neonDatabaseUrl: true,
                migrationStatus: true,
                team: { select: { neonDatabaseUrl: true } },
              },
            },
          },
        },
      },
    });
    if (!field) {
      throw new NotFoundException('Field not found');
    }
    return {
      type: 'field',
      teamId: field.object.project.teamId,
      projectId: field.object.projectId,
      neonDatabaseUrl: field.object.project.neonDatabaseUrl,
      teamNeonDatabaseUrl: field.object.project.team.neonDatabaseUrl,
      migrating: isProjectMigrating(field.object.project.migrationStatus),
      objectId: field.objectId,
      fieldId: id,
      pluralName: field.object.pluralName,
    };
  },
  action: async (prisma, id) => {
    const action = await prisma.actionDefinition.findUnique({
      where: { id },
      select: {
        projectId: true,
        name: true,
        project: {
          select: {
            teamId: true,
            neonDatabaseUrl: true,
            migrationStatus: true,
            team: { select: { neonDatabaseUrl: true } },
          },
        },
      },
    });
    if (!action) {
      throw new NotFoundException('Action not found');
    }
    return {
      type: 'action',
      teamId: action.project.teamId,
      projectId: action.projectId,
      neonDatabaseUrl: action.project.neonDatabaseUrl,
      teamNeonDatabaseUrl: action.project.team.neonDatabaseUrl,
      migrating: isProjectMigrating(action.project.migrationStatus),
      actionId: id,
      actionName: action.name,
    };
  },
};

export const ROLE_PRIORITY: Record<Role, number> = {
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};
