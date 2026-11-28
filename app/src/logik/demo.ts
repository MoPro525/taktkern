// Demo-Beat beim allerersten Start (Willi 2026-10-30: „komplexer, mehr Instrumente“): ein Lo-Fi-Hip-Hop-Stück in
// A-Moll, 90 BPM, vier Teile, die mit CHAIN nacheinander laufen — INTRO (E-Piano, Gitarre, Hats), STROPHE (Drums,
// Bass, E-Piano), REFRAIN (dazu Streicher, Flöten-Melodie, Clap, Scratch) und AUSKLANG (E-Piano, Streicher, Gitarre,
// Kick). Glocken (Z1 Bell Pluck), Juno-Fläche und Kalimba flogen raus (Willi 2026-10-30: klangen unpassend). Die Spuren
// sind in allen Teilen gleich, die Teile unterscheiden sich durch ihre Stummschaltung (Vorbild: Song-Modus einer
// Groovebox, ein Pattern mit Mutes je Teil).
// Das Stück ist eine Projektdatei im Speicherformat (`projekt.ts`): Die Speicherung setzt sie beim ersten Start ein und
// legt sie als erstes Projekt ab. Der Startzustand der Bedienlogik (`maschine.ts`, Grundlage der Tests) bleibt davon
// unberührt.
import { DEMO_ID, FORMAT, type Datei } from './projekt';
import { FORM_GRUND } from './musik';

type Note = { toene: number[]; len: number; g: number; v: number; prob: number; rat: number; mik: number; cond: number; oct: number; lk: Record<string, never> };

const SCHLAG = 57; // Drum- und FX-Treffer klingen in Originalhöhe (Pad 7 der Tonart A-Moll, wie im alten Demo)
const AKKORDE = [[57, 60, 64, 67], [53, 57, 60, 64], [53, 57, 60, 62], [55, 59, 62, 64]]; // Am7 · Fmaj7 · Dm7 · Em7
const GRUNDTOENE = [45, 41, 38, 40]; // A2 · F2 · D2 · E2

const note = (toene: number[], len: number, v = 100, mik = 0): Note => ({ toene, len, g: 0, v, prob: 100, rat: 1, mik, cond: 0, oct: 0, lk: {} });
/** Schläge an Steps, je Step [step, velo]. */
const schlaege = (liste: [number, number][], mik = 0) => liste.map(([s, v]): [number, Note] => [s, note([SCHLAG], 1, v, mik)]);
/** Ein Takt (16 Steps) je Akkord, viermal. */
const jeTakt = (f: (takt: number, a: number[], grund: number) => [number, Note][]) =>
  AKKORDE.flatMap((a, t) => f(t, a, GRUNDTOENE[t]).map(([s, n]): [number, Note] => [16 * t + s, n]));

function spur(sound: string, len: number, noten: [number, Note][], knobs: Partial<Record<'FILTER' | 'DECAY' | 'SWING' | 'HALL', number>> = {}, mehr: Record<string, unknown> = {}) {
  const notes: (Note | null)[] = Array.from({ length: 128 }, () => null);
  for (const [s, n] of noten) notes[s] = n;
  return {
    len, notes, sound, chain: [] as string[], chainMenge: [] as number[], tf: 1, vol: 80, pan: 0, echo: 0, form: { ...FORM_GRUND },
    knobs: { FILTER: 50, DECAY: 100, SWING: 20, HALL: 0, ...knobs }, ...mehr,
  };
}

