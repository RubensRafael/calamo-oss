import type { ExecutionContext } from '@nestjs/common';
import { createParamDecorator } from '@nestjs/common';
import type { ReqWithAdminUser } from 'src/common/types/request';

export const CurrentAdminId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<ReqWithAdminUser>();
    return request.adminUser.id;
  },
);
