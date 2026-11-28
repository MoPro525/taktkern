// Übergabe-Regel 1: Design-Werte stehen nur in `design.ts`. Seit Lauf 14 (B32) kommt das Aussehen des Geräts aus
// Blender; die früheren Prüfungen „jede Farbe und jede Stilangabe des Mockups v10 Zeichen für Zeichen“ entfallen darum
// (FEHLER F3: gewollte Abweichung, im selben Commit mit Grund). Die Displays tragen weiter die v10-Farben — das prüft der
// Test „Display-Farben wie Mockup v10“ unten. Positionen und Maße der Bedienflächen bleiben wie v10 (`bildvergleich`,
// `gehaeuse-fest`).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { F, GLOBAL_CSS, GRAVUR, PAD, SKIN_FARBEN, SKINS, STIL, css } from './design';
import { GERAETE } from './geraet';

const hier = dirname(fileURLToPath(import.meta.url));
const MOCKUP = join(hier, '../../docs/design/mockup-v10/Maschine-v10.dc.html');
const quelle = readFileSync(MOCKUP, 'utf8');
const FARBE = /#[0-9A-Fa-f]{6}\b|rgba\([^)]*\)/g;

describe('Design-Datei', () => {
  it('nennt jede Farbe nur einmal', () => {
    const werte = Object.values(F).map((f) => f.toUpperCase());
    expect(new Set(werte).size).toBe(werte.length);
  });

  it('übernimmt den Stil-Block des Mockups', () => {
    const block = quelle.match(/<style>([\s\S]*?)<\/style>/)?.[1].trim() ?? '';
    expect(GLOBAL_CSS.trim()).toBe(block);
  });

  // Gegenprüfung Lauf 14, Befund 3: Displays bleiben wie heute (Regel A3) — jede Farbe außer den neuen des Laufs 14 steht
  // genau so im Mockup v10.
  it('Display-Farben wie Mockup v10', () => {
    // Akzent und Leuchte sind seit den Skins CSS-Variablen; der Akzent von SILVER ist das v10-Orange.
    const NEU_LAUF14 = ['graphit', 'led', 'ledRot', 'akzent'];
    const fehlt = Object.entries(F).filter(([k, f]) => !NEU_LAUF14.includes(k) && !quelle.toUpperCase().includes(f.toUpperCase())).map(([k]) => k);
    expect(fehlt).toEqual([]);
    expect(quelle.toUpperCase()).toContain(SKIN_FARBEN.silver['--akzent']);
  });

  it('jeder Skin setzt jede CSS-Variable, die design.ts liest (Regeln S1–S6)', () => {
    const eigen = readFileSync(join(hier, 'design.ts'), 'utf8');
    const gelesen = [...new Set([...eigen.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]))].filter((v) => !v.includes('$'));
    const gravuren = Object.keys(GRAVUR).flatMap((f) => [`--gravur-${f}`, `--gravur-${f}-kante`]);
    for (const skin of SKINS) {
      expect(Object.keys(SKIN_FARBEN[skin]).sort(), skin).toEqual([...new Set([...gelesen, ...gravuren])].sort());
    }
  });

  // Befund 10: derselbe Graphit-Ton an allen vier Stellen (Rand, Seite, Tauri-Fenster, Startbildschirm).
  it('Graphit überall gleich: design.ts, index.html, tauri.conf.json, LaunchScreen.storyboard', () => {
    const lies = (p: string) => readFileSync(join(hier, p), 'utf8');
    expect(lies('../index.html')).toContain(F.graphit);
    expect(JSON.parse(lies('../src-tauri/tauri.conf.json')).app.windows[0].backgroundColor).toBe(F.graphit);
    const m = lies('../src-tauri/gen/apple/LaunchScreen.storyboard').match(/key="backgroundColor" red="([\d.]+)" green="([\d.]+)" blue="([\d.]+)"/);
    const hex = '#' + m!.slice(1).map((x) => Math.round(Number(x) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
    expect(hex).toBe(F.graphit.toUpperCase());
  });

  it('jede Pad-Farbe der Logik hat in jedem Layout ein Bild und eine Gravur (Lauf 14, C11)', () => {
    for (const farbe of new Set(Object.values(PAD))) {
      for (const g of Object.values(GERAETE)) expect(g.pad.zustaende[farbe], `${g.name} ${farbe}`).toMatchObject({ oben: expect.any(String), gedrueckt: expect.any(String) });
      expect(GRAVUR[farbe], farbe).toContain('text-shadow');
    }
  });
});

describe('App nutzt nur die Design-Datei', () => {
  function dateien(ordner: string): string[] {
    return readdirSync(ordner).flatMap((n) => {
      const p = join(ordner, n);
      if (statSync(p).isDirectory()) return dateien(p);
      return /\.(ts|tsx|js|jsx|css)$/.test(n) && !/\.test\.ts$/.test(n) && n !== 'design.ts' ? [p] : [];
    });
  }

  it('keine Farbangabe außerhalb von design.ts', () => {
    const treffer = dateien(hier).flatMap((p) =>
      (readFileSync(p, 'utf8').match(FARBE) ?? []).map((f) => `${p.slice(hier.length + 1)}: ${f}`),
    );
    expect(treffer).toEqual([]);
  });
});

describe('css()', () => {
  it('füllt Platzhalter und wandelt in ein React-Stilobjekt', () => {
    expect(css(STIL.padHauptFest, { pad: { size: 9 } })).toMatchObject({ fontSize: '9px', fontWeight: '600' });
  });

  it('übernimmt die letzte von zwei gleichen Angaben wie der Browser', () => {
    expect(css(STIL.taktNummer, { row: { numColor: F.akzent } }).letterSpacing).toBe('0');
  });

  it('schreibt Hersteller-Präfixe so, wie React sie erwartet', () => {
    expect(css(STIL.padFest).WebkitUserSelect).toBe('none');
  });
});
