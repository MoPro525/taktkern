// Geräte-Einstellungen (SETUP-Liste; Wert = Index der Auswahl in `state.setup`). Eine Quelle für die Bedienlogik
// (maschine.ts), das Speichern (projekt.ts, speicherung.ts) und die Motor-Befehle (musik.ts).
//
// Lauf 7, T16 (Willi 2026-10-12): Reihenfolge VORZÄHLER, METRO-KLANG, HELLIGKEIT, TASTEN-LICHT, AUDIO-PUFFER,
// AUTO-SPEICHERN, WERKSEINSTELLUNG, INFO. PAD-EMPFINDL. entfällt (das iPhone misst keinen Druck).
// Lauf 9 (Willi): Die Liste ist die Stellung SETUP des ANSICHT-Schiebers; HILFE steht vor INFO (gespeicherte
// Werte bleiben an ihren Stellen, HILFE und INFO haben keinen).
// Lauf 13 (B40, Regel B11): BEDIENGERÄUSCHE nach AUTO-SPEICHERN — ein Eintrag für an/aus und Lautstärke, ab Werk LEISE.
// Die Werkswerte aller Einträge ab hier sind 0, darum liest eine ältere Geräte-Datei an diesen Stellen Werkswerte (kein
// neues `SETUP_FORMAT`).

import paket from '../../package.json';
import { SEASON_TEST } from './bauschalter';

/** Lauf 14 (D14, Willi 2026-10-18): Name der App, so in SETUP › INFO und als productName; unter dem Icon steht nur
 * TAKTKERN (CFBundleDisplayName in `src-tauri/Info.ios.plist`). */
export const APP_NAME = 'TAKTKERN virtual groovebox';
export const VERSION = paket.version;
/** Kopfzeile von SETUP › INFO: Name und Version. Der Prüfbuild „Season vorbei“ (`bauschalter.ts`) nennt sich dort
 * SEASON TEST (mit dem kurzen Namen, damit die Zeile neben der Zählung Platz hat). */
export const INFO_KOPF = SEASON_TEST ? 'TAKTKERN ' + VERSION + ' SEASON TEST' : APP_NAME + ' ' + VERSION;

export interface SetupEintrag { n: string; v: string[]; d: number }

/** Lauf 16: Stufen von SETUP › LATENZ in ms. Positiv = der Take rutscht früher (die Stimme kam später an). */
const LATENZ_MS = Array.from({ length: 61 }, (_, i) => (i - 30) * 5);
const msText = (ms: number) => (ms > 0 ? '+' : ms < 0 ? '−' : '') + Math.abs(ms) + ' MS';

