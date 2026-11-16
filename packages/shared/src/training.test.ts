import { ClassInput, AttendanceInput, ProgressInput, ProgramInput, SKILLS, skillName, ClassPatch } from './index';

const validClass = {
  title: 'تکواندو نونهالان · گروه آ',
  disciplineId: 'taekwondo',
  location: 'سالن شمارهٔ ۲',
  schedule: [{ weekday: 1, start: '16:00', end: '17:30' }],
  capacity: 20,
  feeToman: 1_800_000,
};

describe('training schemas', () => {
  it('accepts a valid class and normalizes Persian digits in times', () => {
    const r = ClassInput.parse({ ...validClass, schedule: [{ weekday: 1, start: '۱۶:۰۰', end: '۱۷:۳۰' }] });
    expect(r.schedule[0]).toEqual({ weekday: 1, start: '16:00', end: '17:30' });
    expect(r.level).toBeUndefined();
  });
  it('rejects end before start, bad weekday, non-integer fee, empty schedule', () => {
    expect(ClassInput.safeParse({ ...validClass, schedule: [{ weekday: 1, start: '17:00', end: '16:00' }] }).success).toBe(false);
    expect(ClassInput.safeParse({ ...validClass, schedule: [{ weekday: 7, start: '16:00', end: '17:00' }] }).success).toBe(false);
    expect(ClassInput.safeParse({ ...validClass, feeToman: 10.5 }).success).toBe(false);
    expect(ClassInput.safeParse({ ...validClass, schedule: [] }).success).toBe(false);
    expect(ClassInput.safeParse({ ...validClass, capacity: 0 }).success).toBe(false);
  });
  it('class patch is partial but not empty', () => {
    expect(ClassPatch.safeParse({ capacity: 25 }).success).toBe(true);
    expect(ClassPatch.safeParse({}).success).toBe(false);
  });
  it('attendance records need a known status and unique students', () => {
    expect(AttendanceInput.safeParse({ records: [{ studentId: 'a', status: 'present' }] }).success).toBe(true);
    expect(AttendanceInput.safeParse({ records: [{ studentId: 'a', status: 'sick' }] }).success).toBe(false);
    expect(
      AttendanceInput.safeParse({ records: [{ studentId: 'a', status: 'present' }, { studentId: 'a', status: 'late' }] }).success,
    ).toBe(false);
  });
  it('progress value is an integer 0..100; custom skills need a name', () => {
    expect(ProgressInput.safeParse({ skillKey: 'split-180', value: 96 }).success).toBe(true);
    expect(ProgressInput.safeParse({ skillKey: 'split-180', value: 101 }).success).toBe(false);
    expect(ProgressInput.safeParse({ skillKey: 'split-180', value: -1 }).success).toBe(false);
    expect(ProgressInput.safeParse({ skillKey: 'custom-x', value: 5 }).success).toBe(false);
    expect(ProgressInput.safeParse({ skillKey: 'custom-x', skillName: 'بالانس', value: 5 }).success).toBe(true);
  });
  it('program needs items with week within weeks', () => {
    const ok = { title: 'نونهالان · پایه', disciplineId: 'taekwondo', weeks: 12, sessionsPerWeek: 3, items: [{ week: 1, title: 'گرم‌کردن پویا' }] };
    expect(ProgramInput.safeParse(ok).success).toBe(true);
    expect(ProgramInput.safeParse({ ...ok, items: [{ week: 13, title: 'x y' }] }).success).toBe(false);
  });
  it('skill catalog has Persian names', () => {
    expect(SKILLS.find((s) => s.key === 'split-180')?.name).toBe('اسپلیت ۱۸۰ درجه');
    expect(skillName('poomsae-4')).toBe('پومسه ۴');
    expect(skillName('nope')).toBeUndefined();
  });
});
