import { Module } from '@nestjs/common';
import { EndUserTokensModule } from 'src/modules/end-user-tokens/end-user-tokens.module';
import { ProjectAuthController } from './project-auth.controller';
import { ProjectAuthService } from './project-auth.service';
import { ProjectAuthConfigController } from './project-auth-config.controller';
import { ProjectAuthConfigService } from './project-auth-config.service';

@Module({
  imports: [EndUserTokensModule],
  controllers: [ProjectAuthController, ProjectAuthConfigController],
  providers: [ProjectAuthService, ProjectAuthConfigService],
})
export class ProjectAuthModule {}
