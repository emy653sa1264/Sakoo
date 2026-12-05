import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fetchSettings, saveSettings } from '@/features/admin/platform-api';
import { parseFaNumber } from '@/lib/format';

type Rules = import('@seko/shared').RevenueSettings;

function Form({ rules }: { rules: Rules }) {
  const qc = useQueryClient();
  const [competition, setCompetition] = useState(rules.competitionCoachPercent === null ? '' : String(rules.competitionCoachPercent));
  const [challenge, setChallenge] = useState(String(rules.challengeCoachPercent));
  const [platformCourse, setPlatformCourse] = useState(String(rules.platformCourseCoachPercent));
  const [coachCourse, setCoachCourse] = useState(String(rules.coachCourseCoachPercent));
  const [tuition, setTuition] = useState(String(rules.tuitionCoachPercent));
  const [judges, setJudges] = useState(String(rules.clubJudgesPercent));
  const save = useMutation({
    mutationFn: () => saveSettings({ revenue: { competitionCoachPercent: competition.trim() ? parseFaNumber(competition) : null, challengeCoachPercent: parseFaNumber(challenge), platformCourseCoachPercent: parseFaNumber(platformCourse), coachCourseCoachPercent: parseFaNumber(coachCourse), tuitionCoachPercent: parseFaNumber(tuition), clubJudgesPercent: parseFaNumber(judges) } }),
    onSuccess: () => { toast.success('قوانین تقسیم درآمد ذخیره شد.'); return qc.invalidateQueries({ queryKey: ['revenue-rules'] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  return (
    <form onSubmit={submit} className="space-y-3 rounded-card bg-white p-5 shadow-card" aria-label="سهم مربی از مبلغ کل">
      <h2 className="text-[17px] font-extrabold text-ink">سهم مربی از مبلغ کل (٪)</h2>
      <label className="block text-sm font-bold text-ink">
        مسابقات (سهم برگزارکننده؛ خالی = کارمزد پیش‌فرض)
        <Input inputMode="numeric" value={competition} onChange={(e) => setCompetition(e.target.value)} />
      </label>
      <label className="block text-sm font-bold text-ink">
        چالش‌ها
        <Input inputMode="numeric" required value={challenge} onChange={(e) => setChallenge(e.target.value)} />
      </label>
      <label className="block text-sm font-bold text-ink">
        دوره‌های سکو (سهم مربی مدرس)
        <Input inputMode="numeric" required value={platformCourse} onChange={(e) => setPlatformCourse(e.target.value)} />
      </label>
      <label className="block text-sm font-bold text-ink">
        دوره‌های اختصاصی مربی
        <Input inputMode="numeric" required value={coachCourse} onChange={(e) => setCoachCourse(e.target.value)} />
      </label>
      <label className="block text-sm font-bold text-ink">
        شهریه (سهم مربی؛ ۱۰۰ یعنی بدون کسر)
        <Input inputMode="numeric" required value={tuition} onChange={(e) => setTuition(e.target.value)} />
      </label>
      <label className="block text-sm font-bold text-ink">
        داوران کلوب (از هر عضویت، بین سه داور؛ ۰ = مبلغ ثابت هر ارزیابی)
        <Input inputMode="numeric" required value={judges} onChange={(e) => setJudges(e.target.value)} />
      </label>
      <p className="text-[13px] text-ink-2">سهم مربی از عضویت کلوب در «تنظیمات» ← «سهم مربی از خرید» تعیین می‌شود.</p>
      <Button type="submit" disabled={save.isPending}>ذخیرهٔ سهم‌ها</Button>
    </form>
  );
}

export function RevenueRules() {
  const q = useQuery({ queryKey: ['revenue-rules'], queryFn: fetchSettings });
  const rules = q.data?.revenue;
  return rules ? <Form rules={rules} /> : null;
}
