// Noten, Muster und Locks: kleine Rechenhilfen der Bedienlogik ohne eigenen Zustand (Töne eines Steps, wem ein Step
// gehört, Muster eines Teils, Locks eines Steps, Kit-Slots).
import type { AkkordWahl, Lk, Note, Spur, TeilSpur } from './musik';
import { LOCK_SCHLUESSEL, PEDALE, STEP_TOENE, STIMM_LOCKS, TEIL_FELDER, ZUSATZ_LOCKS, formEinsetzen, istVocals, pedalLock, pedalWerte, stimmLock, stimmWerte, taktSteps } from './musik';
import type { KitSlot, Stand } from './typen';

// Lauf 9: Ton `m` zu den Tönen eines Steps — aufsteigend, ohne Doppelte, höchstens STEP_TOENE.
export function mitTon(toene: number[], m: number) { if (toene.indexOf(m) >= 0 || toene.length >= STEP_TOENE) return toene; return toene.concat([m]).sort(function (a, b) { return a - b; }); }
export function owners(notes: (Note | null)[]) {
  const own: number[] = [];
  for (let i = 0; i < 128; i++) { const n = notes[i]; if (n) for (let k = 0; k < n.len && i + k < 128; k++) own[i + k] = i; }
  return own;
}
// Lauf 9, T14 (G10): eine Spur ist höchstens 8 Takte der Taktart lang (4/4: 128 Steps, 3/4 und 6/8: 96).
// Lauf 11 (B28): OKTAVE der SPIEL-Pads je Spur, −OKT_MAX … +OKT_MAX (fehlt = 0).
export const OKT_MAX = 2;
export function oktaveVon(st: Stand, spur: number) { const o = (st.okt || {})[spur]; return typeof o === 'number' && Math.abs(o) <= OKT_MAX ? o : 0; }
export function stepGrenze(meter: number | undefined) { return 8 * taktSteps(meter); }
// Einstellung, mit der ein Akkord gelegt wurde; Felder, die er nicht kennt (Akkorde vor 2026-10-29), aus `grund`.
export function akkordWerte(n: Note, grund: AkkordWahl): AkkordWahl { const a = n.akk || { c: 0 }, w = Object.assign({}, grund); (['st', 'inv', 'lage'] as const).forEach(function (k) { const x = a[k]; if (x !== undefined) w[k] = x; }); return w; }
export function emptyNotes() { const n: (Note | null)[] = []; for (let i = 0; i < 128; i++) n.push(null); return n; }
const KEINE_NOTEN = emptyNotes();
export function sichtbareNoten(t: TeilSpur) { return istVocals(t.sound) ? KEINE_NOTEN : t.notes; }
// App (Lauf 7, T15): Ein Kit-Slot = Klang, Pan, Lautstärke, Decay, DJ-Filter der Drum-Spur; Lauf 9, T11: dazu alle
// FORMEN-Werte (sie ersetzen Kit-Editor und STIMMUNG aus Lauf 8).
export function kitSlot(t: TeilSpur): KitSlot {
  return { sound: t.sound || '', pan: t.pan || 0, vol: t.vol === undefined ? 80 : t.vol, decay: t.knobs === undefined || t.knobs.DECAY === undefined ? 100 : t.knobs.DECAY, filter: t.knobs === undefined || t.knobs.FILTER === undefined ? 50 : t.knobs.FILTER, form: formEinsetzen(t.form) };
}
export function slotSetzen(t: Spur, s: KitSlot) {
  t.sound = s.sound; t.pan = s.pan; t.vol = s.vol; t.knobs = Object.assign({}, t.knobs, { DECAY: s.decay, FILTER: s.filter === undefined ? 50 : s.filter });
  t.form = formEinsetzen(s.form);
}
// Lange Noten überlappen nie: eine Note endet spätestens dort, wo die nächste beginnt (wie `putNote` beim Setzen).
export function ohneUeberlappen(notes: (Note | null)[]) {
  const n = notes.slice(); let letzte = -1;
  for (let k = 0; k < 128; k++) {
    if (!n[k]) continue;
    const vor = letzte >= 0 ? n[letzte] : null;
    if (vor && letzte + vor.len > k) n[letzte] = Object.assign({}, vor, { len: k - letzte });
    letzte = k;
  }
  return n;
}
// Noten, die aus einem früheren Takt in den bearbeiteten hineinragen, enden an dessen Anfang.
export function taktAbschneiden(notes: (Note | null)[], von: number) {
  const n = notes.slice();
  for (let k = 0; k < von; k++) { const x = n[k]; if (x && k + x.len > von) n[k] = Object.assign({}, x, { len: von - k }); }
  return n;
}
// App (Lauf 9, Willi; ersetzt Szenen und Song-Blöcke): Ein Projekt hat 1–16 Teile; jeder Teil hat eigene Noten,
// Spurlängen und Stummschaltung (Vorbild Elektron-Pattern). Teile-Umbau (T1, Willi 2026-10-25): dazu je Spur eigener
// Klang, Klang-Regler (mit SWING), FORMEN, Spur-Effekte, Lautstärke, Panorama und Echo (`TEIL_FELDER`), seit 2026-10-26
// auch das Spur-Tempo (Willi); Tonart, Tempo, Taktart und MASTER gelten im ganzen Song. Der laufende Teil steht in
// `tracks` — dort bearbeitet alles wie bisher. Jeder andere Teil trägt sein Muster in `teile[t].pat` (16 ×
// `TEIL_FELDER`). Beim Wechsel tauschen beide die Plätze; es werden dieselben Objekte weitergereicht, nichts kopiert (Noten werden nie an Ort und Stelle geändert). Die
// Stummschaltung liegt immer in `teile[t].mute`, der Name (T4) in `teile[t].name`.
export function musterVon(tracks: TeilSpur[]): TeilSpur[] { return tracks.map(function (t) { const m: Record<string, unknown> = {}; TEIL_FELDER.forEach(function (f) { m[f] = t[f]; }); return m as unknown as TeilSpur; }); }
// Ein leerer Teil: keine Noten, 16 Steps, die Klänge und Einstellungen von `tracks` (NEUER TEIL; Vorbild Elektron: ein
// neues Pattern beginnt mit dem Kit, das gerade spielt).
/** Leeres Muster eines Teils: jede Spur einen Takt lang (`takt` Steps: 16 in 4/4, 12 in 3/4 und 6/8). */
export function leeresMuster(tracks: TeilSpur[], takt: number): TeilSpur[] { return musterVon(tracks).map(function (m) { return Object.assign(m, { notes: emptyNotes(), tl: undefined, len: takt }); }); }
// Automation L3: leere Steps mit Locks (`tl`, Step → Locks) — umsetzen wie die Noten: `abbild(k)` gibt den neuen Step
// (oder `null` = weg), `extra` kommt dazu.
// Automation L1/L3: alle Locks von Step `k` einer Spur (leerer Step `tl` und Note `lk`; die Note gilt vor `tl`).
export function locksAn(t: TeilSpur, k: number): Lk { const n = t.notes[k]; return Object.assign({}, (t.tl || {})[k], n ? n.lk : null); }
// Spur mit den Locks `d` auf Step `k`: auf der Note, die dort beginnt, sonst als leerer Step (L3). Über die Grenze von
// `ZUSATZ_LOCKS` weiteren Zielen hinaus kommt nichts dazu (wie im Motor).
export function mitLocks<T extends TeilSpur>(t: T, k: number, d: Lk): T {
  const da = locksAn(t, k), neu: Lk = {}; let zahl = Object.keys(da).filter(function (x) { return LOCK_SCHLUESSEL.has(x); }).length;
  for (const x of Object.keys(d)) {
    if (da[x] === d[x]) continue;
    if (LOCK_SCHLUESSEL.has(x) && da[x] === undefined) { if (zahl >= ZUSATZ_LOCKS) continue; zahl++; }
    neu[x] = d[x];
  }
  if (!Object.keys(neu).length) return t;
  const n = t.notes[k], aus = Object.assign({}, t);
  if (n) { const notes = t.notes.slice(); notes[k] = Object.assign({}, n, { lk: Object.assign({}, n.lk, neu) }); aus.notes = notes; }
  else { const tl = Object.assign({}, t.tl); tl[k] = Object.assign({}, tl[k], neu); aus.tl = tl; }
  return aus;
}
// Spur, wie sie auf Step `k` klingt: Grundwerte mit den Locks dieses Steps (Regler im Lock-Modus zeigen diese Werte).
export function lockSicht(t: Spur, lk: Lk): Spur {
  const v = Object.assign({}, t), kn = Object.assign({}, t.knobs), mg = (t.chainMenge || []).slice(), f = formEinsetzen(t.form);
  if (lk.f !== undefined) kn.FILTER = lk.f;
  if (lk.d !== undefined) kn.DECAY = lk.d;
  if (lk.h !== undefined) kn.HALL = lk.h;
  while (mg.length < (t.chain || []).length) mg.push(100);
  [0, 1, 2].forEach(function (i) { const x = lk['x' + (i + 1)]; if (x !== undefined) mg[i] = x; });
  Object.keys(lk).forEach(function (k) { if (LOCK_SCHLUESSEL.has(k) && k in f) f[k] = lk[k] as number; });
  if (lk.v !== undefined) v.vol = lk.v;
  if (lk.pan !== undefined) v.pan = lk.pan;
  if (lk.echo !== undefined) v.echo = lk.echo;
  // B3 (Rest): Regler der Stimm-Effekte und der Pedale der Spur.
  STIMM_LOCKS.forEach(function (k) { const x = lk[stimmLock(k)]; if (x !== undefined) v.stimmFx = Object.assign({}, v.stimmFx, { [k]: x }); });
  PEDALE.forEach(function (p) {
    [0, 1, 2].forEach(function (k) { const x = lk[pedalLock(p.id, k)]; if (x === undefined) return; const w = pedalWerte(v.pedale, p.id); w[k] = x; v.pedale = Object.assign({}, v.pedale, { [p.id]: w }); });
  });
  v.knobs = kn; v.chainMenge = mg; v.form = f;
  return v;
}
// Was ein Regler an `vorher` → `nachher` als Lock ändert: { Schlüssel: Wert } (nur lockbare Werte, L1).
export function lockAenderung(vorher: Spur, nachher: Spur): Lk {
  const d: Lk = {}, fa = formEinsetzen(vorher.form), fn = formEinsetzen(nachher.form), ma = vorher.chainMenge || [], mn = nachher.chainMenge || [];
  ([['FILTER', 'f'], ['DECAY', 'd'], ['HALL', 'h']] as const).forEach(function (x) { if (vorher.knobs[x[0]] !== nachher.knobs[x[0]]) d[x[1]] = nachher.knobs[x[0]]; });
  if (vorher.vol !== nachher.vol) d.v = nachher.vol;
  if ((vorher.pan ?? 0) !== (nachher.pan ?? 0)) d.pan = nachher.pan ?? 0; // B3: MIX · PAN und ECHO
  if ((vorher.echo ?? 0) !== (nachher.echo ?? 0)) d.echo = nachher.echo ?? 0;
  [0, 1, 2].forEach(function (i) { if (ma[i] !== mn[i] && mn[i] !== undefined) d['x' + (i + 1)] = mn[i]; });
  Object.keys(fn).forEach(function (k) { if (LOCK_SCHLUESSEL.has(k) && fa[k] !== fn[k]) d[k] = fn[k]; });
  const sa = stimmWerte(vorher), sn = stimmWerte(nachher);
  STIMM_LOCKS.forEach(function (k) { if (sa[k] !== sn[k]) d[stimmLock(k)] = sn[k]; });
  if (vorher.pedale !== nachher.pedale) PEDALE.forEach(function (p) {
    const a = pedalWerte(vorher.pedale, p.id), n = pedalWerte(nachher.pedale, p.id);
    [0, 1, 2].forEach(function (k) { if (a[k] !== n[k]) d[pedalLock(p.id, k)] = n[k]; });
  });
  return d;
}
export function tlUmsetzen(tl: Record<number, Lk> | undefined, abbild: (k: number) => number | null, extra?: Record<number, Lk> | null) {
  if (!Object.keys(tl || {}).length && !Object.keys(extra || {}).length) return tl; // nichts da: keine Änderung (keine Rückgängig-Stufe)
  const aus: Record<number, Lk> = {};
  Object.entries(tl || {}).forEach(function ([k, l]) { const z = abbild(Number(k)); if (z !== null && z >= 0 && z < 128) aus[z] = l; });
  Object.entries(extra || {}).forEach(function ([k, l]) { aus[Number(k)] = l; });
  return aus;
}
// T4 (Willi 2026-10-25): Name eines Teils für Display und Meldungen — der eigene, sonst „TEIL n“.
export function teilNameVon(st: Stand, t: number) { const x = st.teile[t]; return x && x.name ? x.name : 'PART ' + (t + 1); }
// Spur `t` des Songs mit dem Muster `p` eines Teils (Felder, die dem Muster fehlen, kommen von der Spur).
export function teilSpurIn(t: Spur, p: TeilSpur): Spur { return Object.assign({}, t, p); }
export function copyNotes(notes: (Note | null)[]): (Note | null)[] { return notes.map(function (n) { return n ? Object.assign({}, n, { lk: Object.assign({}, n.lk || {}) }) : null; }); }
