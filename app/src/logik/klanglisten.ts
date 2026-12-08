// Klang-Listen der Bedienung: Kategorien und Unterordner (Bibliothek, eigene Klänge, eigene Samples), welche Zeile
// wählbar ist, wo ein Klang steht, welchen eigenen Klang eine Spur gerade spielt.
import type { Maschine } from './maschine';
import type { Eintrag, Form, SampleInfo, TeilSpur } from './musik';
import { CATS as BIB_CATS, FORM_GRUND, ORDNER, SAMPLE_LISTE, WERK_KITS, WERK_KLAENGE, WERK_ORDNER, formEinsetzen, genreKlappen, kategorieVon, sampleSound } from './musik';
import { seasonFrei, verfuegbar } from './season';
import type { Aenderung, Klangzeile, Stand } from './typen';

// App: Kategorien wie im Mockup, Listen aus der Klangbibliothek (D2), seit Lauf 8 in Unterordnern (B13).
export const CATS = BIB_CATS;
// Unterordner einer Kategorie: die der Bibliothek, dazu EIGENE (mit FORMEN gespeicherte Klänge dieser Kategorie,
// Lauf 9, T11). Lauf 11 (B29, Willi): ZULETZT entfällt, sein Pad ist VORHÖREN.
/** Season (Regel 5): Zeilen einer Klangliste ohne das, was dem Gerät gesperrt ist: gesperrte Klänge, die Zeile eines
 * gesperrten Drum-Genres und dessen Klänge. Zwischenzeilen (Ordner-Kopf) bleiben. */
