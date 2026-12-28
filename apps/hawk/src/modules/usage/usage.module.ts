import { Global, Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { EmailModule } from 'src/modules/email/email.module';
import { UsageController } from './usage.controller';
import { UsageService } from './usage.service';
import { StagingClearService } from './staging-clear.cron';

@Global()
@Module({
  imports: [ScheduleModule.forRoot(), EmailModule],
  controllers: [UsageController],
  providers: [UsageService, StagingClearService],
  exports: [UsageService],
})
export class UsageModule {}
