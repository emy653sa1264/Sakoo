import { GettingStarted } from '@/features/onboarding/GettingStarted';
import type { AttendanceStatus } from '@seko/shared';
import { CalendarCheck, CalendarClock, Check, ClipboardList, Clock, MessageSquare, TrendingUp, X } from 'lucide-react';
import { ParentApprovals } from '@/features/consent/ParentApprovals';
import { GameCard } from '@/features/game/GameCard';
import { PendingMissions } from '@/features/leagues/PendingMissions';
import { CoachAdsStrip } from '@/features/engagement/CoachAds';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useChildBadges, useChildDashboard, useChildProgram, useChildProgress } from '@/features/family/api';
import { ParentChildPage, withChild } from '@/features/family/children';
import { ProgramCard } from '@/features/family/ProgramCard';
import type { ChildDashboard, ChildSummary } from '@/features/family/types';
import { TuitionSummaryCard } from '@/features/tuition/TuitionSummaryCard';
import { BadgeGrid, CoachRow, meetingLabel, MoreLink, Panel, QueryGate } from '@/features/family/ui';
import { faNum, faPercent, faTime } from '@/lib/format';
import { cn } from '@/lib/utils';

const TODAY: Record<AttendanceStatus, { text: (n: string) => string; cls: string; icon: typeof Check }> = {
  present: { text: (n) => `${n} امروز سر کلاس حاضر بود`, cls: 'bg-success-50 border-success/20', icon: Check },
  late: { text: (n) => `${n} امروز با تأخیر به کلاس رسید`, cls: 'bg-warning-50 border-warning/20', icon: Clock },
  absent: { text: (n) => `${n} امروز در کلاس غایب بود`, cls: 'bg-danger-50 border-danger/20', icon: X },
};
const ICON_BG: Record<AttendanceStatus, string> = { present: 'bg-success', late: 'bg-warning', absent: 'bg-danger' };

function TodayCard({ d, first }: { d: ChildDashboard; first: string }) {
  if (!d.today)
    return (
      <section aria-label="امروز" className="flex items-center gap-3 rounded-card border border-line/70 bg-white p-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-control bg-primary-50 text-primary">
          <CalendarClock className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-ink">{first} امروز جلسه‌ای نداشت</p>
          {d.nextSession && (
            <p className="text-caption font-normal text-ink-2">
              کلاس بعدی: {meetingLabel(d.nextSession)} · {d.nextSession.classTitle}
            </p>
          )}
        </div>
      </section>
    );
  const t = TODAY[d.today.status];
  return (
    <section aria-label="امروز" className={cn('flex items-center gap-3 rounded-card border p-4', t.cls)}>
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-control text-white', ICON_BG[d.today.status])}>
        <t.icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-bold text-ink">{t.text(first)}</p>
        <p className="text-caption font-normal text-ink-2">
          {d.today.classTitle} · ثبت توسط مربی{d.today.recordedAt ? ` · ساعت ${faTime(d.today.recordedAt)}` : ''}
        </p>
      </div>
    </section>
  );
}

