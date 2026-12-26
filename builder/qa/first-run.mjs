// Times what a new admin sees: Home, then the first filled email. Read-only.
// node builder/qa/first-run.mjs ORG [SCREENSHOT_PREFIX]
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const [org, shots] = process.argv.slice(2);
assert(org, 'Name an org.');
const open = JSON.parse(
  execFileSync('sf', ['org', 'open', '-o', org, '--url-only', '--json', '--path', '/lightning/n/FairMailer_Home'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  }),
).result.url;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const app = page.frameLocator('iframe[title="FairMailer Email Template Studio"]').first();
  const title = app.getByRole('heading', { name: 'Design your first email' });
  await page.goto(open, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await title.waitFor({ timeout: 45000 });
  // The first load signs in. Time the second one.
  const start = Date.now();
  await page.goto(new URL('/lightning/n/FairMailer_Home', page.url()).href, { waitUntil: 'commit' });
  await title.waitFor({ timeout: 30000 });
  const home = Date.now() - start;
  if (shots) await page.screenshot({ path: shots + '-home.png' });
  await app.locator('.fm-welcome .fm-primary').click();
  const mail = app.frameLocator('iframe[title="Desktop preview"]').locator('body');
  await mail.getByRole('heading').first().waitFor();
  const ready = Date.now() - start;
  if (shots) await page.screenshot({ path: shots + '-email.png' });
  assert.doesNotMatch(await mail.innerText(), /\{\{/, 'The first email shows a raw merge tag');
  console.log(`Home after ${home} ms, first filled email after ${ready} ms.`);
  assert(ready < 10000, 'The first email took longer than 10 seconds');
} finally {
  await browser.close();
}
