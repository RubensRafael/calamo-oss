import { Module } from '@nestjs/common';
import { ObjectsModule } from 'src/modules/objects/objects.module';
import { ActionsModule } from 'src/modules/actions/actions.module';
import { EmailModule } from 'src/modules/email/email.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { AiContextBuilder } from './ai-context.builder';

@Module({
  imports: [ObjectsModule, ActionsModule, EmailModule],
  controllers: [AiController],
  providers: [AiService, AiContextBuilder],
})
export class AiModule {}
