import { Controller, Param, Request, Post } from '@nestjs/common';
import { Role } from '@calamo/db';
import { MembersService } from './members.service';
import type { ReqWithAuthUser } from 'src/common/types/request';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';

@Controller('teams/:teamId/members')
export class MembersController {
  constructor(private membersService: MembersService) {}

  @Post('leave')
  @ResourceAuth('team', Role.MEMBER)
  leave(@Param('teamId') teamId: string, @Request() req: ReqWithAuthUser) {
    return this.membersService.leaveTeam(req.user.id, teamId);
  }
}
