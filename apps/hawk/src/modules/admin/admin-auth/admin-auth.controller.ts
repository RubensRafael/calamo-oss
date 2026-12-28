import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { AdminLoginResponseDto, AdminLoginSchema } from '@calamo/shared';
import type { AdminLoginDto } from '@calamo/shared';
import { Public } from 'src/app.decorators';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { AdminAuthService } from './admin-auth.service';

@Public()
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private adminAuthService: AdminAuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(AdminLoginSchema)) dto: AdminLoginDto,
  ): Promise<AdminLoginResponseDto> {
    const result = await this.adminAuthService.login(dto.email, dto.password);
    return new AdminLoginResponseDto(result.access_token);
  }
}
