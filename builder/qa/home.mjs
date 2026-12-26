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
const nav = (name) => f.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true });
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
  const tabs = await p.locator('one-app-nav-bar').innerText();
  for (const name of ['FairMailer Home', 'FairMailer Email Templates', 'Leads', 'Contacts'])
    assert(tabs.includes(name));
  assert(tabs.indexOf('FairMailer Home') < tabs.indexOf('FairMailer Email Templates'));
  assert(tabs.indexOf('FairMailer Email Templates') < tabs.indexOf('Leads'));
  assert(tabs.indexOf('Leads') < tabs.indexOf('Contacts'));
  console.log('Navigation verified');
  await f.locator('.fm-kpis').waitFor();
  step='chart totals';
  const kpis=await f.locator('.fm-kpis dd').allTextContents();
  console.log('Live activity, delivered, rate and issues',kpis);
  if(process.env.HOME_EXPECTED)assert.deepEqual(kpis,process.env.HOME_EXPECTED.split('|'));
  if(kpis[0]!=='0'){
    assert.equal(await f.locator('.fm-bars>div').count(),7);
    if (process.env.HOME_TRACK) {
      const expected = process.env.HOME_TRACK.split('|').map(Number);
      for (const [i, metric] of ['opens', 'clicks', 'destinations'].entries()) {
        await f.getByLabel('Daily metric').selectOption(metric);
        const bars = await f.locator('.fm-bars>div').evaluateAll(nodes =>
          nodes.map(node => Number(node.getAttribute('aria-label').split(': ')[1].replace(/,/g, ''))));
        console.log(metric, bars);
        assert.equal(bars.reduce((a,b) => a+b,0), expected[i]);
      }
      await f.locator('.fm-bars').scrollIntoViewIfNeeded();
      if(process.env.HOME_ENGAGEMENT_CAPTURE) {
        console.log('Engagement cards', await f.getByRole('heading', { name: 'Engagement' }).locator('xpath=..').locator('dd').allTextContents());
        await p.screenshot({path:process.env.HOME_ENGAGEMENT_CAPTURE});
      }
    }
    await f.getByLabel('Daily metric').selectOption('bounced');
    await f.getByLabel('Daily metric').selectOption('delivered');
    await f.getByLabel('Daily metric').selectOption('total');
  }
  if(process.env.HOME_CAPTURE)await p.screenshot({path:process.env.HOME_CAPTURE});
  step = 'filters';
  for (const value of ['1', '30', '0', '7']) {
    step = 'period ' + value;
    await f.getByLabel('Time period').selectOption(value);
    await f.locator('.fm-kpis').waitFor();
  }
  step='custom dates';
  await f.getByLabel('Time period').selectOption('-1');
  await f.getByLabel('From date').fill('2026-01-01');
  await f.getByLabel('To date').fill('2026-12-01');
  await f.getByText(/Choose up to 90 days/).waitFor();
  await f.getByLabel('To date').fill('2026-01-02');
  await f.locator('.fm-kpis').waitFor();
  await f.getByLabel('Time period').selectOption('7');
  step = 'preview';
  await f.getByLabel('Email type').selectOption('true');
  await f.locator('.fm-kpis').waitFor();
  if (process.env.HOME_PREVIEW_LINKS) {
    await f.getByLabel('Daily metric').selectOption('destinations');
    const expected = Number(process.env.HOME_PREVIEW_LINKS);
    const values = await f.getByRole('heading', { name: 'Engagement' }).locator('xpath=..').locator('dd').allTextContents();
    assert.deepEqual(values,['1 of 1, 100.0%','1 of 1, 100.0%',String(expected)]);
    const bars = await f.locator('.fm-bars>div').evaluateAll(nodes =>
      nodes.map(node => Number(node.getAttribute('aria-label').split(': ')[1].replace(/,/g, ''))));
    assert.equal(bars.reduce((a,b) => a+b,0), expected);
    console.log('Preview opens, clicks and distinct links', values);
    if (process.env.HOME_PREVIEW_CAPTURE) {
      await f.locator('.fm-bars').scrollIntoViewIfNeeded();
      if(process.env.HOME_ENGAGEMENT_CAPTURE) {
        console.log('Engagement cards', await f.getByRole('heading', { name: 'Engagement' }).locator('xpath=..').locator('dd').allTextContents());
        await p.screenshot({path:process.env.HOME_ENGAGEMENT_CAPTURE});
      }
      await p.screenshot({path:process.env.HOME_PREVIEW_CAPTURE});
    }
  }
  step = 'broadcast';
  await nav('Bulk send').click();
  await button('Campaigns').click();
  await button('Marketing').click();
  await button('Show').click();
  const runs = f.getByRole('complementary', { name: 'Review and send' }).locator('.fm-row-btn');
  await runs.first().or(f.getByText('No broadcasts yet.')).first().waitFor();
  if (await runs.count()) {
    await runs.first().click();
    await f.getByRole('region', { name: 'Broadcast', exact: true }).waitFor();
  }
  await nav('Home').click();
  step = 'compose';
  await button('New email').click();
  await p.getByText('Send to', { exact: true }).first().waitFor();
  await p.keyboard.press('Escape');
  step = 'reload';
  await p.reload({ waitUntil: 'domcontentloaded' });
  await f.locator('.fm-kpis').waitFor({ timeout: 45000 });
  console.log('Home query filters, broadcasts and persistence verified.');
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
