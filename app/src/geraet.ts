// Gerätebilder aus Blender (Lauf 14, B32; breite Layouts 2026-10-28): je Layout ein Manifest `geraet-<layout>.json` aus
// `scripts/app-bilder-uebernehmen.mjs`, Bilder in `public/geraet/`. Alle Angaben in App-Pixeln der Front des Layouts;
// Bildpixel (0,0) = App-Punkt rect.x/rect.y. Hochkant ist die Front 390×844, die breiten Layouts sind größer, ihre Teile
// aber gleich groß (Regeln in docs/design/breite-layouts/README.md).
// Skins (Willi 2026-10-30, S1–S6): weitere Skins liegen mit denselben Namen und Maßen in `public/geraet/<skin>/`
// (BUTTER und SAGE sind mit 1.2.0 entfallen, XMAS ist dazugekommen). Was ein Skin außer den Bildern anders hat, steht
// in `geraet-skins.json` (ebenfalls aus dem Übernahme-Skript): XMAS hat am Rad 32 statt 8 Bilder.
import { createContext, useContext } from 'react';
import { SKINS, type Skin } from './design';
import hoch from './geraet-hoch.json';
import quer from './geraet-quer.json';
import ipadQuer from './geraet-ipadQuer.json';
import ipadHoch from './geraet-ipadHoch.json';
import skinDaten from './geraet-skins.json';

/** x, y, Breite, Höhe */
type Rechteck = number[];
interface Taste { rect: Rechteck; teil: Rechteck; gedruecktSkalierung: number; zustaende: { oben: string; gedrueckt: string } }
/** `quer` = Mitte der Schiene quer zur Achse, `teil` = der Griff in Stellung 0 (beides aus dem Blender-Layout). */
interface Schieber { rect: Rechteck; datei: string; stopps: number[]; achse: 'x' | 'y'; quer: number; teil: Rechteck }
export type PadFarbe = 'dunkel' | 'hell' | 'hellorange' | 'orange' | 'gruen' | 'rot';
export type LayoutName = 'hoch' | 'quer' | 'ipadQuer' | 'ipadHoch';

/* eslint-disable @typescript-eslint/no-explicit-any */
function geraet(m: any) {
  const T = m.teile;
  return {
    name: m.layout as LayoutName,
    breite: m.flaeche[0] as number,
    hoehe: m.flaeche[1] as number,
    gehaeuse: T.gehaeuse as { rect: Rechteck; datei: string },
    regler: [T['regler-1'], T['regler-2'], T['regler-3'], T['regler-4']] as { rect: Rechteck; bilder: string[] }[],
    master: T.master as { rect: Rechteck; bilder: string[] },
    rad: T.auswahlrad as { rect: Rechteck; bilder: string[]; rillenabstandPx: number },
    ansicht: T['fader-ansicht'] as Schieber,
    seite: T['fader-seite'] as Schieber,
    shift: T.shift as { rect: Rechteck; teil: Rechteck; zustaende: { aus: string; an: string } },
    tasten: {
      play: T.play, rec: T.rec, zurueck: T.zurueck, vor: T.vor, set: T.set,
      spiel: T.spiel, akkord: T.akkord, bearbeiten: T.bearbeiten, stumm: T.stumm, drums: T.drums, fx: T.fx, sound: T.sound, mix: T.mix,
    } as Record<string, Taste>,
    pad: T.pad as {
      rect: Rechteck; positionen: Rechteck[]; gedruecktSkalierung: number;
      zustaende: Record<PadFarbe, { oben: string; gedrueckt: string }>;
    },
    /** Live-Ebenen über den Bildern: Displayflächen, LED-Mitten (Funktionstasten), REC-LED. */
    displays: m.live.displays as { kopf: Rechteck; haupt: Rechteck },
    leds: m.live.leds as Record<string, number[]>,
    recLed: m.live.rec_led as number[],
    /** Bedienflächen der unsichtbaren Tasten, Schieber und Regler (Maschine.tsx). */
    flaechen: m.flaechen as {
      kopf: Rechteck; master: Rechteck; gitter: Rechteck; ansicht: Rechteck; seite: Rechteck; display: Rechteck; rad: Rechteck; regler: Rechteck[];
    },
    /** PLAY-Symbol (Dreieck, Spitze rechts) relativ zur Kappe der PLAY-Taste — im Bild gemessen (Lauf 14, T6); die
     * Kappe ist in allen Layouts 44 × 42 wie hochkant. */
    playSymbol: [17.7, 15.7, 9.6, 9.6],
    /** Rohmanifest (alle Teile) für Prüfungen. */
    teile: T as Record<string, unknown>,
  };
}
export type Geraet = ReturnType<typeof geraet>;

const MANIFESTE: Record<LayoutName, unknown> = { hoch, quer, ipadQuer, ipadHoch };

