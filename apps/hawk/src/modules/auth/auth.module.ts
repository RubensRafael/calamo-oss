import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { UsersModule } from '../users/users.module';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { RunTokenController } from './run-token.controller';
import { appEnv } from 'src/config/env';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { SharedModule } from '../shared/shared.module';

@Module({
  imports: [
    UsersModule,
    SharedModule,
    JwtModule.register({
      global: true,
      secret: appEnv.JWT_SECRET,
      signOptions: {
        expiresIn: '7d',
      },
    }),
  ],
  providers: [
    AuthService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
  controllers: [AuthController, RunTokenController],
  exports: [AuthService],
})
export class AuthModule {}
