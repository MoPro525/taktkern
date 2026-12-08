// The manual as a PDF for SETUP › MANUAL (F13, Willi 2026-11-28): real text with bookmarks, A5, from
// docs/handbuch/TAKTKERN-Manual.md. Printed by Google Chrome through Playwright, fonts from @fontsource.
// Writes docs/handbuch/TAKTKERN-Manual.pdf and the fingerprint TAKTKERN-Manual.pdf.json, which app/src/handbuch.test.ts
// checks: change the manual or this tool without running it again, and the test fails.
//   in app/: npm run handbuch
// Look (Vorbild: the Elektron manuals): white paper, graphite text, cognac chapter numbers and rules, key names in
// Martian Mono, body in IBM Plex Sans — the website's typefaces; colours from the Produktbibel (Silber/Graphit/Cognac).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { block, esc, lesen, slug } from './handbuch-html.mjs';

const hier = dirname(fileURLToPath(import.meta.url));
const repo = join(hier, '../..');
const quelle = readFileSync(join(hier, 'TAKTKERN-Manual.md'), 'utf8');
const { vorspann, kapitel } = lesen(quelle);
const { chromium } = createRequire(join(repo, 'app/package.json'))('playwright');

const datei = (p) => pathToFileURL(join(repo, p)).href;
const bildpfad = (p) => pathToFileURL(join(hier, p)).href;
const schrift = (paket, name) => {
  const p = `website/node_modules/@fontsource/${paket}/files/${name}`;
  if (!existsSync(join(repo, p))) throw new Error(`${p} fehlt — einmal npm install in website/`);
  return datei(p);
};

