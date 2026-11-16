import { faDate, faMillions, faMoney, faNum, faPercent, faRelative, faWeekdayDate, faFileSize, parseFaNumber } from './format';

describe('parseFaNumber', () => {
  it('reads Persian, Arabic-Indic and Latin digits', () => {
    expect(parseFaNumber('۴۵')).toBe(45);
    expect(parseFaNumber('٤٥')).toBe(45);
    expect(parseFaNumber('45')).toBe(45);
    expect(parseFaNumber(' ۱٬۲۵۰ ')).toBe(1250);
    expect(parseFaNumber('1,250')).toBe(1250);
    expect(parseFaNumber('۲٫۵')).toBe(2.5);
    expect(parseFaNumber('٢.٥')).toBe(2.5);
  });
  it('returns NaN for empty or non-numeric text', () => {
    expect(parseFaNumber('')).toBeNaN();
    expect(parseFaNumber('  ')).toBeNaN();
    expect(parseFaNumber('۱۲a')).toBeNaN();
    expect(parseFaNumber('-')).toBeNaN();
  });
});

describe('faNum', () => {
  it('converts latin digits in mixed strings', () => {
    expect(faNum('۲ از 3')).toBe('۲ از ۳');
  });
  it('uses persian decimal separator', () => {
    expect(faNum(48.6)).toBe('۴۸٫۶');
    expect(faNum('48.6')).toBe('۴۸٫۶');
  });
  it('uses a real minus sign for negatives', () => {
    expect(faNum(-5)).toBe('−۵');
  });
  it('converts arabic-indic digits too', () => {
    expect(faNum('٤٥')).toBe('۴۵');
  });
  it('leaves non-numeric dots alone', () => {
    expect(faNum('photo.jpg')).toBe('photo.jpg');
  });
});

describe('money', () => {
  it('faMoney groups with persian separator', () => {
    expect(faMoney(490000)).toBe('۴۹۰٬۰۰۰ تومان');
    expect(faMoney(48600000)).toBe('۴۸٬۶۰۰٬۰۰۰ تومان');
    expect(faMoney(0)).toBe('۰ تومان');
  });
  it('faMillions', () => {
    expect(faMillions(48600000)).toBe('۴۸٫۶ میلیون تومان');
    expect(faMillions(12000000)).toBe('۱۲ میلیون تومان');
  });
});

describe('dates', () => {
  it('faDate long is jalali', () => {
    expect(faDate('2026-11-16')).toBe('۲۵ آبان ۱۴۰۵');
  });
  it('faDate short', () => {
    expect(faDate('2026-11-16', 'short')).toBe('۱۴۰۵/۰۸/۲۵');
  });
  it('faWeekdayDate', () => {
    expect(faWeekdayDate('2026-11-16')).toBe('دوشنبه ۲۵ آبان ۱۴۰۵');
  });
  it('faRelative past and future', () => {
    const now = new Date('2026-11-16T12:00:00Z');
    expect(faRelative(new Date('2026-11-13T12:00:00Z'), now)).toBe('۳ روز پیش');
    expect(faRelative(new Date('2026-11-16T12:40:00Z'), now)).toBe('۴۰ دقیقهٔ دیگر');
    expect(faRelative(new Date('2026-11-16T10:00:00Z'), now)).toBe('۲ ساعت پیش');
    expect(faRelative(new Date('2026-11-16T11:59:50Z'), now)).toBe('همین حالا');
  });
});

describe('faPercent / faFileSize', () => {
  it('faPercent', () => {
    expect(faPercent(92)).toBe('۹۲٪');
    expect(faPercent(48.64)).toBe('۴۸٫۶٪');
  });
  it('faFileSize', () => {
    expect(faFileSize(1.2 * 1024 * 1024)).toBe('۱٫۲ مگابایت');
    expect(faFileSize(300 * 1024)).toBe('۳۰۰ کیلوبایت');
  });
});
