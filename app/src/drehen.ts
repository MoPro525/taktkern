// Drehregler als Endlos-Encoder (Lauf 8, B3, Willi): Gezählt wird der Drehwinkel des Fingers um den Mittelpunkt des
// Reglers, im Uhrzeigersinn = mehr. Beliebig viele Umdrehungen am Stück; der Finger darf neben dem Regler kreisen.
// Langsam gedreht ist jede Raste ein Wert (24 Rasten je Umdrehung wie gängige Encoder), schnell gedreht beschleunigt.
// Sehr nah am Mittelpunkt springt der Winkel — dort zählt keine Bewegung.
// Lauf 13 (Regel C13): Das Bild dreht mit dem Finger, 15° je Raste — auch wenn der Wert beim schnellen Drehen springt.
// Darum zählt `drehen` die Rasten des Fingers getrennt von den Werten (`rasten`).

/** Rasten je Umdrehung (Elektron, Roland, TE: 20–30). */
export const RASTEN_JE_UMDREHUNG = 24;
/** Abstand zum Mittelpunkt in px, unter dem keine Bewegung zählt. */
export const TOTE_ZONE_PX = 6;

const RASTE = (2 * Math.PI) / RASTEN_JE_UMDREHUNG;

export interface Drehung {
  /** Winkel des letzten gezählten Punkts; null = noch keiner (Beginn oder Finger in der toten Zone). */
  w: number | null;
  t: number;
  /** Geglättete Drehgeschwindigkeit in Grad je ms. */
  v: number;
  /** Angefangener Wert (Bruchteil, mit Beschleunigung). */
  rest: number;
  /** Angefangene Raste des Fingers (Bruchteil, ohne Beschleunigung). */
  rastenRest: number;
  /** Ganze Rasten des Fingers beim letzten Aufruf (+ = im Uhrzeigersinn): so weit dreht das Bild (Lauf 13, C13). */
  rasten: number;
}

/** Grad, um die das Bild des Reglers je Raste dreht (Regel C13: eine Umdrehung = 24 Rasten). */
export const GRAD_JE_RASTE = 360 / RASTEN_JE_UMDREHUNG;

export const neueDrehung = (t: number): Drehung => ({ w: null, t, v: 0, rest: 0, rastenRest: 0, rasten: 0 });

/** Ganzzahliger Anteil mit Rundungsrest wie 4,999… statt 5. */
const ganz = (x: number) => Math.trunc(x + (x > 0 ? 1e-9 : -1e-9));

/** Beschleunigung: schnell gedreht = mehrere Werte je Raste. Nur für Bereiche mit mehr Werten als eine Umdrehung
 * Rasten hat — kleine Bereiche (Tempo ½×/1×/2×, Bedingung …) bleiben bei einem Wert je Raste. */
function faktor(gradJeMs: number, werte: number): number {
  if (werte <= RASTEN_JE_UMDREHUNG) return 1;
  if (gradJeMs > 0.6) return 4; // über 1,7 Umdrehungen je Sekunde
  if (gradJeMs > 0.25) return 2; // über 0,7 Umdrehungen je Sekunde
  return 1;
}

/**
 * Finger an Punkt (dx, dy) relativ zum Mittelpunkt (Bildschirm-Koordinaten, y nach unten), Zeit t in ms. Gibt die
 * ganzen Werte zurück, um die sich der Regler bewegt (+ = im Uhrzeigersinn); der Bruchteil bleibt in `d.rest`.
 * `werte` = Anzahl der Werte des Reglers (für die Beschleunigung).
 */
export function drehen(d: Drehung, dx: number, dy: number, t: number, werte: number): number {
  d.rasten = 0;
  if (Math.hypot(dx, dy) < TOTE_ZONE_PX) {
    d.w = null;
    return 0;
  }
  const w = Math.atan2(dy, dx);
  if (d.w === null) {
    d.w = w;
    d.t = t;
    return 0;
  }
  let delta = w - d.w;
  if (delta > Math.PI) delta -= 2 * Math.PI;
  if (delta <= -Math.PI) delta += 2 * Math.PI;
  d.w = w;
  // Geschwindigkeit geglättet und mit mindestens 16 ms gerechnet: zwei Ereignisse 1 ms auseinander sind kein schnelles
  // Drehen (Prüfbefund K2 aus Lauf 2).
  const dt = Math.max(16, t - d.t);
  d.t = t;
  d.v = 0.7 * d.v + 0.3 * ((Math.abs(delta) * 180) / Math.PI / dt);
  d.rest += (delta / RASTE) * faktor(d.v, werte);
  const schritte = ganz(d.rest);
  d.rest -= schritte;
  d.rastenRest += delta / RASTE;
  d.rasten = ganz(d.rastenRest);
  d.rastenRest -= d.rasten;
  return schritte;
}
