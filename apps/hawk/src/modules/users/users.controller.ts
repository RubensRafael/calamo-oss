import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Patch,
  Request,
} from '@nestjs/common';
import { UsersService } from './users.service';
import type { ReqWithAuthUser } from 'src/common/types/request';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { UpdateUserDtoSchema } from './users.dto';
import type { UpdateUserDto } from './users.dto';

@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @HttpCode(HttpStatus.OK)
  @Patch('me')
  updateMe(
    @Body(new ZodValidationPipe(UpdateUserDtoSchema)) updateDto: UpdateUserDto,
    @Request() req: ReqWithAuthUser,
  ) {
    return this.usersService.updateMe(req.user.id, updateDto);
  }
}
