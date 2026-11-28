// Klang-Listen der Bedienung: Kategorien und Unterordner (Bibliothek, eigene Klänge, eigene Samples), welche Zeile
// wählbar ist, wo ein Klang steht, welchen eigenen Klang eine Spur gerade spielt.
import type { Maschine } from './maschine';
import type { Eintrag, TeilSpur } from './musik';
import { CATS as BIB_CATS, FORM_GRUND, ORDNER, SAMPLE_LISTE, formEinsetzen, genreKlappen, kategorieVon, sampleSound } from './musik';
import type { Aenderung, Klangzeile, Stand } from './typen';

// App: Kategorien wie im Mockup, Listen aus der Klangbibliothek (D2), seit Lauf 8 in Unterordnern (B13).
export const CATS = BIB_CATS;
// Unterordner einer Kategorie: die der Bibliothek, dazu EIGENE (mit FORMEN gespeicherte Klänge dieser Kategorie,
// Lauf 9, T11). Lauf 11 (B29, Willi): ZULETZT entfällt, sein Pad ist VORHÖREN.
export function ordnerVon(st: Stand, cat: number): { name: string; eintraege: Klangzeile[] }[] {
  const c = CATS[cat];
  const eig = (st.eigene || []).filter(function (e) { return kategorieVon(e.sound) === c; });
  const eigEintraege: Klangzeile[] = eig.map(function (e) { return { name: e.name, eigen: e }; });
  // Lauf 15 (B33, Regeln 1–2, Willi: „direkt SAMPLE nennen“): Die achte Kategorie sind die eigenen Samples (neueste
  // zuerst) in einer Liste — die unteren Pads sind dort Aktionen statt Ordner. Ein mit FORMEN gespeicherter Klang aus
  // einem Sample steht dahinter unter EIGENE (★ sonst wäre er nirgends zu finden).
  if (c === 'SAMPLE') {
    const smp = sampleEintraege(st), keine: Klangzeile[] = [{ name: 'NONE YET · RECORD', kopf: 'genre' }], kopf: Klangzeile[] = [{ name: 'USER', kopf: 'ordner' }];
    return [{ name: 'ALL', eintraege: (smp.length ? smp : keine).concat(eig.length ? kopf.concat(eigEintraege) : []) }];
  }
  // D1 (Willi 2026-10-27): In DRUMS ist nur das zuletzt gewählte Genre aufgeklappt.
  const os: { name: string; eintraege: Klangzeile[] }[] = c === 'DRUMS' ? ORDNER[c].map(function (o) { return { name: o.name, eintraege: genreKlappen(o.eintraege, st.drumGenre) }; }) : ORDNER[c];
  return os.concat(eig.length ? [{ name: 'USER', eintraege: eigEintraege }] : []);
}
// Lauf 15 (B33): Listenzeilen der eigenen Samples (SOUND › SAMPLE, KIT › SAMPLE WÄHLEN); `sample` = Beschreibung.
function sampleEintraege(st: Stand): Klangzeile[] { return (st.samples || []).map(function (x) { return { name: x.name, sample: x }; }); }
// Klang-Wert, den eine Listenzeile auf die Spur legt: Sample-ID, eigener Klang (sein Grundklang) oder Listenname.
export function eintragKlang(e: Klangzeile) { return e.sample ? sampleSound(e.sample.id) : e.eigen ? e.eigen.sound : e.name; }
// KIT › SAMPLE WÄHLEN (Regel 2): alle Kit-Teile, dahinter die eigenen Samples.
// D1: auch hier ist nur das zuletzt gewählte Drum-Genre aufgeklappt.
export function kitSampleListe(st: Stand): Klangzeile[] { const s = sampleEintraege(st), kit: Klangzeile[] = genreKlappen(SAMPLE_LISTE, st.drumGenre); return s.length ? kit.concat([{ name: 'SAMPLE', kopf: 'ordner' }], s) : kit; }
// Eine Listenzeile mit Klang (keine Zwischenzeile, keine Genre-Zeile zum Klappen, D2).
export function istKlang(e: Klangzeile | null | undefined): e is Klangzeile { return !!e && !e.kopf && !e.klapp; }
// Erste Zeile mit Klang einer Liste, sonst die erste wählbare (z. B. eine zugeklappte Genre-Zeile).
export function ersterKlang(eintraege: Klangzeile[]) { const i = eintraege.findIndex(istKlang); return i >= 0 ? i : waehlbar(eintraege, 0, 1); }
// D2: SET auf einer Genre-Zeile klappt sie auf (die andere zu) bzw. zu; die Markierung bleibt auf dieser Zeile.
// Dasselbe Genre steht in KIT › SAMPLE unter jedem Drum-Ordner: gesucht wird die wievielte gleichnamige Zeile es war,
// sonst springt die Markierung beim Aufklappen unter SNARE hoch zu KICK (Willi 2026-10-29).
export function genreUmschalten(self: Maschine, e: Klangzeile, key: 'sel2' | 'smpSel', listeVon: (st: Stand) => Klangzeile[]) {
  const g = e.offen ? '' : e.klapp || '', o: Aenderung = { drumGenre: g }; // '' = alles zu
  const gleich = function (x: Klangzeile) { return x.klapp === e.klapp; };
  const n = listeVon(self.state).slice(0, self.state[key]).filter(gleich).length;
  const neu = listeVon(Object.assign({}, self.state, o)); let i = -1;
  for (let k = 0; k <= n; k++) i = neu.findIndex(function (x, j) { return j > i && gleich(x); });
  o[key] = Math.max(0, i);
  self.setState(o);
}
// Sieben Pads für Ordner (das achte ist VORHÖREN). Hat eine Kategorie mehr (DRUMS mit EIGENE), schaltet das siebte Pad
// bei jedem Tipp durch die übrigen (Vorbild MPC: die Pad-Bank-Taste schaltet bei jedem Druck weiter).
export const ORDNER_PADS = 7;
// Lauf 10 (B24): Der eigene Klang, den eine Spur gerade spielt — Klang, FORMEN und DECAY gleich (wie „GELADEN“ in der
// Liste). Zwischenhalt, Befund 2: Ein eigener Klang ohne Formung ist vom Bibliotheksklang nicht zu unterscheiden und
// benennt darum keine Spur (sonst hieß jede Spur mit diesem Klang so).
const GRUND_TEXT = JSON.stringify(FORM_GRUND);
export function eigenVon(st: Stand, t: TeilSpur) {
  const f = JSON.stringify(formEinsetzen(t.form)), d = t.knobs && t.knobs.DECAY !== undefined ? t.knobs.DECAY : 100;
  if (f === GRUND_TEXT && d === 100) return null;
  return (st.eigene || []).find(function (e) { return e.sound === t.sound && JSON.stringify(e.form) === f && e.decay === d; }) || null;
}
// Erste wählbare Zeile ab `i` in Richtung `d` (Zwischenzeilen überspringen); keine → `i` bleibt.
export function waehlbar(eintraege: Eintrag[], i: number, d: number) {
  for (let k = i; k >= 0 && k < eintraege.length; k += d) if (!eintraege[k].kopf) return k;
  for (let j = i; j >= 0 && j < eintraege.length; j -= d) if (!eintraege[j].kopf) return j;
  return i;
}
// Ort eines Klangs in den Ordnern (für den Start der Liste auf dem geladenen Klang).
export function ortVon(st: Stand, name: string) {
  for (let c = 0; c < CATS.length; c++) {
    const os = ordnerVon(st, c);
    for (let o = 0; o < os.length; o++) { const i = os[o].eintraege.findIndex(function (e) { return !e.kopf && e.name === name; }); if (i >= 0) return { cat: c, ordner: o, sel2: i }; }
  }
  return null;
}