export const SETUP_ITEMS: SetupEintrag[] = [
  { n: 'COUNT-IN', v: ['OFF', '1 BAR', '2 BARS'], d: 1 /* A2 (Willi 2026-11-27): ab Werk ein Takt */ },
  { n: 'CLICK SOUND', v: ['CLICK', 'WOOD', 'BEEP'], d: 0 },
  { n: 'BRIGHTNESS', v: ['1', '2', '3', '4', '5'], d: 3 },
  { n: 'KEY LIGHT', v: ['OFF', 'NORMAL', 'BRIGHT'], d: 1 },
  { n: 'AUDIO BUFFER', v: ['64', '128', '256', '512'], d: 1 },
  { n: 'AUTOSAVE', v: ['OFF', 'ON'], d: 1 },
  { n: 'UI SOUNDS', v: ['LOW', 'MID', 'HIGH', 'OFF'], d: 0 },
  { n: 'FACTORY RESET', v: ['—'], d: 0 },
  { n: 'HELP', v: ['TOPICS'], d: 0 },
  { n: 'INFO', v: ['CREDITS'], d: 0 },
  // Lauf 16 (B34, Regel 7): Feinkorrektur der Latenz je Mikro in ms (−150 … +150, 5er-Schritte, ab Werk 0). Hinten
  // angehängt, damit eine ältere Geräte-Datei ihre Werte an denselben Stellen behält (dort fehlen sie → Werkswert).
  ...['AIRPODS', 'IPHONE', 'WIRED'].map((m) => ({ n: 'LATENCY ' + m, v: LATENZ_MS.map(msText), d: LATENZ_MS.indexOf(0) })),
  // Skins (Willi 2026-10-30, Regeln S1–S6): Gehäusefarbe des Geräts, gilt in allen Layouts und für alle Projekte; ab Werk
  // SILVER. Hinten angehängt wie LATENCY (ältere Geräte-Datei → Werkswert). Reihenfolge = SKINS in design.ts.
  // XMAS-Update 1.2.0: BUTTER und SAGE entfallen, XMAS kommt dazu (nur für Geräte mit Season-Freischaltung, season.ts).
  // Ein gespeichertes BUTTER oder SAGE (Stand vor `SETUP_FORMAT` 4) liest sich als SILVER (`setupEinsetzen`); welchen
  // Skin das Gerät nach dem Update trägt, entscheidet der Start (`seasonStart`: in der Season XMAS, Regel 1).
  { n: 'SKIN', v: ['SILVER', 'XMAS'], d: 0 },
  // B75 (Willi 2026-11-17): Läuft der Beat weiter, wenn Willi das iPhone sperrt oder die App wechselt? Ab Werk ON. Eine
  // laufende Aufnahme läuft immer weiter, unabhängig von dieser Einstellung. Hinten angehängt wie SKIN (ältere
  // Geräte-Datei → Werkswert).
  { n: 'BACKGROUND PLAY', v: ['OFF', 'ON'], d: 1 },
  // Bewertung (F5, Regel W6, Willi 2026-11-27): SET öffnet die Bewertungsseite im App Store. Ohne Wert wie HELP und INFO;
  // hinten angehängt (ältere Geräte-Datei → Werkswert).
  { n: 'RATE TAKTKERN', v: ['STORE'], d: 0 }, // kurz: der Wert steht in der Reglerzeile neben drei Strichen
  // F12 (Willi 2026-11-28): der Rundgang — SET öffnet die Kapitelliste. Ohne Wert; hinten angehängt wie die Einträge davor.
  // XMAS-Update 1.2.0: VALUE wählt die Tour, SET startet sie. XMAS steht hinten und nur für Geräte zur Wahl, die in der
  // Season freigeschaltet wurden (`season.ts`, `GESPERRT.touren`).
  { n: 'TOUR', v: ['BASICS', 'XMAS'], d: 0 },
  // F13 (Willi 2026-11-28): die Anleitung als PDF — SET zeigt sie in Apples PDF-Ansicht mit Teilen-Knopf. Ohne Wert;
  // hinten angehängt wie die Einträge davor.
  { n: 'MANUAL', v: ['PDF'], d: 0 },
];

export const VORZAEHLER = 0;
export const METRO_KLANG = 1;
export const HELLIGKEIT = 2;
export const TASTEN_LICHT = 3;
export const AUDIO_PUFFER = 4;
export const AUTO_SPEICHERN = 5;
export const BEDIENGERAEUSCHE = 6;
export const WERKSEINSTELLUNG = 7;
export const HILFE = 8;
export const INFO = 9;
const LATENZ_AIRPODS = 10;
export const SKIN = 13;
export const HINTERGRUND_SPIEL = 14;
export const BEWERTEN = 15;
export const TOUR = 16;
/** Index von XMAS in SETUP › TOUR. */
export const TOUR_XMAS = 1;
export const HANDBUCH = 17;

/** Lauf 16 (Regel 7): Feinkorrektur der Latenz in ms je AIRPODS, IPHONE, WIRED (wie `take_aufnahme_starten`). */
export const latenzKorrektur = (setup: number[] | undefined): [number, number, number] =>
  [0, 1, 2].map((k) => LATENZ_MS[setup?.[LATENZ_AIRPODS + k] ?? SETUP_ITEMS[LATENZ_AIRPODS + k].d] ?? 0) as [number, number, number];

