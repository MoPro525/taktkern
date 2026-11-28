// Nachweis der App-Bilder: Bildschirmfotos im Profil 390×844 (WebKit aus app/node_modules, Gerätepixel 3) und
// Passung aller Ebenen gegen das Blender-Referenzbild aus einem Stück. Aufruf aus dem Repo-Wurzelordner:
//   node docs/design/app-bilder/nachweis.mjs
// Startet selbst einen kleinen Dateiserver (fetch von zuordnung.json geht nicht über file://).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(HIER, '../../../app/package.json'));
const { webkit } = require('playwright');
const NACHWEIS = join(HIER, 'nachweis');
const S = 3;

const TYPEN = { '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer(async (req, res) => {
  try {
    const pfad = join(HIER, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
    if (!pfad.startsWith(HIER)) throw new Error('außerhalb');
    res.writeHead(200, { 'content-type': TYPEN[extname(pfad)] || 'application/octet-stream' });
    res.end(await readFile(pfad));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASIS = `http://127.0.0.1:${server.address().port}/`;
const Z = JSON.parse(await readFile(join(HIER, 'zuordnung.json'), 'utf8'));
const T = Object.fromEntries(Z.teile.map(t => [t.id, t]));
await mkdir(NACHWEIS, { recursive: true });
// Alte Fotos dieses Skripts entfernen, Entscheidungsbilder der Einbauprobe bleiben.
for (const f of await readdir(NACHWEIS)) if (f.startsWith('webkit-') || f === 'ergebnis.json') await rm(join(NACHWEIS, f));

const clip = ([x, y, w, h]) => ({ x, y, width: w, height: h });
const ergebnis = {};

// Vergleich zweier Bilder im Browser: mittlere Abweichung, 99. Perzentil und Anteil > 8 je Bereich (Stufen von 255).
async function vergleichen(seite, a, b, bereiche) {
  return seite.evaluate(async ({ a, b, bereiche, S }) => {
    const bild = src => new Promise((ok, fehler) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fehler; i.src = src; });
    const [ia, ib] = await Promise.all([bild(a), bild(b)]);
    const w = ia.naturalWidth, h = ia.naturalHeight;
    const daten = i => { const c = new OffscreenCanvas(w, h); const g = c.getContext('2d'); g.drawImage(i, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    const da = daten(ia), db = daten(ib), aus = {};
    for (const [name, [x, y, bw, bh]] of Object.entries(bereiche)) {
      const d = [];
      for (let yy = Math.round(y * S); yy < Math.round((y + bh) * S); yy++)
        for (let xx = Math.round(x * S); xx < Math.round((x + bw) * S); xx++) {
          const k = (yy * w + xx) * 4;
          d.push((Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2])) / 3);
        }
      d.sort((p, q) => p - q);
      aus[name] = { mittel: +(d.reduce((s, v) => s + v, 0) / d.length).toFixed(2), p99: +d[Math.floor(d.length * .99)].toFixed(1),
        ueber8: +(100 * d.filter(v => v > 8).length / d.length).toFixed(2) };
    }
    return aus;
  }, { a, b, bereiche, S });
}

const browser = await webkit.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: S });
const seite = await ctx.newPage();
const fehler = [];
seite.on('pageerror', e => fehler.push(String(e)));
seite.on('console', m => { if (m.type() === 'error') fehler.push(m.text()); });
await seite.goto(`${BASIS}index.html`);
await seite.waitForFunction(() => window.appbilder?.bereit, null, { timeout: 60000 });
const setze = f => seite.evaluate(f);
const foto = (name, rect = [0, 0, 390, 844]) => seite.screenshot({ path: join(NACHWEIS, `webkit-${name}.png`), clip: clip(rect) });

await foto('01-gesamt');

// Passung: alle Ebenen in Grundstellung, Pads hell, ohne Live-Ebenen, gegen das Referenzbild aus einem Stück.
await setze(() => { const a = window.appbilder; Object.assign(a.st, { padsatz: 'ALLE HELL', wahl: false }); document.body.classList.add('ohne-live'); a.zeichnen(); });
await seite.waitForTimeout(300);
const shot = await seite.screenshot({ clip: clip([0, 0, 390, 844]) });
await writeFile(join(NACHWEIS, 'webkit-02-ebenen-grundstellung.png'), shot);
const bereiche = { innen: [12, 12, 366, 820] };
for (const t of Z.teile) if (t.id !== 'gehaeuse' && t.id !== 'pad') bereiche[t.id] = t.rect;
const p0 = T.pad.positionen[0];
T.pad.positionen.forEach((p, i) => { bereiche['pad-' + (i + 1)] = [T.pad.rect[0] + p[0] - p0[0], T.pad.rect[1] + p[1] - p0[1], T.pad.rect[2], T.pad.rect[3]]; });
ergebnis.passung = await vergleichen(seite, 'data:image/png;base64,' + shot.toString('base64'), BASIS + Z.referenz, bereiche);
await setze(() => { const a = window.appbilder; a.st.padsatz = 'SPIEL'; document.body.classList.remove('ohne-live'); a.zeichnen(); });

// Bewegung mit der Maus wie mit dem Finger.
const b = {};
const { x: cx, y: cy } = T['regler-3'].drehpunkt;
await seite.mouse.move(cx, cy - 22); await seite.mouse.down();
for (let i = 1; i <= 40; i++) { const w = -Math.PI / 2 + (i / 40) * (Math.PI / 2 + 0.06); await seite.mouse.move(cx + 22 * Math.cos(w), cy + 22 * Math.sin(w)); }
await seite.mouse.up();
b.regler3Rasten = await setze(() => window.appbilder.st.regler['regler-3']);
await foto('03-regler-3-sechs-rasten', [220, 430, 100, 80]);

