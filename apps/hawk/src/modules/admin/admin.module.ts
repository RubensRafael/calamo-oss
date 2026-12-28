import { Module } from '@nestjs/common';
import { SharedModule } from 'src/modules/shared/shared.module';
import { EmailModule } from 'src/modules/email/email.module';
import { AdminAuthController } from './admin-auth/admin-auth.controller';
import { AdminAuthService } from './admin-auth/admin-auth.service';
import { AdminAuthGuard } from './admin-auth/admin-auth.guard';
import { SupportEmailsController } from './support/support-emails.controller';
import { SupportEmailsService } from './support/support-emails.service';

@Module({
  imports: [SharedModule, EmailModule],
  controllers: [AdminAuthController, SupportEmailsController],
  providers: [AdminAuthService, AdminAuthGuard, SupportEmailsService],
  exports: [AdminAuthGuard],
})
export class AdminModule {}