/** Pegel der Bediengeräusche je Stufe LEISE · MITTEL · LAUT · AUS (Gesamtpegel hinter dem Limiter, unabhängig vom
 * Master; LEISE ≈ halb so laut wie die Hörprobe in Grundstellung). */
export const GERAEUSCH_PEGEL = [0.3, 0.55, 0.9, 0];

/** Stand der Geräte-Datei; wird angehoben, wenn sich Stellen oder Bedeutung der SETUP-Werte ändern. */
export const SETUP_FORMAT = 4;
/** Stand vor dem XMAS-Skin (1.2.0): gleiche Stellen, an SKIN standen SILVER, BUTTER, SAGE. */
const SETUP_FORMAT_VOR_XMAS = 3;
/** Stand vor A2 (Willi 2026-11-27): gleiche Stellen, COUNT-IN stand ab Werk auf OFF. */
const SETUP_FORMAT_VOR_A2 = 2;

export const setupWerk = () => SETUP_ITEMS.map((x) => x.d);

/** Display-Helligkeit je Stufe 1–5 (Stufe 4 = wie bisher). */
export const HELL = [0.55, 0.7, 0.85, 1, 1.15];

/** Puffer in Frames der Stufe von AUDIO-PUFFER. */
export const pufferFrames = (setup: number[] | undefined) =>
  Number(SETUP_ITEMS[AUDIO_PUFFER].v[setup?.[AUDIO_PUFFER] ?? SETUP_ITEMS[AUDIO_PUFFER].d] ?? 128);

/** B75: SETUP › BACKGROUND PLAY — der Beat läuft beim Sperren und App-Wechsel weiter. */
export const hintergrundSpiel = (setup: number[] | undefined) =>
  (setup?.[HINTERGRUND_SPIEL] ?? SETUP_ITEMS[HINTERGRUND_SPIEL].d) === 1;

/**
 * SETUP-Werte aus der Geräte-Datei. Anderes `setupFormat` → alle Werkswerte; Unlesbares oder Werte außerhalb der
 * Auswahl → Werkswert. Einzige Ausnahme (A2, Willi 2026-11-27: COUNT-IN soll ab Werk auf 1 BAR stehen): Der Stand davor
 * bleibt gültig, damit Skin, Latenz und Puffer der Nutzer aus dem Store nicht zurückfallen; nur ein COUNT-IN auf OFF
 * wird einmal zu 1 BAR, weil sich „nie angefasst“ von „bewusst OFF“ nicht unterscheiden lässt. Zweite Ausnahme (XMAS,
 * 1.2.0): Der Stand davor bleibt ebenfalls gültig, sein Skin liest sich als SILVER, weil BUTTER und SAGE entfallen sind
 * und an ihrer ersten Stelle jetzt XMAS steht. Den Skin nach dem Update setzt der Start (season.ts, Regel 1).
 */
export function setupEinsetzen(roh: unknown, format: unknown): number[] {
  const werk = setupWerk();
  if (!Array.isArray(roh) || (format !== SETUP_FORMAT && format !== SETUP_FORMAT_VOR_XMAS && format !== SETUP_FORMAT_VOR_A2)) return werk;
  const aus = werk.map((d, i) => {
    const x = roh[i];
    return Number.isInteger(x) && x >= 0 && x < SETUP_ITEMS[i].v.length ? x : d;
  });
  if (format === SETUP_FORMAT_VOR_A2 && aus[VORZAEHLER] === 0) aus[VORZAEHLER] = SETUP_ITEMS[VORZAEHLER].d;
  if (format !== SETUP_FORMAT) aus[SKIN] = SETUP_ITEMS[SKIN].d;
  return aus;
}