function ohneGesperrte(st: Stand, eintraege: Klangzeile[]): Klangzeile[] {
  if (seasonFrei(st)) return eintraege;
  return eintraege.filter(function (e) {
    if (e.klapp) return e.klapp.indexOf('smp:') === 0 || verfuegbar(st, 'genres', e.klapp);
    if (e.kopf) return true;
    return verfuegbar(st, 'klaenge', e.name) && (!e.genre || verfuegbar(st, 'genres', e.genre));
  });
}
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
  const os0: { name: string; eintraege: Klangzeile[] }[] = c === 'DRUMS' ? ORDNER[c].map(function (o) { return { name: o.name, eintraege: genreKlappen(o.eintraege, st.drumGenre) }; }) : ORDNER[c];
  // Season (Regel 5): gesperrte Klänge stehen ohne Freischaltung nicht zur Wahl; ein Ordner ohne Klang fällt weg.
  const os = seasonFrei(st) ? os0 : os0
    .map(function (o) { return { name: o.name, eintraege: ohneGesperrte(st, o.eintraege) }; })
    .filter(function (o) { return o.eintraege.some(function (e) { return !e.kopf; }); });
  // F26 (Willi 2026-11-30): fertige Einstellungen ab Werk im Unterordner XMAS, vor den eigenen.
  const werk: Klangzeile[] = WERK_KLAENGE.filter(function (e) { return kategorieVon(e.sound) === c && verfuegbar(st, 'einstellungen', e.name); }).map(function (e) { return { name: e.name, eigen: e, werk: true }; });
  return os.concat(werk.length ? [{ name: WERK_ORDNER, eintraege: werk }] : [], eig.length ? [{ name: 'USER', eintraege: eigEintraege }] : []);
}
// F21 (Regel 12): Gruppen der eigenen Samples. Beschreibungen vor 1.2.0 haben keine Gruppe: „REC …“ und „RESAMPLE …“ sind
// Aufnahmen (so heißen sie ab Werk), alles andere ein Import.
const GRUPPE_AUFNAHMEN = 'RECORDINGS', GRUPPE_IMPORTE = 'IMPORTS';
export function gruppeVon(x: SampleInfo) { return x.gruppe || (/^(REC|RESAMPLE)( |$)/.test(x.name) ? GRUPPE_AUFNAHMEN : GRUPPE_IMPORTE); }
/** Offen ist die zuletzt benutzte Gruppe; ohne eine solche die des neuesten Samples ('' = alle zu). */
// Gibt es die gemerkte Gruppe nicht mehr (ihr letztes Sample gelöscht), gilt wieder die des neuesten.
function offeneGruppe(st: Stand) {
  const s = st.samples || [], g = st.sampleGruppe;
  if (g === '' || (g !== undefined && s.some(function (x) { return gruppeVon(x) === g; }))) return g;
  return s.length ? gruppeVon(s[0]) : '';
}
// Lauf 15 (B33): Listenzeilen der eigenen Samples (SOUND › SAMPLE, KIT › SAMPLE WÄHLEN); `sample` = Beschreibung.
// F21 (Regel 12): je Gruppe eine Zeile, die auf- und zuklappt wie die Drum-Genres (D2); nur die offene zeigt ihre Samples,
// die Gruppen in der Reihenfolge ihres neuesten Samples.
function sampleEintraege(st: Stand): Klangzeile[] {
  const s = st.samples || [], offen = offeneGruppe(st), gruppen: string[] = [];
  s.forEach(function (x) { const g = gruppeVon(x); if (gruppen.indexOf(g) < 0) gruppen.push(g); });
  const aus: Klangzeile[] = [];
  gruppen.forEach(function (g) {
    aus.push({ name: g, klapp: 'smp:' + g, offen: g === offen });
    if (g === offen) s.forEach(function (x) { if (gruppeVon(x) === g) aus.push({ name: x.name, sample: x }); });
  });
  return aus;
}
// Klang-Wert, den eine Listenzeile auf die Spur legt: Sample-ID, eigener Klang (sein Grundklang) oder Listenname.
export function eintragKlang(e: Klangzeile) { return e.sample ? sampleSound(e.sample.id) : e.eigen ? e.eigen.sound : e.name; }
// KIT › SAMPLE WÄHLEN (Regel 2): alle Kit-Teile, dahinter die eigenen Samples.
// D1: auch hier ist nur das zuletzt gewählte Drum-Genre aufgeklappt.
// Season (Regel 5): ohne Freischaltung fehlen das Genre XMAS und seine Klänge.
export function kitSampleListe(st: Stand): Klangzeile[] { const s = sampleEintraege(st), kit: Klangzeile[] = ohneGesperrte(st, genreKlappen(SAMPLE_LISTE, st.drumGenre)); return s.length ? kit.concat([{ name: 'SAMPLE', kopf: 'ordner' }], s) : kit; }
// Eine Listenzeile mit Klang (keine Zwischenzeile, keine Genre-Zeile zum Klappen, D2).
export function istKlang(e: Klangzeile | null | undefined): e is Klangzeile { return !!e && !e.kopf && !e.klapp; }
// Erste Zeile mit Klang einer Liste, sonst die erste wählbare (z. B. eine zugeklappte Genre-Zeile).
export function ersterKlang(eintraege: Klangzeile[]) { const i = eintraege.findIndex(istKlang); return i >= 0 ? i : waehlbar(eintraege, 0, 1); }
// D2: SET auf einer Genre-Zeile klappt sie auf (die andere zu) bzw. zu; die Markierung bleibt auf dieser Zeile.
// Dasselbe Genre steht in KIT › SAMPLE unter jedem Drum-Ordner: gesucht wird die wievielte gleichnamige Zeile es war,
// sonst springt die Markierung beim Aufklappen unter SNARE hoch zu KICK (Willi 2026-10-29).
export function genreUmschalten(self: Maschine, e: Klangzeile, key: 'sel2' | 'smpSel', listeVon: (st: Stand) => Klangzeile[]) {
  // F21: Gruppen der Samples (`smp:`) merken sich ihre offene Gruppe, die Drum-Genres ihr Genre; '' = alles zu.
  const smp = !!e.klapp && e.klapp.indexOf('smp:') === 0, g = e.offen ? '' : smp ? (e.klapp as string).slice(4) : e.klapp || '';
  const o: Aenderung = smp ? { sampleGruppe: g } : { drumGenre: g };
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
  const gleich = function (e: { sound: string; form: Form; decay: number }) { return e.sound === t.sound && JSON.stringify(e.form) === f && e.decay === d; };
  // F26: auch eine fertige Einstellung ab Werk benennt die Spur.
  return (st.eigene || []).find(gleich) || WERK_KLAENGE.find(gleich) || null;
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

// F25 (Willi 2026-11-30): Zeilen von KIT › LOAD KIT — oben die fertigen Kits (PRESETS), darunter die eigenen (USER).
// `i` = Index in WERK_KITS bzw. `st.kits`; Zwischenzeilen tragen `kopf`.
export interface KitZeile { name: string; kopf?: 'ordner'; werk?: boolean; i?: number }
export function kitZeilen(st: Stand): KitZeile[] {
  const z: KitZeile[] = [{ name: 'PRESETS', kopf: 'ordner' }];
  WERK_KITS.forEach(function (k, i) { if (verfuegbar(st, 'kits', k.name)) z.push({ name: k.name, werk: true, i: i }); }); // Season (Regel 5)
  if (st.kits.length) { z.push({ name: 'USER', kopf: 'ordner' }); st.kits.forEach(function (k, i) { z.push({ name: k.name, i: i }); }); }
  return z;
}
// Kit hinter einer Zeile (Zwischenzeile: keins).
export function kitVonZeile(st: Stand, z: KitZeile | undefined) {
  if (!z || z.kopf || z.i === undefined) return null;
  return z.werk ? WERK_KITS[z.i] : st.kits[z.i];
}
// Zeile eines eigenen Kits (Index in `st.kits`) in der Liste.
export function zeileVonEigenemKit(st: Pick<Stand, 'season'>, i: number) { return 1 + WERK_KITS.filter(function (k) { return verfuegbar(st, 'kits', k.name); }).length + 1 + i; }
// Ist der Name schon ein fertiges Kit? (SAVE KIT und Umbenennen melden dann NAME TAKEN.)
export function istWerkKit(name: string) { return WERK_KITS.some(function (k) { return k.name === name; }); }

