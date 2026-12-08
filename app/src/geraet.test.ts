// Lauf 14 (T2), breite Layouts (2026-10-28): Die Manifeste der Gerätebilder (`scripts/app-bilder-uebernehmen.mjs`) sind
// vollständig, passen zu den Werten der Bedienlogik, und jedes Fenster bekommt das passende Layout.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GERAETE, alleBilder, geraetIn, layoutFuer, masterBild, padSchriften, reglerBild, type Geraet, type LayoutName } from './geraet';
import { SKINS } from './design';
import { PAD } from './design';

const hier = dirname(fileURLToPath(import.meta.url));
const zuordnung = JSON.parse(readFileSync(join(hier, '../../docs/design/app-bilder/zuordnung.json'), 'utf8'));
const LAYOUTS = Object.values(GERAETE);

describe('Gerätebilder', () => {
  it('jedes Bild der Blender-Zuordnungen liegt in der App (hochkant 202 Bilder)', () => {
    expect(alleBilder('hoch').length).toBe(202); // F10: dazu das grüne und das rote Pad, je oben und gedrückt
    expect(zuordnung.teile.length).toBe(24); // Gehäuse, 4 Regler, Master, Rad, 2 Schieber, SHIFT, 13 Tasten, Pad
    for (const g of LAYOUTS) expect(alleBilder(g.name).filter((b) => !existsSync(join(hier, '../public', b))), g.name).toEqual([]);
  });

  it.skip('Skins (S3, S4): jeder Skin hat in jedem Layout dieselben Bilder, eigene Dateien unter geraet/<skin>/', () => {
    for (const g of LAYOUTS) {
      for (const skin of SKINS) {
        const bilder = alleBilder(g.name, skin);
        // XMAS hat am Rad 32 statt 8 Bilder (Zuckerstangen-Streifen), sonst dieselben wie SILVER.
        const mehrAmRad = geraetIn(g.name, skin).rad.bilder.length - g.rad.bilder.length;
        expect(mehrAmRad, `${skin} ${g.name}`).toBe(skin === 'xmas' ? 24 : 0);
        expect(bilder.length, `${skin} ${g.name}`).toBe(alleBilder(g.name).length + mehrAmRad);
        if (skin !== SKINS[0]) expect(bilder.every((b) => b.startsWith(`geraet/${skin}/`))).toBe(true);
        expect(bilder.filter((b) => !existsSync(join(hier, '../public', b))), `${skin} ${g.name}`).toEqual([]);
        expect(geraetIn(g.name, skin).flaechen).toEqual(g.flaechen);
        // Das Rad läuft in jedem Skin gleich schnell unter dem Finger: gleicher Weg je Bild.
        const rad = geraetIn(g.name, skin).rad;
        expect(rad.rillenabstandPx / rad.bilder.length, `${skin} ${g.name}`).toBeCloseTo(g.rad.rillenabstandPx / g.rad.bilder.length, 9);
        expect(new Set(rad.bilder).size, `${skin} ${g.name}`).toBe(rad.bilder.length);
      }
    }
  });

  it('Endlos-Regler: 24 Bilder, eins je Raste (15°), auch über eine Umdrehung hinaus', () => {
    for (const g of LAYOUTS) for (const r of g.regler) expect(r.bilder.length).toBe(24);
    expect(reglerBild(0)).toBe(0);
    expect(reglerBild(15)).toBe(1);
    expect(reglerBild(345)).toBe(23);
    expect(reglerBild(360)).toBe(0);
    expect(reglerBild(-15)).toBe(23);
  });

  it('Master: 55 Bilder über den ganzen Wertebereich 0 … 100, ohne Lücke am Rand', () => {
    for (const g of LAYOUTS) expect(g.master.bilder.length).toBe(55);
    const benutzt = new Set(Array.from({ length: 101 }, (_, w) => masterBild(w)));
    expect(Math.min(...benutzt)).toBe(0);
    expect(Math.max(...benutzt)).toBe(54);
  });

  it('Schieber: Stellungen wie die Logik (ANSICHT 5, SEITE 6), Pads: 16 Plätze, Leuchten für alle 8 Funktionstasten', () => {
    for (const g of LAYOUTS) {
      expect(g.ansicht.stopps.length, g.name).toBe(5);
      expect(g.seite.stopps.length, g.name).toBe(6);
      expect(g.pad.positionen.length, g.name).toBe(16);
      expect(Object.keys(g.leds).sort(), g.name).toEqual(['akkord', 'bearbeiten', 'drums', 'fx', 'mix', 'sound', 'spiel', 'stumm']);
      for (const f of Object.values(PAD)) expect(g.pad.zustaende[f], g.name).toBeTruthy();
    }
  });
});

