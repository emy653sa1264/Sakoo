// Private headless screenshots (own Chrome instance — never the shared Playwright MCP browser).
// Usage: node scripts/shot.mjs <url> <out.png> [width=1440] [height=900] [--full] [--token=<accessToken>]
//   e.g. node scripts/shot.mjs http://localhost:5301/design shots/design-390.png 390 844 --full
import { chromium } from 'playwright-core';

const [url, out, w = '1440', h = '900', ...flags] = process.argv.slice(2);
if (!url || !out) {
  console.error('usage: node scripts/shot.mjs <url> <out.png> [width] [height] [--full] [--token=...]');
  process.exit(2);
}
const full = flags.includes('--full');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, locale: 'fa-IR' });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.screenshot({ path: out, fullPage: full });
  console.log(JSON.stringify({ out, width: Number(w), horizontalOverflowPx: Math.max(0, overflow) }));
} finally {
  await browser.close();
}
