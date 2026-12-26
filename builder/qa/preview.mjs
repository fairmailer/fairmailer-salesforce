// Check that Send test shows the whole email with its picture. Sends nothing.
// node qa/preview.mjs [ORG]. Without an org it starts the local demo. Set SHOTS to a path prefix for screenshots.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const org = process.argv[2];
const server = org ? null : await (await createServer({ server: { port: 4199 }, logLevel: 'error' })).listen();
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
try {
  const url = org
    ? JSON.parse(
        execFileSync('sf', ['org', 'open', '-o', org, '--url-only', '--json', '--path', '/lightning/app/c__FairMailer'], {
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      ).result.url
    : 'http://localhost:4199/';
  const sizes = org ? [[1440, 1100]] : [[1440, 1100], [375, 812]];
  for (const [width, height] of sizes) {
    const p = await browser.newPage({ viewport: { width, height } });
    p.setDefaultTimeout(30000);
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 65000 });
    const f = org ? p.frameLocator('iframe[title="FairMailer Email Template Studio"]').first() : p;
    await f.getByRole('button', { name: 'Templates', exact: true }).first().click();
    await f.getByRole('button', { name: 'New template' }).first().click();
    await f.locator('[data-starter-id="merry-christmas"]').last().click();
    await f.getByRole('button', { name: 'Send test' }).click();
    const mail = f.frameLocator('iframe[title="Rendered email preview"]');
    await mail.getByRole('heading', { name: /Warm wishes/ }).waitFor();
    await p.waitForTimeout(2500);
    const seen = await mail.locator('body').evaluate((body) => ({
      picture: body.querySelector('img').naturalWidth,
      fits: document.documentElement.scrollWidth <= innerWidth,
    }));
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}-${width}.png` });
    assert.deepEqual(seen, { picture: 1200, fits: true });
    await p.close();
  }
  console.log('Send test shows the picture and fits.');
} finally {
  await browser.close();
  await server?.close();
}
