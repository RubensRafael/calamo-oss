import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { SharedModule } from './modules/shared/shared.module';
import { TeamsModule } from './modules/teams/teams.module';
import { MembersModule } from './modules/members/members.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ObjectsModule } from './modules/objects/objects.module';
import { ActionsModule } from './modules/actions/actions.module';
import { EngineModule } from './modules/engine/engine.module';
import { ApiKeysModule } from './modules/api-keys/api-keys.module';
import { ScopeGroupsModule } from './modules/scope-groups/scope-groups.module';
import { RouterModule } from './modules/router/router.module';
import { AiModule } from './modules/ai/ai.module';
import { McpModule } from './modules/mcp/mcp.module';
import { ProjectAuthModule } from './modules/project-auth/project-auth.module';
import { UsageModule } from './modules/usage/usage.module';
import { RedisModule } from './modules/redis/redis.module';
import { RunLogModule } from './modules/run-log/run-log.module';
import { MongoModule } from './modules/mongo/mongo.module';
import { BillingModule } from './modules/billing/billing.module';
import { PlanMigrationModule } from './modules/plan-migration/plan-migration.module';
import { MetaActionsModule } from './modules/meta-actions/meta-actions.module';
import { EmailModule } from './modules/email/email.module';
import { AdminModule } from './modules/admin/admin.module';
import { TenantMiddleware } from './common/middleware/tenant.middleware';
import { appEnv } from './config/env';

@Module({
  imports: [
    BullModule.forRoot({ connection: { url: appEnv.REDIS_URL } }),
    SharedModule,
    EngineModule,
    AuthModule,
    UsersModule,
    TeamsModule,
    MembersModule,
    ProjectsModule,
    ObjectsModule,
    ActionsModule,
    ApiKeysModule,
    ScopeGroupsModule,
    RouterModule,
    AiModule,
    McpModule,
    ProjectAuthModule,
    UsageModule,
    RedisModule,
    MongoModule,
    RunLogModule,
    BillingModule,
    PlanMigrationModule,
    MetaActionsModule,
    EmailModule,
    AdminModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TenantMiddleware)
      .forRoutes('teams/:teamId/projects/:projectId');
  }
}
