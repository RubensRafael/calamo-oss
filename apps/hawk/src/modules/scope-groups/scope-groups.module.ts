import { Module } from '@nestjs/common';
import { ScopeGroupsController } from './scope-groups.controller';
import { ScopeGroupsService } from './scope-groups.service';

@Module({
  controllers: [ScopeGroupsController],
  providers: [ScopeGroupsService],
  exports: [ScopeGroupsService],
})
export class ScopeGroupsModule {}
