// Gerätebilder aus Blender in die App übernehmen (Lauf 14, T2; breite Layouts 2026-10-28). Liest
// docs/design/app-bilder/zuordnung.json (iPhone hochkant) und jede zuordnung-<layout>.json (breite Layouts), kopiert die
// Bilder nach app/public/geraet/ (Layouts in Unterordnern) und schreibt je Layout ein Manifest app/src/geraet-<layout>.json
// mit Rechtecken, Dateien, Zuständen, Live-Ebenen und den Bedienflächen (`flaechen`). Rendert Blender nach, genügt ein
// erneuter Aufruf: node scripts/app-bilder-uebernehmen.mjs
// Bilder, die in keiner Zuordnung mehr stehen, fliegen aus app/public/geraet/ (der Ordner gehört nur diesem Werkzeug).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const quelle = join(repo, 'docs/design/app-bilder');
const zielWurzel = join(repo, 'app/public/geraet');
const lies = (datei) => JSON.parse(readFileSync(join(quelle, datei), 'utf8'));

const LAYOUTS = ['hoch', ...readdirSync(quelle).filter((n) => /^zuordnung-\w+\.json$/.test(n)).map((n) => n.slice(10, -5))];
// Regler, Master und Rad sind in allen Layouts so groß wie im Hochformat; ihre Bilder kommen aus dem Hochformat.
const AUS_HOCH = ['regler-1', 'regler-2', 'regler-3', 'regler-4', 'master', 'auswahlrad'];
const r2 = (v) => Math.round(v * 100) / 100;
const verschoben = (rect, dx, dy) => [r2(rect[0] + dx), r2(rect[1] + dy), rect[2], rect[3]];

const kopiert = new Set();
/** App-Name → Quelldatei der Hauptvariante (für die Skins, die dieselben Dateien aus ihrem Render-Ordner liefern). */
const quellen = new Map();
// Skins S1–S6 (Willi 2026-10-30): App-Ordner → Render-Ordner unter docs/design/app-bilder/bilder/ (Werte in
// docs/design/produktbibel/farbvarianten.py). SILVER ist die Hauptvariante und liegt direkt in app/public/geraet/.
// BUTTER und SAGE sind entfallen (Willi 2026-11-29, XMAS-Update 1.2.0). XMAS (Entwurf „Tannenbaum“,
// docs/design/xmas-skin/xmas_tanne.py): `radBilder` = eigene Länge der Rad-Bildfolge, weil die Zuckerstangen-Streifen
// des Rads sich erst nach 4 Rillen wiederholen (32 Bilder statt 8, gleicher Schritt von 1/8 Rille).
const SKINS = { xmas: { ordner: '04-xmas', radBilder: 32 } };
const hoch = lies('zuordnung.json');
const hochTeile = Object.fromEntries(hoch.teile.map((t) => [t.id, t]));

function uebernehmen(layout) {
  const Z = layout === 'hoch' ? hoch : lies(`zuordnung-${layout}.json`);
  const unter = layout === 'hoch' ? '' : layout + '/';
  mkdirSync(join(zielWurzel, unter), { recursive: true });
  /** Bild kopieren und seine Adresse in der App liefern (relativ, weil die App auch aus dem Bündel läuft). */
  const bild = (datei, ordner = unter) => {
    const von = join(quelle, datei);
    if (!existsSync(von)) throw new Error(`Bild fehlt: ${von}`);
    const name = ordner + basename(datei);
    copyFileSync(von, join(zielWurzel, name));
    kopiert.add(name);
    quellen.set(name, datei);
    return `geraet/${name}`;
  };
  const reihe = (muster, n, ordner) => Array.from({ length: n }, (_, i) => bild(muster.replace('{nn}', String(i).padStart(2, '0')), ordner));
  const zustaende = (z) => Object.fromEntries(Object.entries(z).map(([k, v]) => [k, typeof v === 'string' ? bild(v) : zustaende(v)]));

  const teile = {};
  for (const t of Z.teile) {
    const { id, datei, zustaende: zu, bilder: anzahl, messung: _m, inhalt: _i, ebene: _e, ...rest } = t;
    const eintrag = { ...rest };
    if (layout !== 'hoch' && AUS_HOCH.includes(id)) {
      // Gleiches Bild wie im Hochformat, verschoben um den Abstand der Drehpunkte (bzw. der Rad-Mulden).
      const h = hochTeile[id];
      const [dx, dy] = h.drehpunkt ? [t.drehpunkt.x - h.drehpunkt.x, t.drehpunkt.y - h.drehpunkt.y] : [t.teil[0] - h.teil[0], t.teil[1] - h.teil[1]];
      Object.assign(eintrag, { rect: verschoben(h.rect, dx, dy), teil: verschoben(h.teil, dx, dy) });
      eintrag.bilder = reihe(h.datei, h.bilder, '');
    } else if (anzahl) eintrag.bilder = reihe(datei, anzahl);
    else if (zu) eintrag.zustaende = zustaende(zu);
    else eintrag.datei = bild(datei);
    teile[id] = eintrag;
  }
  const [breite, hoehe] = Z.flaeche ?? [390, 844];
  const manifest = {
    quelle: `docs/design/app-bilder/${layout === 'hoch' ? 'zuordnung' : 'zuordnung-' + layout}.json (scripts/app-bilder-uebernehmen.mjs)`,
    layout, flaeche: [r2(breite), r2(hoehe)], massstab: Z.massstab, teile, live: Z.live, flaechen: flaechen(layout, teile, Z.live),
  };
  writeFileSync(join(repo, `app/src/geraet-${layout}.json`), JSON.stringify(manifest, null, 2) + '\n');
}

