// Start nach dem Update und Season (XMAS-Update 1.2.0; Regeln 1–6 von Willi am 2026-12-01 bestätigt, Nr. 5 von ihm
// geändert, Nr. 6 neu):
// 1. Wer die App zum ersten Mal mit 1.2.0 öffnet, trägt den XMAS-Skin, ohne etwas einzustellen, auch wer vorher SILVER hatte.
// 2. Dabei erscheint einmal ein Fenster, auch wer die Anfänger-Tour schon gemacht oder abgelehnt hat.
// 3. START beginnt die Weihnachts-Tour, SWITCH SKIN wechselt den Skin (das Fenster bleibt), DISMISS schließt es und nennt
//    SETUP › TOUR und SETUP › SKIN.
// 4. Wer 1.2.0 bis zum 31.12.2026 mindestens einmal öffnet, behält alles Weihnachtliche für immer; wer erst danach zum
//    ersten Mal öffnet, bekommt es nicht.
// 5. Das gilt für alle Weihnachts-Inhalte: Skin, Weihnachts-Tour, die Weihnachtssongs, und die Klänge, Kits und fertigen
//    Einstellungen in `GESPERRT`.
// 6. Ein ganz neuer Nutzer in der Season bekommt nur das Weihnachts-Fenster, nicht die Frage nach der Anfänger-Tour. Nach
//    der Season bleibt für neue Nutzer alles wie in 1.1.0.
// Ohne Server: Das Gerät merkt sich die Freischaltung in seiner Geräte-Datei (überlebt Updates und den Umzug per Backup)
// und, wo iCloud an ist, im Apple-Konto (übersteht auch das Löschen der App, Regeln 7–10).
//
// Am Apple-Konto (Willi 2026-12-02: „Ja, bauen“; Regeln 7–10 von der Master-Session so an ihn gespiegelt):
// 7. Ist das Gerät freigeschaltet, merkt sich das zusätzlich das iCloud-Konto (`src-tauri/src/icloud.rs`, der
//    iCloud-Schlüsselwertspeicher; kein Login, keine Bedienung, kein zweiter Weg ins Konto).
// 8. Lösche ich die App und lade sie neu, auch nach der Season, ist alles Weihnachtliche wieder da, sobald iCloud den
//    Merker liefert, auch wenn er erst Sekunden oder Minuten nach dem Start kommt. Außerhalb der Season springt dabei
//    weder der XMAS-Skin von selbst an noch erscheint das Weihnachts-Fenster. In der Season gilt Regel 1–4 wie bisher.
// 9. Dasselbe gilt auf jedem anderen Gerät mit demselben Apple-Konto, auch wenn es 1.2.0 erst nach der Season öffnet.
// 10. Ohne iCloud (aus, nicht angemeldet, Berechtigung fehlt) liegt die Freischaltung nur auf dem Gerät, ohne Frage nach
//     einer Anmeldung und ohne Fehler.

import { SETUP_ITEMS, SKIN, TOUR } from './setup';

/** Ende der Season: Ende des 31.12.2026 in Ortszeit. Wer 1.2.0 vorher öffnet, ist freigeschaltet. Im Prüfbuild SEASON
 * TEST (`bauschalter.ts`, nie einreichen) ist sie schon am 1.11.2026 vorbei. */
// Öffentlicher Stand: Die Weihnachts-Inhalte gehören nicht dazu (LICENSING.md), die Season schaltet nie frei.
export const SEASON_ENDE = 0;

/** Index von XMAS in SETUP › SKIN (`SETUP_ITEMS[SKIN].v`), SILVER ist 0. */
export const XMAS_SKIN = 1;

/** Season-Stand im Gerät: `xmas2026` = freigeschaltet, `fenster` = das Weihnachts-Fenster kam schon, `song` = der
 * Weihnachtssong wurde schon einmal unter LOAD gelegt (wer ihn löscht, bekommt ihn nicht wieder). */
export interface SeasonStand { xmas2026: boolean; fenster: boolean; song?: boolean }
export const SEASON_LEER: SeasonStand = { xmas2026: false, fenster: false };
export function seasonEinsetzen(x: unknown): SeasonStand {
  const d = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  return Object.assign({ xmas2026: d.xmas2026 === true, fenster: d.fenster === true }, d.song === true ? { song: true } : {});
}

/** Uhr der Season. Tests setzen `globalThis.__taktkernUhr` (ms seit 1970), damit nichts vom echten Datum abhängt. */
export function seasonJetzt(): number {
  const t = (globalThis as { __taktkernUhr?: unknown }).__taktkernUhr;
  return typeof t === 'number' ? t : Date.now();
}

/** Beim Start: freigeschaltet? Kommt das Fenster? Welcher Skin gilt? (Regeln 1, 2, 4, 6.) Ohne Freischaltung gibt es kein
 * XMAS, auch nicht aus einer Geräte-Datei. */
export function seasonStart(s: SeasonStand, skin: number, jetzt: number) {
  const frei = s.xmas2026 || jetzt < SEASON_ENDE;
  const fenster = frei && !s.fenster;
  return {
    season: Object.assign({}, s, { xmas2026: frei, fenster: s.fenster || fenster }),
    skin: fenster ? XMAS_SKIN : !frei && skin === XMAS_SKIN ? 0 : skin,
    fenster,
  };
}

