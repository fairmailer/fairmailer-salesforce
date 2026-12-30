// Edit, preview, publish and bring back a version in the local demo. Sends nothing.
// node qa/editor.mjs. Set SHOTS to a path prefix for screenshots.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await (await createServer({ server: { port: 4198 }, logLevel: 'error' })).listen();
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const button = (name, exact = true) => page.getByRole('button', { name, exact });
  const status = (text) => page.locator('.fm-topbar .fm-status', { hasText: text }).waitFor();
  const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}-${name}.png` });
  const desktop = page.frameLocator('iframe[title="Desktop preview"]').locator('body');
  const phone = page.frameLocator('iframe[title="Phone preview"]').locator('body');
  const stored = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
  const templates = async () => Object.values(await page.evaluate(() => ({ ...localStorage })))
    .map((v) => { try { return JSON.parse(v); } catch { return null; } })
    .find((v) => Array.isArray(v) && v[0]?.slug && v[0]?.html);

  await page.goto('http://localhost:4198/', { waitUntil: 'networkidle' });
  if (await button('Back to templates').isVisible()) await button('Back to templates').click();
  await button('Templates').first().click();
  const before = (await templates())[0];
  await button(`Open ${before.name}`).click();
  await status(/^Live$/);

  // Click a text and type. The email in use stays as it is.
  const heading = page.locator('[data-block-id^="heading"]').first();
  await heading.locator('.fm-block-body').click();
  const inline = heading.getByRole('textbox');
  await inline.press('End');
  await inline.pressSequentially(' Edited');
  await status('Live, edited');
  assert.equal((await templates())[0].html, before.html, 'Editing changed the live email');
  assert.match(JSON.stringify(await stored('fm:demo-drafts')), / Edited/);
  await shot('edit');

  // What to say when a field is empty.
  await button('Data').click();
  const rules = page.locator('.fm-rule-row');
  assert((await rules.count()) > 1);
  await shot('data');
  const first = await rules.first().getAttribute('aria-label');
  await rules.first().getByRole('textbox').fill('valued customer');
  await rules.nth(1).getByRole('checkbox').check();
  assert(await rules.nth(1).getByRole('textbox').isDisabled());

  await button('Preview').click();
  await desktop.getByText('Edited').first().waitFor();
  await phone.getByText('Edited').first().waitFor();
  assert.doesNotMatch(await desktop.innerText(), /\{\{|valued customer/);
  await shot('preview');
  await button('Missing values').click();
  await desktop.getByText('valued customer').first().waitFor();
  assert.doesNotMatch(await desktop.innerText(), /\{\{/);
  await shot('missing');
  await page.getByLabel('Dark mode').check();
  await page.waitForTimeout(300);
  assert.notEqual(await desktop.evaluate((b) => getComputedStyle(b).backgroundColor), 'rgb(241, 245, 249)');
  await shot('dark');
  await button('Long values').click();

  await button('Code').click();
  assert.match(await page.locator('.fm-code-view pre').innerText(), /\{\{/);
  await button('Plain text').click();
  await page.getByLabel('Write my own version').check();
  await page.getByLabel('Plain text version').fill('My own words');
  await shot('code');
  await button('Edit').click();
  await status('Live, edited');
  await button('More actions').click();
  await page.getByRole('menuitem', { name: 'Use in Flow' }).waitFor();
  await page.keyboard.press('Escape');

  // Leaving keeps the draft, and opening it again continues from there.
  await button('Back to templates').click();
  await page.locator('.fm-card', { hasText: before.name }).getByText('Live, edited').waitFor();
  await shot('library');
  await button(`Open ${before.name}`).click();
  await page.getByText('Edited').first().waitFor();
  await status('Live, edited');

  // Publish, with a fix on the way.
  await button('Publish').click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('.is-open').first().waitFor();
  await page.waitForTimeout(300);
  await shot('publish');
  const connected = await dialog.getByRole('button', { name: /^Publish/ }).count();
  await dialog.getByRole('button', { name: 'Fix' }).first().click();
  await dialog.waitFor({ state: 'hidden' });
  if (connected) {
    await button('Publish').click();
    await dialog.getByRole('button', { name: /^Publish/ }).click();
    await status(/^Live$/);
    const live = (await templates())[0];
    assert.match(live.html, / Edited/);
    assert.equal(live.text, 'My own words');
    await heading.locator('.fm-block-body').click();
    await inline.press('End');
    await inline.pressSequentially(' twice');
    await status('Live, edited');
    await button('More actions').click();
    await page.getByRole('menuitem', { name: 'Version history' }).click();
    await dialog.getByRole('button', { name: 'Open as draft' }).first().waitFor();
    await shot('history');
    await dialog.getByRole('button', { name: 'Open as draft' }).first().click();
    await dialog.waitFor({ state: 'hidden' });
    assert.doesNotMatch(await heading.innerText(), /twice/);
    await status('Live, edited');
    await button('More actions').click();
    await page.getByRole('menuitem', { name: 'Discard changes' }).click();
    await dialog.getByRole('button', { name: 'Discard changes' }).click();
    await status(/^Live$/);
  }

  // HTML becomes blocks, and undo brings it back.
  await button('Back to templates').click();
  await button('New template').click();
  await page.locator('[data-starter-id="blank"]').last().click();
  await button('More').click();
  await button('HTML').click();
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await panel.getByRole('textbox', { name: 'HTML' }).fill(
    '<h1 style="font-size:28px">Big news</h1><p>Hi <b>there</b>, read <a href="https://a.test/x">this</a>.</p>' +
      '<table><tr><td bgcolor="#0b7285" align="center"><a href="https://a.test/go" style="color:#fff">Go now</a></td></tr></table>' +
      '<img src="https://a.test/p.gif" width="1" height="1"><hr>',
  );
  const blocks = page.locator('.fm-sheet > .fm-block');
  const count = await blocks.count();
  await panel.getByRole('button', { name: 'Turn into blocks' }).click();
  await page.getByText('Big news').waitFor();
  assert.equal(await blocks.count(), count + 3);
  await page.locator('[data-block-id^="button"]', { hasText: 'Go now' }).last().waitFor();
  assert.equal(
    await page.locator('[data-block-id^="button"]', { hasText: 'Go now' }).locator('span').first().evaluate((e) => getComputedStyle(e).backgroundColor),
    'rgb(11, 114, 133)',
  );
  await button('Products').first().click();
  await page.getByText('Trail jacket').waitFor();
  await shot('blocks');
  await button('Look').click();
  await shot('look');
  await status(/^Draft$/);
  const made = (await templates()).find((t) => /Big news/.test(t.html));
  assert.equal(made.released, false);
  for (const [width, height] of [[1024, 720], [390, 800]]) {
    await page.setViewportSize({ width, height });
    await button('Preview').click();
    await page.waitForTimeout(200);
    await shot(`preview-${width}`);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Too wide at ${width}`);
    await button('Edit').click();
    await page.waitForTimeout(100);
    await shot(`edit-${width}`);
  }
  assert.deepEqual(errors, []);
  console.log(`Editor passed. First rule: ${first}. Publish button shown: ${Boolean(connected)}.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