/** Bedienflächen (Rechtecke der unsichtbaren Tasten, Schieber und Regler) in App-Pixeln des Layouts. Hochkant genau wie
 * bisher (Mockup v10); in den breiten Layouts nach denselben Abständen zu Drehpunkt, Rast und Kappe. */
function flaechen(layout, T, live) {
  // Jeder Regler sitzt unter seiner Wertespalte (neues Layout 2026-11-27), die Abstände sind darum ungleich und teils
  // enger als die Fläche breit ist: Nachbarn teilen sich den Raum an der Mitte zwischen ihren Drehpunkten.
  const dreh = [1, 2, 3, 4].map((i) => T['regler-' + i].drehpunkt);
  const regler = dreh.map((d, i) => {
    const links = Math.max(d.x - 35.25, i ? (dreh[i - 1].x + d.x) / 2 : -Infinity);
    const rechts = Math.min(d.x + 35.25, i < 3 ? (d.x + dreh[i + 1].x) / 2 : Infinity);
    return [r2(links), r2(d.y - 23.91), r2(rechts - links), 50];
  });
  const m = T.master.drehpunkt;
  const lautsprecher = live.lautsprecher ?? [341, 56, 38, 43];
  /** Schieber: ein Band je Stellung, Stellung i liegt in der Mitte von Band i (Bedienstueck.tsx, absolut()). */
  const schieber = (f) => {
    const n = f.stopps.length, s = (f.stopps[n - 1] - f.stopps[0]) / (n - 1);
    if (f.achse === 'x') return [r2(f.stopps[0] - s / 2), r2(f.quer - 12), r2(n * s), 20];
    const quer = f.quer ?? 24;
    return [r2((f.richtung ?? 1) > 0 ? quer - 10 : quer - 52), r2(f.stopps[0] - s / 2), 62, r2(n * s)];
  };
  const hochkant = layout === 'hoch';
  return {
    kopf: live.displays.kopf,
    master: [r2(m.x - 20), r2(m.y - 21), 40, 46],
    gitter: [r2(lautsprecher[0] + 5), lautsprecher[1], 30, 42],
    // Hochkant liegen die Schieber seit Mockup v10 fest (ANSICHT 260 lang, SEITE gedreht 100 × 62).
    ansicht: hochkant ? [63.31, 108, 260, 20] : schieber(T['fader-ansicht']),
    seite: hochkant ? [14, 394.5, 62, 100] : schieber({ quer: 24, ...T['fader-seite'] }),
    display: live.displays.haupt,
    rad: T.auswahlrad.teil,
    regler,
  };
}

for (const l of LAYOUTS) uebernehmen(l);

/** Skins: dieselben Dateien aus bilder/<render-ordner>/… nach app/public/geraet/<skin>/…; ein unvollständiger Skin
 * bricht ab, damit nie ein halber Skin in die App kommt; ein noch nicht gerenderter wird ausgelassen. */
const skinDaten = {};
for (const [skin, { ordner, radBilder }] of Object.entries(SKINS)) {
  if (!existsSync(join(quelle, 'bilder', ordner))) { console.warn(`Skin ${skin}: noch nicht gerendert, ausgelassen`); continue; }
  const paare = [...quellen].map(([name, datei]) => [join(quelle, datei.replace(/^bilder\//, `bilder/${ordner}/`)), `${skin}/${name}`]);
  if (radBilder) {
    // Längere Bildfolge am Rad: die Bilder über die der Hauptvariante hinaus, aus dem Hochformat wie alle Rad-Bilder.
    const muster = hochTeile.auswahlrad.datei.replace(/^bilder\//, `bilder/${ordner}/`);
    for (let i = hochTeile.auswahlrad.bilder; i < radBilder; i++) {
      const datei = muster.replace('{nn}', String(i).padStart(2, '0'));
      paare.push([join(quelle, datei), `${skin}/${basename(datei)}`]);
    }
    skinDaten[skin] = { radBilder };
  }
  const fehlt = paare.filter(([von]) => !existsSync(von)).map(([von]) => relative(quelle, von));
  if (fehlt.length) throw new Error(`Skin ${skin} unvollständig (${fehlt.length} Bilder fehlen), z. B. ${fehlt.slice(0, 3).join(', ')}`);
  for (const [von, name] of paare) {
    mkdirSync(dirname(join(zielWurzel, name)), { recursive: true });
    copyFileSync(von, join(zielWurzel, name));
    kopiert.add(name);
  }
}
/** Alles unter app/public/geraet/, was keine Zuordnung mehr nennt, entfernen. */
const aufraeumen = (ordner) => {
  for (const name of readdirSync(ordner)) {
    const pfad = join(ordner, name), rel = relative(zielWurzel, pfad);
    if (statSync(pfad).isDirectory()) { aufraeumen(pfad); if (!readdirSync(pfad).length) rmSync(pfad, { recursive: true }); }
    else if (!kopiert.has(rel)) rmSync(pfad);
  }
};
aufraeumen(zielWurzel);
if (existsSync(join(repo, 'app/src/geraet.json'))) rmSync(join(repo, 'app/src/geraet.json'));
// Was ein Skin über die Bilder hinaus anders hat als die Hauptvariante (geraet.ts liest es).
writeFileSync(join(repo, 'app/src/geraet-skins.json'), JSON.stringify(skinDaten, null, 2) + '\n');
console.log(`${kopiert.size} Bilder → app/public/geraet/, Manifeste → app/src/geraet-{${LAYOUTS.join(',')}}.json`);
