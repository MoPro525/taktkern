// Aussehen und Lage im Hochformat. Maßstab ist das Blender-Layout (Willi 2026-11-27: Regler über der Rad-Reihe; das
// Mockup v10 ist eingefrorene Herkunft und wird nirgends mehr gemessen):
//   1. Lage und Größe: Jedes Bedienstück steht, wo das Manifest der Gerätebilder es hinlegt (`app/src/geraet-hoch.json`,
//      erzeugt von `scripts/app-bilder-uebernehmen.mjs`), gemessen am Element, je Bauteil.
//   2. Aussehen: Die App in Grundstellung, ohne Live-Ebenen, gegen das Blender-Bild aus einem Stück
//      (`docs/design/app-bilder/bilder/referenz.png`), mittlere Abweichung je Bereich in Stufen von 255 wie
//      `docs/design/app-bilder/nachweis.mjs`.
// Bilder nach `nachweisOrdner('bildvergleich')` (`hilfe.ts`; FEHLER.md Nr. 56).
import { type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, bereit, nachweisOrdner, seasonUhrSetzen } from './hilfe';

const ZIEL = nachweisOrdner('bildvergleich');
const APP = 'http://localhost:1420/';
const REFERENZ = readFileSync(new URL('../../docs/design/app-bilder/bilder/referenz.png', import.meta.url)).toString('base64');
const GERAET = JSON.parse(readFileSync(new URL('../src/geraet-hoch.json', import.meta.url), 'utf8'));
const Z = JSON.parse(readFileSync(new URL('../../docs/design/app-bilder/zuordnung.json', import.meta.url), 'utf8'));

async function frisch(p: Page, url: string = APP) {
  // Lauf 10 (B18, FEHLER 68): Die App merkt sich Ansicht, Funktion und Cursor — jedes Bild beginnt ab leerer Ablage.
  await p.goto(url);
  await p.evaluate(() => localStorage.clear());
  await p.goto(url);
  await bereit(p);
  await p.waitForLoadState('networkidle');
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(1600); // Meldungen (1,4 s) abwarten
}

// ---------- 1. Lage und Größe gegen das Blender-Layout ----------
// Bauteil (Anfang der aria-Beschriftung) → Rechteck aus dem Manifest: Tasten liegen auf ihrer Kappe (`teil`), Regler,
// Rad, MASTER und der SEITE-Schieber auf ihrer Bedienfläche (`flaechen`).
const T1 = GERAET.teile, F1 = GERAET.flaechen;
const BAUTEILE: [string, number[]][] = [
  ['Play / Stop', T1.play.teil], ['Record', T1.rec.teil], ['Master volume', F1.master], ['Back', T1.zurueck.teil], ['Forward', T1.vor.teil],
  ['Set or load', T1.set.teil], ['Wheel:', F1.rad], ['PAGE slider', F1.seite],
  ['Knob 1', F1.regler[0]], ['Knob 2', F1.regler[1]], ['Knob 3', F1.regler[2]], ['Knob 4', F1.regler[3]],
];
const halbe = (r: number[]) => r.map((v) => Math.round(v * 2) / 2);

async function lagen(p: Page, namen: string[]) {
  return p.evaluate((namen) => {
    const alle = [...document.querySelectorAll('[aria-label]')];
    return Object.fromEntries(namen.map((n) => {
      const e = alle.find((x) => (x.getAttribute('aria-label') ?? '').startsWith(n));
      if (!e) return [n, null];
      // Verglichen wird die Fläche des Bauteils (bei einem Bedienstück sein Knopf).
      const b = (e.closest('button') ?? e).getBoundingClientRect();
      return [n, [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 2) / 2)];
    }));
  }, namen);
}

test('Lage und Größe der Bedienstücke wie im Blender-Layout', async ({ page }) => {
  await frisch(page);
  const a = await lagen(page, BAUTEILE.map((b) => b[0]));
  const abweichend = BAUTEILE.filter(([n, soll]) => JSON.stringify(halbe(soll)) !== JSON.stringify(a[n])).map(([n, soll]) => `${n}: Blender ${halbe(soll)} · App ${a[n]}`);
  expect(Object.values(a).every(Boolean)).toBe(true);
  expect(abweichend).toEqual([]);
  // Die Regler sitzen über der Rad-Reihe und berühren ihre Mulde nicht.
  for (const r of F1.regler) expect(r[1] + r[3]).toBeLessThanOrEqual(F1.rad[1]);
});

