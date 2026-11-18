import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import PDFDocument from 'pdfkit';
import type { CellKind, Report, Section } from './report.js';
import { pdfNumber, pdfPercent, visualRuns } from './rtl.js';

const require = createRequire(import.meta.url);
const FONT_DIR = join(dirname(require.resolve('vazirmatn/package.json')), 'fonts', 'ttf');
const REGULAR = join(FONT_DIR, 'Vazirmatn-Regular.ttf');
const BOLD = join(FONT_DIR, 'Vazirmatn-Bold.ttf');

/** Rows printed per table; longer tables say so (the full data is in the Excel export). */
export const PDF_ROW_CAP = 60;

const PAGE = { w: 841.89, h: 595.28, margin: 36 };
const RIGHT = PAGE.w - PAGE.margin;
const WIDTH = PAGE.w - PAGE.margin * 2;
const INK = '#1F2340';
const MUTED = '#6B7090';
const PRIMARY = '#4F5BD5';

const cell = (v: string | number, kind: CellKind = 'text'): string => {
  if (typeof v === 'string') return v;
  if (kind === 'percent') return pdfPercent(v);
  return pdfNumber(v);
};

/** Draws one right-to-left line whose right edge is `right`; shortens it with an ellipsis if wider than `max`. */
function line(doc: PDFKit.PDFDocument, text: string, right: number, y: number, max = WIDTH) {
  let t = text;
  const width = (s: string) => visualRuns(s).reduce((w, r) => w + doc.widthOfString(r.text), 0);
  while (t.length > 1 && width(t) > max) t = `${t.slice(0, -2).trimEnd()}…`;
  const runs = visualRuns(t);
  let x = right - runs.reduce((w, r) => w + doc.widthOfString(r.text), 0);
  for (const r of runs) {
    const w = doc.widthOfString(r.text);
    doc.text(r.text, x, y, { lineBreak: false, width: w + 4 });
    x += w;
  }
}

function kpiBlock(doc: PDFKit.PDFDocument, s: Section, y: number): number {
  const per = 4;
  const gap = 10;
  const w = (WIDTH - gap * (per - 1)) / per;
  const items = s.kpis ?? [];
  items.forEach((k, i) => {
    const col = i % per;
    const row = Math.floor(i / per);
    const right = RIGHT - col * (w + gap);
    const top = y + row * 52;
    doc.roundedRect(right - w, top, w, 44, 6).fill('#F3F4FD');
    doc.fillColor(MUTED).font(REGULAR).fontSize(8.5);
    line(doc, k.label, right - 8, top + 7, w - 16);
    doc.fillColor(INK).font(BOLD).fontSize(12);
    line(doc, typeof k.value === 'number' ? cell(k.value, k.kind) : k.value, right - 8, top + 22, w - 16);
  });
  return y + Math.ceil(items.length / per) * 52;
}

function table(doc: PDFKit.PDFDocument, s: Section, startY: number): number {
  const cols = s.columns ?? [];
  const colW = WIDTH / Math.max(1, cols.length);
  const rows = (s.rows ?? []).slice(0, PDF_ROW_CAP);
  let y = startY;
  const head = () => {
    doc.rect(PAGE.margin, y, WIDTH, 20).fill('#E8EAFD');
    doc.fillColor(INK).font(BOLD).fontSize(9);
    cols.forEach((c, i) => line(doc, c.header, RIGHT - i * colW - 6, y + 5, colW - 10));
    y += 22;
  };
  head();
  rows.forEach((r, ri) => {
    if (y > PAGE.h - PAGE.margin - 24) {
      doc.addPage();
      y = PAGE.margin;
      head();
    }
    if (ri % 2) doc.rect(PAGE.margin, y - 2, WIDTH, 18).fill('#FAFAFE');
    doc.fillColor(INK).font(REGULAR).fontSize(9);
    cols.forEach((c, i) => line(doc, cell(r[i] ?? '', c.kind), RIGHT - i * colW - 6, y + 2, colW - 10));
    y += 18;
  });
  if ((s.rows?.length ?? 0) > PDF_ROW_CAP) {
    doc.fillColor(MUTED).font(REGULAR).fontSize(8.5);
    line(doc, `${pdfNumber(PDF_ROW_CAP)} ردیف اول از ${pdfNumber(s.rows!.length)} ردیف نمایش داده شد؛ فایل Excel کامل است.`, RIGHT, y + 2);
    y += 16;
  }
  return y + 14;
}

/** Landscape A4, Vazirmatn, right-to-left: title, filter lines, then each section (KPI cards or a table). */
export function renderPdf(report: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: PAGE.margin, info: { Title: 'SEKO analytics', Author: 'SEKO' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fillColor(PRIMARY).font(BOLD).fontSize(20);
    line(doc, report.title, RIGHT, PAGE.margin);
    doc.fillColor(MUTED).font(REGULAR).fontSize(9);
    let y = PAGE.margin + 32;
    for (const l of report.subtitle) {
      line(doc, l, RIGHT, y);
      y += 14;
    }
    y += 8;

    for (const s of report.sections.filter((x) => !x.xlsxOnly)) {
      if (y > PAGE.h - PAGE.margin - 90) {
        doc.addPage();
        y = PAGE.margin;
      }
      doc.fillColor(INK).font(BOLD).fontSize(13);
      line(doc, s.title, RIGHT, y);
      y += 24;
      if (s.kpis?.length) y = kpiBlock(doc, s, y) + 10;
      else if (s.columns?.length) y = table(doc, s, y);
    }
    doc.end();
  });
}
