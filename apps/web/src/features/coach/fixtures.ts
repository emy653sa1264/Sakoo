/** Test fixtures shaped like the real API responses (board 04/05 data). */
import type { CoachDashboard, ClassDetail, ProgramDetail, SessionDetail, StudentDetail, StudentRow, TemplateSummary } from './api';

export const TODAY = '2026-11-16';

export const dashboardFixture = (over: Partial<CoachDashboard> = {}): CoachDashboard => ({
  firstName: 'علی',
  date: TODAY,
  todayClassCount: 3,
  nextSession: {
    classId: 'c1',
    classTitle: 'تکواندو نونهالان · گروه آ',
    location: 'سالن شمارهٔ ۲',
    date: TODAY,
    start: '16:00',
    end: '17:30',
    startsAt: `${TODAY}T12:30:00.000Z`,
    startsInMinutes: 40,
    studentCount: 20,
    programTitle: 'پومسه ۲ + کشش',
  },
  stats: {
    activeStudents: { value: 86, newThisMonth: 6 },
    attendanceRate: { value: 92, deltaVsLastMonth: 3 },
    revenue: { estimated: true, toman: 48_600_000, deltaPercent: 5.4 },
    overdueTuition: { estimated: true, students: 0, toman: 0 },
  },
  attendanceWeekly: [88, 90, 86, 85, 91, 87, 89, 92].map((rate, i) => ({ week: i + 1, weekStart: '2026-09-20', rate })),
  attendanceTarget: 85,
  revenueMonthly: [
    { year: 1405, month: 3, monthName: 'خرداد', toman: 38_000_000 },
    { year: 1405, month: 4, monthName: 'تیر', toman: 41_000_000 },
    { year: 1405, month: 5, monthName: 'مرداد', toman: 39_000_000 },
    { year: 1405, month: 6, monthName: 'شهریور', toman: 44_000_000 },
    { year: 1405, month: 7, monthName: 'مهر', toman: 46_100_000 },
    { year: 1405, month: 8, monthName: 'آبان', toman: 48_600_000 },
  ],
  today: [
    { classId: 'c0', classTitle: 'ووشو بزرگسالان', start: '10:00', end: '11:30', studentCount: 16, sessionId: 's0', recorded: true, counts: { present: 13, late: 1, absent: 2 }, state: 'recorded' },
    { classId: 'c1', classTitle: 'تکواندو نونهالان · گروه آ', level: 'سالن ۲', start: '16:00', end: '17:30', studentCount: 20, sessionId: null, recorded: false, counts: null, state: 'next' },
    { classId: 'c2', classTitle: 'کشش و انعطاف ویژه', start: '18:00', end: '19:00', studentCount: 9, sessionId: null, recorded: false, counts: null, state: 'upcoming' },
  ],
  nearBadge: [
    { studentId: 'st1', name: 'سارا محمدی', skillKey: 'split-180', skillName: 'اسپلیت ۱۸۰ درجه', value: 96 },
    { studentId: 'st2', name: 'امیرعلی کاظمی', skillKey: 'poomsae-4', skillName: 'پومسه ۴', value: 91 },
  ],
  attention: {
    absentStreaks: [{ studentId: 'st3', name: 'محمد صادقی', count: 3, classTitle: 'نونهالان آ' }],
    pendingRequests: 3,
    programsToUpdate: [{ programId: 'p1', title: 'برنامهٔ هفتگی ووشو', updatedAt: '2026-11-01T10:00:00.000Z' }],
  },
  badges: { studentRequests: 3, unreadNotifications: 2 },
  ...over,
});

export const classFixture = (over: Partial<ClassDetail> = {}): ClassDetail => ({
  id: 'c1',
  title: 'تکواندو نونهالان · گروه آ',
  disciplineId: 'taekwondo',
  disciplineName: 'تکواندو',
  level: 'نونهالان',
  location: 'سالن شمارهٔ ۲',
  schedule: [
    { weekday: 0, start: '16:00', end: '17:30' },
    { weekday: 2, start: '16:00', end: '17:30' },
  ],
  capacity: 24,
  feeToman: 1_800_000,
  studentCount: 2,
  active: true,
  createdAt: '2026-09-01T00:00:00.000Z',
  students: [
    { id: 'st1', name: 'سارا محمدی' },
    { id: 'st2', name: 'امیرعلی کاظمی' },
  ],
  ...over,
});

