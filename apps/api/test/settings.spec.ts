import { Logger } from '@nestjs/common';
import { OTP_LIMITS } from '../src/auth/otp.service';
import { AppError } from '../src/common/errors';
import { DEFAULTS, DEFAULT_SMS_TEMPLATES } from '../src/settings/defaults';
import {
  DOCUMENT_TYPES, MB, SETTING_KEYS, SETTING_SCHEMAS, SMS_CODES, SMS_PARAMS, templateProblem, type SmsCode,
} from '../src/settings/setting-schemas';
import { SETTINGS_CACHE_TTL_MS, SettingsService } from '../src/settings/settings.service';

const clone = <T>(v: T): T => structuredClone(v);
const actor = { id: 'admin1', role: 'super_admin' };

function fakes() {
  const store = new Map<string, { value: unknown }>();
  const reads: string[] = [];
  const writes: unknown[] = [];
  const model = {
    findOne: (q: { key: string }) => ({
      lean: () => ({ exec: async () => { reads.push(q.key); return store.get(q.key) ?? null; } }),
    }),
    updateOne: (q: { key: string }, u: { $set: { value: unknown } }) => ({
      exec: async () => { writes.push(u.$set.value); store.set(q.key, { value: u.$set.value }); return {}; },
    }),
  };
  const audits: Record<string, unknown>[] = [];
  const audit = { record: async (e: Record<string, unknown>) => { audits.push(e); } };
  const svc = new SettingsService(model as never, audit as never);
  let t = 1_000_000;
  svc.now = () => t;
  return { svc, store, reads, writes, audits, advance: (ms: number) => { t += ms; } };
}

async function fieldsOf(p: Promise<unknown>): Promise<string[]> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe('VALIDATION_FAILED');
    expect((e as AppError).status).toBe(400);
    return (e as AppError).details!.fields as string[];
  }
  throw new Error('expected rejection');
}

describe('settings defaults', () => {
  it('every default satisfies its own schema unchanged (so a fresh DB serves valid data)', () => {
    for (const k of SETTING_KEYS) expect(SETTING_SCHEMAS[k].parse(clone(DEFAULTS[k]))).toEqual(DEFAULTS[k]);
  });
  it('document limits follow v1.1: 2 MB images for photo/national card, 5 MB + PDF for the rest', () => {
    const d = DEFAULTS['documents.limits'];
    expect(Object.keys(d)).toEqual([...DOCUMENT_TYPES]);
    for (const t of ['profile_photo', 'national_card'] as const) expect(d[t]).toEqual({ maxBytes: 2 * MB, mime: ['image/jpeg', 'image/png'] });
    for (const t of DOCUMENT_TYPES.filter((x) => x !== 'profile_photo' && x !== 'national_card')) {
      expect(d[t]).toEqual({ maxBytes: 5 * MB, mime: ['image/jpeg', 'image/png', 'application/pdf'] });
    }
  });
  it('SMS defaults: send window 08-22, caps per doc, corrected SMS-01/02/07 texts', () => {
    const s = DEFAULTS['sms.limits'];
    expect(s.quietHours).toEqual({ start: '08:00', end: '22:00' });
    expect(SMS_CODES.map((c) => s.perTemplate[c].dailyCap)).toEqual([1, 5, 1, 1, 1, 10, 10, 5, 1, 1, 1, 3, 1, 1, 1]);
    expect(SMS_CODES.every((c) => s.perTemplate[c].enabled)).toBe(true);
    expect(DEFAULT_SMS_TEMPLATES['SMS-01']).toBe('ثبت‌نام شما در سکو انجام شد.');
    expect(DEFAULT_SMS_TEMPLATES['SMS-02']).toBe('کد ورود سکو: {code} — اعتبار ۲ دقیقه');
    expect(DEFAULT_SMS_TEMPLATES['SMS-07']).toBe('پرونده {id}: ۴۸ ساعت از مهلت باقی مانده است.');
  });
  it('contact info is all empty strings, version policy 0, otp limits come from the OtpService constants', () => {
    expect(Object.values(DEFAULTS['contact.info']).every((v) => v === '')).toBe(true);
    expect(Object.keys(DEFAULTS['contact.info'])).toHaveLength(12);
    expect(DEFAULTS['app.versionPolicy']).toEqual({ minSupportedBuild: 0 });
    expect(DEFAULTS['otp.limits']).toEqual(OTP_LIMITS);
  });
});

