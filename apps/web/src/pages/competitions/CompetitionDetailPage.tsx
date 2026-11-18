import { GenderLabels, rankLabel, WeightModelLabels, type CompetitionDto } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Clock3, MapPin, Trophy, Users } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { StoredImage } from '@/features/commerce/ui';
import { compKeys, fetchCompetition, fetchCompetitionBrackets, fetchCompetitionStandings, faIsoDate } from '@/features/competitions/api';
import { fileIdOf } from '@/features/spaces/api';
import { faDate, faMoney, faNum, faTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BracketsView, CompetitionStatusPill, useSportName, WRAP } from './parts';

const BRACKET_STATUSES = ['brackets_generated', 'in_progress', 'finished'];

export function ageRange(g: { minAge: number; maxAge?: number }) {
  return g.maxAge === undefined ? `${faNum(g.minAge)}+ سال` : `${faNum(g.minAge)}–${faNum(g.maxAge)} سال`;
}
export function weightRange(w: { minWeight?: number; maxWeight?: number }) {
  if (w.minWeight === undefined && w.maxWeight === undefined) return 'بدون محدودیت';
  if (w.minWeight === undefined) return `تا ${faNum(w.maxWeight!)} کیلو`;
  if (w.maxWeight === undefined) return `از ${faNum(w.minWeight)} کیلو به بالا`;
  return `${faNum(w.minWeight)}–${faNum(w.maxWeight)} کیلو`;
}

