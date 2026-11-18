import { pdfNumber, pdfPercent, visualRuns } from '../src/analytics/rtl.js';

describe('analytics pdf bidi runs', () => {
  it('orders runs visually for an RTL line and pre-reverses Persian-digit runs', () => {
    const runs = visualRuns('درآمد ۱٬۲۳۴ تومان');
    // logical: [درآمد ][۱٬۲۳۴][ تومان] -> visual left to right: تومان, number, درآمد
    expect(runs.map((r) => r.rtl)).toEqual([true, false, true]);
    expect(runs[0].text).toBe(' تومان');
    expect(runs[1].text).toBe('۴۳۲٬۱'); // the shaper reverses it back to ۱٬۲۳۴
    expect(runs[2].text).toBe('درآمد ');
  });
  it('keeps Latin tokens as they are and mirrors brackets in Persian runs', () => {
    expect(visualRuns('کد SEKO10').map((r) => r.text)).toEqual(['SEKO10', 'کد ']);
    expect(visualRuns('(الف)')[0].text).toBe(')الف(');
  });
  it('formats numbers with Persian digits and separators', () => {
    expect(pdfNumber(1590000)).toBe('۱٬۵۹۰٬۰۰۰');
    expect(pdfPercent(0.8333)).toBe('۸۳٫۳٪');
  });
});