// Key, pad and knob names (words in CAPITALS, at least two letters, also "SHIFT + SET") set in Martian Mono, only in
// text, never inside tags. Long runs may wrap: a run that cannot wrap makes Chrome shrink every page to fit.
const TASTE = /(?<![\w‹›])[A-Z][A-Z0-9#♭'’/-]*[A-Z0-9#♭↑↓](?:(?: \+ | )[A-Z0-9][A-Z0-9#♭'’/-]*[A-Z0-9#♭↑↓]?)*(?![\w])/g;
const tasten = (html) => html.replace(/>([^<]+)</g, (_, t) => '>' + t.replace(TASTE, '<span class="k">$&</span>') + '<');

const nr = (n) => String(n).padStart(2, '0');
const inhalt = kapitel
  .map((k) => `<li><a href="#${slug(k.titel)}"><span class="nr">${nr(k.nr)}</span><span>${esc(k.titel)}</span></a></li>`)
  .join('');
const text = kapitel
  .map((k) => `<section class="kapitel${k.nr === 21 ? ' aufgaben' : ''}" id="${slug(k.titel)}">
<p class="kopf">Chapter ${nr(k.nr)}</p><h2><span class="nr">${nr(k.nr)}</span> ${esc(k.titel)}</h2>
${block(k.zeilen, bildpfad)}</section>`)
  .join('\n');

const CSS = `
@font-face { font-family: Plex; src: url(${schrift('ibm-plex-sans', 'ibm-plex-sans-latin-400-normal.woff2')}); font-weight: 400; }
@font-face { font-family: Plex; src: url(${schrift('ibm-plex-sans', 'ibm-plex-sans-latin-400-italic.woff2')}); font-weight: 400; font-style: italic; }
@font-face { font-family: Plex; src: url(${schrift('ibm-plex-sans', 'ibm-plex-sans-latin-600-normal.woff2')}); font-weight: 600; }
@font-face { font-family: Martian; src: url(${schrift('martian-mono', 'martian-mono-latin-400-normal.woff2')}); font-weight: 400; }
@font-face { font-family: Martian; src: url(${schrift('martian-mono', 'martian-mono-latin-600-normal.woff2')}); font-weight: 600; }
:root { --papier: #ffffff; --text: #2a2c29; --graphit: #383a36; --leise: #6f6d66; --linie: #d9d4c9; --cognac: #9a6548;
  --cognac-hell: #efe4dc; --signal: #ff5a1f; }
@page { size: A5; margin: 15mm 13mm 16mm; }
* { box-sizing: border-box; }
html { background: var(--papier); }
body { margin: 0; font: 400 8.6pt/1.48 Plex, sans-serif; color: var(--text); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.k { font-family: Martian, monospace; font-size: 0.8em; letter-spacing: 0.01em; color: var(--graphit); }
strong .k, th .k { font-weight: 600; }
strong { font-weight: 600; }
a { color: inherit; text-decoration: none; }
p { margin: 0 0 2.2mm; }
ul { margin: 0 0 2.6mm; padding-left: 4mm; }
li { margin: 0 0 1.1mm; }
li::marker { color: var(--cognac); }
ul ul { margin-top: 1mm; }
code { font-family: Martian, monospace; font-size: 0.8em; }
h2 { font: 600 15pt/1.2 Plex, sans-serif; color: var(--graphit); margin: 0 0 4mm; padding-bottom: 2.5mm; border-bottom: 0.4mm solid var(--cognac); }
h2 .nr { font-family: Martian, monospace; color: var(--cognac); font-size: 0.8em; margin-right: 1.5mm; }
h3 { font: 600 9.8pt/1.3 Plex, sans-serif; color: var(--graphit); margin: 4.5mm 0 1.8mm; break-after: avoid; }
.kopf { font: 400 6.5pt/1 Martian, monospace; letter-spacing: 0.12em; text-transform: uppercase; color: var(--leise); margin: 0 0 2mm; }
.kapitel { break-before: page; }
blockquote { margin: 3mm 0; padding: 3mm 3.5mm; background: var(--cognac-hell); border-left: 0.8mm solid var(--cognac); }
blockquote p { margin: 0; }
table { width: 100%; border-collapse: collapse; margin: 1mm 0 3.5mm; font-size: 7.4pt; line-height: 1.38; }
caption { text-align: left; font-size: 7pt; color: var(--leise); margin-bottom: 1mm; }
th, td { overflow-wrap: anywhere; text-align: left; vertical-align: top; padding: 1.2mm 1.6mm 1.2mm 0; border-bottom: 0.2mm solid var(--linie); }
/* The first column holds names (TONE, DRUMS, START/STOP): it breaks between words only, so it takes its longest word. */
th:first-child, td:first-child { overflow-wrap: normal; }
thead th { font-weight: 600; color: var(--cognac); border-bottom: 0.35mm solid var(--cognac); font-size: 6.8pt; }
tbody th { font-weight: 600; }
tr { break-inside: avoid; }
figure { margin: 2mm 0 3.5mm; break-inside: avoid; }
figure img { display: block; width: 100%; border-radius: 1.2mm; }
figcaption { font-size: 7pt; color: var(--leise); margin-top: 1.2mm; }
.shots { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; margin: 2mm 0 3mm; }
.shots figure { margin: 0; }
section > figure:first-of-type img[src$="device.jpg"] { width: 46%; margin: 0 auto; }
.aufgaben li > strong:first-child { display: block; color: var(--graphit); }
.aufgaben li { margin-bottom: 2mm; break-inside: avoid; }
.aufgaben ul { padding-left: 0; list-style: none; }
/* Cover */
.titel { height: 172mm; padding: 10mm 0 0; display: flex; flex-direction: column; break-after: page; }
.titel .marke { width: 74mm; }
.titel .unter { font: 400 7.5pt/1 Martian, monospace; letter-spacing: 0.16em; color: var(--graphit); margin-top: 4mm; }
.titel h1 { font: 600 24pt/1.1 Plex, sans-serif; color: var(--graphit); margin: 14mm 0 0; }
.titel .strich { width: 12mm; height: 0.8mm; background: var(--signal); margin: 5mm 0; }
.titel .zeile { font-size: 8.6pt; color: var(--graphit); max-width: 90mm; }
.titel .fuss { margin-top: auto; font: 400 6.5pt/1.5 Martian, monospace; letter-spacing: 0.08em; color: var(--leise); }
/* Contents */
.vorne { break-after: page; }
.inhalt { list-style: none; padding: 0; margin: 0; columns: 2; column-gap: 6mm; }
.inhalt li { margin: 0 0 1.6mm; break-inside: avoid; }
.inhalt a { display: flex; gap: 2mm; }
.inhalt .nr { font-family: Martian, monospace; font-size: 0.82em; color: var(--cognac); min-width: 5mm; padding-top: 0.3mm; }
`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>TAKTKERN virtual groovebox — Manual</title>
<meta name="author" content="TAKTKERN"><meta name="subject" content="User manual of the TAKTKERN virtual groovebox app for iPhone and iPad">
<style>${CSS}</style></head><body>
<div class="titel"><img class="marke" src="${datei('docs/design/produktbibel/bilder/wortmarke-v1.svg')}" alt="TAKTKERN">
<p class="unter">VIRTUAL GROOVEBOX</p><h1>Manual</h1><div class="strich"></div>
<p class="zeile">Every key, pad, knob and list of the app, and a chapter of common tasks: How do I …?</p>
<p class="fuss">FOR IPHONE AND IPAD<br>VIEW › SETUP › MANUAL OPENS THIS FILE IN THE APP</p></div>
<div class="vorne"><h2>About this manual</h2>${tasten(block(vorspann, bildpfad))}
<h3>Contents</h3><ol class="inhalt">${inhalt}</ol></div>
${tasten(text)}
</body></html>`;

// Installed Google Chrome (channel 'chrome'): Playwright's own Chromium is not always downloaded on this Mac.
const browser = await chromium.launch({ channel: 'chrome' });
const seite = await browser.newPage();
const tmp = join(hier, '.handbuch-druck.html');
writeFileSync(tmp, html);
await seite.goto(pathToFileURL(tmp).href, { waitUntil: 'networkidle' });
await seite.evaluate(() => document.fonts.ready);
const pdf = await seite.pdf({
  format: 'A5',
  printBackground: true,
  preferCSSPageSize: true,
  outline: true,
  tagged: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: `<div style="width:100%;padding:0 13mm;font:6pt Menlo,monospace;letter-spacing:.08em;color:#6f6d66;display:flex;justify-content:space-between"><span>TAKTKERN MANUAL</span><span class="pageNumber"></span></div>`,
});
await browser.close();
if (!process.env.DRUCK_BEHALTEN) rmSync(tmp);
writeFileSync(join(hier, 'TAKTKERN-Manual.pdf'), pdf);
// Fingerprint: SHA-256 over these files (paths from the repo root, in this order), as app/src/handbuch.test.ts recomputes it.
// The images in bilder/ count too (taken by docs/design/website/manual-aufnahmen.mjs).
const QUELLEN = ['docs/handbuch/TAKTKERN-Manual.md', 'docs/handbuch/handbuch-html.mjs', 'docs/handbuch/pdf.mjs',
  ...readdirSync(join(hier, 'bilder')).sort().map((b) => `docs/handbuch/bilder/${b}`)];
const hash = createHash('sha256');
for (const q of QUELLEN) hash.update(readFileSync(join(repo, q)));
writeFileSync(join(hier, 'TAKTKERN-Manual.pdf.json'), JSON.stringify({ quellen: QUELLEN, sha256: hash.digest('hex') }, null, 2) + '\n');
console.log(`TAKTKERN-Manual.pdf: ${kapitel.length} chapters, ${(pdf.length / 1024).toFixed(0)} KB`);
