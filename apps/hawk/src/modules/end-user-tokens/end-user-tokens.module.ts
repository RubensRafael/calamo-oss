import { Module } from '@nestjs/common';
import { EndUserTokensService } from './end-user-tokens.service';
import { ScopeGroupsModule } from 'src/modules/scope-groups/scope-groups.module';

@Module({
  imports: [ScopeGroupsModule],
  providers: [EndUserTokensService],
  exports: [EndUserTokensService],
})
export class EndUserTokensModule {}
