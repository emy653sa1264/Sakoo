import { describe, expect, it } from 'vitest';
import { cachePolicyFor } from './cache-rules';

const u = (p: string) => new URL(p, 'https://sakuu.ir');

describe('cachePolicyFor', () => {
  it.each([
    ['POST', '/api/auth/login', 'never'],
    ['GET', '/api/auth/login', 'never'],
    ['GET', '/api/auth/me', 'never'],
    ['GET', '/api/panel/student/home', 'never'],
    ['GET', '/api/documents', 'never'],
    ['GET', '/api/documents/abc/url', 'never'],
    ['GET', '/api/registration/draft', 'never'],
    ['GET', '/api/profile', 'never'],
    ['GET', '/api/admin/users', 'never'],
    ['GET', '/api/foo', 'never'],
    ['GET', '/api', 'never'],
    ['GET', '/api/', 'never'],
    ['GET', '/API/auth/me', 'never'],
    ['GET', '/api/geo/../auth/me', 'never'],
    ['GET', '/api/geo/%2e%2e/auth/me', 'never'],
    ['GET', '/api/geobad', 'never'],
    ['GET', '/api/sports/extra', 'never'],
    ['GET', '/api/settings', 'never'],
    ['GET', '/api/settings/public/x', 'never'],
    ['GET', '/api/app/version-policy', 'never'],
    ['POST', '/api/geo/provinces', 'never'],
    ['PUT', '/api/settings/public', 'never'],
    ['DELETE', '/api/sports', 'never'],
    ['HEAD', '/api/sports', 'never'],
    ['GET', '/api/geo/provinces', 'network-first'],
    ['GET', '/api/geo/provinces/5/cities', 'network-first'],
    ['GET', '/api/settings/public', 'network-first'],
    ['GET', '/api/sports', 'network-first'],
    ['GET', '/api/sports?active=1', 'network-first'],
    ['GET', '/assets/index-abc123.js', 'precache'],
    ['GET', '/icons/icon-192.png', 'precache'],
    ['GET', '/offline.html', 'precache'],
    ['GET', '/', 'precache'],
    ['GET', '/coaches', 'precache'],
    ['POST', '/assets/index.js', 'never'],
    // Signed storage URLs: never, whatever the host or path.
    ['GET', '/uploads/doc.jpg?X-Amz-Signature=abc&X-Amz-Credential=k', 'never'],
    ['GET', '/api/geo/provinces?X-Amz-Signature=abc', 'never'],
    ['GET', '/bucket/key.pdf?Signature=abc&Expires=1', 'never'],
    ['GET', '/bucket/key.pdf?x-goog-signature=abc', 'never'],
    ['GET', 'https://minio.sakuu.ir/bucket/key.jpg', 'never'],
    ['GET', 'https://s3.example.com/bucket/key.jpg', 'never'],
    ['GET', 'https://storage.sakuu.ir/key.jpg', 'never'],
  ])('%s %s -> %s', (method, path, expected) => {
    expect(cachePolicyFor(u(path), method)).toBe(expected);
  });

  it('is self-contained (no imports/closures): its own source evaluates and routes identically', () => {
    // vite.config.ts embeds cachePolicyFor.toString() in the service worker; this proves that is valid.
    const standalone = new Function(`return (${cachePolicyFor.toString()})`)() as typeof cachePolicyFor;
    for (const [m, p] of [['GET', '/api/sports'], ['POST', '/api/sports'], ['GET', '/api/auth/me'], ['GET', '/x.js']] as const) {
      expect(standalone(u(p), m)).toBe(cachePolicyFor(u(p), m));
    }
  });
});
