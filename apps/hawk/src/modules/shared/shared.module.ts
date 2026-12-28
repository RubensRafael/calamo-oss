import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { KnexService } from './knex.service';
import { NeonService } from './neon.service';
import { TenantContextService } from './tenant-context.service';
import { ConfirmationTokenService } from './confirmation-token.service';

@Global()
@Module({
  providers: [
    PrismaService,
    KnexService,
    NeonService,
    TenantContextService,
    ConfirmationTokenService,
  ],
  exports: [
    PrismaService,
    KnexService,
    NeonService,
    TenantContextService,
    ConfirmationTokenService,
  ],
})
export class SharedModule {}
