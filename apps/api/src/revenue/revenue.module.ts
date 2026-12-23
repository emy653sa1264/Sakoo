import { Controller, Get, Global, Injectable, Logger, Module, Query } from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type Model } from 'mongoose';
import { z } from 'zod';
import { splitRevenue, type RevenueReportDto, type RevenueReportRow, type RevenueService as Service, type RuledService } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { parse } from '../common/zod.js';
import { SettingsService } from '../settings/settings.module.js';
import { addDays, isValidDate, tehranInstant } from '../training/tehran.js';

/** One row per completed sale: who got what. Written once, never changed (rules apply to later sales only). */
@Schema({ collection: 'revenue_ledger', timestamps: { createdAt: true, updatedAt: false } })
export class RevenueRow {
  @Prop({ required: true, unique: true }) key: string;
  @Prop({ required: true, type: String }) service: Service;
  @Prop({ required: true }) refType: string;
  @Prop({ required: true }) refId: string;
  @Prop({ required: true }) gross: number;
  @Prop({ required: true }) coach: number;
  @Prop({ required: true }) judges: number;
  @Prop({ required: true }) others: number;
  @Prop({ required: true }) platform: number;
  createdAt: Date;
}
const RevenueRowSchema = SchemaFactory.createForClass(RevenueRow);
RevenueRowSchema.index({ refType: 1, refId: 1, createdAt: -1 });
RevenueRowSchema.index({ createdAt: -1 });

export interface Sale {
  service: Service;
  /** Same reference as the wallet entries of the sale. */
  ref: { type: string; id: string };
  /** Tells repeated sales of one reference apart; defaults to the reference id. */
  key?: string;
  gross: number;
  /** What was really credited; the platform keeps the rest. */
  coach?: number;
  judges?: number;
  others?: number;
}

/** The central revenue sharing engine: every module asks it for a split and reports the finished sale to it. */
@Injectable()
export class RevenueService {
  private readonly log = new Logger(RevenueService.name);

  constructor(
    @InjectModel(RevenueRow.name) private readonly rows: Model<RevenueRow>,
    private readonly settings: SettingsService,
  ) {}

  async split(service: RuledService, gross: number) {
    return splitRevenue(service, gross, await this.settings.get());
  }

  /** Idempotent. A failure is logged only: the money has already moved and must not be undone by a report row. */
  async record({ service, ref, key = ref.id, gross, coach = 0, judges = 0, others = 0 }: Sale): Promise<void> {
    if (gross <= 0) return;
    try {
      await this.rows.updateOne(
        { key: `${ref.type}:${key}` },
        { $setOnInsert: { service, refType: ref.type, refId: ref.id, gross, coach, judges, others, platform: gross - coach - judges - others } },
        { upsert: true },
      );
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) this.log.error(`revenue row ${service}:${key} failed: ${e}`);
    }
  }

  /** The latest recorded split of a purchase. */
  find(refType: string, refId: string) {
    return this.rows.findOne({ refType, refId }).sort({ createdAt: -1 }).lean();
  }

  async report(q: { from?: string; to?: string }): Promise<RevenueReportDto> {
    const at = { ...(q.from ? { $gte: tehranInstant(q.from, '00:00') } : {}), ...(q.to ? { $lt: tehranInstant(addDays(q.to, 1), '00:00') } : {}) };
    const sum = (f: string) => ({ $sum: `$${f}` });
    const rows = await this.rows.aggregate<RevenueReportRow>([
      { $match: Object.keys(at).length ? { createdAt: at } : {} },
      { $group: { _id: '$service', count: { $sum: 1 }, gross: sum('gross'), coach: sum('coach'), judges: sum('judges'), others: sum('others'), platform: sum('platform') } },
      { $project: { _id: 0, service: '$_id', count: 1, gross: 1, coach: 1, judges: 1, others: 1, platform: 1 } },
      { $sort: { gross: -1, service: 1 } },
    ]);
    const add = (k: keyof RevenueReportDto['total']) => rows.reduce((n, r) => n + r[k], 0);
    return { rows, total: { count: add('count'), gross: add('gross'), coach: add('coach'), judges: add('judges'), others: add('others'), platform: add('platform') } };
  }
}

const day = z.string().refine(isValidDate, 'تاریخ معتبر نیست.').optional();
const Range = z.object({ from: day, to: day });

@Controller('admin/revenue')
@Roles('super_admin')
export class AdminRevenueController {
  constructor(private readonly service: RevenueService) {}
  @Get('report') report(@Query() query: unknown) {
    return this.service.report(parse(Range, query));
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: RevenueRow.name, schema: RevenueRowSchema }])],
  providers: [RevenueService],
  controllers: [AdminRevenueController],
  exports: [RevenueService],
})
export class RevenueModule {}
