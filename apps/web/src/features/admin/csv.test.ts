import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

const body = (csv: string) => csv.slice(1); // drop the BOM

describe('toCsv', () => {
  it('quotes commas, quotes and newlines (RFC 4180)', () => {
    expect(body(toCsv([['a,b', 'say "hi"', 'x\ny']]))).toBe('"a,b","say ""hi""","x\ny"');
  });

  it('neutralises spreadsheet formulas in user-supplied cells', () => {
    const out = body(toCsv([['=HYPERLINK("http://x")', '+1', '-2+3', '@SUM(A1)', '\tcmd', '\rcmd']]));
    expect(out.split(',')[0]).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(out).toContain("'+1");
    expect(out).toContain("'-2+3");
    expect(out).toContain("'@SUM(A1)");
    expect(out).toContain("'\tcmd");
    expect(out).toContain(`"'\rcmd"`);
  });

  it('leaves ordinary Persian text and plain numbers untouched', () => {
    expect(body(toCsv([['سارا محمدی', '12345', '۳ از ۴']]))).toBe('سارا محمدی,12345,۳ از ۴');
  });
});

describe('reportCsv', () => {
  it('writes one row per month and a totals row', async () => {
    const { reportCsv } = await import('./csv');
    const z = { count: 0, amount: 0 };
    const out = reportCsv({
      from: '2026-09-23',
      to: '2026-11-16',
      totals: {
        registrations: { total: 3, byRole: {}, byStatus: {}, byRoleStatus: {} },
        newUsers: 1,
        activeUsers: 1,
        tuition: { count: 1, amount: 300000 },
        shop: z,
        topups: z,
        withdrawalsRequested: z,
        withdrawalsPaid: z,
        memberships: 0,
        certificates: 0,
      },
      series: [{ key: '1405-08', year: 1405, month: 8, label: 'آبان ۱۴۰۵', registrations: 3, newUsers: 1, tuition: 300000, shop: 0, topups: 0, withdrawalsPaid: 0, memberships: 0, certificates: 0 }],
    });
    const lines = out.slice(1).split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('آبان 1405,3,1,300000,0,0,0,0,0');
    expect(lines[2]).toBe('جمع,3,1,300000,0,0,0,0,0');
  });
});