/** Bildpfade eines Manifests für einen Skin: SILVER liegt in `geraet/`, die anderen in `geraet/<skin>/`. */
function imSkin(x: unknown, skin: Skin): unknown {
  if (typeof x === 'string') return skin !== SKINS[0] && x.startsWith('geraet/') ? `geraet/${skin}/` + x.slice(7) : x;
  if (Array.isArray(x)) return x.map((y) => imSkin(y, skin));
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, imSkin(y, skin)]));
  return x;
}

/** Skins mit längerer Bildfolge am Rad (XMAS: Zuckerstangen-Streifen, die sich erst nach 4 Rillen wiederholen): mehr
 * Bilder bei gleichem Schritt je Bild, darum wächst der Weg einer Bildfolge (`rillenabstandPx`) im selben Maß. */
function mitRad(m: any, skin: Skin) {
  const n = (skinDaten as Record<string, { radBilder?: number }>)[skin]?.radBilder;
  const rad = m.teile.auswahlrad;
  if (!n || n === rad.bilder.length) return m;
  const bilder = Array.from({ length: n }, (_, i) => rad.bilder[0].replace(/\d+(?=\.png$)/, String(i).padStart(2, '0')));
  return { ...m, teile: { ...m.teile, auswahlrad: { ...rad, bilder, rillenabstandPx: rad.rillenabstandPx * n / rad.bilder.length } } };
}

const IM_SKIN = Object.fromEntries(SKINS.map((skin) => [skin, Object.fromEntries(
  Object.entries(MANIFESTE).map(([name, m]) => [name, geraet(mitRad(imSkin(m, skin), skin))]),
)])) as Record<Skin, Record<LayoutName, Geraet>>;

/** Das Gerät in einem Layout und Skin (gleiche Maße in allen Skins, nur andere Bilder). */
export const geraetIn = (layout: LayoutName, skin: Skin) => IM_SKIN[skin][layout];

/** Maße und Bilder der Layouts in SILVER (Maße gelten für alle Skins). */
export const GERAETE: Record<LayoutName, Geraet> = IM_SKIN[SKINS[0]];

/** Das Layout, dessen Front dem Fenster im Seitenverhältnis am nächsten kommt (iPadOS 26: jedes Fenster frei skalierbar,
 * TN3192). Gleich weit entfernt: das kleinere Seitenverhältnis. */
export function layoutFuer(breite: number, hoehe: number): LayoutName {
  const fenster = Math.log(breite / hoehe);
  let beste: LayoutName = 'hoch';
  for (const g of Object.values(GERAETE)) {
    if (Math.abs(Math.log(g.breite / g.hoehe) - fenster) < Math.abs(Math.log(GERAETE[beste].breite / GERAETE[beste].hoehe) - fenster)) beste = g.name;
  }
  return beste;
}

/** Zeichenbreite von Martian Mono (Gewicht 600) in em: gemessen 0,70 bei 8–12 px (2026-11-16, geladene Schrift; die
 * Ersatzschrift vor dem Laden hat 0,60), mit etwas Reserve für die Rundung am Gerät. */
const MONO_BREITE = 0.72;
/** Innenabstand eines Pads links plus rechts (`STIL.padFest`: padding 6px 7px). */
const PAD_INNEN = 14;
/** So weit (Anteil der Grundgröße, mindestens 7 px) darf die Schrift höchstens schrumpfen — genug für „MAXIMIZER“ auf
 * dem iPad quer (7,5 px), zu wenig für eigene Namen mit 12 Zeichen (die brechen zweizeilig um). */
const SCHRIFT_MIN_ANTEIL = 0.75;
const SCHRIFT_MIN_PX = 7;

/** Schriftgröße jedes Pad-Namens im Layout (Fix iPad, Willi 2026-11-16: „ENVELOPE“ und „GRANULAR“ brachen auf den
 * schmaleren iPad-Pads mitten im Wort um). Ein Wort bricht nie mitten durch: Passt das längste Wort eines Namens nicht
 * in die Innenbreite seines Pads, werden alle Pads derselben Grundgröße so weit kleiner, dass es passt — gleich große
 * Namen bleiben gleich groß. Höchstens bis `SCHRIFT_MIN_ANTEIL` der Grundgröße; ein Name, der auch dann nicht passt
 * (eigene Namen mit 12 Zeichen), bricht weiter zweizeilig um und lässt die anderen in Ruhe. `breiten` in App-px. */
