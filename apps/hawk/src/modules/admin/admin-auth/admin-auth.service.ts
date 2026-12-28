import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { appEnv } from 'src/config/env';
import { PrismaService } from 'src/modules/shared/prisma.service';

@Injectable()
export class AdminAuthService {
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService,
  ) {}

  async login(
    email: string,
    password: string,
  ): Promise<{ access_token: string }> {
    const admin = await this.prisma.adminUser.findUnique({ where: { email } });
    if (!admin) throw new UnauthorizedException('Invalid credentials');

    const valid = await bcrypt.compare(password, admin.password);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    const access_token = await this.jwtService.signAsync(
      { id: admin.id },
      { secret: appEnv.ADMIN_JWT_SECRET, expiresIn: '7d' },
    );
    return { access_token };
  }
}
