import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/modules/shared/prisma.service';

@Injectable()
export class MembersService {
  constructor(private prisma: PrismaService) {}

  async leaveTeam(userId: string, teamId: string) {
    const result = await this.prisma.teamMember.deleteMany({
      where: { userId, teamId },
    });
    if (result.count === 0) {
      throw new NotFoundException('Membership not found');
    }
    return { success: true };
  }
}