describe('documents.limits validation', () => {
  const doc = () => clone(DEFAULTS['documents.limits']);
  const bad = (mut: (d: Record<string, any>) => void) => {
    const d = doc() as Record<string, any>;
    mut(d);
    return fieldsOf(fakes().svc.set('documents.limits', d, actor));
  };
  it('accepts 0.1 MB and 50 MB, rejects 50.1 MB and below 0.1 MB', async () => {
    const f = fakes();
    const d = doc();
    d.other.maxBytes = 102_400;
    d.club_stamp.maxBytes = 52_428_800;
    await expect(f.svc.set('documents.limits', d, actor)).resolves.toBeDefined();
    expect(await bad((x) => { x.other.maxBytes = 52_428_801; })).toEqual(['value.other.maxBytes']);
    expect(await bad((x) => { x.other.maxBytes = 102_399; })).toEqual(['value.other.maxBytes']);
    expect(await bad((x) => { x.other.maxBytes = -1; })).toEqual(['value.other.maxBytes']);
    expect(await bad((x) => { x.other.maxBytes = 1_500_000.5; })).toEqual(['value.other.maxBytes']);
  });
  it('rejects unknown/duplicate/empty mime, missing or extra types, extra fields', async () => {
    expect((await bad((x) => { x.other.mime = ['image/gif']; }))[0]).toBe('value.other.mime.0');
    expect(await bad((x) => { x.other.mime = ['image/png', 'image/png']; })).toEqual(['value.other.mime']);
    expect(await bad((x) => { x.other.mime = []; })).toEqual(['value.other.mime']);
    expect(await bad((x) => { delete x.other; })).toEqual(['value.other']);
    expect(await bad((x) => { x.extra_type = x.other; })).toEqual(['value']);
    expect(await bad((x) => { x.other.foo = 1; })).toEqual(['value.other']);
  });
  it('normalises mime order', async () => {
    const d = doc();
    d.other.mime = ['application/pdf', 'image/png'];
    const out = await fakes().svc.set('documents.limits', d, actor);
    expect(out.other.mime).toEqual(['image/png', 'application/pdf']);
  });
});

describe('sms.limits validation', () => {
  const lim = () => clone(DEFAULTS['sms.limits']) as Record<string, any>;
  const run = (mut: (l: Record<string, any>) => void) => {
    const l = lim();
    mut(l);
    return fakes().svc.set('sms.limits', l, actor);
  };
  it('window ordering: 08:00-22:00 ok; 22:00-08:00 and equal rejected', async () => {
    await expect(run((l) => { l.quietHours = { start: '08:00', end: '22:00' }; })).resolves.toBeDefined();
    expect(await fieldsOf(run((l) => { l.quietHours = { start: '22:00', end: '08:00' }; }))).toEqual(['value.quietHours']);
    expect(await fieldsOf(run((l) => { l.quietHours = { start: '09:00', end: '09:00' }; }))).toEqual(['value.quietHours']);
  });
  it('HH:MM format', async () => {
    for (const v of ['8:00', '24:00', '12:60', '12:0', 'ab:cd', '08:00:00', '']) {
      expect(await fieldsOf(run((l) => { l.quietHours.start = v; }))).toEqual(['value.quietHours.start']);
    }
    await expect(run((l) => { l.quietHours = { start: '00:00', end: '23:59' }; })).resolves.toBeDefined();
  });
  it('dailyCap 1..50 integer', async () => {
    for (const v of [1, 50]) await expect(run((l) => { l.perTemplate['SMS-03'].dailyCap = v; })).resolves.toBeDefined();
    for (const v of [0, 51, -1, 2.5, '5']) {
      expect(await fieldsOf(run((l) => { l.perTemplate['SMS-03'].dailyCap = v; }))).toEqual(['value.perTemplate.SMS-03.dailyCap']);
    }
  });
  it('exactly SMS-01..SMS-15', async () => {
    expect(await fieldsOf(run((l) => { delete l.perTemplate['SMS-15']; }))).toEqual(['value.perTemplate.SMS-15']);
    expect(await fieldsOf(run((l) => { l.perTemplate['SMS-16'] = { enabled: true, dailyCap: 1 }; }))).toEqual(['value.perTemplate']);
    expect(await fieldsOf(run((l) => { l.perTemplate['SMS-01'].enabled = 'yes'; }))).toEqual(['value.perTemplate.SMS-01.enabled']);
  });
});

