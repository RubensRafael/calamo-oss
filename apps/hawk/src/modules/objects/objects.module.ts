import { Module } from '@nestjs/common';
import { ObjectsController } from './objects.controller';
import { ObjectsService } from './objects.service';
import { FieldsController } from './fields.controller';
import { FieldsService } from './fields.service';
import { ObjectsDdlService } from './objects-ddl.service';
import { DdlGuardService } from './objects-ddl-guard.service';
import { SchemaMigrationsService } from './schema-migrations.service';
import { SchemaMigrationsController } from './schema-migrations.controller';
import { BillingModule } from 'src/modules/billing/billing.module';

@Module({
  imports: [BillingModule],
  controllers: [
    ObjectsController,
    FieldsController,
    SchemaMigrationsController,
  ],
  providers: [
    ObjectsService,
    FieldsService,
    ObjectsDdlService,
    DdlGuardService,
    SchemaMigrationsService,
  ],
  exports: [ObjectsService, FieldsService],
})
export class ObjectsModule {}
