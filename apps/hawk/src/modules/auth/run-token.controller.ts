import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Request,
} from '@nestjs/common';
import { Role } from '@calamo/db';
import { RunTokenResponseDto } from '@calamo/shared';
import type { ReqWithAuthUser } from 'src/common/types/request';
import { AuthService } from './auth.service';
import { ResourceAuth } from './resource-auth.decorator';

@Controller('projects/:projectId/run-token')
export class RunTokenController {
  constructor(private authService: AuthService) {}

  /** Mints a short-lived token the dashboard uses to call this project's dynamic API from the browser. */
  @Post()
  @ResourceAuth('project', Role.MEMBER)
  @HttpCode(HttpStatus.OK)
  create(
    @Param('projectId') projectId: string,
    @Request() req: ReqWithAuthUser,
  ): Promise<RunTokenResponseDto> {
    return this.authService.signRunToken(req.user.id, projectId);
  }
}
