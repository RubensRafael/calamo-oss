import { Module } from '@nestjs/common';
import { MetaActionsController } from './meta-actions.controller';
import { MetaActionsService } from './meta-actions.service';

@Module({
  controllers: [MetaActionsController],
  providers: [MetaActionsService],
})
export class MetaActionsModule {}
