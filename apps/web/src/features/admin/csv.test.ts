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