describe('sms.templates validation', () => {
  const tpl = () => clone(DEFAULT_SMS_TEMPLATES) as Record<string, string>;
  const run = (mut: (t: Record<string, string>) => void) => {
    const t = tpl();
    mut(t);
    return fakes().svc.set('sms.templates', t, actor);
  };
  const bad = (code: string, text: string) => fieldsOf(run((t) => { t[code] = text; }));
  it('accepts the defaults, and optional {code} in SMS-01', async () => {
    await expect(run(() => undefined)).resolves.toEqual(DEFAULT_SMS_TEMPLATES);
    await expect(run((t) => { t['SMS-01'] = 'ثبت‌نام انجام شد. کد: {code}'; })).resolves.toBeDefined();
  });
  it('rejects empty, blank, and over-300 chars; accepts exactly 300', async () => {
    expect(await bad('SMS-03', '')).toEqual(['value.SMS-03']);
    expect(await bad('SMS-03', '   ')).toEqual(['value.SMS-03']);
    expect(await bad('SMS-03', 'a'.repeat(301))).toEqual(['value.SMS-03']);
    await expect(run((t) => { t['SMS-03'] = 'a'.repeat(300); })).resolves.toBeDefined();
  });
  it('rejects emoji: plain, ZWJ sequence, flag, VS16, keycap', async () => {
    for (const e of ['😀', '👨‍👩‍👧', '🇮🇷', '❤️', '1️⃣', '‍', '★️']) {
      expect(await bad('SMS-03', `سلام ${e}`)).toEqual(['value.SMS-03']);
    }
    await expect(run((t) => { t['SMS-03'] = 'متن با نیم‌فاصله و — و ۱۲۳ و abc'; })).resolves.toBeDefined();
  });
  it('rejects emoji tag characters and skin-tone modifiers (escaped, not invisible literals)', async () => {
    for (const e of ['\u{E0067}', '\u{E007F}', '\u{1F3FB}', '\u{1F3FF}', '\u{1F44D}\u{1F3FD}', '‍', '️', '⃣']) {
      expect(await bad('SMS-03', `سلام ${e}`)).toEqual(['value.SMS-03']);
    }
  });
  it('rejects unknown params, wrong params for the code, malformed braces', async () => {
    for (const x of ['{foo}', '{id}', '{{code}}', '{ code }', '{}', '{code', 'code}', '{co{de}}', '{code}}']) {
      expect(await bad('SMS-12', `پیام ${x}`)).toEqual(['value.SMS-12']);
    }
    expect(await bad('SMS-03', 'سلام {code}')).toEqual(['value.SMS-03']);
  });
  it('SMS-02 must contain {code}', async () => {
    expect(await bad('SMS-02', 'کد ورود شما')).toEqual(['value.SMS-02']);
  });
  it('exactly the 15 codes', async () => {
    expect(await fieldsOf(run((t) => { delete t['SMS-09']; }))).toEqual(['value.SMS-09']);
    expect(await fieldsOf(run((t) => { t['SMS-16'] = 'x'; }))).toEqual(['value']);
  });
  it('trims', async () => {
    const out = await run((t) => { t['SMS-03'] = '  سلام  '; });
    expect(out['SMS-03']).toBe('سلام');
  });
  it('SMS_PARAMS matches the brief and every default uses only its allowed params', () => {
    expect(SMS_PARAMS['SMS-05']).toEqual(['type', 'code']);
    expect(SMS_PARAMS['SMS-13']).toEqual([]);
    for (const c of SMS_CODES) expect(templateProblem(c as SmsCode, DEFAULT_SMS_TEMPLATES[c])).toBeNull();
  });
});