export function padSchriften(pads: { main?: unknown; size: number }[], breiten: number[]): number[] {
  const passt = new Map<number, number>();
  pads.forEach((p, i) => {
    const wort = Math.max(0, ...String(p.main ?? '').split(/[\s-]+/).map((w) => [...w].length));
    if (!wort || breiten[i] === undefined) return;
    const max = (breiten[i] - PAD_INNEN) / (wort * MONO_BREITE);
    if (max >= p.size || max < Math.max(SCHRIFT_MIN_PX, p.size * SCHRIFT_MIN_ANTEIL)) return;
    passt.set(p.size, Math.min(passt.get(p.size) ?? p.size, max));
  });
  return pads.map((p) => {
    const max = passt.get(p.size);
    return max === undefined ? p.size : Math.floor(max * 2) / 2;
  });
}

/** Funktionstaste: Beschriftung der Logik → Bauteil im Manifest (die Bauteilnamen blieben bei der Englisch-Umstellung
 * deutsch). Auch Kennung des Fingers in Maschine.tsx, damit das Druckbild zur Taste passt und PLAY (Funktion) nicht
 * mit PLAY (Transport) zusammenfällt. */
export const FUNKTIONSTASTE: Record<string, string> = {
  // XMAS-Update 1.2.0: Die Bauteile heißen nach ihrem Platz von früher — `akkord` (Reihe 1, Platz 2) trägt STEP/KIT,
  // `drums` (Reihe 2, Platz 1) trägt CHORD/KEY.
  PLAY: 'spiel', STEP: 'akkord', EDIT: 'bearbeiten', MUTE: 'stumm', CHORD: 'drums', FX: 'fx', SOUND: 'sound', MIX: 'mix',
};

export const GeraetKontext = createContext<Geraet>(GERAETE.hoch);
/** Das Layout, in dem das Gerät gerade steht (Rahmen.tsx setzt es). */
export const useGeraet = () => useContext(GeraetKontext);

const mod = (a: number, b: number) => ((a % b) + b) % b;

/** Master (Lauf 14, B6): 55 Bilder in 5°-Schritten, Wert 0 … 100 der Logik (`masterV`) → Bild 0 … 54, Bild 27 = 12 Uhr. */
export const masterBild = (wert: number) => Math.max(0, Math.min(54, Math.round(Number(wert) * 0.54)));

/** Endlos-Regler (B6): Bild aus der Fingerraste — `rot` in Grad (Vielfaches von 15°, `maschine.ts` krot), 24 Bilder. */
export const reglerBild = (grad: number) => mod(Math.round(Number(grad) / 15), 24);

/** Jede Bilddatei eines Layouts im Skin, einmal. */
export function alleBilder(layout: LayoutName, skin: Skin = SKINS[0]): string[] {
  const liste = new Set<string>();
  const sammeln = (x: unknown): void => {
    if (typeof x === 'string') { if (x.startsWith('geraet/')) liste.add(x); }
    else if (Array.isArray(x)) x.forEach(sammeln);
    else if (x && typeof x === 'object') Object.values(x).forEach(sammeln);
  };
  sammeln(geraetIn(layout, skin).teile);
  return [...liste];
}

// Die dekodierten Bilder bleiben hier gehalten, damit WebKit sie nicht wieder verwirft (Regler- und Radbilder sind
// zwischendurch nicht im Dokument).
const gehalten = new Map<string, HTMLImageElement>();
const skinVon = (src: string) => SKINS.find((s) => src.startsWith(`geraet/${s}/`)) ?? SKINS[0];
const FRIST_MS = 10_000;

/** Alle Bilder eines Layouts im Skin laden und dekodieren, bevor es zum ersten Mal gezeichnet wird — sonst flackert der
 * erste Druck, die erste Raste. Ein fehlendes Bild meldet sich mit seinem Namen. */
export async function vorladen(layout: LayoutName, skin: Skin = SKINS[0]): Promise<void> {
  const fehlt: string[] = [];
  // Notbremse (Gegenprüfung Lauf 14, Befund 11): hängt das Dekodieren, startet das Gerät nach FRIST_MS trotzdem.
  let frist: ReturnType<typeof setTimeout> | undefined;
  const abgelaufen = new Promise<'frist'>((ok) => { frist = setTimeout(() => ok('frist'), FRIST_MS); });
  const fertig = Promise.all(alleBilder(layout, skin).filter((src) => !gehalten.has(src)).map(async (src) => {
    const bild = new Image();
    bild.src = src;
    try {
      await bild.decode();
      gehalten.set(src, bild);
    } catch {
      fehlt.push(src);
    }
  }));
  const ende = await Promise.race([fertig, abgelaufen]);
  // Ein Skin-Wechsel gibt die Bilder des alten Skins frei, damit nicht mehrere Bildsätze im Speicher bleiben.
  for (const src of gehalten.keys()) if (skinVon(src) !== skin) gehalten.delete(src);
  clearTimeout(frist);
  if (ende === 'frist') throw new Error(`device images: not decoded after ${FRIST_MS} ms`);
  if (fehlt.length) throw new Error('device images missing: ' + fehlt.join(', '));
}
