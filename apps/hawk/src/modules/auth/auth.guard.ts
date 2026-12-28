import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from 'src/app.decorators';
import { appEnv } from 'src/config/env';
import { JwtPayload } from 'src/common/types/jwt-payload';
import { ReqWithAuthUser } from 'src/common/types/request';
import { PrismaService } from 'src/modules/shared/prisma.service';
import {
  RESOURCE_AUTH_KEY,
  ResourceAuthConfig,
} from './resource-auth.decorator';
import { ROLE_PRIORITY, resolvers } from './resource-resolvers';
import { readSessionCookie } from './session-cookie';

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private jwtService: JwtService,
    private reflector: Reflector,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<ReqWithAuthUser>();
    await this.authenticateJwt(request);

    const resourceAuth = this.reflector.getAllAndOverride<ResourceAuthConfig>(
      RESOURCE_AUTH_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (resourceAuth) {
      await this.authorizeByResource(request, resourceAuth);
    }
    return true;
  }

  private async authenticateJwt(request: ReqWithAuthUser): Promise<void> {
    const token = readSessionCookie(request);
    if (!token) {
      throw new UnauthorizedException();
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: appEnv.JWT_SECRET,
      });
    } catch {
      throw new UnauthorizedException();
    }
    // Run tokens are only valid on the dynamic API, never on dashboard endpoints.
    if (payload.purpose !== undefined) {
      throw new UnauthorizedException();
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.id },
      select: { id: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    request.user = payload;
  }

  private async authorizeByResource(
    request: ReqWithAuthUser,
    config: ResourceAuthConfig,
  ): Promise<void> {
    const paramName = config.paramName ?? `${config.type}Id`;
    const resourceId = request.params?.[paramName];
    if (typeof resourceId !== 'string' || resourceId.length === 0) {
      const msg = `@ResourceAuth('${config.type}') expects route param '${paramName}'`;
      this.logger.error(msg);
      if (appEnv.NODE_ENV === 'production') {
        throw new InternalServerErrorException();
      }
      throw new InternalServerErrorException(msg);
    }

    const ctx = await resolvers[config.type](this.prisma, resourceId);
    request.resourceContext = ctx;

    const membership = await this.prisma.teamMember.findFirst({
      where: { userId: request.user.id, teamId: ctx.teamId },
      select: { role: true },
    });
    if (!membership) {
      throw new ForbiddenException('Access denied: Not a member of this team');
    }
    if (ROLE_PRIORITY[membership.role] < ROLE_PRIORITY[config.minRole]) {
      throw new ForbiddenException('Access denied: Insufficient permissions');
    }
  }
}
