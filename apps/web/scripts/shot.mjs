// Private headless screenshots (own Chrome instance — never the shared Playwright MCP browser).
// Usage: node scripts/shot.mjs <url> <out.png> [width=1440] [height=900] [--full] [--login=<mobile>:<password>]
//   e.g. node scripts/shot.mjs http://localhost:5301/design shots/design-390.png 390 844 --full
//        node scripts/shot.mjs http://localhost:5301/coach shots/coach.png 1440 900 --login=09120000001:Seko@1234
// --login signs in through the page's own origin (the Vite proxy), which sets the httpOnly refresh cookie the app
// boots its session from. (The access token lives only in memory, so passing a bearer token cannot work.)
import { chromium } from 'playwright-core';

const [url, out, w = '1440', h = '900', ...flags] = process.argv.slice(2);
if (!url || !out) {
  console.error('usage: node scripts/shot.mjs <url> <out.png> [width] [height] [--full] [--login=<mobile>:<password>]');
  process.exit(2);
}
const full = flags.includes('--full');
const login = flags.find((f) => f.startsWith('--login='))?.slice('--login='.length);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, locale: 'fa-IR' });
  if (login) {
    const sep = login.indexOf(':');
    const creds = { mobile: login.slice(0, sep), password: login.slice(sep + 1) };
    await page.goto(new URL('/', url).toString(), { waitUntil: 'domcontentloaded' });
    const status = await page.evaluate(async (body) => {
      const r = await fetch('/api/v1/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      return r.status;
    }, creds);
    if (status !== 200) throw new Error(`login failed with HTTP ${status}`);
  }
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(login ? 800 : 300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.screenshot({ path: out, fullPage: full });
  console.log(JSON.stringify({ out, width: Number(w), horizontalOverflowPx: Math.max(0, overflow) }));
} finally {
  await browser.close();
}