describe('Layouts', () => {
  it('jedes Fenster bekommt das Layout mit dem nächsten Seitenverhältnis', () => {
    expect(layoutFuer(393, 852)).toBe('hoch'); // iPhone hochkant
    expect(layoutFuer(852, 393)).toBe('quer'); // iPhone quer
    expect(layoutFuer(667, 375)).toBe('quer'); // iPhone SE quer
    expect(layoutFuer(1194, 834)).toBe('ipadQuer');
    expect(layoutFuer(1366, 1024)).toBe('ipadQuer');
    expect(layoutFuer(834, 1194)).toBe('ipadHoch');
    expect(layoutFuer(744, 1133)).toBe('ipadHoch'); // iPad mini hoch
    expect(layoutFuer(390, 844)).toBe('hoch');
  });

  /** Alle Bedienflächen eines Layouts mit Namen. */
  const flaechen = (g: Geraet): [string, number[]][] => [
    ...Object.entries(g.tasten).map(([id, t]): [string, number[]] => [id, t.teil]),
    ['shift', g.shift.teil], ['kopf', g.flaechen.kopf], ['master', g.flaechen.master], ['ansicht', g.flaechen.ansicht],
    ['seite', g.flaechen.seite], ['display', g.flaechen.display], ['rad', g.flaechen.rad],
    ...g.flaechen.regler.map((r, i): [string, number[]] => ['regler ' + (i + 1), r]),
    ...g.pad.positionen.map((r, i): [string, number[]] => ['pad ' + (i + 1), r]),
  ];

  it('jede Bedienfläche liegt in der Front, keine überdeckt eine andere', () => {
    for (const g of LAYOUTS) {
      const liste = flaechen(g);
      const aussen = liste.filter(([, [x, y, w, h]]) => x < 0 || y < 0 || x + w > g.breite + 0.01 || y + h > g.hoehe + 0.01).map(([n]) => n);
      expect(aussen, g.name).toEqual([]);
      const ueber: string[] = [];
      liste.forEach(([a, [ax, ay, aw, ah]], i) => liste.slice(i + 1).forEach(([b, [bx, by, bw, bh]]) => {
        if (Math.min(ax + aw, bx + bw) - Math.max(ax, bx) > 0.5 && Math.min(ay + ah, by + bh) - Math.max(ay, by) > 0.5) ueber.push(`${a} / ${b}`);
      }));
      expect(ueber, g.name).toEqual([]);
    }
  });
});

// Fix iPad (Willi 2026-11-16): „ENVELOPE“ und „GRANULAR“ brachen auf den schmaleren iPad-Pads mitten im Wort um.
describe('Pad-Namen brechen in keinem Layout mitten im Wort um', () => {
  const MODI = ['spiel', 'spuren', 'akkord', 'tonart', 'teil', 'bearbeiten', 'song', 'stumm', 'solo', 'step', 'kit', 'spurfx', 'fx', 'sound', 'formen', 'mix', 'master'];
  const passt = (main: unknown, size: number, breite: number) =>
    // Gemessene Breite von Martian Mono (0,70 em) plus 2 px Luft.
    Math.max(0, ...String(main ?? '').split(/[\s-]+/).map((w) => [...w].length)) * 0.7 * size <= breite - 14 - 2;

  it('jede Seite (mit und ohne SHIFT, jede SOUND-Kategorie) in jedem Layout: das längste Wort passt in sein Pad', async () => {
    const { Maschine } = await import('./logik/maschine');
    const fehler: string[] = [];
    for (const g of LAYOUTS) {
      const breiten = g.pad.positionen.map((p) => p[2]);
      for (const padMode of MODI) {
        for (const shift of [false, true]) {
          for (const cat of padMode === 'sound' ? [0, 1, 2, 3, 4, 5, 6, 7] : [0]) {
            const m = new Maschine({ spurFx: () => ['Presence', 'De-Ess', 'Reverb Throw'] });
            m.setState({ padMode, shift, cat, view: 'spur', sel: 9 });
            const pads = m.renderVals().pads as { main?: unknown; size: number }[];
            const schrift = padSchriften(pads, breiten);
            pads.forEach((p, i) => {
              if (!passt(p.main, schrift[i], breiten[i])) fehler.push(`${g.name} ${padMode}${shift ? '+SHIFT' : ''} cat ${cat}: „${p.main}“ ${schrift[i]} px`);
            });
          }
        }
      }
    }
    expect(fehler).toEqual([]);
  });

  // F3 (2026-11-27): Im iPad quer liegt die Anzeige wie im Hochformat, die Pads sind breiter als vorher — 9,5 statt 8,5 px.
  it('SHAPE: im iPad quer alle Namen der Seite einheitlich 9,5 px, hochkant unverändert 10 px', async () => {
    const { Maschine } = await import('./logik/maschine');
    const m = new Maschine({});
    m.setState({ padMode: 'formen', view: 'spur', sel: 9 });
    const pads = m.renderVals().pads as { main?: unknown; size: number }[];
    const namen = (l: LayoutName) => {
      const s = padSchriften(pads, GERAETE[l].pad.positionen.map((p) => p[2]));
      return [...new Set(pads.map((p, i) => [p.size, s[i]]).filter(([a]) => a === 10).map(([, b]) => b))];
    };
    expect(pads.map((p) => p.main)).toContain('ENVELOPE');
    expect(namen('hoch')).toEqual([10]);
    expect(namen('ipadQuer')).toEqual([9.5]);
  });

  it('Ein eigener Name, der auch geschrumpft nicht passt, bricht weiter um und lässt die anderen Pads in Ruhe', () => {
    const pads = [{ main: 'VERYLONGNAME', size: 9 }, { main: 'KICK', size: 9 }];
    expect(padSchriften(pads, [64.5, 64.5])).toEqual([9, 9]);
  });
});
