// RÜCKGÄNGIG (SHIFT + SET): Schnappschuss des Projekts, ihn wieder einsetzen und in Worten sagen, was eine Stufe
// geändert hat. Die Stufen selbst hält die Maschine (`verlaufMerken`, `zurueck`).
import type { Spur, TeilSpur } from './musik';
import { musterVon, teilSpurIn } from './noten';
import { FELDER } from './projekt';
import type { Aenderung, Schnappschuss, Stand } from './typen';

// App (Lauf 8, B4, Willi): RÜCKGÄNGIG mit SHIFT + SET als Schnappschuss des ganzen Projekts — erfasst wird, was
// `logik/projekt.ts` zum Projekt zählt und speichert (`FELDER`), so decken neue Felder sich ohne Nacharbeit ab. Der
// Stand wird unabhängig vom laufenden Teil abgelegt (alle Muster in `teile[t].pat`), weil der Teilwechsel Transport
// ist und nicht zurückgenommen wird. Höchstens 50 Stufen, solange die App läuft.
export const VERLAUF_STUFEN = 50;
/** Stufe von RÜCKGÄNGIG: der Stand davor und was sie im Display heißt (`null` = aus dem Unterschied lesen). */
export interface Stufe { stand: Schnappschuss; was: string | null }
export function imAssistenten(st: Stand) { return !!(st.nameEd && st.nameEd.mode === 'new'); }
export function standVon(st: Stand): Schnappschuss {
  const s: Record<string, unknown> = { kitName: st.kitName /* Name des geladenen Kits, steht nicht in FELDER (Gegenprüfung Befund 6) */ }; FELDER.forEach(function (f) { s[f] = st[f]; });
  s.teile = st.teile.map(function (x, i) { return i === st.teil ? Object.assign({}, x, { pat: musterVon(st.tracks) }) : x; });
  return s as unknown as Schnappschuss;
}
export function standSetzen(stand: Schnappschuss, st: Stand): Aenderung {
  // Rückgängig nach TEIL LÖSCHEN o. Ä.: Der laufende Teil bleibt, solange es ihn gibt, sonst der letzte.
  const cur = Math.min(st.teil, stand.teile.length - 1), x = stand.teile[cur];
  const p: Aenderung = { kitName: stand.kitName }, pf = p as Record<string, unknown>;
  FELDER.forEach(function (f) { if (f !== 'teil') pf[f] = stand[f]; });
  p.teil = cur;
  // Gegenprüfung Lauf 9, Befund 6: Vormerkung und SONG-Auswahl dürfen auf keinen Teil zeigen, den es nicht mehr gibt.
  p.queued = null; p.tSel = Math.min(st.tSel || 0, stand.teile.length - 1);
  p.tracks = stand.tracks.map(function (t, i) { return teilSpurIn(t, x.pat[i]); });
  p.teile = stand.teile.map(function (y, i) { return i === cur ? Object.assign({}, y, { pat: null }) : y; });
  return p;
}
// Was eine Stufe geändert hat, in Worten fürs Display („ZURÜCK · NOTE GESETZT“).
function notenZahl(stand: Schnappschuss) { let n = 0; stand.teile.forEach(function (x) { x.pat.forEach(function (t) { t.notes.forEach(function (y) { if (y) n++; }); }); }); return n; }
export function beschreiben(vorher: Schnappschuss, jetzt: Schnappschuss) {
  const a = notenZahl(vorher), b = notenZahl(jetzt);
  if (vorher.teile.length !== jetzt.teile.length) return 'PARTS';
  if (b > a) return b - a === 1 ? 'NOTE SET' : (b - a) + ' NOTES SET';
  if (b < a) return a - b === 1 ? 'NOTE DELETED' : (a - b) + ' NOTES DELETED';
  const spur = function (f: keyof Spur) { return vorher.tracks.some(function (t, i) { return t[f] !== jetzt.tracks[i][f]; }); };
  const muster = function (f: keyof TeilSpur) { return vorher.teile.some(function (x, s) { return x.pat.some(function (t, i) { return t[f] !== jetzt.teile[s].pat[i][f]; }); }); };
  if (muster('notes')) return 'NOTES CHANGED';
  if (spur('sound')) return 'TONE';
  if (spur('chain') || spur('chainMenge')) return 'TRACK FX';
  if (vorher.teile.some(function (x, s) { return x.mute !== jetzt.teile[s].mute; })) return 'MUTE';
  if (spur('form')) return 'SHAPE'; // Lauf 9, T11
  if (spur('pan')) return 'PAN';
  if (spur('echo')) return 'ECHO';
  if (muster('len') || spur('knobs') || spur('vol') || spur('tf')) return 'TRACK';
  const NAMEN: Partial<Record<keyof Schnappschuss, string>> = { kette: 'CHAIN', akk: 'CHORD', masterFx: 'MASTER', raum: 'REVERB', echoW: 'ECHO', bpm: 'TEMPO', projName: 'NAME', root: 'KEY', scale: 'KEY', drumKleber: 'GLUE', gswing: 'SWING', metro: 'METRONOME', korr: 'QUANTIZE', recMode: 'REC MODE', recLen: 'REC LENGTH' };
  for (const f of Object.keys(NAMEN) as (keyof typeof NAMEN)[]) if (vorher[f] !== jetzt[f]) return NAMEN[f] as string;
  return 'CHANGE';
}
