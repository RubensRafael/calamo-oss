import { Module } from '@nestjs/common';
import { ActionsModule } from 'src/modules/actions/actions.module';
import { EndUserTokensModule } from 'src/modules/end-user-tokens/end-user-tokens.module';
import { RouterController } from './router.controller';
import { RouterService } from './router.service';
import { DynamicApiAuthGuard } from './dynamic-api-auth.guard';
import { RateLimitGuard } from './rate-limit.guard';
import { OpenApiService } from './openapi.service';

@Module({
  imports: [ActionsModule, EndUserTokensModule],
  controllers: [RouterController],
  providers: [
    RouterService,
    DynamicApiAuthGuard,
    RateLimitGuard,
    OpenApiService,
  ],
})
export class RouterModule {}
