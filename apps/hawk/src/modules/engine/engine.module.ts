import { Global, Module, OnModuleInit } from '@nestjs/common';
import { KnexService } from 'src/modules/shared/knex.service';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { TenantContextService } from 'src/modules/shared/tenant-context.service';
import { EndUserTokensModule } from 'src/modules/end-user-tokens/end-user-tokens.module';
import { EndUserTokensService } from 'src/modules/end-user-tokens/end-user-tokens.service';
import { ActionRunner } from './action-runner.service';
import { CommandsController } from './commands.controller';
import { registerCoreCommands } from './commands';

@Global()
@Module({
  imports: [EndUserTokensModule],
  controllers: [CommandsController],
  providers: [ActionRunner],
  exports: [ActionRunner],
})
export class EngineModule implements OnModuleInit {
  constructor(
    private readonly knex: KnexService,
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly endUserTokens: EndUserTokensService,
  ) {}

  onModuleInit(): void {
    registerCoreCommands({
      knex: this.knex,
      prisma: this.prisma,
      tenantContext: this.tenantContext,
      endUserTokens: this.endUserTokens,
    });
  }
}
