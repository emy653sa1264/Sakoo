import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AnalyticsQuery } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { parse } from '../common/zod.js';
import { AnalyticsService, type Ctx } from './analytics.service.js';
import type { Report } from './report.js';
import { renderXlsx } from './xlsx.js';
import { renderPdf } from './pdf.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Super-admin analytics: financial and marketing reports and their Excel / PDF exports. */
@Controller('admin/analytics')
@Roles('super_admin')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  private ctx(query: unknown) {
    return this.analytics.context(parse(AnalyticsQuery, query));
  }

  private async send(res: Response, kind: string, ext: 'xlsx' | 'pdf', c: Ctx, report: Report) {
    const body = ext === 'xlsx' ? await renderXlsx(report) : await renderPdf(report);
    res.set({
      'Content-Type': ext === 'xlsx' ? XLSX : 'application/pdf',
      'Content-Disposition': `attachment; filename="seko-${kind}-${c.range.from}_${c.range.to}.${ext}"`,
      'Content-Length': String(body.length),
      'Cache-Control': 'no-store',
      ...(ext === 'xlsx' && report.truncated ? { 'X-Export-Truncated': 'true' } : {}),
    });
    res.send(body);
  }

  @Get('financial')
  async financial(@Query() query: unknown) {
    return this.analytics.financial(await this.ctx(query));
  }

  @Get('marketing')
  async marketing(@Query() query: unknown) {
    return this.analytics.marketing(await this.ctx(query));
  }

  @Get('financial/export.xlsx')
  async financialXlsx(@Query() query: unknown, @Res() res: Response) {
    const c = await this.ctx(query);
    await this.send(res, 'financial', 'xlsx', c, await this.analytics.financialReport(c));
  }

  @Get('financial/export.pdf')
  async financialPdf(@Query() query: unknown, @Res() res: Response) {
    const c = await this.ctx(query);
    await this.send(res, 'financial', 'pdf', c, await this.analytics.financialReport(c));
  }

  @Get('marketing/export.xlsx')
  async marketingXlsx(@Query() query: unknown, @Res() res: Response) {
    const c = await this.ctx(query);
    await this.send(res, 'marketing', 'xlsx', c, await this.analytics.marketingReport(c));
  }

  @Get('marketing/export.pdf')
  async marketingPdf(@Query() query: unknown, @Res() res: Response) {
    const c = await this.ctx(query);
    await this.send(res, 'marketing', 'pdf', c, await this.analytics.marketingReport(c));
  }
}