// ---------- 2. Aussehen gegen das Blender-Bild aus einem Stück ----------
test('Aussehen wie das Blender-Bild: Grundstellung ohne Live-Ebenen, Abweichung je Bauteil', async ({ browser, seasonUhr }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  await seasonUhrSetzen(ctx, seasonUhr); // nach der Season: SILVER wie die Referenz
  const p = await ctx.newPage();
  await frisch(p, APP);
  // Grundstellung der Referenz: Master Mitte, Regler auf 12 Uhr, Schieber in Stellung 0, SHIFT aus, nichts gedrückt.
  await p.evaluate(() => (globalThis as any).__groovebox.setState({ master: 50 }));
  // Live-Ebenen aus (Displayinhalt, Schrift, Leuchten) — sie stehen nicht im Blender-Bild.
  await p.addStyleTag({ content: '[data-zone="gehaeuse"] > :not([data-zone="front"]) * { visibility: hidden !important } [data-zone="led"], [data-zone="play-licht"] { display: none !important }' });
  await p.waitForTimeout(300);
  const helle = await p.evaluate(() => (globalThis as any).__groovebox.renderVals().pads.map((x: { bg: string }) => x.bg === 'hell'));
  const shot = await p.screenshot();
  mkdirSync(ZIEL, { recursive: true });
  writeFileSync(`${ZIEL}/aussehen-grundstellung.png`, shot);

  const T = Object.fromEntries(Z.teile.map((t: { id: string }) => [t.id, t]));
  // Gehäuse innen ohne Padfeld (die Pads tragen je Modus andere Farben), dazu jedes bewegliche Teil und die hellen Pads.
  const bereiche: Record<string, number[]> = { 'innen ohne Pads': [12, 12, 366, 570] };
  // Hotfix B42: Ein Teil wird nur über dem Padfeld gemessen (ab y 582, wie „innen ohne Pads“) — die SHIFT-Ebene reicht mit
  // dem Schatten des Hebels bis y 625 in die Pads, deren Farbe in der App je Modus anders ist als in der Referenz.
  const PADFELD = 582;
  for (const t of Z.teile) if (t.id !== 'gehaeuse' && t.id !== 'pad') bereiche[t.id] = [t.rect[0], t.rect[1], t.rect[2], Math.min(t.rect[3], PADFELD - t.rect[1])];
  // Pads nur auf der Kappe: Das Bildrechteck mit Schattenrand reicht 21 px ins Nachbarpad, das in der App oft eine andere
  // Farbe trägt als in der Referenz (dort alle hell).
  T.pad.positionen.forEach((q: number[], i: number) => {
    if (helle[i]) bereiche['pad-' + (i + 1)] = q;
  });
  const vergleich = await ctx.newPage();
  const mass = await vergleich.evaluate(async ({ a, b, bereiche }) => {
    const bild = (src: string) => new Promise<HTMLImageElement>((ok, fehler) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fehler; i.src = src; });
    const [ia, ib] = await Promise.all([bild('data:image/png;base64,' + a), bild('data:image/png;base64,' + b)]);
    const w = ib.naturalWidth, h = ib.naturalHeight, S = w / 390;
    const daten = (i: HTMLImageElement) => { const c = new OffscreenCanvas(w, h); const g = c.getContext('2d')!; g.drawImage(i, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    const da = daten(ia), db = daten(ib), aus: Record<string, number> = {};
    for (const [name, [x, y, bw, bh]] of Object.entries(bereiche)) {
      let summe = 0, n = 0;
      for (let yy = Math.round(y * S); yy < Math.round((y + bh) * S); yy++)
        for (let xx = Math.round(x * S); xx < Math.round((x + bw) * S); xx++) {
          const k = (yy * w + xx) * 4;
          summe += (Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2])) / 3;
          n++;
        }
      aus[name] = +(summe / n).toFixed(2);
    }
    return aus;
  }, { a: shot.toString('base64'), b: REFERENZ, bereiche });
  writeFileSync(`${ZIEL}/aussehen-abweichung.json`, JSON.stringify(mass, null, 2) + '\n');
  console.log(Object.entries(mass).map(([k, v]) => `${k} ${v}`).join(' · '));
  await ctx.close();
  // Grenzen aus dem Blender-Nachweis (README app-bilder: innen 2,1, Teile 0,8–3,0, Pads 2–16 bis 9) mit Spielraum
  // für das Zeichnen im Browser. Ein um 2 px verrücktes Teil liegt deutlich darüber (Gegenprobe im Protokoll Lauf 14).
  expect(Object.keys(mass).length).toBeGreaterThan(24); // es wurde wirklich gemessen (alle Teile + helle Pads)
  const zuViel = Object.entries(mass).filter(([k, v]) => v > (k.startsWith('pad-') ? 12 : 4)).map(([k, v]) => `${k}: ${v}`);
  expect(zuViel).toEqual([]);
});
