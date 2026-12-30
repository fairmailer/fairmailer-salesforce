// Check a QA org with the PreviewControl fixture Lead. Saves one template draft and sends nothing.
// Do not print the CLI frontdoor URL, trace browser requests or persist the browser profile.
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const org = process.argv[2];
assert(org, 'Provide an isolated QA org alias.');
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
let step = 'opening Lightning';
let page;
try {
  page = await browser.newPage({ viewport: { width: 1500, height: 940 } });
  page.setDefaultTimeout(60000);

  const result = JSON.parse(
    execFileSync(
      'sf',
      ['org', 'open', '-o', org, '--url-only', '--json', '--path', '/lightning/n/FairMailer_Templates'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ),
  );
  await page.goto(result.result.url, { waitUntil: 'domcontentloaded', timeout: 70000 });
  const frame = page.frameLocator('iframe[title="FairMailer Email Template Studio"]');
  const nav = (name) => frame.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true });
  const button = (name) => frame.getByRole('button', { name });
  if (process.argv.includes('--broadcast')) {
    step = 'reviewing the synthetic marketing broadcast';
    await nav('Bulk send').click();
    await button('Campaigns').click();
    await button('Marketing').click();
    await button('Show').click();
    await button(/QA volume/).first().click();
    await frame.getByText('Test key. Nothing is delivered.').waitFor();
    const eligible = process.env.FM_QA_ELIGIBLE || '50,000';
    await frame.getByText(eligible+' eligible').waitFor();
    assert.equal(await button('Send broadcast').count(),0);
    console.log('Marketing snapshot of '+eligible+' verified in Lightning with test mode.');
  }
  if (process.argv.includes('--campaign')) {
    step = 'reviewing campaign consent in Lightning';
    await nav('Bulk send').click();
    await button('Campaigns').click();
    await button('Choose a campaign').click();
    const dialog = frame.getByRole('dialog');
    await dialog.getByRole('searchbox').fill('FairMailer QA campaign');
    await dialog.getByRole('button', { name: /FairMailer QA campaign/ }).first().click();
    await frame.getByLabel('Run name').fill('Review only');
    await frame.getByLabel('First email').selectOption({ label: 'QA review template' });
    await frame.getByLabel(/postal address/).fill('QA example');
    await button('Review audience').click();
    await frame.getByText('1 of 4 eligible').waitFor();
    assert(await button('Start sequence').isDisabled());
    console.log('Campaign consent preview passed. No enrollments submitted.');
  }
  step = 'opening a Lead automation';
  await nav('Automations').click();
  await frame
    .getByRole('button', { name: /Confirm an inquiry/ })
    .first()
    .click();
  step = 'checking Salesforce fields';
  await frame.getByLabel('Sender address').fill('test@example.org');
  await frame.getByText(/Choose a sender on a verified domain/).waitFor();
  await frame.getByText(/Checking Salesforce fields/).waitFor({ state: 'hidden' });
  step = 'opening editor';
  await button(/Design the email|Review template/).click();
  await button('Preview').click();
  step = 'looking up the QA Lead';
  await button('Example values').click();
  await frame.getByPlaceholder('Search Lead records').fill('PreviewControl');
  await button(/FairMailerQA PreviewControl/).click();
  for (const mode of ['Desktop', 'Phone']) {
    step = 'checking merged ' + mode + ' content';
    await frame
      .frameLocator('iframe[title="' + mode + ' preview"]')
      .getByText(/Hello FairMailerQA,/)
      .first()
      .waitFor();
  }
  step = 'saving a draft';
  await frame.getByRole('button', { name: 'Edit', exact: true }).click();
  const heading = frame.locator('[data-block-id]').filter({ hasText: /Hello|First name/ }).first();
  await heading.locator('.fm-block-body').click();
  await heading.getByRole('textbox').press('End');
  await heading.getByRole('textbox').pressSequentially(' QA');
  await frame.locator('.fm-topbar .fm-status', { hasText: 'Saving' }).waitFor();
  await frame.locator('.fm-topbar .fm-status', { hasText: /^(Draft|Salesforce only, edited)$/ }).waitFor();
  step = 'reading versions';
  await button('More actions').click();
  await frame.getByRole('menuitem', { name: 'Version history' }).click();
  await frame.getByText(/Versions appear here|Open as draft/).first().waitFor();
  await button('Close').click();
  step = 'opening the review';
  await frame.getByRole('button', { name: 'Publish', exact: true }).click();
  await frame.getByRole('dialog').getByText(/to look at|Ready to send/).waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '-live.png' });
  console.log('Salesforce Lightning, Studio bridge, Lead lookup and side by side merge preview passed.');
} catch (e) {
  for (const frame of page?.frames() || []) {
    const content = await frame
      .locator('body')
      .innerText({ timeout: 1500 })
      .catch(() => '');
    console.error(
      'QA page state',
      (await frame.title().catch(() => '')).slice(0, 70).replace(/[a-zA-Z0-9]{16,}/g, '…'),
      content.length,
      content
        .match(
          /(Unable to load FairMailer|handshake|verification|loading|Hello FairMailerQA|Merge Fields|Salesforce Email|Error|sign in|Welcome|Confirm an inquiry|invalid|not available|permission|log in|This page is not available|Access denied|connection|server|authorization|verify|restricted|blocked|preview|cookie|Salesforce Classic|expired|lightning|Salesforce Setup)/gi,
        )
        ?.slice(0, 15),
    );
  }
  console.error('Failed while ' + step + ' (' + e.name + ').');
  process.exitCode = 1;
} finally {
  await browser.close();
}
