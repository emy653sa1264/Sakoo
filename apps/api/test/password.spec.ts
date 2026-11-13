import { DUMMY_HASH, PasswordService } from '../src/auth/password.service';

describe('PasswordService', () => {
  const svc = new PasswordService();

  it('hashes with argon2id, differs per call, and verifies', async () => {
    const a = await svc.hash('Passw0rd-test');
    const b = await svc.hash('Passw0rd-test');
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(a).not.toBe(b);
    expect(await svc.verify(a, 'Passw0rd-test')).toBe(true);
    expect(await svc.verify(b, 'Passw0rd-test')).toBe(true);
  });

  it('wrong password is false', async () => {
    const h = await svc.hash('Passw0rd-test');
    expect(await svc.verify(h, 'Passw0rd-other')).toBe(false);
  });

  it('rejects empty and over-128-char passwords on hash', async () => {
    await expect(svc.hash('')).rejects.toThrow();
    await expect(svc.hash('a'.repeat(129))).rejects.toThrow();
    await expect(svc.hash('a'.repeat(128))).resolves.toEqual(expect.any(String));
  });

  it('verify never throws on malformed hashes or over-long input', async () => {
    for (const bad of ['', 'garbage', '$argon2id$', '$argon2id$v=19$m=1,t=1,p=1$x$y', 'x'.repeat(5000)]) {
      await expect(svc.verify(bad, 'Passw0rd-test')).resolves.toBe(false);
    }
    const h = await svc.hash('Passw0rd-test');
    await expect(svc.verify(h, 'a'.repeat(129))).resolves.toBe(false);
    await expect(svc.verify(h, '')).resolves.toBe(false);
  });

  it('needsRehash is false for current params, true for weaker/other/malformed', async () => {
    const h = await svc.hash('Passw0rd-test');
    expect(svc.needsRehash(h)).toBe(false);
    expect(svc.needsRehash(h.replace('m=19456', 'm=4096'))).toBe(true);
    expect(svc.needsRehash(h.replace('t=2', 't=1'))).toBe(true);
    expect(svc.needsRehash(h.replace('$argon2id$', '$argon2i$'))).toBe(true);
    expect(svc.needsRehash('garbage')).toBe(true);
  });

  it('the dummy hash uses the current parameters, so dummy verifies cost the same as real ones', () => {
    expect(svc.needsRehash(DUMMY_HASH)).toBe(false);
    expect(DUMMY_HASH.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true);
  });

  it('verifyAgainstDummy always returns false and actually does hashing work (loose lower bound only)', async () => {
    expect(await svc.verifyAgainstDummy('Passw0rd-test')).toBe(false);
    expect(await svc.verifyAgainstDummy('')).toBe(false);
    const t0 = process.hrtime.bigint();
    await svc.verifyAgainstDummy('Passw0rd-test');
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    expect(ms).toBeGreaterThan(0.5); // 19 MiB argon2id is never sub-millisecond; no upper bound, so no flakiness
  });
});