export function CategoriesTable({ c }: { c: Pick<CompetitionDto, 'ageGroups' | 'weightClasses' | 'rules' | 'genders'> }) {
  return (
    <div className="space-y-4 text-sm">
      <p className="text-ink-2">مدل وزنی: {WeightModelLabels[c.rules.weightModel]} · {c.genders.map((g) => GenderLabels[g]).join('، ')}</p>
      <ul className="flex flex-wrap gap-2" aria-label="گروه‌های سنی">
        {c.ageGroups.map((g) => (
          <li key={g.key} className="rounded-pill bg-primary-50 px-3 py-1 text-[13px] font-bold text-primary">{g.name} · {ageRange(g)}</li>
        ))}
      </ul>
      {c.weightClasses.length > 0 && (
        <div className="overflow-x-auto rounded-control border border-line">
          <table className="w-full text-[13px]">
            <caption className="sr-only">دسته‌های وزنی</caption>
            <thead className="bg-surface text-ink-2">
              <tr>
                <th className="p-2 text-start">دسته</th>
                <th className="p-2 text-start">جنسیت</th>
                <th className="p-2 text-start">گروه سنی</th>
                <th className="p-2 text-start">وزن</th>
              </tr>
            </thead>
            <tbody>
              {c.weightClasses.map((w) => (
                <tr key={w.key} className="border-t border-line">
                  <td className="p-2 font-bold text-ink">{w.name}</td>
                  <td className="p-2">{w.gender === 'any' ? 'همه' : GenderLabels[w.gender]}</td>
                  <td className="p-2">{c.ageGroups.find((g) => g.key === w.ageGroup)?.name ?? 'همه'}</td>
                  <td className="p-2">{weightRange(w)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-6 rounded-card border border-line bg-white p-4" aria-label={title}>
    <h2 className="mb-3 text-[17px] font-extrabold text-ink">{title}</h2>
    {children}
  </section>
);

/** /competitions/:id — info, fee, deadline, categories, brackets (when generated) and final standings (when published). */
export default function CompetitionDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: compKeys.detail(id), queryFn: () => fetchCompetition(id) });
  const c = q.data;
  const showBrackets = !!c && BRACKET_STATUSES.includes(c.status);
  const brackets = useQuery({ queryKey: compKeys.brackets(id), queryFn: () => fetchCompetitionBrackets(id), enabled: showBrackets });
  const standings = useQuery({ queryKey: compKeys.standings(id), queryFn: () => fetchCompetitionStandings(id), enabled: !!c?.resultsPublished });
  const sportName = useSportName();

  if (q.isLoading) return <div className={cn(WRAP, 'py-8')}><Skeleton className="h-72 rounded-card" /></div>;
  if (q.isError || !c) {
    return (
      <div className={cn(WRAP, 'py-10')}>
        <EmptyState icon={Trophy} title="مسابقه پیدا نشد" description="این مسابقه منتشر نشده یا حذف شده است." action={<Button asChild variant="outline"><Link to="/competitions">بازگشت به مسابقات</Link></Button>} />
      </div>
    );
  }
  const deadline = new Date(c.registrationDeadline);
  return (
    <div className={cn(WRAP, 'py-6 sm:py-10')}>
      <Link to="/competitions" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ArrowRight className="size-4" aria-hidden="true" />
        همهٔ مسابقات
      </Link>
      <div className="mt-3 grid gap-5 lg:grid-cols-[1fr_340px]">
        <div>
          <StoredImage fileId={fileIdOf(c.posterUrl)} seed={c.sportId + c.id} alt={c.title} className="aspect-[2.4] rounded-card" />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <h1 className="text-[26px] leading-tight font-extrabold text-ink">{c.title}</h1>
            <CompetitionStatusPill status={c.status} />
          </div>
          <p className="mt-1 text-sm text-ink-2">{sportName(c.sportId)}{c.organizerName ? ` · برگزارکننده: ${c.organizerName}` : ''}</p>
          {c.description && <p className="mt-3 text-[15px] leading-7 whitespace-pre-line text-ink-2">{c.description}</p>}

          <Section title="دسته‌بندی‌ها">
            <CategoriesTable c={c} />
          </Section>

          {showBrackets && (
            <Section title="جدول مسابقات">
              {brackets.isLoading ? <Skeleton className="h-40" /> : <BracketsView brackets={brackets.data ?? []} />}
            </Section>
          )}

          {c.resultsPublished && (
            <Section title="نتایج و رتبه‌بندی">
              {standings.data && standings.data.length > 0 ? (
                <div className="space-y-4">
                  {standings.data.map((s) => (
                    <div key={s.categoryId}>
                      <h3 className="text-[14px] font-extrabold text-ink">{s.categoryLabel}</h3>
                      <ol className="mt-1 space-y-1 text-sm">
                        {s.places.map((p) => (
                          <li key={p.participant.registrationId} className="flex items-center justify-between rounded-control bg-surface px-3 py-1.5">
                            <span className="font-bold text-ink">{p.participant.athleteName}{p.participant.clubName ? <span className="font-normal text-ink-2"> · {p.participant.clubName}</span> : null}</span>
                            <span className="text-ink-2">{rankLabel(p.rank)}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-ink-2">نتایج هنوز اعلام نشده است.</p>
              )}
            </Section>
          )}
        </div>

        <aside className="h-fit rounded-card border border-line bg-white p-4 lg:sticky lg:top-4" aria-label="اطلاعات ثبت‌نام">
          <dl className="space-y-3 text-sm">
            <div className="flex items-start gap-2"><CalendarDays className="mt-0.5 size-4 text-ink-2" aria-hidden="true" /><div><dt className="text-ink-2">زمان برگزاری</dt><dd className="font-bold text-ink">{faIsoDate(c.eventDate)}{c.eventEndDate && c.eventEndDate !== c.eventDate ? ` تا ${faIsoDate(c.eventEndDate)}` : ''}</dd></div></div>
            <div className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 text-ink-2" aria-hidden="true" /><div><dt className="text-ink-2">مکان</dt><dd className="font-bold text-ink">{c.venue}{c.address ? `، ${c.address}` : ''}</dd></div></div>
            <div className="flex items-start gap-2"><Clock3 className="mt-0.5 size-4 text-ink-2" aria-hidden="true" /><div><dt className="text-ink-2">مهلت ثبت‌نام</dt><dd className="font-bold text-ink">{faDate(deadline)} · {faTime(deadline)}</dd></div></div>
            <div className="flex items-start gap-2"><Users className="mt-0.5 size-4 text-ink-2" aria-hidden="true" /><div><dt className="text-ink-2">ظرفیت</dt><dd className="font-bold text-ink">{faNum(c.registeredCount)} از {faNum(c.capacity)} نفر</dd></div></div>
          </dl>
          <p className="mt-4 flex items-baseline justify-between border-t border-dashed border-line pt-3">
            <span className="text-ink-2">هزینهٔ ثبت‌نام</span>
            <span className="text-[22px] font-extrabold text-primary">{c.fee === 0 ? 'رایگان' : faMoney(c.fee)}</span>
          </p>
          {c.registrationOpen ? (
            <Button asChild size="lg" className="mt-4 w-full"><Link to={`/competitions/${encodeURIComponent(c.id)}/register`}>ثبت‌نام در مسابقه</Link></Button>
          ) : (
            <p role="status" className="mt-4 rounded-control bg-surface p-3 text-center text-sm font-bold text-ink-2">
              {c.registeredCount >= c.capacity && c.status === 'registration_open' ? 'ظرفیت تکمیل شده است.' : 'ثبت‌نام بسته است.'}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
