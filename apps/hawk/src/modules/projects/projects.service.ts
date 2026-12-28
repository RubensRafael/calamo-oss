import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { PlanTier, Project } from '@calamo/db';
import { isReservedSlug, planLimits } from '@calamo/shared';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { KnexService } from 'src/modules/shared/knex.service';
import { StripeService } from 'src/modules/billing/stripe.service';
import { STRIPE_PRICES_BY_CURRENCY } from 'src/constants/stripe';
import { currencyOfSubscription } from 'src/modules/billing/subscription-currency';
import { FieldsErr, SimpleErr } from 'src/errors/err';

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private knex: KnexService,
    private stripe: StripeService,
  ) {}

  async listByTeam(teamId: string): Promise<Project[]> {
    return this.prisma.project.findMany({
      where: { teamId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findById(projectId: string): Promise<Project> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    return project;
  }

  async create(teamId: string, slug: string): Promise<Project> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: {
        plan: true,
        neonDatabaseUrl: true,
        stripeSubscriptionId: true,
        slug: true,
      },
    });
    if (!team) {
      throw new NotFoundException('Team not found');
    }
    const { maxProjects } = planLimits(team.plan);
    const existingCount = await this.prisma.project.count({
      where: { teamId },
    });
    if (existingCount >= maxProjects && team.plan !== PlanTier.PRO) {
      throw SimpleErr(
        `Project limit reached for your plan (${existingCount}/${maxProjects}).`,
        HttpStatus.FORBIDDEN,
      );
    }

    const fullSlug = `${team.slug}-${slug}`;
    if (isReservedSlug(fullSlug)) {
      throw FieldsErr({ slug: 'This slug is reserved and cannot be used' });
    }

    const slugTaken = await this.prisma.project.findUnique({
      where: { slug: fullSlug },
    });
    if (slugTaken) {
      throw FieldsErr({ slug: 'Slug already in use' });
    }

    let stripeSubscriptionItemId: string | undefined;
    if (existingCount >= maxProjects && team.stripeSubscriptionId) {
      const subscription = await this.stripe.retrieveSubscription(
        team.stripeSubscriptionId,
      );
      stripeSubscriptionItemId = await this.stripe.createSubscriptionItem(
        team.stripeSubscriptionId,
        STRIPE_PRICES_BY_CURRENCY[currencyOfSubscription(subscription)]
          .EXTRA_PROJECT,
      );
    }

    let project: Project;
    try {
      project = await this.prisma.project.create({
        data: { teamId, slug: fullSlug, stripeSubscriptionItemId },
      });
    } catch (err) {
      if (stripeSubscriptionItemId) {
        await this.stripe
          .deleteSubscriptionItem(stripeSubscriptionItemId)
          .catch(() => undefined);
      }
      throw err;
    }

    await this.knex.bootstrapProjectSchemas({
      ...project,
      teamNeonDatabaseUrl: team.neonDatabaseUrl,
    });
    return project;
  }

  async delete(projectId: string): Promise<Project> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project) {
      throw new NotFoundException('Project not found');
    }
    const itemId = project.stripeSubscriptionItemId;
    if (itemId) {
      await this.stripe.deleteSubscriptionItem(itemId);
    }
    return this.prisma.project.delete({ where: { id: projectId } });
  }
}
