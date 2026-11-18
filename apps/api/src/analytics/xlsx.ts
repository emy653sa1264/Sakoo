import ExcelJS from 'exceljs';
import type { Report, Section } from './report.js';

const FORMAT = { money: '#,##0', int: '#,##0', percent: '0.0%' } as const;

/** Sheet names: <= 31 chars and none of : \ / ? * [ ] */
const sheetName = (s: string) => s.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);

function addSheet(wb: ExcelJS.Workbook, s: Section) {
  const ws = wb.addWorksheet(sheetName(s.title), { views: [{ rightToLeft: true }] });
  const bold = { bold: true } as const;
  if (s.kpis) {
    ws.columns = [{ header: 'شاخص', width: 34 }, { header: 'مقدار', width: 22 }];
    ws.getRow(1).font = bold;
    for (const k of s.kpis) {
      const row = ws.addRow([k.label, k.value]);
      if (typeof k.value === 'number' && k.kind && k.kind !== 'text') row.getCell(2).numFmt = FORMAT[k.kind];
    }
    return;
  }
  const cols = s.columns ?? [];
  ws.columns = cols.map((c) => ({ header: c.header, width: c.kind === 'text' || !c.kind ? 28 : 18 }));
  ws.getRow(1).font = bold;
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EAFD' } };
  ws.views = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }];
  for (const r of s.rows ?? []) {
    const row = ws.addRow(r);
    cols.forEach((c, i) => {
      if (c.kind && c.kind !== 'text' && typeof r[i] === 'number') row.getCell(i + 1).numFmt = FORMAT[c.kind];
    });
  }
}

/** One workbook: every section is a right-to-left sheet; numbers stay numeric cells. */
export async function renderXlsx(report: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SEKO';
  wb.created = new Date();
  for (const s of report.sections) addSheet(wb, s);
  const first = wb.worksheets[0];
  if (first) {
    first.addRow([]);
    for (const line of report.subtitle) first.addRow([line]);
    if (report.truncated) first.addRow(['فهرست رزروها به دلیل حجم بالا کوتاه شده است.']);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
