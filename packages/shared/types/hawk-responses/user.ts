import { Prisma, User } from "@calamo/db";

export type UserMeResponse = User & {
  memberships: Prisma.TeamMemberGetPayload<{
    include: {
      team: { select: { name: true; id: true; slug: true; createdAt: true } };
    };
  }>[];
};
