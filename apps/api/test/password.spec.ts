import { PasswordService } from '../src/auth/password.service';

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

  it('verifyAgainstDummy always returns false and does comparable work', async () => {
    expect(await svc.verifyAgainstDummy('Passw0rd-test')).toBe(false);
    expect(await svc.verifyAgainstDummy('')).toBe(false);
    const t0 = process.hrtime.bigint();
    await svc.verifyAgainstDummy('Passw0rd-test');
    const dummyMs = Number(process.hrtime.bigint() - t0) / 1e6;
    const h = await svc.hash('Passw0rd-test');
    const t1 = process.hrtime.bigint();
    await svc.verify(h, 'wrong-Passw0rd1');
    const realMs = Number(process.hrtime.bigint() - t1) / 1e6;
    expect(dummyMs).toBeGreaterThan(realMs * 0.3);
    expect(dummyMs).toBeLessThan(realMs * 3 + 50);
  });
});
