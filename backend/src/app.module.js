import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import configuration from './config/configuration';
import { validateEnv } from './config/env.validation';
import { PrismaModule } from './database/prisma.module';
import { TransactionalEmailModule } from './common/email/transactional-email.module';
import { StorageModule } from './common/storage/storage.module';
import { RateLimitModule } from './common/rate-limit/rate-limit.module';
import { RedisThrottlerStorage } from './common/rate-limit/redis-throttler.storage';
import { DistributedThrottlerGuard } from './common/rate-limit/distributed-throttler.guard';
import { QueueModule } from './queues/queue.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { EmailVerifierModule } from './modules/email-verifier/email-verifier.module';
import { ImportsModule } from './modules/imports/imports.module';
import { SegmentsModule } from './modules/segments/segments.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { AutomationsModule } from './modules/automations/automations.module';
import { FormsModule } from './modules/forms/forms.module';
import { LandingPagesModule } from './modules/landing-pages/landing-pages.module';
import { DeveloperModule } from './modules/developer/developer.module';
import { ReportsModule } from './modules/reports/reports.module';
import { BillingModule } from './modules/billing/billing.module';
import { AdminModule } from './modules/admin/admin.module';
import { SuperAdminModule } from './modules/super-admin/super-admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnv,
      envFilePath: ['.env'],
    }),
    RateLimitModule,
    ThrottlerModule.forRootAsync({
      imports: [RateLimitModule],
      inject: [RedisThrottlerStorage],
      useFactory: (storage) => ({
        throttlers: [
          {
            name: 'default',
            ttl: 60000,
            limit: 120,
          },
        ],
        storage,
      }),
    }),
    PrismaModule,
    TransactionalEmailModule,
    StorageModule,
    QueueModule,
    HealthModule,
    AuthModule,
    UsersModule,
    OrganizationsModule,
    ContactsModule,
    EmailVerifierModule,
    ImportsModule,
    SegmentsModule,
    CampaignsModule,
    TemplatesModule,
    AutomationsModule,
    FormsModule,
    LandingPagesModule,
    DeveloperModule,
    ReportsModule,
    BillingModule,
    AdminModule,
    SuperAdminModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: DistributedThrottlerGuard,
    },
  ],
})
export class AppModule {}