export const sessionFixture = (over: Partial<SessionDetail> = {}): SessionDetail => ({
  id: 's1',
  classId: 'c1',
  classTitle: 'تکواندو نونهالان آ',
  date: TODAY,
  start: '16:00',
  end: '17:30',
  startsAt: `${TODAY}T12:30:00.000Z`,
  recorded: false,
  counts: { present: 0, late: 0, absent: 0 },
  students: [
    { id: 'st1', name: 'سارا محمدی', status: null, attendanceRate: 94, absentStreak: 0 },
    { id: 'st2', name: 'امیرعلی کاظمی', status: null, attendanceRate: 91, absentStreak: 0 },
    { id: 'st3', name: 'محمد صادقی', status: null, attendanceRate: 60, absentStreak: 3 },
  ],
  ...over,
});

export const studentRows: StudentRow[] = [
  { id: 'st1', name: 'سارا محمدی', belt: 'آبی', level: 'نونهالان', classes: [{ id: 'c1', title: 'تکواندو نونهالان · گروه آ' }], attendanceRate: 94 },
  { id: 'st2', name: 'امیرعلی کاظمی', classes: [], attendanceRate: null },
];

export const studentFixture = (over: Partial<StudentDetail> = {}): StudentDetail => ({
  id: 'st1',
  name: 'سارا محمدی',
  belt: 'آبی',
  level: 'نونهالان',
  classes: [{ id: 'c1', title: 'تکواندو نونهالان · گروه آ' }],
  skills: [
    { skillKey: 'split-180', skillName: 'اسپلیت ۱۸۰ درجه', value: 96, lastDelta: 5, updatedAt: '2026-11-15T10:00:00.000Z' },
    { skillKey: 'poomsae-4', skillName: 'پومسه ۴', value: 70, lastDelta: 7, updatedAt: '2026-11-10T10:00:00.000Z' },
  ],
  badges: [{ id: 'b1', key: 'skill:poomsae-3', kind: 'skill', title: 'پومسه ۳', awardedAt: '2026-10-01T10:00:00.000Z' }],
  attendance: {
    present: 30,
    late: 2,
    absent: 2,
    rate: 94,
    recent: [{ sessionId: 's0', classId: 'c1', classTitle: 'تکواندو نونهالان · گروه آ', date: '2026-11-15', start: '16:00', status: 'present' }],
  },
  ...over,
});

export const templatesFixture: TemplateSummary[] = [
  { id: 'tkd-kids', title: 'نونهالان · پایه', disciplineId: 'taekwondo', disciplineName: 'تکواندو', level: 'سفید تا زرد', description: 'پایه', weeks: 12, sessionsPerWeek: 3, itemCount: 60 },
  { id: 'wushu-basic', title: 'ووشو پایه', disciplineId: 'wushu', disciplineName: 'ووشو', level: 'مبتدی', description: 'پایه', weeks: 8, sessionsPerWeek: 2, itemCount: 30 },
];

export const programFixture = (over: Partial<ProgramDetail> = {}): ProgramDetail => ({
  id: 'p1',
  templateId: 'tkd-kids',
  title: 'نونهالان · پایه',
  disciplineId: 'taekwondo',
  disciplineName: 'تکواندو',
  level: 'سفید تا زرد',
  description: 'تکنیک پا و تعادل',
  weeks: 12,
  sessionsPerWeek: 3,
  startsOn: '2026-10-20',
  currentWeek: 5,
  assignedStudentCount: 0,
  studentIds: [],
  classIds: [],
  items: [
    { id: 'i1', week: 5, title: 'گرم‌کردن پویا', durationMin: 10 },
    { id: 'i2', week: 5, title: 'آپ‌چاگی و دولیو', detail: '۴ ست × ۱۲ تکرار' },
    { id: 'i3', week: 6, title: 'پومسه ۲', durationMin: 15 },
  ],
  updatedAt: '2026-11-10T10:00:00.000Z',
  ...over,
});
