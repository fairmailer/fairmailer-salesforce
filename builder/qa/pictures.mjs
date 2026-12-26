// Draw every pictured starter at desktop and phone width: node qa/pictures.mjs OUTPUT_DIR
// Pictures come from website/email, so this also works before they are published.
import { chromium } from 'playwright';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
const out = process.argv[2] || 'output/pictures';
await mkdir(out, { recursive: true });
const { outputFiles } = await build({
  stdin: {
    contents: `export { STARTER_PRESETS } from './src/data/starters'; export { compileEmailHtml, extractVariables } from './src/compiler/compileEmail'; export { exampleValues } from './src/data/fieldLabels';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', write: false,
});
const app = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
try {
  await Promise.all(app.STARTER_PRESETS.map(async (preset) => {
    const doc = preset.document();
    if (!doc.blocks.some((b) => b.type === 'image')) return;
    const html = app.compileEmailHtml(doc, { preheader: preset.preheader });
    const filled = app.compileEmailHtml(doc, { preheader: preset.preheader, sampleValues: app.exampleValues(app.extractVariables(html)) });
    assert(!filled.includes('{{'), preset.id);
    for (const width of [700, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2 });
      await page.route('https://fairmailer.com/email/*', async (route) =>
        route.fulfill({ contentType: 'image/jpeg', body: await readFile(new URL('../../../../website/email/' + route.request().url().split('/').pop(), import.meta.url)) }));
      await page.setContent(filled, { waitUntil: 'networkidle' });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.images].every((i) => i.naturalWidth === 1200)), `${preset.id} at ${width}`);
      await page.screenshot({ path: `${out}/${preset.id}-${width}.png`, fullPage: true });
      await page.close();
    }
  }));
  console.log('Pictured starters fit desktop and phone.');
} finally {
  await browser.close();
}
