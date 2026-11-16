import type {
  AttendanceDto,
  BadgesDto,
  ChildDashboard,
  ChildSummary,
  CoachInfo,
  SkillProgressDto,
  StudentDashboard,
  StudentProgram,
} from './types';

/** Test data shaped like the API responses (board 05 personas). */

export const studentDashboard = (over: Partial<StudentDashboard> = {}): StudentDashboard => ({
  id: 's1',
  name: 'سارا محمدی',
  belt: 'آبی',
  coach: { id: 'c1', name: 'علی رضایی', coachCode: '4218' },
  coaches: [{ id: 'c1', name: 'علی رضایی', coachCode: '4218' }],
  nearestGoal: { skillKey: 'split_180', skillName: 'اسپلیت ۱۸۰ درجه', value: 96, remaining: 4 },
  nextSession: {
    classId: 'k1',
    classTitle: 'تکواندو نونهالان آ',
    location: 'سالن ۲',
    date: '2099-01-01',
    start: '16:00',
    end: '17:30',
    startsAt: '2099-01-01T12:30:00.000Z',
  },
  attendanceMonth: { present: 10, late: 1, absent: 1, rate: 92, total: 12 },
  todayTraining: {
    programId: 'p1',
    title: 'نونهالان · پایه',
    currentWeek: 5,
    weeks: 12,
    items: [
      { id: 'i1', week: 5, title: 'کشش پروانه', durationMin: 10 },
      { id: 'i2', week: 5, title: 'لانچ عمیق', detail: '۳ ست × ۱۲ تکرار' },
      { id: 'i3', week: 5, title: 'اسپلیت با بالشتک', detail: '۳ × ۴۵ ثانیه' },
    ],
  },
  badgeCount: 6,
  unreadNotifications: 0,
  ...over,
});

export const coachInfo: CoachInfo = { id: 'c1', name: 'علی رضایی', coachCode: '4218', disciplines: ['تکواندو'], city: 'شیراز' };

export const skills: SkillProgressDto[] = [
  {
    skillKey: 'split_180',
    skillName: 'اسپلیت ۱۸۰ درجه',
    value: 96,
    updatedAt: '2026-11-16T10:00:00.000Z',
    history: [
      { value: 96, delta: 5, note: 'فقط ۴٪ مانده!', at: '2026-11-16T10:00:00.000Z' },
      { value: 91, delta: 7, note: 'لگن صاف‌تر شد', at: '2026-11-11T10:00:00.000Z' },
      { value: 84, delta: 6, at: '2026-11-04T10:00:00.000Z' },
    ],
  },
  {
    skillKey: 'poomsae_4',
    skillName: 'پومسه ۴',
    value: 100,
    updatedAt: '2026-11-13T10:00:00.000Z',
    history: [{ value: 100, delta: 10, at: '2026-11-13T10:00:00.000Z' }],
  },
];

export const program: StudentProgram = {
  id: 'p1',
  title: 'نونهالان · پایه',
  disciplineId: 'taekwondo',
  level: 'مبتدی',
  weeks: 12,
  sessionsPerWeek: 3,
  currentWeek: 5,
  progressPercent: 42,
  endsOn: '2027-01-20',
  thisWeek: studentDashboard().todayTraining!.items,
};

export const attendance: AttendanceDto = {
  summary: { present: 11, late: 1, absent: 1, rate: 92.3 },
  recent: [
    { sessionId: 'x1', classId: 'k1', classTitle: 'تکواندو نونهالان آ', date: '2026-11-16', start: '16:00', status: 'present' },
    { sessionId: 'x2', classId: 'k1', classTitle: 'تکواندو نونهالان آ', date: '2026-11-11', start: '16:00', status: 'late' },
    { sessionId: 'x3', classId: 'k1', classTitle: 'تکواندو نونهالان آ', date: '2026-11-09', start: '16:00', status: 'absent' },
  ],
};

export const badges: BadgesDto = {
  earned: [
    { id: 'b1', key: 'skill:poomsae_4', kind: 'skill', title: 'پومسه ۴', awardedAt: '2026-11-13T10:00:00.000Z' },
    { id: 'b2', key: 'attendance:50', kind: 'attendance', title: '۵۰ جلسه حضور', awardedAt: '2026-11-01T10:00:00.000Z' },
  ],
  locked: [{ key: 'skill:split_180', title: 'اسپلیت ۱۸۰ درجه', value: 96 }],
  certificates: [],
};

export const children: ChildSummary[] = [
  { id: 's1', name: 'سارا محمدی', belt: 'آبی', coachId: 'c1', coachName: 'علی رضایی', coaches: [{ id: 'c1', name: 'علی رضایی' }] },
  { id: 's2', name: 'آرش محمدی', belt: 'زرد', coachId: 'c1', coachName: 'علی رضایی', coaches: [{ id: 'c1', name: 'علی رضایی' }] },
];

export const childDashboard = (id = 's1', over: Partial<ChildDashboard> = {}): ChildDashboard => {
  const c = children.find((x) => x.id === id) ?? children[0];
  return {
    child: { id: c.id, name: c.name, belt: c.belt },
    today: { classTitle: 'تکواندو نونهالان آ', start: '16:00', status: 'present', recordedAt: '2026-11-16T12:35:00.000Z' },
    week: { attended: 3, total: 3, progressDelta: 12, newBadges: 1 },
    coach: { id: 'c1', name: 'علی رضایی' },
    coaches: [{ id: 'c1', name: 'علی رضایی' }],
    nextSession: studentDashboard().nextSession,
    tuition: null,
    ...over,
  };
};
