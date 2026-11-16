import { describe, expect, it } from 'vitest';
import { currentHeadline, joinStepFor, membershipSteps } from './steps';
import { club, membership } from './fixtures';

const states = (s: ReturnType<typeof membershipSteps>) => s.map((x) => x.state);

describe('membershipSteps (board 07 «مسیر عضویت و گواهی»)', () => {
  it('has six steps, all upcoming before joining', () => {
    const s = membershipSteps(club(), undefined);
    expect(s.map((x) => x.title)).toEqual(['ثبت‌نام', 'پرداخت', 'ارسال ویدیو', 'داوری', 'نتیجه', 'صدور گواهی']);
    expect(states(s)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
    expect(s[1].sub).toBe('۴۹۰ هزار تومان');
    expect(s[3].sub).toBe('تا ۷ روز کاری');
  });

  it('marks review as current while under review, with dates', () => {
    const s = membershipSteps(club(), membership({ status: 'under_review' }));
    expect(states(s)).toEqual(['done', 'done', 'done', 'current', 'upcoming', 'upcoming']);
    expect(s[0].sub).toMatch(/آبان/);
    expect(s[2].sub).toMatch(/آبان/);
  });

  it('sends a correction back to the video step and flags the result', () => {
    const s = membershipSteps(club(), membership({ status: 'correction_required' }));
    expect(states(s)).toEqual(['done', 'done', 'current', 'done', 'failed', 'upcoming']);
    expect(s[4].sub).toBe('نیاز به اصلاح');
  });

  it('ends failed on rejection and all done once the certificate is issued', () => {
    expect(states(membershipSteps(club(), membership({ status: 'rejected' })))).toEqual(['done', 'done', 'done', 'done', 'failed', 'upcoming']);
    const issued = membershipSteps(club(), membership({ status: 'certificate_issued', certificateCode: 'SK-180-0427' }));
    expect(states(issued)).toEqual(['done', 'done', 'done', 'done', 'done', 'done']);
    expect(issued[5].sub).toBe('SK-180-0427');
  });

  it('waits for the certificate after approval', () => {
    expect(states(membershipSteps(club(), membership({ status: 'approved' })))).toEqual(['done', 'done', 'done', 'done', 'done', 'current']);
  });
});

describe('joinStepFor', () => {
  it('maps every status to the next action', () => {
    expect(joinStepFor(undefined)).toBe('info');
    expect(joinStepFor(membership({ status: 'rejected' }))).toBe('info');
    expect(joinStepFor(membership({ status: 'registered' }))).toBe('payment');
    expect(joinStepFor(membership({ status: 'payment_pending' }))).toBe('payment');
    expect(joinStepFor(membership({ status: 'video_pending' }))).toBe('video');
    expect(joinStepFor(membership({ status: 'correction_required' }))).toBe('video');
    expect(joinStepFor(membership({ status: 'under_review' }))).toBe('done');
    expect(joinStepFor(membership({ status: 'certificate_issued' }))).toBe('done');
  });
});

describe('currentHeadline', () => {
  it('describes the review state with submit and due dates', () => {
    const h = currentHeadline(membership({ status: 'under_review' }));
    expect(h.title).toBe('ویدیو در حال داوری');
    expect(h.lines.join(' ')).toMatch(/ارسال: .*آبان/);
    expect(h.lines.join(' ')).toMatch(/نتیجه تا: .*آبان/);
  });
});
