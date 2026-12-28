import { Module } from '@nestjs/common';
import { ActionsController } from './actions.controller';
import { ActionsService } from './actions.service';
import { RunLogModule } from 'src/modules/run-log/run-log.module';
import { BillingModule } from 'src/modules/billing/billing.module';

@Module({
  imports: [RunLogModule, BillingModule],
  controllers: [ActionsController],
  providers: [ActionsService],
  exports: [ActionsService],
})
export class ActionsModule {}
