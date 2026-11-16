/**
 * Standard training-program templates (read-only, shipped with the code).
 *
 * Structure follows the published progressions of the international federations:
 * World Taekwondo / Kukkiwon colour-belt poomsae order (Taegeuk 1–8) and kicking basics,
 * IWUF compulsory taolu fundamentals (jibengong: stances, kicks, jumps), and traditional
 * kung fu stance/form progressions. Each session block = warm-up → technique → form → conditioning → cool-down.
 * Content is a sensible coaching baseline; coaches customise after copying.
 */
export interface TemplateItem {
  week: number;
  title: string;
  detail?: string;
  durationMin?: number;
}
export interface ProgramTemplate {
  id: string;
  title: string;
  disciplineId: string;
  level: string;
  description: string;
  weeks: number;
  sessionsPerWeek: number;
  items: TemplateItem[];
}

type Phase = { from: number; to: number; items: Omit<TemplateItem, 'week'>[] };

/** Expands phases (week ranges sharing the same block) into per-week items. */
function expand(weeks: number, always: { head: Omit<TemplateItem, 'week'>[]; tail: Omit<TemplateItem, 'week'>[] }, phases: Phase[]) {
  const items: TemplateItem[] = [];
  for (let w = 1; w <= weeks; w++) {
    const phase = phases.filter((p) => w >= p.from && w <= p.to).flatMap((p) => p.items);
    for (const it of [...always.head, ...phase, ...always.tail]) items.push({ week: w, ...it });
  }
  return items;
}

const warmUp = { title: 'گرم‌کردن پویا', detail: 'دویدن سبک، چرخش مفاصل، کشش پویا', durationMin: 10 };
const coolDown = { title: 'کشش ایستا و سرد کردن', durationMin: 10 };

export const PROGRAM_TEMPLATES: ProgramTemplate[] = [
  {
    id: 'tkd-kids-basic',
    title: 'نونهالان · پایه',
    disciplineId: 'taekwondo',
    level: 'نونهالان',
    description: '۱۲ هفته · ۳ جلسه در هفته · کمربند سفید تا زرد',
    weeks: 12,
    sessionsPerWeek: 3,
    items: expand(12, { head: [warmUp], tail: [coolDown] }, [
      { from: 1, to: 4, items: [{ title: 'گارد و جابه‌جایی پایه', detail: '۴ ست × ۲ دقیقه' }, { title: 'آپ‌چاگی', detail: '۴ ست × ۱۰ تکرار' }, { title: 'پومسه ۱ (تگوک ایل‌جانگ)', detail: 'تمرین گروهی', durationMin: 15 }] },
      { from: 5, to: 8, items: [{ title: 'آپ‌چاگی و دولیو', detail: '۴ ست × ۱۲ تکرار' }, { title: 'پومسه ۲ (تگوک ای‌جانگ)', detail: 'تمرین گروهی', durationMin: 15 }] },
      { from: 9, to: 12, items: [{ title: 'ترکیب دولیو و پیچاگی', detail: '۴ ست × ۱۰ تکرار' }, { title: 'پومسه ۳ (تگوک سام‌جانگ)', detail: 'تمرین گروهی', durationMin: 15 }] },
      { from: 1, to: 12, items: [{ title: 'تعادل روی یک پا', detail: '۳ × ۳۰ ثانیه' }] },
    ]),
  },
  {
    id: 'tkd-belt-exam',
    title: 'آمادگی آزمون کمربند',
    disciplineId: 'taekwondo',
    level: 'رنگی',
    description: '۸ هفته · پومسه، تکنیک و آمادگی جسمانی',
    weeks: 8,
    sessionsPerWeek: 3,
    items: expand(8, { head: [warmUp], tail: [coolDown] }, [
      { from: 1, to: 8, items: [{ title: 'مرور پومسهٔ کمربند فعلی', durationMin: 15 }, { title: 'ضربات پایه روی میت', detail: '۵ ست × ۱۰ تکرار' }] },
      { from: 1, to: 4, items: [{ title: 'آمادگی جسمانی: طناب و اسکوات', detail: '۳ ست × ۱ دقیقه' }] },
      { from: 5, to: 8, items: [{ title: 'شکستن تخته (تمرین دقت)', detail: '۳ ست × ۵ تکرار' }, { title: 'آزمون آزمایشی', durationMin: 20 }] },
    ]),
  },
  {
    id: 'flex-split-180',
    title: 'انعطاف‌پذیری تا اسپلیت ۱۸۰',
    disciplineId: 'taekwondo',
    level: 'همه سطوح',
    description: '۱۲ هفته · کشش فعال و ایستا',
    weeks: 12,
    sessionsPerWeek: 3,
    items: expand(12, { head: [warmUp], tail: [] }, [
      { from: 1, to: 4, items: [{ title: 'کشش همسترینگ نشسته', detail: '۳ × ۴۵ ثانیه' }, { title: 'لانج عمیق', detail: '۳ × ۳۰ ثانیه هر پا' }] },
      { from: 5, to: 8, items: [{ title: 'کشش پروانه', detail: '۳ × ۶۰ ثانیه' }, { title: 'لانج عمیق', detail: '۳ × ۴۵ ثانیه هر پا' }] },
      { from: 9, to: 12, items: [{ title: 'اسپلیت با بالشتک', detail: '۳ × ۴۵ ثانیه' }, { title: 'کشش فعال پا (سوئینگ)', detail: '۳ ست × ۱۰ تکرار' }] },
    ]),
  },
  {
    id: 'wushu-taolu-basic',
    title: 'تالو پایه (جی‌بن‌گونگ)',
    disciplineId: 'wushu',
    level: 'مبتدی',
    description: '۱۰ هفته · ایستاها، ضربات پا و فرم پایه',
    weeks: 10,
    sessionsPerWeek: 3,
    items: expand(10, { head: [warmUp], tail: [coolDown] }, [
      { from: 1, to: 10, items: [{ title: 'ایستاهای پایه (ما‌بو، گونگ‌بو، پوبو)', detail: '۵ × ۳۰ ثانیه' }] },
      { from: 1, to: 5, items: [{ title: 'ضربات پای مستقیم و کناری', detail: '۴ ست × ۱۰ تکرار' }] },
      { from: 6, to: 10, items: [{ title: 'پرش‌ها و چرخش‌ها', detail: '۴ ست × ۶ تکرار' }, { title: 'تمرین فرم پایه', durationMin: 15 }] },
    ]),
  },
  {
    id: 'kungfu-foundation',
    title: 'کونگ‌فو · مبانی',
    disciplineId: 'kungfu',
    level: 'مبتدی',
    description: '۸ هفته · ایستای اسب، ضربات دست و فرم سنتی',
    weeks: 8,
    sessionsPerWeek: 2,
    items: expand(8, { head: [warmUp], tail: [coolDown] }, [
      { from: 1, to: 8, items: [{ title: 'ایستای اسب', detail: '۳ × ۶۰ ثانیه' }, { title: 'ضربات دست مستقیم', detail: '۴ ست × ۲۰ تکرار' }] },
      { from: 5, to: 8, items: [{ title: 'فرم سنتی (بخش اول)', durationMin: 15 }] },
    ]),
  },
];

export const findTemplate = (id: string) => PROGRAM_TEMPLATES.find((t) => t.id === id);
