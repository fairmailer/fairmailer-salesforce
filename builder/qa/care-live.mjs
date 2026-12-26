// Read-only check of Delivery health, named audiences, imports and the record composer. Sends and saves nothing.
// node builder/qa/care-live.mjs ORG [OPPORTUNITY_ID]. Set SHOTS to a path prefix for screenshots.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const [org, opportunity] = process.argv.slice(2);
assert(org);
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
const p = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
p.setDefaultTimeout(30000);
const f = p.frameLocator('iframe[title="FairMailer Email Template Studio"]').first();
const button = (name) => f.getByRole('button', { name });
const nav = (name) => f.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true });
const shot = (name) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}-${name}.png` }) : undefined);
let step = 'launch';
try {
  const login = JSON.parse(
    execFileSync('sf', ['org', 'open', '-o', org, '--url-only', '--json', '--path', '/lightning/app/c__FairMailer'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
  );
  await p.goto(login.result.url, { waitUntil: 'domcontentloaded', timeout: 65000 });
  await f.getByRole('heading', { name: /^Welcome/ }).waitFor({ timeout: 55000 });

  step = 'delivery health';
  await nav('Activity').click();
  await button('Delivery health').click();
  await f.getByRole('heading', { name: 'Delivery updates' }).waitFor();
  await f.getByText(/^Ready to|need your attention|needs your attention/).waitFor();
  console.log((await f.locator('.fm-health li').allInnerTexts()).map((t) => t.replace(/\n+/g, ' | ')).join('\n'));
  await shot('health');
  await f.getByLabel(/Keep a copy of each email/).scrollIntoViewIfNeeded();
  await shot('health-settings');

  step = 'named audiences';
  await nav('Bulk send').click();
  await f.getByRole('combobox', { name: 'Salesforce object', exact: true }).selectOption('Contact');
  await button('List view or report').click();
  const found = f.getByRole('dialog').locator('.fm-row-btn');
  await found.first().waitFor();
  console.log('Sources found', await found.count());
  await shot('sources');
  await found.first().click();
  await f.getByText(/^Records in/).waitFor();
  await button('Preview recipients').click();
  await f.getByText(/eligible recipient/).or(f.locator('.fm-ticket [role=alert]')).first().waitFor({ timeout: 60000 });
  console.log('Preview', (await f.locator('.fm-ticket-outcome').innerText()).split('\n').slice(0, 2).join(' '));
  await button('Remove').click();
  if (process.env.REPORT) {
    await button('List view or report').click();
    await f.getByRole('dialog').getByRole('searchbox').fill(process.env.REPORT);
    await found.filter({ hasText: process.env.REPORT }).first().click();
    await button('Preview recipients').click();
    await f.getByText(/eligible recipient/).or(f.locator('.fm-ticket [role=alert]')).first().waitFor({ timeout: 60000 });
    console.log('Report', (await f.locator('.fm-ticket-outcome').innerText()).split('\n').slice(0, 2).join(' '));
    await button('Remove').click();
  }
  if (opportunity) {
    await button('Opportunity contacts').click();
    const query = `SELECT Name FROM Opportunity WHERE Id='${opportunity}'`;
    const { Name } = JSON.parse(execFileSync('sf', ['data', 'query', '-o', org, '--json', '-q', query])).result.records[0];
    await f.getByRole('dialog').getByRole('searchbox').fill(Name);
    await found.filter({ hasText: Name }).first().click();
    await button('Preview recipients').click();
    await f.getByText(/eligible recipient/).or(f.locator('.fm-ticket [role=alert]')).first().waitFor({ timeout: 60000 });
    console.log('Contact roles', (await f.locator('.fm-ticket-outcome').innerText()).split('\n').slice(0, 2).join(' '));
  }
  await shot('bulk');

  step = 'template import';
  await nav('Templates').click();
  await button('Import templates').click();
  await f.getByRole('menuitem', { name: 'From Salesforce email templates' }).click();
  const choices = f.getByRole('dialog').getByRole('checkbox');
  await choices.first().or(f.getByText(/No email templates found/)).first().waitFor();
  console.log('Salesforce templates', await choices.count());
  if (await choices.count()) {
    await choices.first().check();
    await button(/^Import template$/).click();
    await f.getByRole('complementary', { name: 'Properties' }).waitFor();
    await shot('import');
    if (await button('Continue editing').count()) await button('Continue editing').click();
  }

  step = 'composer';
  if (opportunity) {
    const action = `/lightning/action/quick/Opportunity.FairMailer_Email?objectApiName=Opportunity&context=RECORD_DETAIL&recordId=${opportunity}&backgroundContext=${encodeURIComponent(`/lightning/r/Opportunity/${opportunity}/view`)}`;
    await p.goto(new URL(action, p.url()).href, { waitUntil: 'domcontentloaded' });
    const card = p.locator('c-fair-mailer-activity').first();
    await card.getByRole('button', { name: 'New email' }).click({ timeout: 60000 });
    await card.getByRole('group', { name: 'People on this record' }).waitFor();
    await card.getByRole('button', { name: 'Add everyone' }).click();
    assert(await card.locator('input[name="cc"]').inputValue());
    // The editor turns on its toolbar once it accepts typing.
    const editor = card.locator('lightning-input-rich-text');
    await p.waitForTimeout(3000);
    const box = await editor.boundingBox();
    await p.mouse.click(box.x + 60, box.y + box.height - 40);
    await p.keyboard.type('Hello from the check', { delay: 30 });
    await card.getByRole('button', { name: 'Attach files' }).click();
    await card.getByText(/Up to 5 files/).waitFor();
    await card.getByRole('button', { name: 'Log on another record' }).click();
    await card.getByText('Show this email on').waitFor();
    assert((await editor.innerText()).includes('Hello from the check'));
    await card.scrollIntoViewIfNeeded();
    await shot('composer');
    console.log('Composer opened with Cc, formatting, files and log choice. Not submitted.');
  }
} catch (e) {
  console.log(step, e.message.split('\n').slice(0, 5).join(' ').slice(0, 400));
  console.log((await f.locator('h1,h2,[role=alert]').allTextContents().catch(() => [])).join(' | ').slice(0, 400));
  await shot('failed');
  process.exitCode = 1;
} finally {
  await browser.close();
}
