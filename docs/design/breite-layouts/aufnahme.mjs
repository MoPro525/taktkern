// Nimmt die laufende App (Vite, Port 1420) in 390×844 bei Gerätepixel 3 auf. Das Bild ist der Teilevorrat für die
// Anordnungsentwürfe der breiten Layouts (entwurf.html schneidet jedes Bauteil an seinen App-Koordinaten heraus).
//   node docs/design/breite-layouts/aufnahme.mjs   (aus dem Repo; Dev-Server muss laufen: cd app && npm run dev)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const hier = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(hier, '../../../app/package.json'));
const { webkit } = require('@playwright/test');

const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
await page.goto('http://localhost:1420/');
await page.waitForFunction(() => !!globalThis.__groovebox && document.querySelectorAll('[data-zone="pad"]').length === 16);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(hier, 'teile/app-3x.png') });
await browser.close();
console.log('teile/app-3x.png');
