import { GettingStarted } from '@/features/onboarding/GettingStarted';
import { MyConsentCard } from '@/features/consent/MyConsentCard';
import { GameCard } from '@/features/game/GameCard';
import { CoachAdsStrip } from '@/features/engagement/CoachAds';
import { CalendarClock, ClipboardList, Link2, TrendingUp } from 'lucide-react';
import { Link } from 'react-router';
import { SkillArc } from '@/components/brand/SkillArc';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { useStudentBadges, useStudentCoaches, useStudentDashboard, useStudentProgress } from '@/features/family/api';
import { BadgeGrid, CoachRow, coachSubtitle, Initials, meetingLabel, MoreLink, Panel, ProgramItems, QueryGate } from '@/features/family/ui';
import { faNum, faPercent } from '@/lib/format';

const jalaliMonth = () => new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', month: 'long' }).format(new Date());

/** /student — «خانهٔ هنرجو» (board 05): goal, next class, this month's attendance, this week's training. */
export default function StudentDashboardPage() {
  const q = useStudentDashboard();
  const progress = useStudentProgress();
  const badges = useStudentBadges();
  const coaches = useStudentCoaches();
  const d = q.data;

  return (
    <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
      {d && (
        <div className="space-y-4 lg:space-y-5">
          <header className="flex items-center gap-3">
            <Initials name={d.name} size={48} />
            <div className="min-w-0">
              <p className="text-caption font-normal text-ink-2">سلام</p>
              <h1 className="truncate text-[20px] leading-tight font-extrabold text-ink lg:text-h2">{d.name}</h1>
            </div>
            {d.belt && <span className="ms-auto rounded-full bg-primary-50 px-3 py-1 text-caption text-primary">کمربند {d.belt}</span>}
          </header>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <section aria-label="نزدیک‌ترین هدف" className="col-span-2 rounded-card bg-navy p-5 text-white lg:row-span-2">
              <p className="text-caption font-normal text-white/70">نزدیک‌ترین هدف</p>
              {d.nearestGoal ? (
                <>
                  <h2 className="mt-1 text-[20px] font-extrabold">{d.nearestGoal.skillName}</h2>
                  <div className="mt-4 flex flex-col items-center">
                    <SkillArc value={d.nearestGoal.value} size={220} tone="onDark" />
                    <p className="mt-2 text-sm text-white/80">فقط {faPercent(d.nearestGoal.remaining)} تا نشان طلایی!</p>
                  </div>
                </>
              ) : (
                <p className="mt-3 text-sm text-white/80">همهٔ مهارت‌های ثبت‌شده کامل شده‌اند. مربی هدف بعدی را ثبت می‌کند.</p>
              )}
            </section>

            <section aria-label="کلاس بعدی" className="rounded-card border border-line/70 bg-white p-4 lg:col-span-2">
              <p className="text-caption font-normal text-ink-2">کلاس بعدی</p>
              {d.nextSession ? (
                <>
                  <p className="mt-1 text-[18px] font-extrabold text-ink">{meetingLabel(d.nextSession)}</p>
                  <p className="truncate text-caption font-normal text-ink-2">
                    {[d.nextSession.classTitle, d.nextSession.location].filter(Boolean).join(' · ')}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm font-bold text-ink">کلاس پیش‌رو ندارید</p>
              )}
            </section>

            <section aria-label="حضور این ماه" className="rounded-card border border-line/70 bg-white p-4 lg:col-span-2">
              <p className="text-caption font-normal text-ink-2">حضور {jalaliMonth()}</p>
              <p className="mt-1 text-[18px] font-extrabold text-ink">{d.attendanceMonth.rate === null ? '—' : faPercent(d.attendanceMonth.rate)}</p>
              <p className="text-caption font-normal text-success">
                {faNum(d.attendanceMonth.present + d.attendanceMonth.late)} از {faNum(d.attendanceMonth.total)} جلسه
              </p>
            </section>
          </div>

          <MyConsentCard />
          <GettingStarted role="student" />
          <GameCard />
          <CoachAdsStrip />

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel
              title="تمرین این هفته"
              className="lg:col-span-2"
              subtitle={d.todayTraining ? `${d.todayTraining.title} · هفتهٔ ${faNum(d.todayTraining.currentWeek)} از ${faNum(d.todayTraining.weeks)}` : undefined}
              action={d.todayTraining && <MoreLink to="/student/training">برنامهٔ کامل</MoreLink>}
            >
              {d.todayTraining ? (
                <ProgramItems items={d.todayTraining.items} />
              ) : (
                <EmptyState icon={ClipboardList} title="هنوز برنامهٔ تمرینی برای شما ثبت نشده است." description="وقتی مربی برنامه را اختصاص دهد، تمرین‌های هر هفته اینجا می‌آید." />
              )}
            </Panel>

            <Panel title={d.coaches.length > 1 ? 'مربیان من' : 'مربی من'} action={<MoreLink to="/student/coaches">همهٔ مربیان</MoreLink>}>
              {d.coaches.length ? (
                <ul className="space-y-3">
                  {d.coaches.map((c) => {
                    const info = coaches.data?.find((x) => x.id === c.id);
                    return (
                      <li key={c.id}>
                        <CoachRow
                          name={c.name}
                          photoFileId={c.photoFileId ?? info?.photoFileId}
                          subtitle={coachSubtitle({ disciplines: info?.disciplines, coachCode: c.coachCode, city: info?.city })}
                        />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-ink-2">مربی شما هنوز مشخص نشده است.</p>
              )}
              <Button asChild variant="outline" className="mt-4 w-full">
                <Link to="/student/link-parent">
                  <Link2 aria-hidden="true" />
                  اتصال حساب والدین
                </Link>
              </Button>
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="مهارت‌های من" action={<MoreLink to="/student/progress">تاریخچه</MoreLink>}>
              {progress.data && progress.data.length > 0 ? (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                  {progress.data.slice(0, 4).map((s) => (
                    <li key={s.skillKey} className="flex justify-center">
                      <SkillArc value={s.value} size={120} label={s.skillName} className="text-center" />
                    </li>
                  ))}
                </ul>
              ) : progress.data ? (
                <EmptyState icon={TrendingUp} title="مربی هنوز مهارتی ثبت نکرده" description="بعد از اولین ارزیابی، کمان پیشرفت هر مهارت اینجا دیده می‌شود." />
              ) : null}
            </Panel>

            <Panel title="آخرین نشان‌ها" subtitle={`${faNum(d.badgeCount)} نشان`} action={<MoreLink to="/student/badges">همه</MoreLink>}>
              {badges.data && <BadgeGrid badges={badges.data} limit={3} compact />}
            </Panel>
          </div>

          <p className="text-center text-caption font-normal text-ink-2">
            <Link to="/student/attendance" className="inline-flex items-center gap-1 text-primary hover:underline">
              <CalendarClock className="size-4" aria-hidden="true" />
              تاریخچهٔ حضور و غیاب
            </Link>
          </p>
        </div>
      )}
    </QueryGate>
  );
}
