import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';

/** Phase 6: read-only financial and marketing analytics over bookings, the earnings ledger, coupons and offers. */
@Module({ providers: [AnalyticsService], controllers: [AnalyticsController] })
export class AnalyticsModule {}
