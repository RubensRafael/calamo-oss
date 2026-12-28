import { Module } from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { ProjectsController } from './projects.controller';
import { ProjectUserSetupService } from './project-user-setup.service';
import { ObjectsModule } from 'src/modules/objects/objects.module';
import { ActionsModule } from 'src/modules/actions/actions.module';
import { BillingModule } from 'src/modules/billing/billing.module';

@Module({
  imports: [ObjectsModule, ActionsModule, BillingModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectUserSetupService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