await seite.mouse.move(319, 80); await seite.mouse.down();
for (let i = 1; i <= 10; i++) await seite.mouse.move(319, 80 - 2 * i);
await seite.mouse.up();
b.master = await setze(() => Math.round(window.appbilder.st.master));
await foto('04-master-60', [280, 40, 80, 75]);

await seite.mouse.move(180, 416); await seite.mouse.down();
for (let i = 1; i <= 10; i++) await seite.mouse.move(180 + i, 416);
await seite.mouse.up();
b.radBild = await setze(() => ((Math.round(window.appbilder.st.rad) % 8) + 8) % 8);
await foto('05-rad', [115, 380, 175, 70]);

const fa = T['fader-ansicht'];
await seite.mouse.move(fa.stopps[0], 120); await seite.mouse.down();
for (let i = 1; i <= 20; i++) await seite.mouse.move(fa.stopps[0] + (i / 20) * (fa.stopps[2] - fa.stopps[0] - 6), 120);
await seite.mouse.up();
const fs = T['fader-seite'];
await seite.mouse.move(24, fs.stopps[0]); await seite.mouse.down();
for (let i = 1; i <= 20; i++) await seite.mouse.move(24, fs.stopps[0] + (i / 20) * (fs.stopps[3] - fs.stopps[0] - 5));
await seite.mouse.up();
await seite.waitForTimeout(100);
b.fader = await setze(() => window.appbilder.st.fader);
b.faderErwartet = { 'fader-ansicht': fa.stopps[2] - fa.stopps[0], 'fader-seite': fs.stopps[3] - fs.stopps[0] };
await foto('06-fader-song-lock', [0, 95, 390, 405]);

// SHIFT rastet: erste Berührung = an (Hebel unten), zweite = aus (Hebel oben). Beide Fotos zusätzlich nebeneinander,
// damit die Gravur unter der Fassung in beiden Stellungen auf einen Blick frei zu sehen ist (FEHLER G6).
const SHIFT_AUSSCHNITT = [0, 490, 160, 110];
b.shiftStart = await setze(() => window.appbilder.st.shift);
await seite.mouse.click(40, 537); await seite.waitForTimeout(80);
b.shiftNachErsterBeruehrung = await setze(() => window.appbilder.st.shift);
const shiftAn = await seite.screenshot({ path: join(NACHWEIS, 'webkit-07-shift-an.png'), clip: clip(SHIFT_AUSSCHNITT) });
await seite.mouse.click(40, 537); await seite.waitForTimeout(80);
b.shiftNachZweiterBeruehrung = await setze(() => window.appbilder.st.shift);
const shiftAus = await seite.screenshot({ path: join(NACHWEIS, 'webkit-07-shift-aus.png'), clip: clip(SHIFT_AUSSCHNITT) });
{
  const tafel = await ctx.newPage();
  await tafel.setViewportSize({ width: 340, height: 140 });
  const feld = (png, text) => `<figure style="margin:0"><img src="data:image/png;base64,${png.toString('base64')}" width="160" height="110" style="display:block"><figcaption>${text}</figcaption></figure>`;
  await tafel.setContent(`<body style="margin:0;padding:6px;display:flex;gap:8px;background:#fff;font:600 9px/14px system-ui;color:#222">${feld(shiftAus, 'SHIFT aus · Hebel oben')}${feld(shiftAn, 'SHIFT an · Hebel unten')}</body>`);
  await tafel.screenshot({ path: join(NACHWEIS, 'webkit-07-shift-beide-stellungen.png'), clip: { x: 0, y: 0, width: 340, height: 140 } });
  await tafel.close();
}

for (const [id, x, y] of [['spiel', 108, 522], ['set', 353, 416], ['play', 36, 77]]) {
  await seite.mouse.move(x, y); await seite.mouse.down(); await seite.waitForTimeout(80);
  b[id + 'Gedrueckt'] = await setze(`window.appbilder.st.gedrueckt.has('${id}')`);
  await foto(`08-taste-${id}-gedrueckt`, T[id].rect);
  await seite.mouse.up();
  await foto(`08-taste-${id}-oben`, T[id].rect);
}
const [px, py, pw, ph] = T.pad.positionen[5];
await seite.mouse.move(px + pw / 2, py + ph / 2); await seite.mouse.down(); await seite.waitForTimeout(80);
await foto('09-pad-6-gedrueckt', [px - 12, py - 12, pw + 24, ph + 24]);
await seite.mouse.up();
await setze(() => { const a = window.appbilder; Object.assign(a.st, { padsatz: 'DRUMS', wahl: true }); a.zeichnen(); });
await seite.waitForTimeout(100);
await foto('10-pads-drums-mit-auswahlrahmen', [0, 585, 390, 240]);
ergebnis.bewegung = b;
ergebnis.fehler = fehler;
await browser.close();
await writeFile(join(NACHWEIS, 'ergebnis.json'), JSON.stringify(ergebnis, null, 1));
console.log(JSON.stringify({ fehler, bewegung: b, passung: Object.fromEntries(Object.entries(ergebnis.passung).map(([k, v]) => [k, v.mittel])) }));
server.close();
