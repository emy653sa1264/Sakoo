import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { env } from './config/env.js';
import { RedisModule } from './common/redis.module.js';
import { HealthController } from './health/health.controller.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AdminPingController } from './admin/admin-ping.controller.js';
import { SmsModule } from './sms/sms.module.js';
import { ReferenceModule } from './reference/reference.controller.js';
import { FilesModule } from './files/files.controller.js';
import { RegistrationsModule } from './registrations/registrations.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { TrainingModule } from './training/training.module.js';
import { ProClubsModule } from './pro-clubs/pro-clubs.module.js';
import { SportClubsModule } from './sport-clubs/sport-clubs.module.js';
import { WalletModule } from './wallet/wallet.module.js';
import { ShopModule } from './shop/shop.module.js';
import { CoachShareModule } from './coach-share/coach-share.module.js';
import { BlogModule } from './blog/blog.module.js';
import { TuitionModule } from './tuition/tuition.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { AdminModule } from './admin/admin.module.js';
import { AuditModule } from './audit/audit.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SpacesModule } from './spaces/spaces.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { CouponsModule } from './coupons/coupons.module.js';
import { OffersModule } from './offers/offers.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { CompetitionsModule } from './competitions/competitions.module.js';

import { ConsentModule } from './consent/consent.module.js';
import { RevenueModule } from './revenue/revenue.module.js';
import { GameModule } from './game/game.module.js';
import { ChallengesModule } from './challenges/challenges.module.js';
import { LeaguesModule } from './leagues/leagues.module.js';
import { OnboardingModule } from './onboarding/onboarding.module.js';
import { CoursesModule } from './courses/courses.module.js';
import { CoachAnalyticsModule } from './coach-analytics/coach-analytics.module.js';
import { CoachAdsModule } from './coach-ads/coach-ads.module.js';

@Module({
  imports: [
    MongooseModule.forRootAsync({ useFactory: () => ({ uri: env().MONGO_URI }) }),
    EventEmitterModule.forRoot(),
    RedisModule,
    AuditModule,
    SettingsModule,
    RevenueModule,
    ConsentModule,
    SmsModule,
    ReferenceModule,
    FilesModule,
    RegistrationsModule,
    ProClubsModule,
    SportClubsModule,
    UsersModule,
    AuthModule,
    NotificationsModule,
    TrainingModule,
    WalletModule,
    ShopModule,
    CoachShareModule,
    BlogModule,
    TuitionModule,
    FinanceModule,
    MessagesModule,
    AdminModule,
    SpacesModule,
    BookingsModule,
    CouponsModule,
    OffersModule,
    AnalyticsModule,
    CompetitionsModule,
    ChallengesModule,
    LeaguesModule,
    GameModule,
    CoachAdsModule,
    CoursesModule,
    OnboardingModule,
    CoachAnalyticsModule,
  ],
  controllers: [HealthController, AdminPingController],
})
export class AppModule {}
