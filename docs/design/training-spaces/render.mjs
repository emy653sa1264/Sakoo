// Renders the mockup HTML files in this folder to PNG. Usage: node render.mjs (needs playwright-core + Chrome)
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
import path from 'node:path';
const require = createRequire('C:/Sakuu/apps/web/package.json');
const { chromium } = require('playwright-core');
const dir = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const f of readdirSync(dir).filter((n) => /^\d\d-.*\.html$/.test(n))) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'fa-IR' });
  await page.goto(pathToFileURL(path.join(dir, f)).toString(), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(dir, f.replace('.html', '.png')), fullPage: true });
  console.log('ok', f);
  await page.close();
}
await browser.close();
