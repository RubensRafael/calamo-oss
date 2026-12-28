import { Module } from '@nestjs/common';
import { ActionsModule } from 'src/modules/actions/actions.module';
import { EndUserTokensModule } from 'src/modules/end-user-tokens/end-user-tokens.module';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';

@Module({
  imports: [ActionsModule, EndUserTokensModule],
  controllers: [McpController],
  providers: [McpService],
})
export class McpModule {}
