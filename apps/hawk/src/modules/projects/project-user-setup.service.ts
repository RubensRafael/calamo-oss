import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { ObjectsService } from 'src/modules/objects/objects.service';
import { FieldsService } from 'src/modules/objects/fields.service';
import { ActionsService } from 'src/modules/actions/actions.service';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';

@Injectable()
export class ProjectUserSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly objects: ObjectsService,
    private readonly fields: FieldsService,
    private readonly actions: ActionsService,
  ) {}

  async setup(ctx: ProjectResourceContext): Promise<{ objectId: string }> {
    const alreadySetUp =
      (await this.prisma.fieldDefinition.count({
        where: { type: 'PASSWORD', object: { projectId: ctx.projectId } },
      })) > 0;

    if (alreadySetUp) {
      const existing = await this.prisma.fieldDefinition.findFirst({
        where: { type: 'PASSWORD', object: { projectId: ctx.projectId } },
        select: { objectId: true },
      });
      return { objectId: existing!.objectId };
    }

    const project = await this.prisma.project.findUniqueOrThrow({
      where: { id: ctx.projectId },
      select: { slug: true, team: { select: { id: true } } },
    });

    const slug = project.slug.replace(/-/g, '_');
    const singularName = `${slug}_user`;
    const pluralName = `${slug}_users`;
    const singularLabel = `${project.slug} User`;
    const pluralLabel = `${project.slug} Users`;

    // Create the object (also creates standard scaffold actions).
    const obj = await this.objects.create(ctx, {
      name: singularName,
      pluralName,
      singularLabel,
      pluralLabel,
    });

    // Delete the auto-created create action — registration goes through `register`.
    await this.prisma.actionDefinition.deleteMany({
      where: { projectId: ctx.projectId, name: `create_${singularName}` },
    });

    const fieldCtx = {
      type: 'object' as const,
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      migrating: ctx.migrating,
      objectId: obj.id,
      pluralName,
    };

    // email — TEXT, unique, isRequired, used in token metadata.
    await this.fields.create(fieldCtx, {
      name: 'email',
      label: 'Email',
      type: 'TEXT',
      isRequired: true,
      isNullable: false,
      isUnique: true,
      isAuthTokenMetadata: true,
    });

    // password_hash — PASSWORD, isRequired, never returned in responses.
    await this.fields.create(fieldCtx, {
      name: 'password_hash',
      label: 'Password',
      type: 'PASSWORD',
      isRequired: true,
      isNullable: false,
    });

    const actionCtx = {
      type: 'project' as const,
      teamId: ctx.teamId,
      projectId: ctx.projectId,
      neonDatabaseUrl: ctx.neonDatabaseUrl,
      teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
      migrating: ctx.migrating,
    };

    // register — POST /{pluralName}/register
    const registerAction = await this.actions.create(actionCtx, {
      name: 'register',
      type: 'route',
      method: 'POST',
      path: `/${pluralName}/register`,
      inputs: [
        {
          name: 'email',
          type: 'TEXT',
          primitiveSourceConfig: { source: 'body', target: 'email' },
        },
        {
          name: 'password',
          type: 'TEXT',
          primitiveSourceConfig: { source: 'body', target: 'password' },
        },
      ],
      steps: [
        {
          kind: 'command',
          ref: 'DB_INSERT',
          args: {
            object: pluralName,
            data: {
              email: 'ref.inputs.email',
              password_hash: 'ref.inputs.password',
            },
          },
          output: 'user',
        },
        {
          kind: 'command',
          ref: 'ISSUE_TOKEN',
          args: { object: pluralName, id: 'ref.outputs.user.id' },
          output: 'token',
        },
      ],
    });

    // login — POST /{pluralName}/login
    const loginAction = await this.actions.create(actionCtx, {
      name: 'login',
      type: 'route',
      method: 'POST',
      path: `/${pluralName}/login`,
      inputs: [
        {
          name: 'email',
          type: 'TEXT',
          primitiveSourceConfig: { source: 'body', target: 'email' },
        },
        {
          name: 'password',
          type: 'TEXT',
          primitiveSourceConfig: { source: 'body', target: 'password' },
        },
      ],
      steps: [
        {
          kind: 'command',
          ref: 'DB_VERIFY_PASSWORD',
          args: {
            object: pluralName,
            where: { email: { eq: 'ref.inputs.email' } },
            field: 'password_hash',
            password: 'ref.inputs.password',
          },
          output: 'user',
        },
        {
          kind: 'command',
          ref: 'ISSUE_TOKEN',
          args: { object: pluralName, id: 'ref.outputs.user.id' },
          output: 'token',
        },
      ],
    });

    // Auto-publish register and login so they work in prod mode immediately.
    for (const action of [registerAction, loginAction]) {
      await this.actions.publish(
        {
          type: 'action',
          teamId: ctx.teamId,
          projectId: ctx.projectId,
          neonDatabaseUrl: ctx.neonDatabaseUrl,
          teamNeonDatabaseUrl: ctx.teamNeonDatabaseUrl,
          migrating: ctx.migrating,
          actionId: action.id,
          actionName: action.name,
        },
        'system',
      );
    }

    return { objectId: obj.id };
  }
}
