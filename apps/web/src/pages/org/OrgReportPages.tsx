import type { OrgCoachRow, OrgProfileDto, OrgReportDto } from '@seko/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { Panel } from '@/features/coach/ui';
import { DataTable, MonthSelect, percentOrDash, Report } from '@/features/sport-clubs/Report';
import { faDate, faNum } from '@/lib/format';

/** `/org/profile` — what the approved application says; changes go through support. */
export function OrgProfilePage() {
  return (
    <Report<OrgProfileDto> title="پروفایل سازمان" subtitle="اطلاعات تأییدشده؛ برای اصلاح با پشتیبانی در ارتباط باشید." path="/org/profile">
      {(d) => (
        <Panel title={d.organizationName}>
          <dl className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ['نماینده', d.representative],
                ['سمت', d.position],
                ['استان و شهر', [d.provinceName, d.cityName].filter(Boolean).join('، ')],
                ['تاریخ تأیید', d.approvedAt ? faDate(d.approvedAt) : '—'],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-caption font-normal text-ink-2">{label}</dt>
                <dd className="mt-1 font-bold break-words text-ink">{value || '—'}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}
    </Report>
  );
}

/** `/org/coaches` */
export function OrgCoachesPage() {
  return (
    <Report<OrgCoachRow[]> title="مربیان" subtitle="مربیان باشگاه‌های استان" path="/org/coaches" isEmpty={(d) => !d.length} empty="هنوز مربی‌ای به باشگاه‌های استان نپیوسته است">
      {(rows) => (
        <DataTable
          label="مربیان"
          heads={['مربی', 'کد مربی', 'رشته', 'باشگاه', 'هنرجو']}
          rows={rows.map((c, i) => ({ key: `${i}:${c.name}`, cells: [c.name, c.coachCode ? faNum(c.coachCode) : '—', c.disciplines.join('، ') || '—', c.clubs.join('، '), faNum(c.students)] }))}
        />
      )}
    </Report>
  );
}

/** `/org/performance` — totals only; the attendance rate is of the chosen month. */
export function OrgPerformancePage() {
  const [back, setBack] = useState(0);
  return (
    <Report<OrgReportDto> title="گزارش عملکرد" subtitle="عملکرد باشگاه‌ها و رشته‌های استان؛ بدون اطلاعات شخصی هنرجویان" path="/org/report" query={{ back }} filter={<MonthSelect value={back} onChange={setBack} />} isEmpty={(d) => !d.clubs.length} empty="هنوز باشگاهی در استان ثبت نشده است">
      {(d) => (
        <>
          <h2 className="text-[17px] font-extrabold text-ink">باشگاه‌ها</h2>
          <DataTable
            label="عملکرد باشگاه‌ها"
            heads={['باشگاه', 'شهر', 'مربی', 'هنرجو', 'کلاس', 'برنامه', `حضور ${d.label}`, 'میانگین پیشرفت']}
            rows={d.clubs.map((c) => ({
              key: c.id,
              cells: [<Link key="l" to={`/org/clubs/${c.id}`} className="text-primary hover:underline">{c.name}</Link>, c.cityName, faNum(c.coaches), faNum(c.students), faNum(c.classes), faNum(c.programs), percentOrDash(c.attendanceRate), percentOrDash(c.averageProgress)],
            }))}
          />
          {d.disciplines.length > 0 && (
            <>
              <h2 className="text-[17px] font-extrabold text-ink">رشته‌ها</h2>
              <DataTable
                label="عملکرد رشته‌ها"
                heads={['رشته', 'کلاس', 'هنرجوی کلاس‌ها', 'ظرفیت', 'برنامهٔ در حال اجرا']}
                rows={d.disciplines.map((x) => ({ key: x.name, cells: [x.name, faNum(x.classes), faNum(x.students), faNum(x.capacity), faNum(x.programs)] }))}
              />
            </>
          )}
        </>
      )}
    </Report>
  );
}
