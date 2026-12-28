import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { RunLogProducerService } from './run-log-producer.service';
import { RunLogConsumerService } from './run-log-consumer.service';
import { RunLogService } from './run-log.service';
import { RunLogController } from './run-log.controller';
import { RUN_LOG_QUEUE } from './run-log.types';

@Module({
  imports: [BullModule.registerQueue({ name: RUN_LOG_QUEUE })],
  providers: [RunLogProducerService, RunLogConsumerService, RunLogService],
  controllers: [RunLogController],
  exports: [RunLogProducerService],
})
export class RunLogModule {}
