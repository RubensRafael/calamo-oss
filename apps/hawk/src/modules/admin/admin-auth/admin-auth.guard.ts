import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { appEnv } from 'src/config/env';
import { ReqWithAdminUser } from 'src/common/types/request';
import { PrismaService } from 'src/modules/shared/prisma.service';

type AdminJwtPayload = { id: string };

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ReqWithAdminUser>();
    const token = this.extractToken(request);
    if (!token) throw new UnauthorizedException();

    let payload: AdminJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AdminJwtPayload>(token, {
        secret: appEnv.ADMIN_JWT_SECRET,
      });
    } catch {
      throw new UnauthorizedException();
    }

    const admin = await this.prisma.adminUser.findUnique({
      where: { id: payload.id },
      select: { id: true },
    });
    if (!admin) throw new UnauthorizedException();

    request.adminUser = admin;
    return true;
  }

  private extractToken(request: ReqWithAdminUser): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