/** Regel 8–9: Was ein Stand aus dem iCloud-Konto (`icloud`: dort freigeschaltet) am Gerät ändert, `null` = nichts.
 * Nur nach der Season: In der Season schaltet der Start ohnehin frei, mit Fenster und Skin (Regeln 1–2); ein Merker,
 * der dort vor dem Start einträfe, nähme dem Gerät sonst beides. Das Fenster gilt als gezeigt, der Skin bleibt, wie er
 * ist. Ein Konto ohne Merker nimmt nie etwas weg. */
export function seasonAusIcloud(s: SeasonStand, icloud: boolean, jetzt: number): SeasonStand | null {
  if (!icloud || s.xmas2026 || jetzt < SEASON_ENDE) return null;
  return Object.assign({}, s, { xmas2026: true, fenster: true });
}

/** Regel 5: Weihnachts-Inhalte nur für freigeschaltete Geräte. Ein Mechanismus für alle Arten; die Listen sind Daten.
 * Gesperrt ist, was XMAS heißt (Master-Session nach Willis Regel 5, 2026-12-01): der Skin, die Weihnachts-Tour, der Song
 * TINSEL SWING unter LOAD, das Drum-Genre XMAS mit dem Kit XMAS Pop, das fertige Kit XMAS POP, der Ordner FX › XMAS und
 * die Ordner XMAS mit den 14 fertigen Einstellungen. Die neuen Instrumente in den normalen Ordnern (Röhrenglocken,
 * Spieluhr, Akkordeon, Chor …) bleiben für alle frei. Ein Projekt, das einen gesperrten Klang benutzt, spielt ihn
 * trotzdem; er steht nur nicht zur Auswahl. `season.test.ts` prüft, dass die Listen den Bestand ganz abdecken. */
export const GESPERRT = {
  /** Namen in SETUP › SKIN. */
  skins: ['XMAS'],
  /** Namen in SETUP › TOUR: die Weihnachts-Tour. */
  touren: ['XMAS'],
  /** Drum-Genres (SOUND › DRUMS und KIT › PICK SAMPLE): die Zeile des Genres und alle seine Klänge. */
  genres: ['XMAS'],
  /** Klangnamen der Bibliothek (Zeilen in SOUND): die Teile des Kits XMAS Pop und der Ordner FX › XMAS. */
  klaenge: [
    'Kick Concert · XMAS Pop', 'Snare 80s Power · XMAS Pop', 'Snare Orchestra · XMAS Pop', 'Clap Church · XMAS Pop', 'Sleigh Bells · XMAS Pop',
    'Jingle Bells Shaken · XMAS Pop', 'Cymbal Bell · XMAS Pop', 'Tambourine · XMAS Pop', 'Tubular Bell · XMAS Pop', 'Timpani · XMAS Pop',
    'Fireplace · Christmas', 'Ho Ho Ho · Christmas', 'Church Bells · Christmas', 'Match & Candle · Christmas', 'Toy Train Whistle · Christmas', 'Wind Chimes · Christmas',
  ] as string[],
  /** Namen der fertigen Kits (KIT › LOAD KIT › PRESETS). */
  kits: ['XMAS POP'] as string[],
  /** Namen der fertigen Einstellungen (Unterordner XMAS in BASS, KEYS, SYNTH und PADS). */
  einstellungen: [
    'FM Snow Bells', 'Warm Winter Pad', 'Starlight Pad', 'Sleigh Bass', 'Ice Glass Keys', 'Ballad Piano', 'Sparkle Glockenspiel', 'Winter Strings',
    'Angel Choir', 'Snow Harp', 'Xmas 808', 'Candy Pluck', 'Frost Bell Pluck', 'Jingle Keys',
  ] as string[],
  /** Die Weihnachtssongs als Projekt unter LOAD: der volle TINSEL SWING, den die Weihnachts-Tour nachbaut. Die
   * Speicherung legt ihn einmal je freigeschaltetem Gerät an (`weihnachtssong`). */
  songs: ['TINSEL SWING'] as string[],
};
export type GesperrtArt = keyof typeof GESPERRT;

/** Ist das Gerät für die Weihnachts-Inhalte freigeschaltet? */
export const seasonFrei = (st: { season?: SeasonStand }) => !!st.season?.xmas2026;

/** Darf dieser Inhalt zur Auswahl stehen? */
export const verfuegbar = (st: { season?: SeasonStand }, art: GesperrtArt, name: string) =>
  seasonFrei(st) || GESPERRT[art].indexOf(name) < 0;

/** Wie viele Werte ein SETUP-Eintrag zur Auswahl hat: ohne Freischaltung fehlt XMAS unter SKIN und unter TOUR
 * (gesperrte Werte stehen hinten in der Liste). */
export const setupWahl = (st: { season?: SeasonStand }, i: number) =>
  i === SKIN ? SETUP_ITEMS[SKIN].v.filter((n) => verfuegbar(st, 'skins', n)).length
    : i === TOUR ? SETUP_ITEMS[TOUR].v.filter((n) => verfuegbar(st, 'touren', n)).length : SETUP_ITEMS[i].v.length;
