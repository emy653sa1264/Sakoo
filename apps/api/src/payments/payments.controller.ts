import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { toPersianDigits } from '@seko/shared';
import { PaymentsService } from './payments.service.js';
import { toPaymentDto } from './payment.schema.js';
import { MockZibalGateway, PAYMENT_GATEWAY, type PaymentGateway } from './gateway.js';
import { Public } from '../auth/public.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { env } from '../config/env.js';

const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const CallbackQuery = z.object({ trackId: z.string().min(1).max(64) });

@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Zibal redirects the browser here. Verifies server-side, then sends the user to the web result page. */
  @Public()
  @Get('zibal/callback')
  async callback(@Query() query: unknown, @Res() res: Response) {
    const { trackId } = parse(CallbackQuery, query);
    const p = await this.payments.handleCallback(trackId);
    const qs = new URLSearchParams({ paymentId: p.id, status: p.status, purpose: p.purpose });
    if (p.clubSlug) qs.set('club', p.clubSlug);
    res.redirect(302, `${env().WEB_ORIGIN}/payments/result?${qs}`);
  }

  @Get()
  async mine(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    const { page, limit } = parse(PageQuery, query);
    const r = await this.payments.listForUser(user._id, page, limit);
    return { ...r, items: r.items.map(toPaymentDto) };
  }

  @Get(':id')
  async get(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return toPaymentDto(await this.payments.findForUser(id, user));
  }
}

const notFound = () => new AppException('PAYMENT_NOT_FOUND', 'پرداخت یافت نشد.', 404);
const faGrouped = (n: number) => toPersianDigits(n.toLocaleString('en-US')).replace(/,/g, '٬');
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The mock gateway's hosted payment page (dev/test only; 404 in production or with a real gateway). */
@Public()
@Controller('payments/mock-gateway')
export class MockGatewayController {
  constructor(@Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway) {}

  private mock(): MockZibalGateway {
    if (env().NODE_ENV === 'production' || !(this.gateway instanceof MockZibalGateway)) throw notFound();
    return this.gateway;
  }

  @Get(':trackId')
  async page(@Param('trackId') trackId: string, @Res() res: Response) {
    const s = await this.mock().session(trackId);
    if (!s) throw notFound();
    const action = `/api/v1/payments/mock-gateway/${encodeURIComponent(trackId)}`;
    res.type('html').send(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>درگاه آزمایشی زیبال</title>
<style>body{font-family:Vazirmatn,Tahoma,sans-serif;background:#f5f6fb;color:#121a4a;display:grid;place-items:center;min-height:100vh;margin:0}
main{background:#fff;border-radius:16px;padding:32px;max-width:360px;width:calc(100% - 32px);box-shadow:0 8px 24px rgba(18,26,74,.08)}
button{width:100%;height:48px;border:0;border-radius:12px;font:inherit;font-weight:700;margin-top:12px;cursor:pointer}
.pay{background:#3a47e8;color:#fff}.cancel{background:#eef0fd;color:#121a4a}</style></head>
<body><main><h1>درگاه پرداخت آزمایشی</h1><p>${escapeHtml(s.description)}</p><p><strong>مبلغ: ${faGrouped(s.amountRial)} ریال</strong></p>
<form method="post" action="${action}"><input type="hidden" name="success" value="true"><button class="pay">پرداخت موفق</button></form>
<form method="post" action="${action}"><input type="hidden" name="success" value="false"><button class="cancel">انصراف از پرداخت</button></form>
</main></body></html>`);
  }

  @Post(':trackId')
  @HttpCode(303)
  async complete(@Param('trackId') trackId: string, @Body() body: unknown, @Res() res: Response) {
    const raw = (body as { success?: unknown } | undefined)?.success;
    const callback = await this.mock().complete(trackId, raw === true || raw === 'true');
    if (!callback) throw notFound();
    res.redirect(303, callback);
  }
}
