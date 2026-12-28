import type { ExecutionContext } from '@nestjs/common';
import {
  createParamDecorator,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { appEnv } from 'src/config/env';
import type { ReqWithAuthUser } from 'src/common/types/request';
import type { ResourceContext as ResourceContextType } from './resource-resolvers';

const logger = new Logger('ResourceContext');

export const ResourceContext = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): ResourceContextType => {
    const request = ctx.switchToHttp().getRequest<ReqWithAuthUser>();
    if (!request.resourceContext) {
      const msg =
        'ResourceContext is missing on request — did you forget @ResourceAuth?';
      logger.error(msg);
      if (appEnv.NODE_ENV === 'production') {
        throw new InternalServerErrorException();
      }
      throw new InternalServerErrorException(msg);
    }
    return request.resourceContext;
  },
);
