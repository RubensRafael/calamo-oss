import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Request,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthSessionResponseDto } from '@calamo/shared';
import { AuthService } from './auth.service';
import type { ReqWithAuthUser } from 'src/common/types/request';
import { Public } from 'src/app.decorators';
import {
  SESSION_COOKIE,
  clearSessionCookieOptions,
  sessionCookieOptions,
} from './session-cookie';
import { z } from 'zod';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { CreateUserDtoSchema } from 'src/modules/users/users.dto';
import type { CreateUserDto } from 'src/modules/users/users.dto';

const signInSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
});

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}
  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async signIn(
    @Body(new ZodValidationPipe(signInSchema))
    signInDto: {
      email: string;
      password: string;
    },
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.authService.signIn(signInDto);
    res.cookie(SESSION_COOKIE, session.accessToken, sessionCookieOptions());
    return new AuthSessionResponseDto(session.userId);
  }

  @Public()
  @HttpCode(HttpStatus.CREATED)
  @Post('signup')
  async signUp(
    @Body(new ZodValidationPipe(CreateUserDtoSchema))
    signUpDto: CreateUserDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.authService.signUp(signUpDto);
    res.cookie(SESSION_COOKIE, session.accessToken, sessionCookieOptions());
    return new AuthSessionResponseDto(session.userId);
  }

  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(SESSION_COOKIE, clearSessionCookieOptions());
  }

  @Get('me')
  getProfile(@Request() req: ReqWithAuthUser) {
    return this.authService.getMe(req.user.id);
  }
}