function ChildOverview({ child }: { child: ChildSummary }) {
  const q = useChildDashboard(child.id);
  const progress = useChildProgress(child.id);
  const badges = useChildBadges(child.id);
  const program = useChildProgram(child.id);
  const d = q.data;
  const first = child.name.split(' ')[0];

  return (
    <div className="space-y-4">
    <ParentApprovals hideEmpty />
    <GettingStarted role="parent" />
    <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
      {d && (
        <div className="space-y-4">
          <TodayCard d={d} first={first} />
          <PendingMissions as="parent" hideEmpty />
          <GameCard />
          <CoachAdsStrip />

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="این هفته در یک نگاه" className="lg:col-span-2">
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { v: `${faNum(d.week.attended)} از ${faNum(d.week.total)}`, l: 'جلسه' },
                  { v: `${faNum(`${d.week.progressDelta >= 0 ? '+' : '-'}${Math.abs(d.week.progressDelta)}`)}٪`, l: 'پیشرفت' },
                  { v: faNum(d.week.newBadges), l: 'نشان جدید' },
                ].map((t) => (
                  <div key={t.l} className="rounded-control bg-surface px-2 py-3 text-center">
                    <div className="text-[20px] font-black leading-tight text-ink">{t.v}</div>
                    <div className="text-caption font-normal text-ink-2">{t.l}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-caption font-normal text-ink-2">
                <span>{d.nextSession ? `کلاس بعدی: ${meetingLabel(d.nextSession)} · ${d.nextSession.classTitle}` : 'کلاس پیش‌رویی ثبت نشده است.'}</span>
                <Link to={withChild('/parent/attendance', child)} className="inline-flex items-center gap-1 text-primary hover:underline">
                  <CalendarCheck className="size-4" aria-hidden="true" />
                  حضور و غیاب
                </Link>
              </div>
            </Panel>

            <div className="space-y-4">
            <TuitionSummaryCard studentId={child.id} payTo={withChild('/parent/payments', child)} />
            <Panel title={d.coaches.length > 1 ? 'مربیان' : 'مربی'}>
              {d.coaches.length ? (
                <ul className="space-y-3">
                  {d.coaches.map((c) => (
                    <li key={c.id}>
                      <CoachRow
                        name={c.name}
                        photoFileId={c.photoFileId}
                        subtitle={`مربی ${first}`}
                        action={
                          <Button asChild variant="outline" size="sm">
                            <Link to={`/parent/messages?coach=${encodeURIComponent(c.id)}`} aria-label={`پیام به ${c.name}`}>
                              <MessageSquare aria-hidden="true" />
                              پیام
                            </Link>
                          </Button>
                        }
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-2">مربی هنوز مشخص نشده است.</p>
              )}
            </Panel>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="پیشرفت مهارت‌ها" action={<MoreLink to={withChild('/parent/progress', child)}>جزئیات</MoreLink>}>
              {progress.data?.length ? (
                <ul className="space-y-3">
                  {progress.data.slice(0, 4).map((s) => (
                    <li key={s.skillKey}>
                      <div className="mb-1 flex justify-between gap-3 text-sm">
                        <span className="truncate font-bold text-ink">{s.skillName}</span>
                        <span className="shrink-0 text-ink-2">{faPercent(s.value)}</span>
                      </div>
                      <Progress value={s.value} aria-label={s.skillName} indicatorClassName={s.value >= 100 ? 'bg-success' : undefined} />
                    </li>
                  ))}
                </ul>
              ) : progress.data ? (
                <EmptyState icon={TrendingUp} title="هنوز مهارتی ثبت نشده" />
              ) : null}
            </Panel>
            <Panel title="نشان‌ها">{badges.data && <BadgeGrid badges={badges.data} limit={6} compact />}</Panel>
          </div>

          {program.data?.length ? (
            program.data.map((p) => <ProgramCard key={p.id} program={p} />)
          ) : program.data || program.isError ? (
            <Panel title="برنامهٔ تمرینی">
              <EmptyState
                icon={ClipboardList}
                title={program.isError ? 'دریافت برنامه ممکن نشد' : 'برنامه‌ای ثبت نشده'}
                description={program.isError ? 'کمی بعد دوباره سر بزنید.' : `هنوز برنامهٔ تمرینی برای ${first} تعیین نشده است.`}
              />
            </Panel>
          ) : null}
        </div>
      )}
    </QueryGate>
    </div>
  );
}

/** /parent — «فرزندان من» (board 05 «پنل والدین»): simple sentences instead of tables. */
export default function ParentHomePage() {
  return <ParentChildPage title="فرزندان من">{(child) => <ChildOverview key={child.id} child={child} />}</ParentChildPage>;
}