describe('contact.info validation', () => {
  const run = (patch: Record<string, unknown>) => fakes().svc.set('contact.info', { ...clone(DEFAULTS['contact.info']), ...patch }, actor);
  it('accepts proper values and trims', async () => {
    const out = await run({ address: '  شیراز  ', phone: '071-3234 5678', mobile: '+98 (917) 123', email: 'a@b.ir', instagram: 'https://instagram.com/sakko', inamadUrl: 'http://x.ir/p?id=1' });
    expect(out.address).toBe('شیراز');
    expect(out.instagram).toBe('https://instagram.com/sakko');
  });
  it('normalises Persian digits in phone numbers', async () => {
    expect((await run({ phone: '۰۷۱-۳۲۳۴' })).phone).toBe('071-3234');
  });
  it('rejects bad urls (scheme, credentials, junk) naming only the field', async () => {
    for (const u of ['javascript:alert(1)', 'ftp://x.ir', 'https://u:p@x.ir', 'https://u@x.ir', 'not a url', '//x.ir', 'data:text/html,hi']) {
      expect(await fieldsOf(run({ telegram: u }))).toEqual(['value.telegram']);
    }
  });
  it('rejects bad email, bad phone chars, overlong strings, extra keys', async () => {
    for (const e of ['a', 'a@b', '@b.ir', 'a b@c.ir', `${'a'.repeat(250)}@b.ir`]) expect(await fieldsOf(run({ email: e }))).toEqual(['value.email']);
    expect(await fieldsOf(run({ phone: 'call me' }))).toEqual(['value.phone']);
    expect(await fieldsOf(run({ mobile: '0917;DROP' }))).toEqual(['value.mobile']);
    expect(await fieldsOf(run({ introText: 'x'.repeat(301) }))).toEqual(['value.introText']);
    expect(await fieldsOf(run({ fax: '1' }))).toEqual(['value']);
    await expect(run({ introText: 'x'.repeat(300) })).resolves.toBeDefined();
  });
  it('error details never echo the submitted value', async () => {
    const secret = 'https://user:topsecretpw@x.ir';
    const f = await fieldsOf(run({ youtube: secret }));
    expect(JSON.stringify(f)).not.toContain('topsecretpw');
  });
});

describe('app.versionPolicy validation', () => {
  it.each([0, 1, 2_000_000_000])('accepts %p', async (n) => {
    await expect(fakes().svc.set('app.versionPolicy', { minSupportedBuild: n }, actor)).resolves.toEqual({ minSupportedBuild: n });
  });
  it.each([-1, 2_000_000_001, 1.5, '3', null, NaN])('rejects %p', async (n) => {
    expect(await fieldsOf(fakes().svc.set('app.versionPolicy', { minSupportedBuild: n }, actor))).toEqual(['value.minSupportedBuild']);
  });
  it('rejects non-objects with the root path', async () => {
    expect(await fieldsOf(fakes().svc.set('app.versionPolicy', 5, actor))).toEqual(['value']);
  });
});