const BB = 'bb-boombap-kit/';
const SPUREN = [
  // 1–8: Kit (Boom-Bap, Snap aus Lo-Fi Dust)
  spur(BB + 'bb-kick-vintage', 32, schlaege([[0, 100], [10, 95], [16, 100], [23, 80], [26, 95]])),
  spur(BB + 'bb-snare-vintage', 16, schlaege([[4, 100], [12, 100]], 8)),
  spur('lf-lofi-staub-kit/lf-snap', 32, schlaege([[28, 85]], 8)),
  spur(BB + 'bb-hat-closed-vintage', 16, schlaege([[0, 85], [2, 60], [4, 80], [6, 60], [7, 40], [8, 85], [10, 60], [12, 80], [14, 60], [15, 40]]), {}, { vol: 70 }),
  spur(BB + 'bb-hat-open', 32, schlaege([[30, 70]]), {}, { vol: 65 }),
  spur(BB + 'bb-tamburin', 16, schlaege([[4, 60], [12, 60]]), {}, { vol: 55, pan: 25 }),
  spur(BB + 'bb-rim-warm', 32, schlaege([[14, 55], [22, 50]]), {}, { vol: 60, pan: -20 }),
  spur(BB + 'bb-crash-kurz', 64, schlaege([[0, 70]]), {}, { vol: 60 }),
  // 9: E-Bass — Grundton, Wiederholung, Durchgangston zum nächsten Akkord
  spur('karo-bass-babyblue', 64, jeTakt((t, _a, g) => [[0, note([g], 5, 100)], [7, note([g], 2, 80)], [10, note([g], 3, 90)], [14, note([[43, 40, 41, 43][t]], 2, 70)]])),
  // 10: Tine E-Piano, Akkorde mit versetztem Anschlag
  spur('tk-tine-epiano', 64, jeTakt((_t, a) => [[0, note(a, 6, 90)], [6, note(a, 4, 70)], [10, note(a, 6, 80)]]), { HALL: 25 }, { chain: ['Vinyl Feel'], chainMenge: [40] }),
  // 11: Streicher, ein Akkord je Takt
  spur('karo-string-cyborgs', 64, jeTakt((_t, a) => [[0, note(a, 16, 60)]]), { HALL: 30 }, { vol: 50 }),
  // 12: Flöten-Melodie (A-Moll-Pentatonik)
  spur('vsco-flute', 64, [
    [0, note([76], 3, 95)], [4, note([74], 2, 80)], [6, note([72], 4, 90)], [12, note([69], 4, 85)],
    [16, note([72], 3, 95)], [20, note([69], 2, 80)], [24, note([67], 6, 85)], [30, note([69], 2, 75)],
    [32, note([69], 3, 95)], [36, note([72], 3, 85)], [40, note([74], 4, 90)], [44, note([72], 2, 80)], [46, note([69], 2, 75)],
    [48, note([71], 6, 90)], [56, note([67], 4, 85)], [60, note([64], 4, 80)],
  ], { HALL: 25 }, { vol: 65 }),
  // 13: cleane E-Gitarre, gezupfte Akkordtöne
  spur('karo-guitar-shiny-el', 64, jeTakt((_t, a) => [[0, a[1]], [3, a[2]], [6, a[3]], [10, a[2]], [13, a[1]]].map(([s, t], i): [number, Note] => [s, note([t], 3, i ? 65 : 80)])), { HALL: 20 }, { vol: 60, pan: 15 }),
  // 14–16: FX — Riser vor dem Refrain, Scratch, Knistern
  spur('fx-modern/fx-riser-quick', 64, schlaege([[48, 75]]), {}, { vol: 60 }),
  spur('fx-scratch/fx-scratch-cut', 64, schlaege([[30, 80], [62, 80]]), {}, { vol: 65, pan: -15 }),
  spur('fx-modern/fx-vinyl-crackle', 16, schlaege([[0, 50]]), {}, { vol: 45 }),
];

// Welche Spuren in welchem Teil klingen (0 = Spur 1).
const TEILE: [string, number[]][] = [
  ['INTRO', [3, 9, 12, 15]],
  ['VERSE', [0, 1, 3, 4, 5, 6, 8, 9, 13, 15]],
  ['CHORUS', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 15]],
  ['OUTRO', [0, 9, 10, 12, 15]],
];

/** Die Projektdatei des Demo-Beats. */
export function demoDatei(zeit = Date.now()): Datei {
  return {
    format: FORMAT, id: DEMO_ID, name: 'BEAT 01', bpm: 90, zeit,
    projekt: {
      projId: DEMO_ID, projName: 'BEAT 01', bpm: 90, root: 9, scale: 0,
      tracks: SPUREN,
      teile: TEILE.map(([name, an]) => ({
        name, mute: Object.fromEntries(SPUREN.map((_, s) => [s, true]).filter(([s]) => !an.includes(s as number))),
        pat: null, // ohne eigenes Muster bekommt jeder Teil beim Laden die Spuren (`einsetzen`)
      })),
      teil: 0, kette: true,
      masterFx: [{ n: 'TAPE', m: 35 }, { n: 'GLUE', m: 40 }],
    },
  };
}
