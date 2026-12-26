// Read-only Salesforce browser check in an isolated profile. No test email, enrollment or template writes.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const org = process.argv[2];
assert(org);
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
const f = p.frameLocator('iframe[title="FairMailer Email Template Studio"]').first();
const button = (name) => f.getByRole('button', { name });
p.setDefaultTimeout(30000);
let step = 'launch';
try {
  const login = JSON.parse(
    execFileSync(
      'sf',
      ['org', 'open', '-o', org, '--url-only', '--json', '--path', '/lightning/app/c__FairMailer'],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    ),
  );
  await p.goto(login.result.url, { waitUntil: 'domcontentloaded', timeout: 65000 });
  step = 'home';
  await f.getByRole('heading', { name: /^Welcome/ }).waitFor({ timeout: 55000 });
  const nav = await p.locator('one-app-nav-bar').innerText();
  for (const name of ['FairMailer Home', 'FairMailer Email Templates', 'Leads', 'Contacts'])
    assert(nav.includes(name));
  assert(nav.indexOf('FairMailer Home') < nav.indexOf('FairMailer Email Templates'));
  assert(nav.indexOf('FairMailer Email Templates') < nav.indexOf('Leads'));
  assert(nav.indexOf('Leads') < nav.indexOf('Contacts'));
  console.log('Navigation verified');

  step = 'Bulk Send';
  await f.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Bulk send', exact: true }).click();
  const panel = f.locator('.fm-home');
  await panel.getByRole('complementary', { name: 'Send summary' }).waitFor();
  assert(await panel.getByText('Preview recipients').isEnabled());
  assert.equal(await panel.getByLabel('Record limit').inputValue(), '200');
  await p.screenshot({ path: 'output/playwright/bulk-salesforce.png' });
  const filters = panel.getByText('Filters', { exact: true });
  await filters.focus();
  await p.keyboard.press('Enter');
  await panel.getByLabel('Filter value').fill('Active');
  await panel.getByText('Run name', { exact: true }).click();
  assert(await panel.getByRole('textbox', { name: /^Name Use a new/ }).isVisible());
  await panel.getByLabel(/Track opens/).check();
  assert.equal(await panel.getByRole('button', { name: /^(Send|Simulate) [0-9]/ }).count(), 0);
  console.log('Salesforce Bulk Send verified. No dispatch.');
} catch (e) {
  console.log(e.message.split('\n').slice(0, 4).join(' ').slice(0, 230));
  console.log((await f.locator('.fm-home').allTextContents()).join('').slice(-260));
  console.log(step, e.name, new URL(p.url()).pathname.split('/').slice(0, 4).join('/'));
  console.log((await p.locator('one-app-nav-bar').allTextContents()).join('').slice(0, 150));
  console.log(
    (
      await f
        .locator('h1,h2,[role=alert]')
        .allTextContents()
        .catch(() => [])
    )
      .join(' ')
      .slice(0, 210),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
