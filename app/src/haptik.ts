// Haptik (Willi, Lauf 2, Punkt 3): Pads, Tasten, Regler, Rad und Schieber sollen sich wie Bauteile anfühlen.
// Am iPhone spielt `src-tauri/src/haptik.rs` den Impuls über die Taptic Engine; im Browser passiert nichts.
// Lauf 13 (B40, Regel B8): Dasselbe Bedienereignis spielt im selben Tauri-Aufruf das Bediengeräusch im Klangmotor — eine
// Quelle für Impuls und Ton (welches Geräusch zu welchem Ereignis gehört, steht in `haptik.rs` · `geraeusch`).
//
//   padAn     Pad gedrückt, das einen Ton spielt: kurzer, dumpfer Druckimpuls (kein Geräusch — der Ton ist es)
//   padMenue  Pad gedrückt in einer Menü-Funktion: Druckimpuls und leiser Finger-Tipper
//   padAus    Pad losgelassen: leiser Nachimpuls
//   taste     Funktionstaste, PLAY, REC, SET, ◀ ▶ gedrückt: mechanischer Klick
//   raste     Drehregler um einen Wert weiter: feine Raste
//   rad       Auswahlrad um einen Schritt weiter: feine Raste, eigenes Geräusch
//   anschlag  Regler am Ende des Bereichs: harter Anschlag
//   stellung  Schieber rastet in eine Stellung (von Hand oder als Motorfader): deutlicher Impuls, sehr softe Raste
//   hebelAn   SHIFT-Hebel an / hebelAus aus: verschiedene Geräusche
//   gleiten   Schieber wird bewegt: Gleitgeräusch, lauter je schneller (Stärke 0–1, 0 = steht) — ohne Impuls
//   motor     Motorfader fährt (Stärke 1) bzw. steht (0): leises Autofokus-Surren — ohne Impuls
export type HaptikArt =
  | 'padAn'
  | 'padMenue'
  | 'padAus'
  | 'taste'
  | 'raste'
  | 'rad'
  | 'anschlag'
  | 'stellung'
  | 'hebelAn'
  | 'hebelAus'
  | 'gleiten'
  | 'motor';

/** Rasten kommen bei schnellem Drehen dichter als die Taptic Engine sie unterscheidet; höchstens eine je 25 ms. */
export const RASTE_ABSTAND_MS = 25;
/** Gleiten meldet seine Stärke höchstens alle 30 ms (der Motor glättet dazwischen); „steht“ kommt immer an. */
export const GLEITEN_ABSTAND_MS = 30;

type Aufruf = (befehl: string, args: Record<string, unknown>) => Promise<unknown>;

let aufruf: Aufruf | null = null;
const tauri = (globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
if (tauri) {
  void import('@tauri-apps/api/core').then((m) => {
    aufruf = (b, a) => m.invoke(b, a);
  });
}

/** Zuletzt gemeldet je gedrosselter Art (Raste und Anschlag teilen sich eine Uhr, wie bisher). */
const zuletzt: Record<string, number> = {};
const uhr = (art: HaptikArt) => (art === 'anschlag' ? 'raste' : art);

/** Für Tests: welche Ereignisse angefordert wurden (nur im Entwicklungsserver und in Unit-Tests). */
export const protokoll: HaptikArt[] = [];
export const staerken: (number | undefined)[] = [];

export function fuehlen(art: HaptikArt, jetzt = performance.now(), staerke?: number) {
  const abstand = art === 'raste' || art === 'rad' || art === 'anschlag' ? RASTE_ABSTAND_MS : art === 'gleiten' && staerke ? GLEITEN_ABSTAND_MS : 0;
  if (abstand) {
    if (jetzt - (zuletzt[uhr(art)] ?? -Infinity) < abstand) return;
    zuletzt[uhr(art)] = jetzt;
  }
  if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
    protokoll.push(art);
    staerken.push(staerke);
  }
  void aufruf?.('haptik', staerke === undefined ? { art } : { art, staerke }).catch(() => undefined);
}

export const haptik = {
  /** Pad gedrückt: `ton` = es spielt einen Ton (dann kein Klick, Regel B10). */
  pad: (ton: boolean) => fuehlen(ton ? 'padAn' : 'padMenue'),
  padAus: () => fuehlen('padAus'),
  taste: () => fuehlen('taste'),
  raste: () => fuehlen('raste'),
  rad: () => fuehlen('rad'),
  anschlag: () => fuehlen('anschlag'),
  stellung: () => fuehlen('stellung'),
  hebel: (an: boolean) => fuehlen(an ? 'hebelAn' : 'hebelAus'),
  gleiten: (staerke: number) => fuehlen('gleiten', performance.now(), Math.max(0, Math.min(1, staerke))),
  motor: (an: boolean) => fuehlen('motor', performance.now(), an ? 1 : 0),
};
