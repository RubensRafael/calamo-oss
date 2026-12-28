import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ObjectsDdlService } from 'src/modules/objects/objects-ddl.service';
import { PlanMigrationProducerService } from './plan-migration-producer.service';
import { PlanMigrationService } from './plan-migration.service';
import { PlanMigrationToNeonWorkerService } from './plan-migration-to-neon-worker.service';
import { PlanMigrationToSharedWorkerService } from './plan-migration-to-shared-worker.service';
import { TO_NEON_QUEUE, TO_SHARED_QUEUE } from './plan-migration.types';

@Module({
  imports: [
    BullModule.registerQueue({ name: TO_NEON_QUEUE }),
    BullModule.registerQueue({ name: TO_SHARED_QUEUE }),
  ],
  providers: [
    ObjectsDdlService,
    PlanMigrationProducerService,
    PlanMigrationService,
    PlanMigrationToNeonWorkerService,
    PlanMigrationToSharedWorkerService,
  ],
  exports: [PlanMigrationProducerService],
})
export class PlanMigrationModule {}
