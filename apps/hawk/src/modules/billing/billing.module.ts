import { Module } from '@nestjs/common';
import { PlanMigrationModule } from 'src/modules/plan-migration/plan-migration.module';
import { EmailModule } from 'src/modules/email/email.module';
import { StripeService } from './stripe.service';
import { BillingService } from './billing.service';
import { BillingController } from './billing.controller';
import { TeamAccessService } from './team-access.service';
import { SubscriptionGuard } from './subscription.guard';
import { UsageMeterService } from './usage-meter.service';
import { RowsMeterCron } from './rows-meter.cron';

@Module({
  imports: [PlanMigrationModule, EmailModule],
  controllers: [BillingController],
  providers: [
    StripeService,
    BillingService,
    TeamAccessService,
    SubscriptionGuard,
    UsageMeterService,
    RowsMeterCron,
  ],
  exports: [
    StripeService,
    BillingService,
    TeamAccessService,
    SubscriptionGuard,
    UsageMeterService,
  ],
})
export class BillingModule {}
