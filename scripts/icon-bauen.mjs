// App-Icon aus der Reinzeichnung bauen (Lauf 14, T1), ein Aufruf für alles:
//   1. docs/design/icon/taktkern-icon.svg → docs/design/icon/taktkern-icon-1024.png (ohne Alphakanal)
//   2. Vorschaubild groß und in Homescreen-Größe (60 pt) auf hellem und dunklem Grund
//   3. `tauri icon` → app/src-tauri/icons und der iOS-Asset-Catalog (gen/apple/Assets.xcassets/AppIcon.appiconset)
//   4. die iOS-Größen ohne Alphakanal neu schreiben (Tauri schreibt RGBA; Apple lehnt Icons mit Alpha ab)
//   5. das Icon für den Startbildschirm (Assets.xcassets/LaunchIcon.imageset)
// Aufruf im Repo: node scripts/icon-bauen.mjs [vorschau.png]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const { webkit } = createRequire(join(repo, 'app/package.json'))('playwright');
const svg = readFileSync(join(repo, 'docs/design/icon/taktkern-icon.svg'), 'utf8');
const png = join(repo, 'docs/design/icon/taktkern-icon-1024.png');
const vorschau = resolve(process.argv[2] ?? join(repo, 'docs/nachweis/lauf14/icon-vorschau.png'));
const tauriIcons = join(repo, 'app/src-tauri/icons');
const iosIcons = join(repo, 'app/src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset');

/** RGBA-Pixel → PNG mit Farbtyp 2 (RGB, kein Alpha), Zeilenfilter 0. */
function rgbPng(rgba, b, h) {
  const roh = Buffer.alloc((b * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < b; x++) rgba.copy(roh, y * (b * 3 + 1) + 1 + x * 3, (y * b + x) * 4, (y * b + x) * 4 + 3);
  const block = (art, daten) => {
    const laenge = Buffer.alloc(4);
    laenge.writeUInt32BE(daten.length);
    const pruef = Buffer.alloc(4);
    pruef.writeUInt32BE(crc32(Buffer.concat([Buffer.from(art), daten])));
    return Buffer.concat([laenge, Buffer.from(art), daten, pruef]);
  };
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(b, 0);
  kopf.writeUInt32BE(h, 4);
  kopf[8] = 8;
  kopf[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), block('IHDR', kopf),
    block('IDAT', deflateSync(roh, { level: 9 })), block('IEND', Buffer.alloc(0))]);
}

const browser = await webkit.launch();
const seite = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });

/** Bild (Data-URL) in der Seite dekodieren und als RGB-PNG der Größe b × h schreiben. */
async function opakSchreiben(datenUrl, b, h, ziel) {
  const rgba = Buffer.from(await seite.evaluate(async ([src, b, h]) => {
    const bild = new Image();
    bild.src = src;
    await bild.decode();
    const c = document.createElement('canvas');
    c.width = b;
    c.height = h;
    const g = c.getContext('2d');
    g.drawImage(bild, 0, 0, b, h);
    const d = g.getImageData(0, 0, b, h).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
    return btoa(s);
  }, [datenUrl, b, h]), 'base64');
  writeFileSync(ziel, rgbPng(rgba, b, h));
}

await seite.setContent('<body></body>');
await opakSchreiben('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'), 1024, 1024, png);

// Vorschau: links groß (512 pt), rechts je ein Homescreen mit 60-pt-Icon (iOS-Maske, Name darunter), hell und dunkel.
const b64 = readFileSync(png).toString('base64');
const icon = (pt) => `<div style="width:${pt}px;height:${pt}px;border-radius:${pt * 0.2237}px;overflow:hidden;
  background:url(data:image/png;base64,${b64}) center/cover"></div>`;
const homescreen = (grund, schrift) => `<div style="background:${grund};padding:34px 30px;border-radius:24px;display:grid;
  grid-template-columns:repeat(4,60px);gap:28px 24px;font:500 11px -apple-system,Helvetica;color:${schrift};text-align:center">
  ${['', '', 'TAKTKERN', ''].map((n) => `<div>${n ? icon(60) : `<div style="width:60px;height:60px;border-radius:13.4px;
  background:${schrift};opacity:.14"></div>`}<div style="margin-top:6px">${n || 'App'}</div></div>`).join('')}</div>`;
await seite.setViewportSize({ width: 1100, height: 600 });
await seite.setContent(`<body style="margin:0;background:#9a9b98;display:flex;gap:32px;padding:32px;align-items:center">
  ${icon(512)}<div style="display:flex;flex-direction:column;gap:32px">${homescreen('#f2f2f0', '#111')}
  ${homescreen('#1c1c1e', '#f2f2f2')}</div></body>`);
await seite.screenshot({ path: vorschau });

// Tauri erzeugt alle Größen; Android braucht das Projekt nicht.
execFileSync('npx', ['tauri', 'icon', png], { cwd: join(repo, 'app'), stdio: 'ignore' });
rmSync(join(tauriIcons, 'android'), { recursive: true, force: true });
rmSync(join(tauriIcons, '64x64.png'), { force: true });
await seite.setContent('<body></body>');
for (const datei of readdirSync(iosIcons).filter((n) => n.endsWith('.png'))) {
  const pfad = join(iosIcons, datei);
  const roh = readFileSync(pfad);
  await opakSchreiben('data:image/png;base64,' + roh.toString('base64'), roh.readUInt32BE(16), roh.readUInt32BE(20), pfad);
}
// Startbildschirm (LaunchScreen.storyboard): das Icon in der Mitte, 120 pt; das AppIcon-Set kann ein Storyboard nicht zeigen.
const startIcon = join(iosIcons, '../LaunchIcon.imageset');
mkdirSync(startIcon, { recursive: true });
const datenUrl = 'data:image/png;base64,' + readFileSync(png).toString('base64');
for (const f of [1, 2, 3]) await opakSchreiben(datenUrl, 120 * f, 120 * f, join(startIcon, `LaunchIcon@${f}x.png`));
writeFileSync(join(startIcon, 'Contents.json'), JSON.stringify({
  images: [1, 2, 3].map((f) => ({ idiom: 'universal', filename: `LaunchIcon@${f}x.png`, scale: `${f}x` })),
  info: { version: 1, author: 'xcode' },
}, null, 2) + '\n');
await browser.close();
console.log(`Icon: ${png}\nVorschau: ${vorschau}\niOS-Größen ohne Alpha: ${iosIcons}`);
