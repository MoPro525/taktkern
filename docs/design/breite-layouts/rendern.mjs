// Rendert die Entwürfe aus entwurf.html als Bilder in Gerätepixeln (iPhone 3×, iPad 2×) und schreibt je Layout den
// Bauplan für Blender (plan-<layout>.json, Lage jedes Teils in pt).
//   node docs/design/breite-layouts/rendern.mjs   (aus dem Repo; vorher aufnahme.mjs)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const hier = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(hier, '../../../app/package.json'));
const { webkit } = require('@playwright/test');

const LAYOUTS = [
  ['quer', 852, 393, 3, '01-iphone-quer.png'],
  ['ipadQuer', 1194, 834, 2, '02-ipad-quer.png'],
  ['ipadHoch', 834, 1194, 2, '03-ipad-hoch.png'],
];
const browser = await webkit.launch();
for (const [name, w, h, dpr, datei] of LAYOUTS) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await page.goto(pathToFileURL(path.join(hier, 'entwurf.html')).href + '?layout=' + name);
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(hier, datei) });
  const plan = await page.evaluate(() => PLAN);
  fs.writeFileSync(path.join(hier, `plan-${name}.json`), JSON.stringify(plan, null, 1) + '\n');
  await page.close();
  console.log(datei);
}
await browser.close();
