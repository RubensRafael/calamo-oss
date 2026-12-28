import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import { CreateUserDto } from 'src/modules/users/users.dto';
import { RunTokenResponseDto, UserMeResponse } from '@calamo/shared';
import type {
  RunJwtPayload,
  SessionJwtPayload,
} from 'src/common/types/jwt-payload';
import { RUN_TOKEN_PURPOSE, RUN_TOKEN_TTL_SECONDS } from './run-token';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
  ) {}

  async signIn(args: {
    email: string;
    password: string;
  }): Promise<{ accessToken: string; userId: string }> {
    const user = await this.usersService.loginUser(args.email, args.password);

    const payload: SessionJwtPayload = {
      id: user.id,
      isSuperUser: user.isSuperUser,
    };
    return {
      accessToken: await this.jwtService.signAsync(payload),
      userId: user.id,
    };
  }

  async signUp(
    dto: CreateUserDto,
  ): Promise<{ accessToken: string; userId: string }> {
    const user = await this.usersService.createUser(dto);

    const payload: SessionJwtPayload = {
      id: user.id,
      isSuperUser: user.isSuperUser,
    };
    return {
      accessToken: await this.jwtService.signAsync(payload),
      userId: user.id,
    };
  }

  async signRunToken(
    userId: string,
    projectId: string,
  ): Promise<RunTokenResponseDto> {
    const payload: RunJwtPayload = {
      id: userId,
      purpose: RUN_TOKEN_PURPOSE,
      projectId,
    };
    const token = await this.jwtService.signAsync(payload, {
      expiresIn: RUN_TOKEN_TTL_SECONDS,
    });
    return new RunTokenResponseDto(
      token,
      new Date(Date.now() + RUN_TOKEN_TTL_SECONDS * 1000),
    );
  }

  async getMe(id: string): Promise<UserMeResponse> {
    const user = await this.usersService.findOne(id);

    const teams = await this.usersService.getUserTeams(id);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return { ...user, memberships: teams };
  }
}