describe('SettingsService behaviour', () => {
  it('returns defaults for every key when the store is empty (otp from the constants)', async () => {
    const { svc } = fakes();
    expect(await svc.getAll()).toEqual(DEFAULTS);
  });
  it('callers cannot mutate the cached value', async () => {
    const { svc } = fakes();
    const a = await svc.get('contact.info');
    a.address = 'mutated';
    expect((await svc.get('contact.info')).address).toBe('');
  });
  it('set -> get round trip returns the normalised value; audit meta is exactly {key}', async () => {
    const { svc, audits } = fakes();
    const out = await svc.set('contact.info', { ...DEFAULTS['contact.info'], address: '  x  ', phone: '۰۷۱' }, actor);
    expect(out.address).toBe('x');
    expect(await svc.get('contact.info')).toEqual(out);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ action: 'settings.update', targetType: 'setting', targetId: 'contact.info', actorId: 'admin1', meta: { key: 'contact.info' } });
    expect(Object.keys(audits[0].meta as object)).toEqual(['key']);
  });
  it('a duplicate-key (E11000) race on the first upsert is retried exactly once and then succeeds', async () => {
    const { svc, audits } = fakes();
    let calls = 0;
    const model = {
      updateOne: () => ({
        exec: async () => {
          calls += 1;
          if (calls === 1) throw Object.assign(new Error('dup'), { code: 11000 });
          return {};
        },
      }),
    };
    const s = new SettingsService(model as never, { record: async (e: Record<string, unknown>) => { audits.push(e); } } as never);
    await expect(s.set('app.versionPolicy', { minSupportedBuild: 7 }, actor)).resolves.toEqual({ minSupportedBuild: 7 });
    expect(calls).toBe(2);
  });
  it('a second E11000, or any other write error, is not retried again and is surfaced', async () => {
    for (const code of [11000, 13]) {
      let calls = 0;
      const model = { updateOne: () => ({ exec: async () => { calls += 1; throw Object.assign(new Error('boom'), { code }); } }) };
      const s = new SettingsService(model as never, { record: async () => undefined } as never);
      await expect(s.set('app.versionPolicy', { minSupportedBuild: 7 }, actor)).rejects.toThrow('boom');
      expect(calls).toBe(code === 11000 ? 2 : 1);
    }
  });
  it('a failed validation writes and audits nothing', async () => {
    const { svc, writes, audits } = fakes();
    await fieldsOf(svc.set('app.versionPolicy', { minSupportedBuild: -5 }, actor));
    expect(writes).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });
  it('otp.limits is read-only; unknown key is not found', async () => {
    const { svc } = fakes();
    await expect(svc.set('otp.limits', OTP_LIMITS, actor)).rejects.toMatchObject({ code: 'SETTING_READ_ONLY' });
    await expect(svc.set('nope' as never, {}, actor)).rejects.toMatchObject({ code: 'SETTING_NOT_FOUND', status: 404 });
  });
  it('a corrupted stored value falls back to the default (and does not throw)', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { svc, store } = fakes();
    store.set('documents.limits', { value: { other: { maxBytes: -1, mime: ['x'] } } });
    store.set('sms.templates', { value: 'garbage' });
    expect(await svc.get('documents.limits')).toEqual(DEFAULTS['documents.limits']);
    expect(await svc.get('sms.templates')).toEqual(DEFAULT_SMS_TEMPLATES);
    expect(warn.mock.calls.flat().join(' ')).toContain('ZodError');
    expect(warn.mock.calls.flat().join(' ')).not.toContain('garbage');
    warn.mockRestore();
  });
  it('caches for 30 s, then re-reads; set invalidates immediately in this process', async () => {
    const { svc, reads, store, advance } = fakes();
    await svc.get('app.versionPolicy');
    await svc.get('app.versionPolicy');
    expect(reads).toHaveLength(1);
    store.set('app.versionPolicy', { value: { minSupportedBuild: 7 } }); // another process wrote it
    expect((await svc.get('app.versionPolicy')).minSupportedBuild).toBe(0); // stale within the TTL (documented)
    advance(SETTINGS_CACHE_TTL_MS + 1);
    expect((await svc.get('app.versionPolicy')).minSupportedBuild).toBe(7);
    await svc.set('app.versionPolicy', { minSupportedBuild: 9 }, actor);
    expect((await svc.get('app.versionPolicy')).minSupportedBuild).toBe(9);
  });
  it('a read in flight during a set cannot repopulate the cache with the stale value', async () => {
    const { svc, store } = fakes();
    store.set('app.versionPolicy', { value: { minSupportedBuild: 1 } });
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const model = (svc as unknown as { model: { findOne: (q: { key: string }) => unknown } }).model;
    const orig = model.findOne.bind(model);
    model.findOne = (q) => ({
      lean: () => ({ exec: async () => { const snap = store.get(q.key); await gate; return snap; } }),
    });
    const slow = svc.get('app.versionPolicy'); // snapshots 1, then waits
    await Promise.resolve();
    model.findOne = orig as never;
    await svc.set('app.versionPolicy', { minSupportedBuild: 2 }, actor);
    release();
    expect((await slow).minSupportedBuild).toBe(1);
    expect((await svc.get('app.versionPolicy')).minSupportedBuild).toBe(2);
  });
  it('a Mongo outage surfaces as 503', async () => {
    const { svc } = fakes();
    (svc as unknown as { model: unknown }).model = {
      findOne: () => ({ lean: () => ({ exec: async () => { throw Object.assign(new Error('x'), { name: 'MongoNetworkError' }); } }) }),
    };
    await expect(svc.get('contact.info')).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });
});
