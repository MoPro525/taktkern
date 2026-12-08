// Brücke zwischen der Bedienlogik (wörtlich aus dem Mockup) und dem Klangmotor: Klangbibliothek für die
// SOUND-Liste (D2), Startbelegung, Tonhöhen und die Befehle, die aus einer Zustandsänderung folgen.
import verzeichnis from '../../../assets/klaenge/instrumente/instruments.json';
import bediengeraeusche from '../../../assets/klaenge/bediengeraeusche/auswahl.json';
import effekte from '../../../assets/effekte.json';
import ordnerDaten from '../../../assets/klang-ordner.json';
import namenAlt from '../../../assets/klaenge/namen-alt.json';
import einstellungen from '../../../assets/klaenge/einstellungen.json';
import kitsAbWerk from '../../../assets/klaenge/kits-ab-werk.json';
import lizenzen from './lizenzen.json';
import { BEDIENGERAEUSCHE, GERAEUSCH_PEGEL, METRO_KLANG, VORZAEHLER } from './setup';

interface Instrument {
  id: string;
  name: string;
  variant: string;
  category: string;
  hidden?: boolean;
  pieces?: { id: string; name: string; category: string }[];
  defaults?: { topMidi?: number; monophonic?: boolean };
}

const INSTRUMENTE = (verzeichnis as { instruments: Instrument[] }).instruments.filter((i) => !i.hidden);

// Die acht Kategorien der SOUND-Pads stehen im Mockup fest. Ihre Unterordner und die Genres der Kits stehen an einer
// Stelle: `assets/klang-ordner.json` (Lauf 8, B13). Lauf 15 (B33, Willi): die achte heißt SAMPLE statt EIGENE (die
// eigenen Samples, `maschine.ts` `ordnerVon`); der Unterordner EIGENE für geformte Klänge bleibt.
export const CATS = ['DRUMS', 'BASS', 'KEYS', 'SYNTH', 'PADS', 'LEADS', 'FX', 'SAMPLE'];

/** Anzeigename eines Klangs in der Liste (eindeutig). */
const NAMEN = new Map<string, string>(); // Name → Kennung (Instrument, Kit, Kit-Teil oder FX-Teil)
const KITS = new Map<string, Instrument>(); // Name → Kit

function eintragen(name: string, kennung: string) {
  let n = name;
  for (let i = 2; NAMEN.has(n); i++) n = `${name} ${i}`;
  NAMEN.set(n, kennung);
  return n;
}

/** Variante für die Liste ohne Presetnamen (“…”) und Zusätze nach dem Komma, damit sie in die Zeile passt. */
function variante(v: string): string {
  return v.replace(/\s*“[^"“”]*["“”]?/, '').split(',')[0].trim();
}

for (const ins of INSTRUMENTE) {
  if (ins.category === 'FX' && ins.pieces) {
    for (const t of ins.pieces) eintragen(`${t.name} · ${variante(ins.variant)}`, `${ins.id}/${t.id}`);
  } else if (ins.pieces) {
    // Ganze Kits stehen seit Lauf 8 nicht mehr in der Liste (dort Kit-Teile), ihre Namen bleiben ladbar: Zufalls-Kit,
    // eigene Kits und Projekte, die sie verwenden.
    KITS.set(eintragen(`Kit ${ins.name} · ${variante(ins.variant)}`, ins.id), ins);
  } else {
    eintragen(`${ins.name} · ${variante(ins.variant)}`, ins.id);
  }
}
// Kit-Teile einzeln, Name „Kick · Analog 808“ (Lauf 7, T15).
const KITNAME = new Map<string, string>(); // Kit-Kennung → eindeutiger Kurzname („Analog 808“, „Big Rusty“ statt „Schlagzeug“)
{
  const kits = INSTRUMENTE.filter((i) => i.category !== 'FX' && i.pieces);
  for (const k of kits) {
    const doppelt = kits.filter((x) => x.name === k.name).length > 1;
    KITNAME.set(k.id, doppelt ? variante(k.variant) : k.name);
  }
}
for (const ins of INSTRUMENTE) {
  if (ins.category === 'FX' || !ins.pieces) continue;
  for (const t of ins.pieces) eintragen(`${t.name} · ${KITNAME.get(ins.id)}`, `${ins.id}/${t.id}`);
}
const NAME_VON = new Map([...NAMEN].map(([n, k]) => [k, n])); // Kennung → Listenname

// ---------------------------------------------------------------------------------------------------------------
// Klang-Ordner (Lauf 8, B13, Willi): SOUND-Pads oben = Kategorie, unten = Unterordner; die Liste zeigt den gewählten
// Unterordner. DRUMS: Kit-Teile nach Unterordner, in der Liste nach Genre gruppiert (Zwischenzeilen sind nicht
// wählbar). KIT → SAMPLE WÄHLEN zeigt alle Kit-Teile in derselben Ordnung.

/** Listenzeile: Klang oder Zwischenzeile (Unterordner bzw. Genre). Ein Drum-Klang trägt sein Genre (`genre`); eine
 * Genre-Zeile zum Auf- und Zuklappen (D1, D2) trägt `klapp` (das Genre) und `offen`. */
export interface Eintrag { name: string; kopf?: 'ordner' | 'genre'; genre?: string; klapp?: string; offen?: boolean }
export interface Ordner { name: string; eintraege: Eintrag[] }

interface DrumOrdner { name: string; kategorie?: string; muster?: string; rest?: boolean }
const OD = ordnerDaten as {
  drums: { ordner: DrumOrdner[]; genres: string[]; kits: Record<string, string> };
  fx: { name: string; kategorien: string[] }[];
  melodisch: Record<string, { name: string; ids: string[] }[]>;
};

/** Unterordner eines Kit-Teils (erste passende Regel). */
function drumOrdner(teil: { id: string; category: string }): string {
  const o = OD.drums.ordner.find(
    (r) => r.kategorie === teil.category || (r.muster && new RegExp(r.muster).test(teil.id)) || r.rest,
  );
  return o ? o.name : 'PERC';
}

const DRUM_KITS = INSTRUMENTE.filter((i) => i.category !== 'FX' && i.pieces);
function drumEintraege(ordner: string): Eintrag[] {
  const aus: Eintrag[] = [];
  for (const g of OD.drums.genres) {
    const namen = DRUM_KITS.filter((k) => OD.drums.kits[k.id] === g).flatMap((k) =>
      (k.pieces ?? []).filter((t) => drumOrdner(t) === ordner).map((t) => NAME_VON.get(`${k.id}/${t.id}`) ?? ''),
    );
    if (namen.length) aus.push({ name: g, kopf: 'genre' }, ...namen.map((name) => ({ name, genre: g })));
  }
  return aus;
}

/** Drum-Genre, das in einem neuen Projekt offen ist (D3): das des Startkits (Analog 808). */
export const DRUM_GENRE_START = OD.drums.kits['fischer-tr808-kit'];
/** Ist das ein Drum-Genre der Bibliothek? */
export const istDrumGenre = (g: unknown): g is string => typeof g === 'string' && OD.drums.genres.includes(g);

/** D1, D2 (Willi 2026-10-27; Vorbild: Browser von MPC/Ableton merken sich den letzten Ort): In Drum-Listen ist nur das
 * Genre `offen` aufgeklappt; jede Genre-Zwischenzeile wird eine wählbare Zeile zum Auf- und Zuklappen, die Klänge
 * zugeklappter Genres fallen weg. Listen ohne Genre bleiben, wie sie sind. */
export function genreKlappen(eintraege: Eintrag[], offen: string): Eintrag[] {
  const aus: Eintrag[] = [];
  for (const e of eintraege) {
    if (e.kopf === 'genre' && istDrumGenre(e.name)) aus.push({ name: e.name, klapp: e.name, offen: e.name === offen });
    else if (!e.genre || e.genre === offen) aus.push(e);
  }
  return aus;
}

const ORDNER_LISTE: Record<string, Ordner[]> = {
  DRUMS: OD.drums.ordner.map((o) => ({ name: o.name, eintraege: drumEintraege(o.name) })),
  FX: OD.fx.map((o) => ({
    name: o.name,
    eintraege: INSTRUMENTE.filter((i) => i.category === 'FX').flatMap((i) =>
      (i.pieces ?? []).filter((t) => o.kategorien.includes(t.category)).map((t) => ({ name: NAME_VON.get(`${i.id}/${t.id}`) ?? '' })),
    ),
  })),
  // SAMPLE hat keine Bibliotheks-Ordner: ihre Liste sind die eigenen Samples (Lauf 15, `maschine.ts` `ordnerVon`).
};
for (const [kat, ordner] of Object.entries(OD.melodisch)) {
  ORDNER_LISTE[kat] = ordner.map((o) => ({ name: o.name, eintraege: o.ids.map((id) => ({ name: NAME_VON.get(id) ?? '' })) }));
}
/** Unterordner je Kategorie; leere gibt es nicht (Funktionskarte B13). */
export const ORDNER: Record<string, Ordner[]> = Object.fromEntries(
  CATS.map((c) => [c, (ORDNER_LISTE[c] ?? []).filter((o) => o.eintraege.some((e) => !e.kopf))]),
);
/** Alle wählbaren Klänge einer Kategorie in der Reihenfolge der Ordner. */
export const SOUNDS: Record<string, string[]> = Object.fromEntries(
  CATS.map((c) => [c, ORDNER[c].flatMap((o) => o.eintraege.filter((e) => !e.kopf).map((e) => e.name))]),
);
const KATEGORIE = new Map(CATS.flatMap((c) => SOUNDS[c].map((n) => [n, c] as const)));
/** Kategorie eines Listennamens (eigene Klänge, Meldung „BASS · EIGENE“); ganze Kits (alte Projekte) zählen zu DRUMS,
 * eigene Samples zu SAMPLE. */
export function kategorieVon(name: string): string | null {
  if (istSample(name)) return 'SAMPLE';
  return KATEGORIE.get(name) ?? (KITS.has(name) ? 'DRUMS' : null);
}

// ---------------------------------------------------------------------------------------------------------------
// Eigene Samples (Lauf 15, B33): gerätweit, je Sample feste ID, Name, Art, Grundton, Länge (Ablage `samples`, Motor
// `samples.rs`). Eine Spur und ein Kit-Slot tragen `sample:<id>` — nie den Namen, darum ändert Umbenennen keinen Klang
// (Regel 14). Das Verzeichnis kommt aus dem Zustand (`samples`) und wird nur von `Logik.setState` gesetzt.

/** Ein eigenes Sample; `gruppe` = Gruppe in der Liste (F21: RECORDINGS, IMPORTS oder Ordnername; ältere haben keine),
 * `datei` = langer Name aus dem Dateinamen, wenn er nicht in zwölf Stellen passt (F18, läuft in der Liste durch). */
export interface SampleInfo { id: string; name: string; art: 'schlag' | 'melodie'; grundton: number; laenge: number; zeit: number; gruppe?: string; datei?: string }
/** F21 (Regel 12): Ergebnis eines IMPORT mit mehreren Dateien oder Ordnern. */
export interface Sammlung { infos: SampleInfo[]; abgeschnitten: number; fehler: number; zuviel: boolean }
const SAMPLE_PRAEFIX = 'sample:';
let SAMPLES = new Map<string, SampleInfo>();
/** Spiegel des Zustandsfelds `samples` (einzige Stelle: `Logik.setState` in maschine.ts). */
export function samplesSetzen(liste: SampleInfo[] | undefined) {
  SAMPLES = new Map((liste ?? []).map((x) => [x.id, x]));
}
/** Klang-Wert einer Spur für das Sample `id`. */
export const sampleSound = (id: string) => SAMPLE_PRAEFIX + id;
const istSample = (sound: string | null | undefined) => !!sound && sound.startsWith(SAMPLE_PRAEFIX);
/** Das Sample hinter einem Klang-Wert; `null`, wenn es keins ist oder es fehlt (gelöscht). */
function sampleVon(sound: string, liste?: SampleInfo[]): SampleInfo | null {
  if (!istSample(sound)) return null;
  const id = sound.slice(SAMPLE_PRAEFIX.length);
  return (liste ? liste.find((x) => x.id === id) : SAMPLES.get(id)) ?? null;
}
/** Kennung im Motor (Regel 12, eine Stelle für Art und Spurart): SCHLAG `sample/<id>` (mit `/` wie ein Kit-Teil),
 * MELODIE `sample:<id>:<grundton>` (wie `motor::samples::kennung`). */
function sampleKennung(x: SampleInfo): string {
  return x.art === 'melodie' ? `sample:${x.id}:${x.grundton}` : `sample/${x.id}`;
}
const sampleKennungIn = (sound: string, liste: SampleInfo[] | undefined) => {
  const x = sampleVon(sound, liste ?? []);
  return x ? sampleKennung(x) : null;
};
/** Spuren, deren Sample fehlt (Projekt geladen, Sample gelöscht): sie bleiben still. */
export const fehlendeSamples = (tracks: { sound: string }[]) => tracks.filter((t) => istSample(t.sound) && !sampleVon(t.sound)).length;

// Lauf 10 (B24, Willi): Name und Art einer Spur folgen ihrem Klang — eine Quelle, nichts davon wird gespeichert.
const ORDNER_NAME = new Map(CATS.flatMap((c) => ORDNER[c].flatMap((o) => o.eintraege.filter((e) => !e.kopf).map((e) => [e.name, o.name] as const))));
/** Art einer Spur: Kit- und FX-Teile (Kategorien DRUMS und FX) sind Schläge, jeder andere Klang ist Melodie, ohne
 * Klang aus der Bibliothek ist die Spur leer. Dieselbe Frage wie im Motor (Einmal-Schlag = Kennung mit Teil). */
export type SpurArt = 'schlag' | 'melodie' | 'vocals' | 'leer';
export function spurArt(sound: string, spur: number): SpurArt {
  if (istVocals(sound)) return 'vocals'; // Lauf 16 (B34): dritte Spurart
  const k = sound ? kennung(sound, spur) : null;
  if (!k) return 'leer';
  return k.includes('/') ? 'schlag' : 'melodie';
}
// ---------- Lauf 16 (B34): VOCALS — Spurart und Takes ----------
/** Klang-Wert einer Vocals-Spur (Regel 1): kein Klang aus der Bibliothek; was klingt, ist der aktive Take ihres Teils. */
export const VOCALS = 'vocals';
export const istVocals = (sound: string | null | undefined) => sound === VOCALS;
/** Höchstens so viele Takes je Teil und Spur (Regel 4, wie `motor::takes::MAX_TAKES`). */
export const MAX_TAKES = 8;
/** Takes einer Vocals-Spur in einem Teil (Regel 4, 8): feste Plätze 1–8 (Pads), `aktiv` = der Platz, der spielt.
 * V2 (Willi 2026-11-16): `ver` = Versatz je Take-ID [Sechzehntel der Spur, ms] (OFFSET, FINE); fehlt = 0. */
export interface TakeListe { ids: (string | null)[]; aktiv: number | null; ver?: Record<string, [number, number]> }
/** V2: OFFSET höchstens so viele Sechzehntel (längste Spur), FINE höchstens so viele ms in beide Richtungen. */
const VERSATZ_STEPS = 128;
export const VERSATZ_MS = 100;
/** V2: Versatz des aktiven Takes [Sechzehntel, ms]; [0, 0] ohne Take oder Versatz. */
export function takeVersatz(st: { teile: { takes?: Record<number, TakeListe> }[] }, teil: number, spur: number): [number, number] {
  const l = takesVon(st, teil, spur), id = l.aktiv !== null ? l.ids[l.aktiv] : null;
  return (id && l.ver?.[id]) || [0, 0];
}
/** Gültige Take-IDs wie im Motor (`takes::id_gueltig`). */
const takeIdGueltig = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/.test(id);
/** Kennung im Motor (`take:<projekt>:<take>`, wie `motor::takes::kennung`). */
const takeKennung = (projId: string, id: string) => `take:${projId}:${id}`;
/** Takes der Spur `spur` in Teil `teil` (leer, wenn es keine gibt). */
export function takesVon(st: { teile: { takes?: Record<number, TakeListe> }[] }, teil: number, spur: number): TakeListe {
  return st.teile[teil]?.takes?.[spur] ?? { ids: Array(MAX_TAKES).fill(null), aktiv: null };
}
/** ID des aktiven Takes oder `null`. */
function aktiverTake(st: { teile: { takes?: Record<number, TakeListe> }[] }, teil: number, spur: number): string | null {
  const l = takesVon(st, teil, spur);
  return l.aktiv !== null ? (l.ids[l.aktiv] ?? null) : null;
}
/** Alle Take-IDs, auf die der Zustand verweist (für „löschsicher“: eine Datei geht erst, wenn niemand mehr verweist). */
export function takeVerweise(st: { teile: { takes?: Record<number, TakeListe> }[] }): Set<string> {
  const ids = new Set<string>();
  for (const t of st.teile) for (const l of Object.values(t.takes ?? {})) for (const id of l.ids) if (id) ids.add(id);
  return ids;
}
/** Takes einer Datei (projekt.ts): nur gültige IDs auf den Plätzen 1–8, `aktiv` auf einem belegten Platz. */
export function takesEinsetzen(roh: unknown): Record<number, TakeListe> {
  const aus: Record<number, TakeListe> = {};
  if (typeof roh !== 'object' || roh === null || Array.isArray(roh)) return aus;
  for (const [k, v] of Object.entries(roh as Record<string, unknown>)) {
    const spur = Number(k);
    if (!Number.isInteger(spur) || spur < 0 || spur > 15 || typeof v !== 'object' || v === null) continue;
    const l = v as { ids?: unknown; aktiv?: unknown };
    const ids = Array.from({ length: MAX_TAKES }, (_, i) => (Array.isArray(l.ids) && takeIdGueltig(l.ids[i]) ? l.ids[i] as string : null));
    if (!ids.some(Boolean)) continue;
    const aktiv = Number.isInteger(l.aktiv) && ids[l.aktiv as number] ? l.aktiv as number : ids.findIndex(Boolean);
    // V2: Versatz nur für Takes der Liste, ganzzahlig und im Bereich der Regler, ohne Nullen.
    const roh = (v as { ver?: unknown }).ver, ver: Record<string, [number, number]> = {};
    if (typeof roh === 'object' && roh !== null && !Array.isArray(roh)) {
      for (const [id, w] of Object.entries(roh as Record<string, unknown>)) {
        if (!ids.includes(id) || !Array.isArray(w) || !Number.isInteger(w[0]) || !Number.isInteger(w[1])) continue;
        const st = Math.max(-VERSATZ_STEPS, Math.min(VERSATZ_STEPS, w[0])), ms = Math.max(-VERSATZ_MS, Math.min(VERSATZ_MS, w[1]));
        if (st || ms) ver[id] = [st, ms];
      }
    }
    aus[spur] = Object.keys(ver).length ? { ids, aktiv, ver } : { ids, aktiv };
  }
  return aus;
}
/** Welche Takes der Motor in jedem Teil spielt: (Teil, Spur) → Kennung, nur was sich geändert hat. Nur Vocals-Spuren
 * spielen einen Take; wird eine Spur wieder normal, bekommt der Motor `null` (die Takes bleiben im Projekt, Regel 1). */
export function takeWahl(alt: Zustand | null, neu: Zustand): { teil: number; spur: number; kennung: string | null; take: true }[] {
  const aus: { teil: number; spur: number; kennung: string | null; take: true }[] = [];
  const k = (st: Zustand, t: number, i: number) => {
    if (t >= st.teile.length || !istVocals(teilSpuren(st, t)[i]?.sound) || !st.projId) return null;
    const id = aktiverTake(st, t, i);
    return id ? takeKennung(st.projId, id) : null;
  };
  const n = Math.max(neu.teile.length, alt?.teile.length ?? 0);
  for (let t = 0; t < n; t++) {
    for (let i = 0; i < 16; i++) {
      const kn = k(neu, t, i);
      if (alt ? k(alt, t, i) !== kn : kn !== null) aus.push({ teil: t, spur: i, kennung: kn, take: true });
    }
  }
  return aus;
}

/** Name einer Spur: der Unterordner ihres Klangs (KICK, TOM, SYNTH-BASS, E-PIANO …), bei einem eigenen Klang dessen
 * Name, ohne Klang „— LEER“. */
export function spurName(sound: string, spur: number, eigen?: string | null): string {
  if (istVocals(sound)) return 'VOCALS';
  if (spurArt(sound, spur) === 'leer') return istSample(sound) ? 'SAMPLE MISSING' : '— EMPTY';
  if (eigen) return eigen;
  const smp = sampleVon(sound);
  if (smp) return smp.name;
  return ORDNER_NAME.get(teilName(sound, spur)) ?? kurz(sound).toUpperCase();
}

/** Listenname des Teils, das eine Spur aus einem ganzen Kit spielt („Kit Analog 808 · …“ auf Spur 2 → „Snare · Analog 808“);
 * andere Namen unverändert. Für Zufalls-Kit und ältere Projekte, damit Listen den geladenen Klang finden
 * (Abschluss-Gegenprüfung Lauf 8, Befund 2). */
export function teilName(name: string, spur: number): string {
  const smp = sampleVon(name);
  if (smp) return smp.name;
  const kit = KITS.get(name);
  const k = kit ? kitTeil(kit, spur) : null;
  return (k && NAME_VON.get(k)) || name;
}

/** KIT → SAMPLE WÄHLEN: alle Kit-Teile, Unterordner und Genres als Zwischenzeilen. */
export const SAMPLE_LISTE: Eintrag[] = ORDNER.DRUMS.flatMap((o) => [{ name: o.name, kopf: 'ordner' as const }, ...o.eintraege]);
/** Unterordner, mit dem SAMPLE WÄHLEN auf einem Slot ohne Teil aus der Liste beginnt (Rolle des Slots). */
export const SLOT_ORDNER = ['KICK', 'SNARE', 'CLAP', 'HI-HAT', 'HI-HAT', 'TOM', 'PERC', 'PERC'];
/** SETUP → INFO (Lauf 7, T16, O3): Credits aus dem Klangverzeichnis. Seit Runde 26 (Willi 2026-10-30) sind alle
 * Quellen CC0 oder gemeinfrei; sie stehen als Dank da, keine verlangt eine Nennung. Zeile = Urheber · Titel, rechts
 * die Lizenz. */
interface Quelle { title: string; author: string; license: string }
export const CREDITS: { name: string; titel: string; lizenz: string }[] = [
  ...((verzeichnis as { credits?: Quelle[] }).credits ?? []),
  // Lauf 13 (B40): Bediengeräusche, alle CC0 — Quelle `assets/klaenge/bediengeraeusche/auswahl.json`.
  ...bediengeraeusche.map((q): Quelle => ({ title: q.titel, author: q.urheber, license: q.lizenz })),
].map((c) => ({ name: `${c.author} · ${c.title}`, titel: c.title, lizenz: c.license }));

/** SETUP → INFO → SOFTWARE LICENSES (Willi 2026-10-30): die fremden Bibliotheken in der App mit Version und Lizenz; MIT, BSD
 * und Apache verlangen den vollen Lizenztext. Die Liste schreibt `scripts/lizenzen-bauen.mjs` (vor jedem TestFlight-Build). */
export const OPEN_SOURCE = lizenzen.liste.map((e) => ({ name: `${e.n} ${e.v}`, lizenz: e.l, text: e.t }));

/** Lizenztext einer Bibliothek aus OPEN_SOURCE, umbrochen auf die Breite einer Display-Zeile (Leerzeilen bleiben,
 * überlange Wörter wie Adressen werden geteilt). */
export function lizenzZeilen(i: number, breite = 34): string[] {
  const text = lizenzen.texte[OPEN_SOURCE[i]?.text ?? -1] ?? '';
  const zeilen: string[] = [];
  for (const absatz of text.split('\n')) {
    let zeile = '';
    for (let wort of absatz.trim().split(/\s+/).filter(Boolean)) {
      while (wort.length > breite) { if (zeile) { zeilen.push(zeile); zeile = ''; } zeilen.push(wort.slice(0, breite)); wort = wort.slice(breite); }
      if (zeile && zeile.length + 1 + wort.length > breite) { zeilen.push(zeile); zeile = wort; } else zeile = zeile ? zeile + ' ' + wort : wort;
    }
    zeilen.push(zeile);
  }
  while (zeilen.length && !zeilen[zeilen.length - 1]) zeilen.pop();
  return zeilen;
}


// Rolle der Drum-Spuren 1–8 (G8): welches Kit-Teil eine Spur aus einem Kit bekommt.
const ROLLEN: { kategorie: string; muster: RegExp }[] = [
  { kategorie: 'Kick', muster: /kick/ },
  { kategorie: 'Snare', muster: /snare/ },
  { kategorie: 'Clap', muster: /clap/ },
  { kategorie: 'Hat', muster: /hat-closed|hh-closed|closed/ },
  { kategorie: 'Hat', muster: /hat-open|open/ },
  { kategorie: 'Perc', muster: /tom/ },
  // XMAS Pop (F20, 2026-11-30): Röhrenglocke auf Spur 7, Becken-Glocke auf Spur 8; Spur 6 bekommt das Tamburin als
  // erstes Perc-Teil.
  { kategorie: 'Perc', muster: /rim|sidestick|stick|tubular/ },
  { kategorie: 'Perc', muster: /maracas|shaker|perc|conga|cowbell|ride-bell/ },
];

/** Kit-Teil eines Kits für eine Drum-Spur (Rolle aus der Spurnummer). */
function kitTeil(kit: Instrument, spur: number): string | null {
  const teile = kit.pieces ?? [];
  if (!teile.length) return null;
  const r = ROLLEN[spur] ?? ROLLEN[7];
  const treffer =
    teile.find((t) => r.muster.test(t.id)) ??
    teile.find((t) => t.category === r.kategorie) ??
    (r.kategorie === 'Clap' ? teile.find((t) => t.category === 'Snare') : undefined) ??
    teile.find((t) => t.category === 'Perc') ??
    teile[0];
  return `${kit.id}/${treffer.id}`;
}

/** Englisch überall (Glossar A2, Willi 2026-10-27): Dateien speichern einen Bibliotheksklang über seine Kennung
 * (`klangSpeichern`), damit ein neuer Listenname keinen Klang mehr verstummen lässt. Beim Laden wird daraus wieder der
 * Listenname; Stände von vorher tragen den deutschen Listennamen, den `namen-alt.json` seiner Kennung zuordnet. Samples,
 * eigene Klänge und Unbekanntes bleiben, wie sie sind. */
const ALT = namenAlt as { klaenge: Record<string, string>; presets: Record<string, string> };
export function klangLaden(wert: string): string {
  if (!wert || NAMEN.has(wert) || KITS.has(wert) || istSample(wert)) return wert;
  const k = NAME_VON.has(wert) ? wert : ALT.klaenge[wert];
  return (k && NAME_VON.get(k)) || wert;
}
export const klangSpeichern = (name: string): string => NAMEN.get(name) ?? name;
/** Preset-Name einer Datei → Name heute (Spur-Ketten und MASTER von vorher tragen den deutschen Namen). */
export const presetLaden = (n: string): string => ALT.presets[n] ?? n;

/** Kennung im Motor zu einem Listennamen; `null` = kein Klang aus der Bibliothek (z. B. Mockup-Platzhalter). */
export function kennung(name: string, spur: number): string | null {
  if (istSample(name)) {
    const x = sampleVon(name);
    return x ? sampleKennung(x) : null;
  }
  const kit = KITS.get(name);
  if (kit) return kitTeil(kit, spur);
  return NAMEN.get(name) ?? null;
}

const KURZ = new Map<string, string>(); // Listenname → Kurzname fürs Pad (Name ohne Variante)
function kurzEintragen() {
  const zaehl = new Map<string, number>();
  const basis = (k: string) => {
    const [id, teil] = k.split('/');
    const ins = INSTRUMENTE.find((i) => i.id === id);
    if (!ins) return k;
    if (teil) return ins.pieces?.find((t) => t.id === teil)?.name ?? k;
    return ins.pieces ? `Kit ${ins.name}` : ins.name;
  };
  for (const k of NAMEN.values()) zaehl.set(basis(k), (zaehl.get(basis(k)) ?? 0) + 1);
  for (const [n, k] of NAMEN) {
    const b = basis(k);
    const ins = INSTRUMENTE.find((i) => i.id === k.split('/')[0]);
    // Mehrdeutig (z. B. drei Flügel): erstes Wort der Variante dazu.
    KURZ.set(n, (zaehl.get(b) ?? 0) > 1 && ins ? `${b} ${ins.variant.split(/[ ,]/)[0]}` : b);
  }
}
kurzEintragen();

/** Name eines KIT-Slots: das Teil, das die Spur aus dem Kit spielt, und das Kit (Prüfbefund K7: alle Slots hießen
 * sonst „Kit Analog 808“). Andere Klänge: Kurzname. */
export function slotName(name: string, spur: number): string {
  if (istSample(name)) return sampleVon(name)?.name ?? 'SAMPLE MISSING';
  const kit = KITS.get(name);
  const teilId = kit ? kitTeil(kit, spur)?.split('/')[1] : undefined;
  const teil = kit?.pieces?.find((t) => t.id === teilId);
  if (teil && kit) return `${teil.name} ${KITNAME.get(kit.id) ?? kit.name}`;
  // Einzelnes Kit-Teil aus SAMPLE WÄHLEN: ebenso Teil und Kit.
  const [id, tid] = (NAMEN.get(name) ?? '').split('/');
  const ins = tid ? INSTRUMENTE.find((i) => i.id === id && i.category !== 'FX') : undefined;
  const t1 = ins?.pieces?.find((t) => t.id === tid);
  return t1 && ins ? `${t1.name} ${KITNAME.get(ins.id) ?? ins.name}` : kurz(name);
}

/** Kurzname eines Listennamens für die Pads (die Pads sind zu klein für Name und Variante). */
function kurz(name: string): string {
  return KURZ.get(name) ?? name;
}

// ---------------------------------------------------------------------------------------------------------------
// Spur-Effekte (Lauf 5, K1): Presets aus `assets/effekte.json` — dieselbe Datei liest der Motor, die Reihenfolge ist
// die Preset-Nummer im Befehl `kette`.

export const PRESETS = (effekte as { presets: { name: string; ziel: string[] }[] }).presets;
const PRESET_NR = new Map(PRESETS.map((p, i) => [p.name, i]));
/** MASTER (Lauf 9, T12): Summen-Effekte aus derselben Datei; die Reihenfolge ist die Nummer im Befehl `summe`. */
export const MASTER_FX = (effekte as unknown as { master: { name: string }[] }).master.map((p) => p.name);
/** Höchstens so viele Summen-Effekte zugleich (wie `MASTER_PLAETZE` im Motor). */
export const MASTER_PLAETZE = 4;

/** MASTER · HALL (Lauf 12, T5): GRÖSSE, DÄMPFUNG, VORVERZÖGERUNG, PEGEL je 0–100 — Grundstellung = der Raum vor Lauf 12
 * (Motor `RaumWerte::default`). */
export const RAUM_GRUND = { g: 50, d: 30, v: 0, p: 50 };
/** MASTER · ECHO (Lauf 12, T5): ZEIT 0–4, RÜCKKOPPLUNG und FILTER 0–90, PING-PONG 0/1 (Motor `EchoWerte::default`). */
export const ECHO_GRUND = { z: 1, r: 30, f: 30, pp: 0 };
export const ECHO_ZEITEN = ['1/16', '1/8', '1/8 DOT.', '1/4', '1/4 DOT.'];
/** Sechzehntel je Echo-Zeit (Motor `ECHO_ZEITEN`). */
export const ECHO_STEPS = [1, 2, 3, 4, 6];
/** Nachhallzeit bis −60 dB zu GRÖSSE (wie `RaumWerte::nachhall_s` im Motor) und VORVERZÖGERUNG in Sekunden. */
export const nachhallSek = (g: number) => (3 * (1378 / 44100)) / -Math.log10(0.84 + (Math.max(0, Math.min(100, g)) - 50) * 0.0026);
export const vorSek = (v: number) => (Math.max(0, Math.min(100, v)) / 100) * 0.2;

/** Rolle eines Klangs für die Preset-Auswahl (aus dem Klang, nicht aus der Spurnummer — FEHLER.md Nr. 51). */
export function rolle(name: string, spur: number): string | null {
  if (istVocals(name)) return 'vocals'; // Lauf 16 (B34, Regel 12): eigene Presets in SPUR-FX, kein Pumpen
  const k = kennung(name, spur);
  if (!k) return null;
  // Lauf 15 (B33): ein Sample SCHLAG wie Percussion, MELODIE wie ein Instrument.
  if (istSample(name)) return k.includes('/') ? 'perc' : 'instrument';
  const [id, teilId] = k.split('/');
  const ins = INSTRUMENTE.find((i) => i.id === id);
  if (!ins) return null;
  if (teilId) {
    if (ins.category === 'FX') return 'fx';
    const kat = ins.pieces?.find((t) => t.id === teilId)?.category ?? '';
    return { Kick: 'kick', Snare: 'snare', Clap: 'clap', Hat: 'hat' }[kat] ?? 'perc';
  }
  if (['Bass', 'Synth Bass'].includes(ins.category)) return 'bass';
  if (['Synth Pads', 'Strings', 'Synth Leads'].includes(ins.category)) return 'flaeche';
  return 'instrument';
}

/** Presets für die SPUR-FX-Pads einer Spur: Ziel passt zur Rolle, Reihenfolge der Datei (rollen-eigene zuerst).
 * Aktive Effekte stehen immer mit auf den Pads, auch nach einem Klangwechsel — sonst ließen sie sich nicht abwählen
 * (Prüfbefund 6; wie bei Elektron bleiben Effekte beim Samplewechsel). */
export function spurFxListe(name: string, spur: number, aktiv: string[] = []): string[] {
  const r = rolle(name, spur);
  // „Drums zusammenkleben“ ist eine Kit-Einstellung (Lauf 6): nur auf den Drum-Spuren 1–8 angeboten.
  const passend = r
    ? PRESETS.filter((p) => p.ziel.includes(r) && (spur < 8 || p.name !== 'Glue Drums')).map((p) => p.name)
    : [];
  // Lauf 16 (Regel 12): Vocals in Willis Reihenfolge (TELEFON steht in der Datei weiter vorn, weil Instrumente ihn teilen).
  if (r === 'vocals') passend.sort((a, b) => VOCALS_FX.indexOf(a) - VOCALS_FX.indexOf(b));
  // F11: Auf allen Spuren außer VOCALS führt das 16. Pad zu den Pedalen; sie stehen nie auf dieser Seite, auch nicht
  // als aktiver Effekt.
  const plaetze = r === 'vocals' ? 16 : 15;
  return [...passend, ...aktiv.filter((n) => istPreset(n) && !pedalPreset(n) && !passend.includes(n))].slice(0, plaetze);
}

/** F11: Hat die Spur die Pad-Seite der Pedale? Jede außer VOCALS. */
export const mitPedalen = (name: string) => !istVocals(name);
/** F11: Stehen dort auch die Pedale für alle Drums zusammen? Auf den Drum-Spuren 1–8 mit einem Drum-Klang (wie GLUE DRUMS). */
export function mitDrumPedalen(name: string, spur: number): boolean {
  const r = rolle(name, spur);
  return spur < 8 && r !== null && ['kick', 'snare', 'clap', 'hat', 'perc'].includes(r);
}

const VOCALS_FX = ['Presence', 'De-Ess', 'Phone', 'Radio', 'Double', 'Echo Throw', 'Reverb', 'Tune', 'Harmony', 'Vocoder'];

// ---------- F11 (Willi 2026-11-27): die Pedale ----------
// Effekte mit drei eigenen Reglern und MIX (Motor: `pedale.rs`, `fuzz.rs`). Sie liegen auf einer eigenen Pad-Seite
// („PEDALS ▸“ unten rechts in FX und in MASTER; Willi: „Ja, eigene Seite“): auf einer Spur als Platz der Kette, auf den
// Drum-Spuren 1–8 daneben für alle Drums zusammen (wie GLUE DRUMS: kein Platz der Spur), in MASTER als Summen-Effekt.
/** Namen der Pedale im Motor (`PedalJs` in `befehle.rs`). */
export type PedalName = 'fuzz' | 'ring' | 'huellfilter' | 'hart' | 'schwell';
/** Die drei Regler eines Pedals, je 0–100. */
export type PedalW = [number, number, number];
export type PedalSatz = Partial<Record<PedalName, PedalW>>;
const hz = (x: number) => (x < 1000 ? Math.round(x) + ' HZ' : (x / 1000).toFixed(x < 10000 ? 1 : 0) + ' KHZ');
const zahl = (v: number) => v + '';
/**
 * Die Pedale in der Reihenfolge ihrer Pads. `preset` = Spur-Preset in `assets/effekte.json` (Name in `chain`), `summe`
 * = Summen-Preset (Name in `masterFx`, zugleich der Name auf den Pads), `drums` = das Pad für alle Drums zusammen und der
 * Name seiner Regler-Seite. `regler` = Namen der drei Regler (`null` = keiner), `zeigen` = ihr Wert im Display,
 * `grund` = Grundstellung wie `Pedal::grund` im Motor, `hinweis` = Kontextzeile der Regler-Seite. Die Namen der Pedale
 * stehen nur hier und in der Preset-Datei.
 */
export const PEDALE: { id: PedalName; preset: string; summe: string; drums: string; regler: [string, string, string | null]; zeigen: ((v: number) => string)[]; grund: PedalW; hinweis: string }[] = [
  { id: 'fuzz', preset: 'Octave Fuzz', summe: 'OCTAVE FUZZ', drums: 'FUZZ DRUMS', regler: ['GAIN', 'TONE', 'OCTAVE'], zeigen: [zahl, zahl, zahl], grund: [60, 50, 50], hinweis: 'TONE: MIDS ◂ ▸ SCOOP' },
  { id: 'ring', preset: 'Ring Mod', summe: 'RING MOD', drums: 'RING DRUMS', regler: ['FREQ', 'RATE', 'DEPTH'],
    zeigen: [(v) => hz(30 * (4000 / 30) ** (v / 100)), (v) => { const r = 0.1 * 250 ** (v / 100); return (r < 10 ? r.toFixed(1) : Math.round(r)) + ' HZ'; }, zahl], grund: [45, 30, 0], hinweis: 'RATE · DEPTH: MOVEMENT' },
  { id: 'huellfilter', preset: 'Env Filter', summe: 'ENV FILTER', drums: 'FILTER DRUMS', regler: ['SENS', 'CUTOFF', 'RESO'], zeigen: [zahl, (v) => hz(80 * 25 ** (v / 100)), zahl], grund: [70, 30, 60], hinweis: 'LOUD HITS OPEN FILTER' },
  { id: 'hart', preset: 'Hard Drive', summe: 'HARD DRIVE', drums: 'DRIVE DRUMS', regler: ['DRIVE', 'FILTER', null], zeigen: [zahl, (v) => hz(500 * 32 ** (v / 100)), zahl], grund: [60, 60, 0], hinweis: 'FILTER: DARK ◂ ▸ BRIGHT' },
  { id: 'schwell', preset: 'Swell', summe: 'SWELL', drums: 'SWELL DRUMS', regler: ['ATTACK', 'SENS', null],
    zeigen: [(v) => { const sek = 0.02 * 100 ** (v / 100); return sek < 1 ? Math.round(sek * 1000) + ' MS' : sek.toFixed(1) + ' S'; }, zahl, zahl], grund: [40, 50, 0], hinweis: 'CUTS THE ATTACK' },
];
export const pedalVon = (id: PedalName) => PEDALE.find((p) => p.id === id)!;
/** Das Pedal zu einem Namen in `chain` (Spur), zu einem Pad „alle Drums“ oder zu einem Summen-Effekt. */
export const pedalPreset = (name: string | null | undefined) => PEDALE.find((p) => p.preset === name);
export const pedalDrums = (name: string | null | undefined) => PEDALE.find((p) => p.drums === name);
export const pedalSumme = (name: string | null | undefined) => PEDALE.find((p) => p.summe === name);
/** Die Regler eines Pedals an einem Ort (Kopie); fehlt etwas, gilt die Grundstellung. */
export const pedalWerte = (s: PedalSatz | null | undefined, id: PedalName): PedalW => (s?.[id] ?? pedalVon(id).grund).slice() as PedalW;
const ganz100 = (v: unknown, vor: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : vor);
/** Regler aus einer Datei: nur bekannte Pedale, je drei ganze Zahlen 0–100 (Unsinn → Grundstellung des Reglers);
 * `undefined`, wenn nichts Brauchbares da ist. */
export function pedaleEinsetzen(x: unknown): PedalSatz | undefined {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return undefined;
  const r = x as Record<string, unknown>, aus: PedalSatz = {};
  for (const p of PEDALE) {
    const w = r[p.id];
    if (Array.isArray(w)) aus[p.id] = [ganz100(w[0], p.grund[0]), ganz100(w[1], p.grund[1]), ganz100(w[2], p.grund[2])];
  }
  return Object.keys(aus).length ? aus : undefined;
}
/** MIX je Pedal aus einer Datei (alle Drums zusammen): ganze Zahlen 0–100, nur bekannte Pedale. */
export function pedalMixEinsetzen(x: unknown): Partial<Record<PedalName, number>> {
  const aus: Partial<Record<PedalName, number>> = {};
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return aus;
  for (const p of PEDALE) { const v = (x as Record<string, unknown>)[p.id]; if (typeof v === 'number' && Number.isFinite(v)) aus[p.id] = ganz100(v, 0); }
  return aus;
}
const pedalGleich = (a: PedalW, b: PedalW) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const pedalBefehl = (id: PedalName, ort: 'spur' | 'drums' | 'summe', w: PedalW, wo: { teil?: number; spur?: number } = {}): JsBefehl =>
  ({ art: 'pedal', pedal: id, ort, ...wo, werte: [w[0] / 100, w[1] / 100, w[2] / 100] });

// ---------- Lauf 17 (B46): Stimme bearbeiten — KORRIGIEREN, HARMONIE, VOCODER ----------
/** Die drei Stimm-Effekte der Vocals-Spur (Regeln 1, 5, 7): SPUR-FX-Presets mit eigener Regler-Seite (Pad halten,
 * Regel 16). Ihre MENGE ist die Menge des Platzes in der Kette (eine Quelle mit MODUS, Regel 16). */
const STIMM_FX = ['Tune', 'Harmony', 'Vocoder'] as const;
export const istStimmFx = (name: string) => (STIMM_FX as readonly string[]).includes(name);
/** Name auf Pad und Seitenname (seit Englisch überall passt TUNE in eine Zeile; vorher brach KORRIGIEREN an der Silbe). */
export const stimmFxAnzeige = (name: string) => name.toUpperCase();
/** HARMONIE · INTERVALL (Regel 5): Stufen der Tonleiter über dem gesungenen Ton bzw. eine Oktave tiefer. */
export const INTERVALLE = ['3RD', '5TH', '3RD + 5TH', 'OCTAVE DOWN'];
/** Dieselben auf dem Regler (dort passen höchstens 7 Zeichen, `gehaeuse-fest`); den vollen Namen zeigt die Kontextzeile. */
export const INTERVALLE_KURZ = ['3RD', '5TH', '3 + 5', 'OCT. ↓'];
/** Einstellungen der Stimm-Effekte einer Spur, je 0–100 bzw. Index; fehlt ein Wert, gilt `STIMM_GRUND`. `von` = Spur,
 * deren Töne der VOCODER singt (fehlt = die erste Melodie-Spur mit Noten, Regel 7); `hvon` = Spur, deren Akkord die
 * HARMONIE singt (fehlt = TONART, H3). TEMPO 90 % (K2, Fixes nach Build 30; vorher 50 %). */
export interface StimmFx { tempo?: number; intervall?: number; hvon?: number; von?: number; klang?: number; mischung?: number }
const STIMM_GRUND = { tempo: 90, intervall: 0, klang: 50, mischung: 20 };

/** Einstellungen aus einer Datei: nur bekannte Felder, ganzzahlig im Bereich; sonst `undefined` (Grundstellung). */
export function stimmFxEinsetzen(x: unknown): StimmFx | undefined {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return undefined;
  const r = x as Record<string, unknown>, aus: StimmFx = {};
  const ganz = (v: unknown, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(hi, Math.round(v))) : undefined);
  const felder: [keyof StimmFx, number][] = [['tempo', 100], ['intervall', INTERVALLE.length - 1], ['hvon', 15], ['von', 15], ['klang', 100], ['mischung', 100]];
  for (const [k, hi] of felder) {
    const v = ganz(r[k], hi);
    if (v !== undefined) aus[k] = v;
  }
  return aus;
}

/** Werte der Stimm-Effekte einer Spur mit Grundstellung. */
export const stimmWerte = (t: { stimmFx?: StimmFx }) => ({ ...STIMM_GRUND, ...(t.stimmFx ?? {}) });

/** Melodie-Spuren, die dem VOCODER ihre Töne geben können (TÖNE VON, Regel 7): jede Melodie-Spur außer der eigenen —
 * mit den Klängen von Teil `teil` (T1; fehlt = der laufende). */
export function vocoderKandidaten(st: Zustand, spur: number, teil = st.teil): number[] {
  const spuren = teilSpuren(st, teil);
  return spuren.map((_, i) => i).filter((i) => i !== spur && spurArt(spuren[i].sound, i) === 'melodie');
}

/** TÖNE VON (Regel 7, eine Quelle für Anzeige und Motor): die gewählte Melodie-Spur, sonst die erste Melodie-Spur mit
 * Noten (in irgendeinem Teil — so wechselt die Grundstellung nicht mit jedem Teil); `null`, wenn es keine gibt. */
export function vocoderQuelle(st: Zustand, spur: number, teil = st.teil): number | null {
  const k = vocoderKandidaten(st, spur, teil), von = teilSpuren(st, teil)[spur]?.stimmFx?.von;
  if (von !== undefined && k.includes(von)) return von;
  const mitNoten = (i: number) => st.teile.some((_, tl) => (teilSpuren(st, tl)[i]?.notes ?? []).some(Boolean));
  return k.find(mitNoten) ?? null;
}

/** HARMONIE · TÖNE VON (H3): die gewählte Melodie-Spur, deren Akkord die zweite Stimme singt; `null` = TONART (auch,
 * wenn die gewählte Spur keine Melodie-Spur mehr ist). Dieselben Kandidaten wie beim VOCODER. */
export function harmonieQuelle(st: Zustand, spur: number, teil = st.teil): number | null {
  const von = teilSpuren(st, teil)[spur]?.stimmFx?.hvon;
  return von !== undefined && vocoderKandidaten(st, spur, teil).includes(von) ? von : null;
}

/** Ist das ein bekanntes Preset (gespeicherte Ketten aus dem Mockup wie „MEHR RAUM“ sind es nicht)? */
export const istPreset = (name: string) => PRESET_NR.has(name);

/** Einstimmiger Klang (Bass, Lead; `monophonic` im Verzeichnis, wie der Motor): ein zweites Pad gleitet (T9). */
export function einstimmig(name: string, spur: number): boolean {
  const k = kennung(name, spur);
  return !!k && !k.includes('/') && !!INSTRUMENTE.find((i) => i.id === k)?.defaults?.monophonic;
}


function name(id: string): string {
  for (const [n, k] of NAMEN) if (k === id) return n;
  return '';
}

// Startbelegung (Demo-Beat des Mockups, mit echten Klängen statt der Platzhalternamen):
// Drums aus der TR-808 (Michael Fischer), Säure → Acid-Bass, E-Piano Staub → Reed E-Piano, Pluck Glas → Glocken-Pluck,
// Nebel → Dunkle Fläche, Puls Hell → Zupfiger Pluck. Spuren 14–16 leer.
// Drum-Spuren seit Lauf 8 mit dem Teil-Namen („Kick · TR-808“) — dieselbe Kennung wie vorher über das ganze Kit, damit
// die SOUND-Liste den geladenen Klang markiert; der Klang bleibt bitgleich.
const KIT808 = INSTRUMENTE.find((i) => i.id === 'fischer-tr808-kit')!; // fester Bestandteil der Bibliothek
const KIT0 = (spur: number) => NAME_VON.get(kitTeil(KIT808, spur) ?? '') ?? '';
export const SOUND0 = [
  KIT0(0), KIT0(1), KIT0(2), KIT0(3), KIT0(4), KIT0(5), KIT0(6), KIT0(7),
  name('ms-sh2-acid-bass'), name('tk-reed-epiano'), name('ms-z1-bell'), name('ms-jx8p-dark-pad'), name('ms-juno6-pluck'),
  '', '', '',
];

const OBERSTER = new Map(INSTRUMENTE.map((i) => [i.id, i.defaults?.topMidi]));

/** TONART (Lauf 9, T6): Halbtöne der vier Skalen über dem Grundton — MOLL, DUR, DORISCH, PENTA (Moll-Pentatonik,
 * Akkorde der Moll-Tonart; Vorbild Push/Launchpad „Minor Pentatonic“). */
const SKALEN = [[0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 9, 10], [0, 3, 5, 7, 10]];

/** Lauf 9: Ton eines SPIEL-Pads (MIDI, absolut) in der Tonart des Projekts. Die 16 Pads gehen in der Skala aufwärts,
 * das erste ist der Grundton zwischen E2 und D#3 (A-Moll: A2 … H4 wie seit Lauf 1; Vorbild Push „In Key“: Grundton
 * links unten). Noten speichern diesen Ton, nicht das Pad — eine andere Tonart ändert sie nicht. */
export function padTon(i: number, grund = 9, skala = 0): number {
  const s = SKALEN[skala] ?? SKALEN[0];
  const g = ((Math.round(grund) % 12) + 12) % 12;
  const basis = 36 + g + (g < 4 ? 12 : 0);
  const k = Math.max(0, Math.round(i) || 0);
  return basis + 12 * Math.floor(k / s.length) + s[k % s.length];
}

/** Lauf 13 (Regel A2): FORMEN Reihe 4 spielt Grundton, Terz, Quinte und Oktave der Tonart (als SPIEL-Pad-Töne, also in
 * derselben Lage). Terz = die Stufe 3 oder 4 Halbtöne über dem Grundton, Quinte = 7 (in allen vier Skalen vorhanden). */
export function dreiklangToene(grund = 9, skala = 0): [number, number, number, number] {
  const s = SKALEN[skala] ?? SKALEN[0];
  const stufe = (ht: number[]) => Math.max(0, s.findIndex((x) => ht.includes(x)));
  return [padTon(0, grund, skala), padTon(stufe([3, 4]), grund, skala), padTon(stufe([7]), grund, skala), padTon(s.length, grund, skala)];
}

/** Höchstzahl der Töne eines Steps (wie `STEP_TOENE` im Motor). */
export const STEP_TOENE = 8;

const NAMEN_12 = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Name und Oktave eines MIDI-Tons (57 → ['A', '3']), deutsche Schreibweise mit H. */
export const tonName = (m: number): [string, string] => [NAMEN_12[((m % 12) + 12) % 12], String(Math.floor(m / 12) - 1)];

/** Klingender Bereich von `ton` (C1 … C8): darunter klappt ein Ton eine Oktave hoch, darüber bleibt er stehen. */
const TON_TIEFST = 24, TON_HOECHST = 108;

/** Klingender MIDI-Ton eines Notentons `m` (absolut, Lauf 9), Oktave ±2; Bass-Klänge eine Oktave tiefer (P-12), nie unter C1 (L17).
 * Drum- und FX-Teile (Einmal-Schläge) klingen in Originalhöhe = 60, auf jeder Spur (am Klang entschieden, FEHLER.md
 * Nr. 51; Lauf 10, B24: ein Melodie-Klang auf Spur 1–8 spielt Töne); der TONHÖHE-Lock verschiebt sie von dort. */
export function ton(m0: number, oct: number, klang: string | null): number {
  if ((klang ?? '').includes('/')) return 60;
  let m = (Number.isFinite(m0) ? m0 : 57) + 12 * (oct || 0);
  if (klang && OBERSTER.get(klang)) m -= 12;
  while (m < TON_TIEFST) m += 12;
  return Math.min(m, TON_HOECHST);
}

/** Hotfix B44 (H3/H4): Bereich der gespeicherten Töne einer Melodie-Spur, in dem jeder Ton so klingt, wie er heißt (Bass-
 * Klänge eine Oktave höher, weil `ton` sie tiefer spielt). An den Grenzen bleibt eine Note beim Rücken stehen. */
export function tonBereich(sound: string, spur: number): [number, number] {
  const k = sound ? kennung(sound, spur) : null;
  const bass = k && OBERSTER.get(k) ? 12 : 0;
  return [TON_TIEFST + bass, TON_HOECHST + bass];
}

/** Hotfix B44: Töne eines Steps um `d` Halbtöne rücken (Akkord: alle). Würde dabei ein Ton den Bereich verlassen, bleibt
 * der Step stehen (`null`); ein Ton, der schon außerhalb liegt, darf zurück in den Bereich. */
export function toeneRuecken(toene: number[], d: number, [lo, hi]: [number, number]): number[] | null {
  if (!d || !toene.length) return null;
  const neu = toene.map((m) => m + d);
  if (d < 0 && Math.min(...neu) < lo) return null;
  if (d > 0 && Math.max(...neu) > hi) return null;
  return neu;
}

type MitZuschlag = { toene: number[]; oct?: number; lk?: Record<string, number | undefined>; akk?: unknown };
const hatZuschlag = (n: MitZuschlag) => (n.oct !== undefined && n.oct !== 0) || (!!n.lk && 't' in n.lk);

/** Hotfix B44 (H3–H5, T4): Oktave und TONHÖHE-Lock sind Zuschläge nur auf Drum- und FX-Spuren. Liegen sie auf einer
 * Melodie-Spur (Projekt bis Build 18, eingefügter Drum-Takt), werden sie zur Note selbst — so klingt es gleich, und
 * Raster und Display zeigen, was klingt. Eingerechnet wird nur, was danach genau gleich klingt: Läge der neue Ton
 * außerhalb C1 … C8 (`ton` klappte bzw. kappte bisher vor dem Lock), bleibt der Zuschlag stehen (Gegenprüfung, Befund 2).
 * Eine Regel für Laden (`projekt.ts`) und Einfügen (`Logik.setState`); `muster[i]` gehört zu `spuren[i]`. Dieselbe
 * Liste zurück, wenn nichts zu tun ist. */
export function melodieOhneZuschlag<M extends { notes: (MitZuschlag | null)[] }>(muster: M[], spuren: { sound: string }[]): M[] {
  let neu: M[] | null = null;
  muster.forEach((t, i) => {
    if (!t || !Array.isArray(t.notes) || !spuren[i] || spurArt(spuren[i].sound, i) !== 'melodie') return;
    const k = kennung(spuren[i].sound, i);
    const gleich = (n: MitZuschlag) => {
      const e = zuschlaegeEinrechnen(n), lock = zuschlagLock(n);
      return n.toene.every((m, j) => ton(e.toene[j], 0, k) === ton(m, n.oct ?? 0, k) + lock);
    };
    if (!t.notes.some((n) => n && hatZuschlag(n) && gleich(n))) return;
    (neu ??= muster.slice())[i] = { ...t, notes: t.notes.map((n) => (n && hatZuschlag(n) && gleich(n) ? zuschlaegeEinrechnen(n) : n)) };
  });
  return neu ?? muster;
}

/** TONHÖHE-Lock wie bis Build 18 gelesen (`wert(lk.t, -12, 12)`: kaputte Zahl = −12, fehlt = 0). */
function zuschlagLock(n: MitZuschlag): number {
  const t = n.lk?.t;
  return t === undefined ? 0 : Number.isFinite(t) ? Math.max(-12, Math.min(12, Math.round(t))) : -12;
}

/** Zuschläge einer Note in ihre Töne rechnen (Oktave roh wie `ton`, Lock wie `zuschlagLock`). Ein AKKORD-Step ist danach
 * ein gewöhnlicher Step, sonst rechneten UMKEHRUNG/LAGE/STIMMEN ihn ohne Zuschlag neu (Gegenprüfung, Befund 1). */
export function zuschlaegeEinrechnen<N extends MitZuschlag>(n: N): N {
  if (!hatZuschlag(n)) return n;
  const d = Math.round(12 * (Number.isFinite(n.oct) ? n.oct! : 0)) + zuschlagLock(n);
  const lk = { ...(n.lk ?? {}) };
  delete lk.t;
  return { ...n, toene: d ? n.toene.map((m) => Math.max(0, Math.min(127, m + d))) : n.toene, oct: 0, lk, ...('akk' in n || d ? { akk: null } : {}) };
}

/** FORMEN › SAMPLE › STIMMUNG: ±24 Halbtöne für jede Spur (Hotfix B43, H2; Vorbild Digitakt TUNE ±24). */
export const STIMMUNG_MAX = 24;

/** Ton einer Note auf einer Spur samt STIMMUNG (Lauf 7, T15; seit Hotfix B43 ±`STIMMUNG_MAX`). */
export function spurTon(t: { sound: string; form?: Form }, spur: number, m: number, oct: number): number {
  const st = Math.max(-STIMMUNG_MAX, Math.min(STIMMUNG_MAX, Math.round(t.form?.tune ?? 0))) || 0;
  return Math.max(0, Math.min(127, ton(m, oct, t.sound ? kennung(t.sound, spur) : null) + st));
}

// ---------------------------------------------------------------------------------------------------------------
// Zustand → Befehle

// Lauf 9: Steps, Längen und Hörmaske gehören zu einem Teil (`teil` 0–15). Teile-Umbau (T1): Klang, Regler, Effekte und
// Mix ebenso (`teil`; fehlt = alle Teile, wie Befehle aus der Zeit davor); Swing und Spur-Tempo gelten im ganzen Song.
export type JsBefehl =
  | {
      art: 'step'; teil: number; spur: number; index: number; toene: number[]; laenge: number; bruchteil?: number; spielart?: number; arpTempo?: number; velo: number; chance: number;
      gleiten: number; ratchet: number; mikro: number; bedingung: number;
      lockFilter?: number; lockDecay?: number; lockHall?: number;
      /** Automation L1: weitere Locks als [Ziel, Wert in Motor-Einheiten] (`LOCK_ZIELE`); L3: leerer Step mit Locks. */
      locks?: [number, number][]; ohneTon?: boolean;
    }
  | { art: 'stepLoeschen'; teil: number; spur: number; index: number }
  | { art: 'spurLaenge'; teil: number; spur: number; laenge: number }
  | { art: 'swing'; teil: number; spur: number; anteil: number }
  | { art: 'spurTempo'; teil: number; spur: number; stufe: number }
  | { art: 'takeVersatz'; teil: number; spur: number; sechzehntel: number; ms: number }
  | { art: 'hoerbar'; teil: number; maske: number }
  | { art: 'teilWahl'; teil: number }
  | { art: 'teilAnzahl'; anzahl: number }
  | { art: 'teilLaenge'; teil: number; sechzehntel: number }
  | { art: 'teilKette'; an: boolean }
  | { art: 'metronom'; an: boolean; pegel: number; klang: number }
  | { art: 'pan'; teil?: number; spur: number; wert: number }
  | { art: 'geraeuschPegel'; pegel: number }
  | {
      art: 'form'; teil?: number; spur: number; start: number; laenge: number; attack: number; sustain: number; release?: number;
      filter: number; frequenz: number; resonanz: number; filterHuelle: number;
      lfoZiel: number; lfoTempo: number; lfoTiefe: number; lfoForm: number;
      drive: number; bitcrush: number; stimmen: number; glide: number; unison: number; choke: number;
      kornPos: number; kornGroesse: number; kornDichte: number; kornStreuung: number;
      tonStart: number; tonZeit: number; tonKurve: number;
      schleife: number; schleifeStart: number; schleifeLaenge: number; schleifeBlende: number;
      zufallTon: number; zufallLautst: number; zufallStart: number; zufallFilter: number;
    }
  | { art: 'startVorzaehler'; takte: number }
  | { art: 'tempo'; bpm: number }
  | { art: 'start' }
  | { art: 'halt' }
  /** `start` (T2): Anfang des laufenden Teils, wenn mitten im Teil begonnen wird; fehlt = der Teil beginnt bei `pos` neu. */
  | { art: 'springen'; pos: number; start?: number }
  | { art: 'seed'; seed: number }
  | { art: 'klangformung'; teil?: number; spur: number; filter: number; decay: number; hall: number }
  | { art: 'kette'; teil?: number; spur: number; plaetze: [number | null, number][] }
  | { art: 'stimme'; teil?: number; spur: number; tempo: number; intervall: number; hvon?: number; von?: number; klang: number; mischung: number; skala: number; skala7: number }
  | { art: 'punchIn'; maske: number }
  | { art: 'kickSpuren'; teil: number; maske: number }
  | { art: 'drumKleber'; menge: number }
  | { art: 'drumPedal'; pedal: PedalName; menge: number }
  | { art: 'pedal'; pedal: PedalName; ort: 'spur' | 'drums' | 'summe'; teil?: number; spur?: number; werte: [number, number, number] }
  | { art: 'summe'; plaetze: [number | null, number][] }
  | { art: 'raum'; groesse: number; daempfung: number; vor: number; pegel: number }
  | { art: 'echoWerte'; zeit: number; rueck: number; filter: number; pingPong: boolean }
  | { art: 'echo'; teil?: number; spur: number; anteil: number }
  | { art: 'taktart'; wert: number }
  | { art: 'lautstaerke'; teil?: number; spur: number; wert: number }
  | { art: 'master'; wert: number }
  | { art: 'noteAn'; spur: number; ton: number; velo: number; gleiten?: number }
  | { art: 'noteAus'; spur: number; ton: number }
  | { art: 'vorhoeren'; spur: number; ton: number; velo: number; steps: number }
  | { art: 'leeren' };

export interface Note {
  /** Lauf 9: Töne des Steps (MIDI, absolut, aufsteigend, 1–8); Länge, Glide, Velo, Oktave gelten für alle. */
  toene: number[]; len: number;
  /** T7: mit AKKORD geschrieben (Stufe `c`), Spielart und ARP-TEMPO des Steps (fehlt = ZUSAMMEN). */
  akk?: { c: number; st?: number; inv?: number; lage?: number } | null; art?: number; arpT?: number; g: number; v: number; prob: number; oct: number; gekuerzt?: boolean;
  /** Lauf 16 (B45): Mini-Note — klingt 1/2, 1/4 oder 1/8 Step (Nenner 2, 4, 8); gilt nur mit `len` 1. */
  bruch?: number;
  /** Seite LOCK (Lauf 4): f Filter, d Decay, h Hall (0–100), t Tonhöhe (±12 Halbtöne, seit Hotfix B44 nur auf Drum- und
   * FX-Spuren; auf Melodie-Spuren rückt TONHÖHE die Töne). Automation L1: dazu die Schlüssel aus `LOCK_ZIELE`. Fehlt =
   * folgt der Spur. */
  lk?: Lk;
  /** Seite TIMING (Lauf 4): Ratchet 1–4, Mikro −50…+50 %, Bedingung (Mockup `CONDS`). Fehlt = neutral. */
  rat?: number; mik?: number; cond?: number;
}
/** AKKORD (Lauf 9, T7; „Akkorde neu“ A2, A5, A6, Willi 2026-10-27): Einstellung für den nächsten Akkord — VORSCHUB (wie
 * weit der Cursor nach einem Akkord springt: 0 ¼, 1 ½, 2 1, 3 2 Takte), UMKEHRUNG (0–2), LAGE (0 tief, 1 mittel, 2 hoch),
 * STIMMEN (3 Dreiklang, 4 7er, 5 9er), Spielart (0 ZUSAMMEN, 1 ARP ↑, 2 ARP ↓, 3 ARP ↑↓), ARP-TEMPO (0 1/8, 1 1/16, 2 1/32). */
export interface AkkordWahl { vor: number; inv: number; lage: number; st: number; art: number; arpT: number }
export const AKKORD_GRUND: AkkordWahl = { vor: 2, inv: 0, lage: 1, st: 3, art: 0, arpT: 1 };

/** A5: VORSCHUB in Takten und seine Namen (Reihe 4 der AKKORD-Pads). */
const VORSCHUB = [0.25, 0.5, 1, 2];
export const VORSCHUB_NAMEN = ['¼ BAR', '½ BAR', '1 BAR', '2 BARS'];
/** Steps, um die der Cursor nach einem Akkord springt (Taktart beachtet: ¼ Takt in 3/4 = 3 Steps). */
export const vorschubSteps = (vor: number, meter: number | undefined) =>
  Math.max(1, Math.round(taktSteps(meter) * (VORSCHUB[vor] ?? 1)));

/** STIMMEN (A6): Name auf dem Regler. */
export const STIMMEN_NAMEN: Record<number, string> = { 3: 'TRIAD', 4: '7TH', 5: '9TH' };

/** Die sieben Stufen der Tonart: PENTA nimmt die Akkorde der Moll-Tonart (Funktionskarte ★). */
const skala7 = (skala: number) => (skala === 3 ? SKALEN[0] : SKALEN[skala] ?? SKALEN[0]);

/** MIDI-Ton der Stufe `d` (0 = Grundton der Pads, tiefe Lage), auch über die Oktave hinaus. */
function stufeMidi(d: number, grund: number, skala: number): number {
  const s = skala7(skala);
  return padTon(0, grund, skala) + 12 * Math.floor(d / 7) + s[((d % 7) + 7) % 7];
}

/** A3: die vier Akkorde außerhalb der Tonart (Stufe 7–10): Grundton in Halbtönen über dem Grundton der Tonart und die
 * Halbtöne über ihm (Terz, Quinte, Septime; die None ist immer +14). Moll/PENTA: V-Dur und IV-Dur (dominantisch, mit
 * kleiner Septime), ♭II (neapolitanisch) und I-Dur (Picardie-Terz) mit großer Septime; Dur: iv (Moll-Subdominante), ♭VII
 * (dominantisch), ♭VI, II-Dur (Doppeldominante); DORISCH wie Moll, aber ♭VI statt IV (IV ist dort schon Dur). Vorbild:
 * die häufigsten „geliehenen“ Akkorde der Pop-Statistik (Hooktheory). */
type Geliehen = { ht: number; t: number[] };
const DUR7 = [4, 7, 11], DOM7 = [4, 7, 10], MOLL7 = [3, 7, 10];
const GELIEHEN: Record<'moll' | 'dur' | 'dorisch', Geliehen[]> = {
  moll: [{ ht: 7, t: DOM7 }, { ht: 5, t: DOM7 }, { ht: 1, t: DUR7 }, { ht: 0, t: DUR7 }],
  dur: [{ ht: 5, t: MOLL7 }, { ht: 10, t: DOM7 }, { ht: 8, t: DUR7 }, { ht: 2, t: DOM7 }],
  dorisch: [{ ht: 7, t: DOM7 }, { ht: 8, t: DUR7 }, { ht: 1, t: DUR7 }, { ht: 0, t: DUR7 }],
};
const geliehen = (c: number, skala: number) => GELIEHEN[skala === 1 ? 'dur' : skala === 2 ? 'dorisch' : 'moll'][c - 7];
/** Höchste Stufe eines Akkords (0–6 Tonart, 7–10 außerhalb). */
export const AKKORD_STUFEN = 11;

/** Grundton und Akkordtöne (MIDI, Grundstellung, tiefe Lage) des Akkords auf Stufe `c`, `n` Töne (3–5). */
function akkordGrund(c: number, n: number, grund: number, skala: number): number[] {
  const g = c >= 7 ? geliehen(c, skala) : null;
  if (g) {
    const r = padTon(0, grund, skala) + g.ht;
    return [0, ...g.t, 14].slice(0, n).map((x) => r + x);
  }
  return [c, c + 2, c + 4, c + 6, c + 8].slice(0, n).map((d) => stufeMidi(d, grund, skala));
}

/** Töne des Akkords auf Stufe `c` (0–6 der Tonart, 7–10 außerhalb, A3): STIMMEN 3 Dreiklang, 4 mit Septime, 5 dazu die
 * None (A6; die Töne der Tonart, außerhalb nach `GELIEHEN`); UMKEHRUNG = der tiefste Ton n-mal eine Oktave höher; LAGE
 * tief/mittel/hoch = +0/+1/+2 Oktaven ab dem Grundton der Pads. Aufsteigend. */
export function akkordToene(c: number, w: AkkordWahl, grund: number, skala: number): number[] {
  const n = Math.max(3, Math.min(5, Math.round(w.st)));
  const t = akkordGrund(c, n, grund, skala);
  for (let i = 0; i < Math.max(0, Math.min(2, Math.round(w.inv))); i++) {
    t.sort((x, y) => x - y);
    t[0] += 12;
  }
  const lage = 12 * Math.max(0, Math.min(2, Math.round(w.lage)));
  return t.map((x) => x + lage).sort((x, y) => x - y);
}

/** Grundton des Akkords auf Stufe `c` in der gewählten Lage (für einstimmige Spuren). */
export const akkordGrundton = (c: number, w: AkkordWahl, grund: number, skala: number) =>
  akkordGrund(c, 3, grund, skala)[0] + 12 * Math.max(0, Math.min(2, Math.round(w.lage)));

/** Name des Akkords auf Stufe `c`: Grundton + Art aus den Abständen (Dur „C“, Moll „Am“, vermindert „H°“, übermäßig „C+“). */
export function akkordName(c: number, grund: number, skala: number): string {
  const [a, b, d] = akkordGrund(c, 3, grund, skala);
  const arten: Record<string, string> = { '4,7': '', '3,7': 'm', '3,6': '°', '4,8': '+' };
  const art = arten[`${b - a},${d - a}`] ?? '';
  return tonName(a)[0] + art;
}

/** A4: welche Akkorde üblicherweise auf Stufe `c` folgen (`null` = noch kein Akkord: Anfang) — `oft` leuchtet hell,
 * `moeglich` schwach. Stufen wie `akkordToene`; Dur hat eigene Wege, MOLL, DORISCH und PENTA die der Moll-Tonart.
 * Vorbild: Hooktheory-Trends (häufigste nächste Akkorde in Pop-Songs) und die Kadenzen der Funktionsharmonik. */
const WEITER_DUR: [number[], number[]][] = [
  [[3, 4, 5], [1, 8, 9]], // I → IV V vi
  [[4], [0, 3]], // ii → V
  [[5, 3], [1]], // iii → vi IV
  [[0, 4], [1, 7, 5]], // IV → I V
  [[0, 5], [3]], // V → I vi
  [[3, 1], [4, 2]], // vi → IV ii
  [[0], [5]], // vii° → I
  [[0], [4]], // iv → I
  [[0], [3]], // ♭VII → I
  [[8, 4], [0]], // ♭VI → ♭VII V
  [[4], [3]], // II → V
];
const WEITER_MOLL: [number[], number[]][] = [
  [[5, 6, 3], [4, 2, 7]], // i → VI VII iv
  [[7, 4], [2]], // ii° → V
  [[5, 6], [3]], // III → VI VII
  [[0, 7], [6, 4]], // iv → i V
  [[0, 5], [3]], // v → i VI
  [[6, 2], [3, 7]], // VI → VII III
  [[0, 2], [5]], // VII → i III
  [[0], [5]], // V → i
  [[0], [6]], // IV-Dur bzw. ♭VI (Dorisch) → i
  [[7, 0], []], // ♭II → V
  [[3], [8]], // I-Dur → iv
];
export function weiterAkkorde(c: number | null, skala: number): { oft: number[]; moeglich: number[] } {
  if (c === null || c < 0 || c >= AKKORD_STUFEN) return { oft: [0], moeglich: [5, 3] };
  const [oft, moeglich] = (skala === 1 ? WEITER_DUR : WEITER_MOLL)[c];
  return { oft, moeglich };
}

/** Locks eines Steps: Schlüssel → Wert wie am Regler. */
export type Lk = Record<string, number | undefined>;

export interface Spur {
  len: number; notes: (Note | null)[]; sound: string; tf: number; vol: number;
  /** Automation L3 (Willi 2026-10-25, Vorbild Elektron „Trigless Lock“): leere Steps mit Locks, Step → Locks. Ein Step mit
   * Note trägt seine Locks in `lk`; liegt beides auf einem Step, gilt `lk` vor `tl`. */
  tl?: Record<number, Lk>;
  knobs: { SWING: number; FILTER?: number; DECAY?: number; HALL?: number };
  /** Spur-Effekte (Lauf 5): Preset-Namen, Menge 0–100 je Platz (fehlt = 100). */
  chain: string[]; chainMenge?: number[];
  /** PAN −50 (links) … +50 (rechts) (Lauf 7, T15). */
  pan?: number;
  /** MIX · ECHO (Lauf 9, T12): Anteil am gemeinsamen Echo 0–100. */
  echo?: number;
  /** FORMEN (Lauf 9, T11; ersetzt Kit-Editor und STIMMUNG der KIT-Seite). Fehlt sie, gilt die Grundstellung. */
  form?: Form;
  /** Lauf 17 (B46): Einstellungen von KORRIGIEREN, HARMONIE, VOCODER (fehlt = Grundstellung). */
  stimmFx?: StimmFx;
  /** F11: die Regler der Pedale auf dieser Spur (fehlt = Grundstellung); MIX ist die Menge ihres Platzes. */
  pedale?: PedalSatz;
}
/** Muster einer Spur in einem Teil (Lauf 9); seit T1 mit den Einstellungen dieses Teils (`TEIL_FELDER`). */
export interface TeilSpur extends Partial<Omit<Spur, 'notes' | 'len'>> { notes: (Note | null)[]; len: number }
export interface Teil {
  /** T4 (Willi 2026-10-25): eigener Name des Teils (fehlt = „TEIL n“). */
  name?: string;
  mute: Record<number, boolean>;
  /** Lauf 16 (B34): Takes der Vocals-Spuren dieses Teils (Spur → Plätze 1–8). */
  takes?: Record<number, TakeListe>;
  /** Muster des Teils; beim laufenden `null` (er steht in `tracks`). */
  pat?: TeilSpur[] | null;
  /** B4 (Willi 2026-11-27): aufgenommene Bewegungen der MASTER-Regler und von GLUE in diesem Teil — Step der Summen-Bahn
   * (Sechzehntel ab dem Anfang des Teils) → Werte (`SUMMEN_ZIELE`, dazu `m:NAME` = Menge des Summen-Effekts NAME). Anders
   * als `pat` steht sie auch beim laufenden Teil hier. */
  summe?: Record<number, Lk>;
}
export type Zustand = {
  tracks: Spur[]; teile: Teil[]; teil: number; solo: Record<number, boolean>; queued?: number | null;
  /** Zählt jede Teil-Wahl durch Willi (Lauf 9): nur dann geht `teilWahl` an den Motor. */
  teilNr?: number;
  /** KETTE (Lauf 9): am Ende eines Teils folgt der nächste. */
  kette?: boolean;
  g: number; playing: boolean; bpm: number; master: number;
  /** T1–T3 (Willi 2026-11-27): Anfang des laufenden Teils und Zähler der Starts mit PLAY (jeder setzt die Abspielstelle). */
  tStart?: number; startNr?: number;
  /** Lauf 7, T8: REC an, Metronom-Lautstärke 0–100, Geräte-Einstellungen (Vorzähler, Metro-Klang). */
  rec?: boolean; metro?: number; setup?: number[];
  /** Lauf 16 (B34): laufende Take-Aufnahme einer Vocals-Spur (Bediengeräusche stumm). */
  takeAufn?: object | null;
  projId?: string;
  /** B59 (P1): Kennung, aus der der Chance-Seed kommt — bei einer Kopie (SPEICHERN ALS) die des Originals, damit sie
   * gleich klingt; leer = die eigene Kennung. */
  seedVon?: string;
  /** „Drums zusammenkleben“ (Lauf 6): Menge 0–100 auf allen Drum-Spuren, 0 = aus. */
  drumKleber?: number;
  /** F11: die Pedale auf allen Drums zusammen — MIX 0–100 je Pedal (fehlt oder 0 = aus) und ihre Regler; die Regler der
   * Pedale in MASTER (dort ist MIX die Menge des Summen-Effekts). */
  drumPedal?: Partial<Record<PedalName, number>>;
  pedaleDrums?: PedalSatz;
  pedaleMaster?: PedalSatz;
  /** TAKTART (Lauf 9, T14): 0 4/4, 1 3/4, 2 6/8. */
  meter?: number;
  /** MASTER (Lauf 9, T12): eingeschaltete Summen-Effekte {n: Name, m: Menge 0–100}, höchstens 4. */
  masterFx?: { n: string; m: number }[];
  /** MASTER · HALL und ECHO (Lauf 12, T5), im ganzen Song. */
  raum?: { g: number; d: number; v: number; p: number };
  echoW?: { z: number; r: number; f: number; pp: number };
  /** PUNCH-IN (Lauf 5): gehaltene und eingerastete Pads (Index wie `PFX` im Mockup). */
  held?: Record<number, boolean>; latch?: Record<number, boolean>;
  /** Lauf 15 (B33): eigene Samples des Geräts (ändert sich ART oder GRUNDTON, laden die Spuren mit diesem Sample neu). */
  samples?: SampleInfo[];
  /** Lauf 15 (B33): laufende Aufnahme (AUFNEHMEN); `null` = keine. */
  aufnahme?: { phase: string } | null;
  /** TONART (Grundton 0 = C … 11 = H, Tonleiter 0 MOLL, 1 DUR, 2 DORISCH, 3 PENTA). */
  root?: number; scale?: number;
};

/** Tonklassen einer Tonleiter als Bits (Bit 0 = C), für den Motor. */
const tonMaske = (root: number, stufen: number[]) => stufen.reduce((m, s) => m | (1 << ((root + s) % 12)), 0);

/** Lauf 17 (B46): Einstellungen der Stimm-Effekte einer Spur für den Motor — nur, wenn einer davon auf der Spur liegt
 * (eine Spur ohne bekommt keinen Befehl; Bestand: dieselben Befehle wie Build 20). TONART als Tonleiter (KORRIGIEREN)
 * und siebenstufige Leiter (HARMONIE; PENTA wie die Akkorde: Moll). */
function stimmBefehl(st: Zustand, teil: number, spur: number): Extract<JsBefehl, { art: 'stimme' }> | null {
  const t = teilSpuren(st, teil)[spur];
  if (!t.chain?.some(istStimmFx)) return null;
  const w = stimmWerte(t), root = wert(st.root ?? 9, 0, 11) ?? 9, skala = wert(st.scale ?? 0, 0, 3) ?? 0;
  // Gegenprüfung V6: Wird die Spur wieder eine normale Spur, wirken die Stimm-Effekte nicht (kein Take) — der VOCODER
  // bekommt dann keine Spur mit Tönen, damit sie nicht stumm weiter geplant wird.
  const von = istVocals(t.sound) && t.chain.includes('Vocoder') ? vocoderQuelle(st, spur, teil) : null;
  const hvon = istVocals(t.sound) && t.chain.includes('Harmony') ? harmonieQuelle(st, spur, teil) : null;
  return {
    art: 'stimme', teil, spur, tempo: w.tempo / 100, intervall: w.intervall, ...(hvon === null ? {} : { hvon }), ...(von === null ? {} : { von }),
    klang: w.klang / 100, mischung: w.mischung / 100, skala: tonMaske(root, SKALEN[skala]), skala7: tonMaske(root, skala7(skala)),
  };
}

/** Hat sich die Motor-Kennung des Samples einer Spur geändert (ART, GRUNDTON, gelöscht)? */
const sampleAnders = (alt: Zustand, neu: Zustand, sound: string) =>
  istSample(sound) && alt.samples !== neu.samples && sampleKennungIn(sound, alt.samples) !== sampleKennungIn(sound, neu.samples);

/** Spur-Tempo ½×, 1×, 2× (Seite SPUR, Motor `FAKTOREN`). */
const FAKTOR = [0.5, 1, 2];

/** Länge eines Teils in Sechzehnteln (Lauf 9, Willi): so lang wie seine längste Spur (Spur-Tempo eingerechnet),
 * aufgerundet auf ganze Takte, mindestens einer. Eine Quelle für Motor (`teilLaenge`), Ansicht SONG und Kopfzeile. */
/** TAKTART (Lauf 9, T14): 0 = 4/4 (16 Steps je Takt), 1 = 3/4, 2 = 6/8 (je 12). Eine Taktzeile = ein Takt, höchstens
 * 8 Takte je Spur. */
export const taktSteps = (meter: number | undefined) => (meter === 1 || meter === 2 ? 12 : 16);

export function teilSechzehntel(pat: { len: number; tf?: number }[], takt: number): number {
  let l = 0;
  pat.forEach((p) => {
    l = Math.max(l, (Number.isFinite(p.len) ? p.len : 16) / (FAKTOR[p.tf ?? 1] ?? 1));
  });
  return Math.max(1, Math.ceil(l / takt - 1e-9)) * takt;
}

/** Kick-Spuren (Lauf 6, K7): Kick-Klang (am Klang entschieden, FEHLER.md Nr. 51), mit Schlägen im Muster und im
 * Teil hörbar. Ohne solche Spur duckt Pumpen auf der Zählzeit (019: „ohne Kick“ = ohne Kick-Schläge; Prüfbefund 5:
 * eine leere oder stumme Kick-Spur schaltete Pumpen sonst ganz ab). */
function kickMaskeTeil(st: Zustand, t: number): number {
  const hoer = hoerbarTeil(st, t);
  let m = 0;
  teilSpuren(st, t).forEach((s, i) => {
    if (hoer & (1 << i) && s.sound && s.notes.some((n) => n) && rolle(s.sound, i) === 'kick') m |= 1 << i;
  });
  return m;
}

/** Maske der aktiven Punch-in-Effekte: gehalten oder eingerastet. */
function punchMaske(st: Zustand): number {
  let m = 0;
  for (let j = 0; j < 16; j++) if (st.held?.[j] || st.latch?.[j]) m |= 1 << j;
  return m;
}

/** FNV-1a (32 Bit) — Projekt-Seed für die Chance (B-9). */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Chance-Seed eines Projekts aus seiner festen Kennung (Lauf 4): Umbenennen ändert nichts, jedes neue Projekt
 * zieht CHANCE anders. Der Demo-Beat hat die Kennung `groovebox-projekt-1` und klingt damit wie seit Lauf 1. Eine Kopie
 * (SPEICHERN ALS, B59) zieht wie ihr Original (`seedVon`). */
const projektSeed = (st: Zustand) => fnv1a(st.seedVon || (st.projId ?? 'groovebox-projekt-1'));

/** Welche Spuren in Teil `t` klingen: seine Stummschaltung, Solo in allen Teilen (Regel 3, G7). */
function hoerbarTeil(st: Zustand, t: number): number {
  const x = st.teile[t];
  const anySolo = Object.keys(st.solo).length > 0;
  let m = 0;
  for (let i = 0; i < 16; i++) if (!x?.mute[i] && (!anySolo || st.solo[i])) m |= 1 << i;
  return m;
}

/** Welche Spuren im laufenden Teil klingen. */
export const hoerbar = (st: Zustand) => hoerbarTeil(st, st.teil);

const LEER_NOTEN: (Note | null)[] = Array.from({ length: 128 }, () => null);

/** Teile-Umbau (T1, Willi 2026-10-25): Was ein Teil je Spur selbst trägt — Noten und Länge (Lauf 9), dazu Klang,
 * Klang-Regler (mit SWING), FORMEN, Spur-Effekte, Stimm-Effekte, Lautstärke, Panorama und Echo; seit 2026-10-26 (Willi)
 * auch das Spur-Tempo (`tf`). */
export const TEIL_FELDER = ['notes', 'tl' /* Automation L3 */, 'len', 'tf', 'sound', 'knobs', 'chain', 'chainMenge', 'vol', 'pan', 'echo', 'form', 'stimmFx', 'pedale' /* F11 */] as const;

/** Spur eines anderen als des laufenden Teils: seine Felder. Fehlt ein Feld (Stand von vor dem Umbau), gilt das der
 * Spur. Gleiche Eingabe → dasselbe Objekt (der Vergleich in `befehleAus`). */
const songSicht = new WeakMap<object, { spur: Spur; aus: Spur }>();
function mitSong(p: TeilSpur, spur: Spur): Spur {
  const c = songSicht.get(p);
  if (c && c.spur === spur) return c.aus;
  const aus: Spur = { ...spur, ...p };
  songSicht.set(p, { spur, aus });
  return aus;
}
const leerSicht = new WeakMap<Spur[], Spur[]>();
/** Spuren von Teil `t` (T1): der laufende aus `tracks`, jeder andere aus `teile[t].pat` (`mitSong`); ohne Muster leer mit
 * den Einstellungen der Spuren. */
function teilSpuren(st: Zustand, t: number): Spur[] {
  if (t === st.teil) return st.tracks;
  const pat = st.teile[t]?.pat;
  if (pat) return pat.map((p, i) => mitSong(p, st.tracks[i]));
  let leer = leerSicht.get(st.tracks);
  if (!leer) leerSicht.set(st.tracks, (leer = st.tracks.map((s) => ({ ...s, notes: LEER_NOTEN, len: 16 }))));
  return leer;
}

const pegel = (x: number) => (Math.max(0, Math.min(100, x)) / 100) ** 2;

// Nicht-Zahlen (kaputte Datei) → untere Grenze statt NaN: NaN wird im JSON zu `null`, und der ganze Befehlsstapel
// scheiterte (Prüfbefund 7, Lauf 7).
const wert = (x: number | undefined, lo: number, hi: number) =>
  x === undefined ? undefined : Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : lo;

/** Lauf 16 (B45, Vorbild Digitone): Mini-Längen unter einem Step als Nenner, kürzeste zuerst (1/8, 1/4, 1/2 ST). Eine
 * Mini-Note ist eine Note mit `len` 1 und `bruch`; alles, was Steps belegt (Raster, Kopieren, Teile, B15), sieht nur
 * `len`. */
export const BRUECHE = [8, 4, 2] as const;
/** Nenner der Mini-Länge einer Note, 0 = keine (eine Stelle für Befehl, Regler und Raster). Ein Schlag klingt VOLL, bis
 * LÄNGE gedreht wurde — dann gilt auch kein Bruchteil (Gegenprüfung B10). */
export const miniBruch = (n: { len: number; bruch?: number; gekuerzt?: boolean }, schlag = false): number =>
  !(schlag && !n.gekuerzt) && n.len === 1 && (BRUECHE as readonly number[]).includes(n.bruch ?? 0) ? (n.bruch as number) : 0;

// Lauf 16 (B34): Was der Motor von einer Vocals-Spur sieht — ein Anschlag am Anfang jedes Durchlaufs, der den aktiven
// Take des Teils voll ausklingend in Originalhöhe spielt (Regeln 2, 11, 14); ihre Noten (falls sie vorher eine normale
// Spur war) bleiben gespeichert, klingen aber nicht. FORMEN und DECAY wirken dort nicht (Regel 13: keine FORMEN).
const VOCALS_NOTEN: (Note | null)[] = Array.from({ length: 128 }, (_, k) =>
  k === 0 ? { toene: [60], len: 1, g: 0, v: 127, prob: 100, oct: 0 } : null);
const vocalsSicht = new WeakMap<TeilSpur, TeilSpur>();
/** B3 (Rest): die Reglerbewegungen einer Vocals-Spur als leere Steps mit Locks — alles, was auf ihren Steps steht (auch
 * auf den gespeicherten, stummen Noten), soweit es für einen Take gilt (`VOCALS_LOCKS`). Ein Step, an dem nichts
 * wegfällt, behält sein Objekt (kein doppelter Befehl); ohne Bewegung `undefined` wie bisher. */
function vocalsBewegung(x: TeilSpur): Record<number, Lk> | undefined {
  const aus: Record<number, Lk> = {};
  for (let k = 0; k < 128; k++) {
    const tl = x.tl?.[k], n = x.notes[k]?.lk, da = n && Object.keys(n).length ? (tl ? { ...tl, ...n } : n) : tl;
    if (!da) continue;
    const gilt = Object.keys(da).filter((s) => VOCALS_LOCKS.has(s));
    if (gilt.length) aus[k] = gilt.length === Object.keys(da).length ? da : vocalsLocks(da);
  }
  return Object.keys(aus).length ? aus : undefined;
}
/** Muster eines Teils, wie der Motor es spielt (Vocals-Spuren mit `VOCALS_NOTEN`; gleiche Objekte für gleiche Eingabe,
 * damit der Vergleich in `befehleAus` nichts doppelt schickt). */
function motorMuster(st: Zustand, t: number): TeilSpur[] {
  const pat = teilSpuren(st, t);
  if (!pat.some((x) => istVocals(x.sound))) return pat;
  return pat.map((x) => {
    if (!istVocals(x.sound)) return x;
    let v = vocalsSicht.get(x);
    if (!v) vocalsSicht.set(x, (v = { notes: VOCALS_NOTEN, len: x.len, tf: x.tf, tl: vocalsBewegung(x) }));
    return v;
  });
}

/** Automation L1 (Willi 2026-10-25): weitere Lock-Ziele. Platz in der Liste = Ziel im Motor (`LockZiel`); Schlüssel in
 * `lk` = Feld der Spur bzw. der FORMEN (v LAUTST., x1–x3 Menge der Spur-Effekte), Bereich wie am Regler, Umrechnung in
 * Motor-Einheiten wie `formBefehl`. Auswahl-Regler (TYP, ZIEL, FORM, MONO/POLY, UNISON, CHOKE, ART, RÜCKWÄRTS) und
 * STIMMUNG (wirkt wie TONHÖHE) fehlen. */
const p100 = (x: number) => x / 100;
export const LOCK_ZIELE: [string, number, number, (x: number) => number][] = [
  ['v', 0, 100, (x) => pegel(x)], ['x1', 0, 100, p100], ['x2', 0, 100, p100], ['x3', 0, 100, p100],
  ['start', 0, 99, p100], ['laenge', 1, 100, p100], ['att', 0, 100, (x) => zeitQuadrat(x)], ['sus', 0, 100, p100],
  ['rel', 0, 100, (x) => releaseSek(x) ?? -1], ['freq', 0, 100, p100], ['reso', 0, 100, p100], ['fenv', 0, 100, p100],
  ['ltiefe', 0, 100, (x) => lfoTiefe(x)], ['drive', 0, 100, p100], ['crush', 0, 100, (x) => crushMenge(x)], ['glide', 0, 100, (x) => glideSek(x)],
  ['gpos', 0, 100, p100], ['ggroesse', 0, 100, (x) => kornSek(x)], ['gdichte', 0, 100, (x) => kornJeSek(x)], ['gstreu', 0, 100, p100],
  ['pstart', -24, 24, (x) => x], ['pzeit', 0, 100, (x) => tonZeitSek(x)], ['pkurve', 0, 100, p100],
  ['sstart', 0, 99, p100], ['slaenge', 1, 100, p100], ['sblende', 0, 100, p100],
  ['zton', 0, 100, (x) => lfoTiefe(x)], ['zlaut', 0, 100, p100], ['zstart', 0, 100, p100], ['zfilter', 0, 100, p100],
  // B3 (Willi 2026-11-27): MIX · PAN und ECHO der Spur, in den Einheiten der Befehle `pan` und `echo`. Sie gelten wie
  // die Effekt-Mengen für die ganze Spur und bleiben stehen, bis der nächste Lock kommt. Reihenfolge wie `LockZiel` im Motor.
  ['pan', -50, 50, (x) => x / 50], ['echo', 0, 100, (x) => (x / 100) ** 2],
];
/** B3 (Rest, Willi 2026-11-27): Regler der Stimm-Effekte (SPEED, TONE, DRY) und die drei Regler jedes Pedals als Locks.
 * Sie haben im Motor keine Namen, nur Nummern hinter `LockZiel` (`formung.rs`: `ZIEL_STIMM` …; Pedale in der
 * Reihenfolge von `PEDALE` = `Pedal::ALLE`, je Pedal × 3 + Regler). Auf der Spur stehen sie in `lk`/`tl` ihrer Steps, auf
 * allen Drums zusammen (samt MIX) und in MASTER in der Summen-Bahn. Werte 0–100 wie am Regler, im Motor 0–1. */
const ZIEL_STIMM = 43, ZIEL_PEDAL_SPUR = 46, ZIEL_PEDAL_DRUMS = 61, ZIEL_PEDAL_SUMME = 76, ZIEL_DRUM_MIX = 91;
export const STIMM_LOCKS = ['tempo', 'klang', 'mischung'] as const;
export const stimmLock = (k: (typeof STIMM_LOCKS)[number]) => 's:' + k;
export const pedalLock = (id: PedalName, k: number, ort: 'spur' | 'drums' | 'summe' = 'spur') => (ort === 'spur' ? 'p:' : ort === 'drums' ? 'pd:' : 'pm:') + id + ':' + k;
export const drumMixLock = (id: PedalName) => 'dm:' + id;
const REGLER_ZIELE: [string, number][] = [
  ...STIMM_LOCKS.map((k, i): [string, number] => [stimmLock(k), ZIEL_STIMM + i]),
  ...PEDALE.flatMap((p, i) => [0, 1, 2].map((k): [string, number] => [pedalLock(p.id, k), ZIEL_PEDAL_SPUR + 3 * i + k])),
];
/** Was eine Vocals-Spur aufnimmt: DJ FILTER, REVERB, LEVEL, die Mengen ihrer Effekte, PAN, ECHO und die Regler der
 * Stimm-Effekte. Anderes (FORMEN-Locks aus der Zeit vor dem Wechsel zu VOCALS) geht nicht an den Take. */
const VOCALS_LOCKS = new Set(['f', 'h', 'v', 'x1', 'x2', 'x3', 'pan', 'echo', ...STIMM_LOCKS.map(stimmLock)]);
const vocalsLocks = (lk: Lk): Lk => Object.fromEntries(Object.entries(lk).filter(([k]) => VOCALS_LOCKS.has(k)));
/** B4: Summen-Bahn im Motor (`SUMMEN_BAHN`): eine stumme Bahn hinter den 16 Spuren, deren Steps nur Locks tragen. */
export const SUMMEN_BAHN = 16;
/** Kennung der Summe in `moveFrage.spur` und `bewegungLoeschen` (keine Spur). */
export const SUMME = -1;
/** Ziele der Summen-Bahn: Schlüssel in `Teil.summe`, Nummer im Motor (`LockZiel` ab `EchoRueck`), Bereich wie am Regler,
 * Umrechnung in die Einheiten der Befehle `echoWerte`, `raum`, `drumKleber`. Die Mengen der Summen-Effekte stehen unter
 * `m:NAME` und gehen an den Platz, auf dem der Effekt gerade liegt (`LockZiel::Summe1` = 32 … `Summe4`). Auswahl-Regler
 * (ECHO TIME, PING-PONG) fehlen wie bei den Spuren. */
const SUMMEN_ZIELE: [string, number, number, number, (x: number) => number][] = [
  ['er', 36, 0, 90, (x) => x], ['ef', 37, 0, 90, (x) => x],
  ['rg', 38, 0, 100, (x) => x], ['rd', 39, 0, 100, (x) => x], ['rv', 40, 0, 100, (x) => x], ['rp', 41, 0, 100, (x) => x],
  ['kl', 42, 0, 100, p100],
  // B3 (Rest): Regler der Pedale auf allen Drums zusammen und in MASTER, MIX der Drum-Pedale.
  ...PEDALE.flatMap((p, i) => [
    ...[0, 1, 2].map((k): [string, number, number, number, (x: number) => number] => [pedalLock(p.id, k, 'drums'), ZIEL_PEDAL_DRUMS + 3 * i + k, 0, 100, p100]),
    ...[0, 1, 2].map((k): [string, number, number, number, (x: number) => number] => [pedalLock(p.id, k, 'summe'), ZIEL_PEDAL_SUMME + 3 * i + k, 0, 100, p100]),
    [drumMixLock(p.id), ZIEL_DRUM_MIX + i, 0, 100, p100] as [string, number, number, number, (x: number) => number],
  ]),
];
const SUMME_MENGE_AB = 32;
export const summeMenge = (name: string) => 'm:' + name;
/** Über so vielen Sechzehnteln rechnet die Summen-Bahn in Achteln (sie hat wie jede Bahn 128 Steps). */
const BAHN_STEPS = 128;

/** Summen-Effekte auf ihren Plätzen, wie der Motor sie bekommt. */
const summenPlaetze = (st: Zustand) => (st.masterFx ?? []).filter((x) => MASTER_FX.includes(x.n)).slice(0, MASTER_PLAETZE);

/** Locks eines Steps der Summen-Bahn in Motor-Einheiten; Mengen ausgeschalteter Effekte bleiben ohne Wirkung. */
function summenLocks(lk: Lk | undefined, fx: { n: string }[]): [number, number][] {
  const aus: [number, number][] = [];
  if (!lk) return aus;
  fx.forEach((x, i) => {
    const w = wert(lk[summeMenge(x.n)], 0, 100);
    if (w !== undefined) aus.push([SUMME_MENGE_AB + i, w / 100]);
  });
  SUMMEN_ZIELE.forEach(([k, nr, lo, hi, f]) => {
    const w = wert(lk[k], lo, hi);
    if (w !== undefined) aus.push([nr, f(w)]);
  });
  return aus;
}

/** Die Summen-Bahn von Teil `tl`, wie der Motor sie spielt: Länge, Raster (Stufe 1 = Sechzehntel, 0 = Achtel) und je
 * Step die Locks als Text (zum Vergleichen). In Achteln gewinnt das spätere Sechzehntel. */
function bahnBild(st: Zustand, tl: number, sechzehntel: number): { laenge: number; stufe: number; steps: Map<number, [number, number][]>; text: Map<number, string> } {
  const grob = sechzehntel > BAHN_STEPS, laenge = Math.max(1, Math.min(BAHN_STEPS, Math.ceil(grob ? sechzehntel / 2 : sechzehntel)));
  const steps = new Map<number, [number, number][]>(), text = new Map<number, string>(), fx = summenPlaetze(st), bahn = st.teile[tl]?.summe;
  if (bahn) {
    for (const [k, lk] of Object.entries(bahn)) {
      const n = Number(k), i = grob ? Math.floor(n / 2) : n;
      if (!Number.isInteger(n) || n < 0 || i >= laenge) continue;
      const vorher = grob && n % 2 === 1 ? bahn[n - 1] : undefined;
      const locks = summenLocks(vorher ? { ...vorher, ...lk } : lk, fx);
      if (!locks.length || (grob && n % 2 === 0 && bahn[n + 1])) continue; // das ungerade Sechzehntel trägt beide
      steps.set(i, locks);
    }
  }
  // Ein Wert, der schon steht, braucht keinen neuen Lock: Ein gehaltener Regler steht in den Daten auf jedem Step (B2),
  // der Motor bekommt nur die Steps, an denen sich der Wert ändert (er fasst `ZUSATZ_LOCKS` Werte je Step; mit den
  // Pedalen hat die Summe mehr Regler als das). Rundherum gleich = ein Lock auf dem ersten Step.
  const jeZiel = new Map<number, [number, number][]>();
  [...steps.keys()].sort((a, b) => a - b).forEach((i) => steps.get(i)!.forEach(([nr, w]) => { if (!jeZiel.has(nr)) jeZiel.set(nr, []); jeZiel.get(nr)!.push([i, w]); }));
  const bleibt = new Set<string>();
  jeZiel.forEach((liste, nr) => {
    const neu = liste.filter(([, w], j) => w !== liste[(j + liste.length - 1) % liste.length][1]);
    (neu.length ? neu : liste.slice(0, 1)).forEach(([i]) => bleibt.add(i + ':' + nr));
  });
  for (const [i, locks] of [...steps]) {
    const rest = locks.filter(([nr]) => bleibt.has(i + ':' + nr)).slice(0, ZUSATZ_LOCKS);
    if (rest.length) { steps.set(i, rest); text.set(i, JSON.stringify(rest)); } else steps.delete(i);
  }
  return { laenge, stufe: grob ? 0 : 1, steps, text };
}

/** Summen-Bahn aus einer Projektdatei (B4): nur bekannte Schlüssel mit Zahlen im Bereich des Reglers, Steps 0–255;
 * alles andere fällt weg (Unlesbares → keine Bewegung). */
export function summeEinsetzen(x: unknown): Record<number, Lk> | undefined {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return undefined;
  const aus: Record<number, Lk> = {};
  for (const [k, roh] of Object.entries(x as Record<string, unknown>)) {
    const n = Number(k);
    if (!Number.isInteger(n) || n < 0 || n >= 2 * BAHN_STEPS || typeof roh !== 'object' || roh === null) continue;
    const lk: Lk = {};
    for (const [key, w] of Object.entries(roh as Record<string, unknown>)) {
      const ziel = SUMMEN_ZIELE.find(([s]) => s === key);
      const grenze: [number, number] | null = ziel ? [ziel[2], ziel[3]] : key.startsWith('m:') && MASTER_FX.includes(key.slice(2)) ? [0, 100] : null;
      if (grenze && typeof w === 'number' && Number.isFinite(w)) lk[key] = Math.max(grenze[0], Math.min(grenze[1], Math.round(w)));
    }
    if (Object.keys(lk).length) aus[n] = lk;
  }
  return Object.keys(aus).length ? aus : undefined;
}

/** Höchstens so viele weitere Locks je Step (`ZUSATZ_LOCKS` im Motor). */
export const ZUSATZ_LOCKS = 12;
export const LOCK_SCHLUESSEL = new Set([...LOCK_ZIELE.map(([k]) => k), ...REGLER_ZIELE.map(([k]) => k)]);

/** Seite LOCK (f, d, h) und weitere Locks eines Steps als Teil des Step-Befehls; ohne Locks leer (Befehle wie bisher). */
function lockBefehl(lk: Lk): { lockFilter?: number; lockDecay?: number; lockHall?: number; locks?: [number, number][] } {
  const aus: { lockFilter?: number; lockDecay?: number; lockHall?: number; locks?: [number, number][] } = {};
  if (wert(lk.f, 0, 100) !== undefined) aus.lockFilter = wert(lk.f, 0, 100);
  if (wert(lk.d, 0, 100) !== undefined) aus.lockDecay = wert(lk.d, 0, 100);
  if (wert(lk.h, 0, 100) !== undefined) aus.lockHall = wert(lk.h, 0, 100);
  const locks: [number, number][] = [];
  LOCK_ZIELE.forEach(([k, lo, hi, f], i) => {
    const w = wert(lk[k], lo, hi);
    if (w !== undefined && locks.length < ZUSATZ_LOCKS) locks.push([i, f(w)]);
  });
  REGLER_ZIELE.forEach(([k, nr]) => {
    const w = wert(lk[k], 0, 100);
    if (w !== undefined && locks.length < ZUSATZ_LOCKS) locks.push([nr, w / 100]);
  });
  if (locks.length) aus.locks = locks;
  return aus;
}

function stepBefehl(teil: number, spur: number, index: number, n: Note | null, t: Spur, leer?: Lk): JsBefehl {
  // B3 (Rest): Auch eine Vocals-Spur nimmt Reglerbewegungen auf — mit den Locks, die für einen Take gelten.
  const vocals = istVocals(t.sound), ohne = leer && (vocals ? vocalsLocks(leer) : leer);
  if (!n && !(ohne && Object.keys(ohne).length)) return { art: 'stepLoeschen', teil, spur, index };
  // L3: leerer Step mit Locks — kein Ton, nur Werte für den, der gerade klingt.
  if (!n) return { art: 'step', teil, spur, index, toene: [60], laenge: 1, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0, ohneTon: true, ...lockBefehl(ohne!) };
  if (vocals) return { art: 'step', teil, spur, index, toene: [60], laenge: 0, velo: 127, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0, ...lockBefehl(vocalsLocks({ ...(leer ?? {}), ...(n.lk ?? {}) })) };
  const lk = { ...(leer ?? {}), ...(n.lk ?? {}) };
  const locks = lockBefehl(lk);
  const schlag = spurArt(t.sound, spur) === 'schlag', voll = schlag && !n.gekuerzt;
  return {
    art: 'step', teil, spur, index,
    // Oktave und TONHÖHE-Lock stehen seit Hotfix B44 nur noch auf Drum- und FX-Noten (`melodieOhneZuschlag`). `ton`
    // spielt Schläge in Originalhöhe 60 und übergeht die Oktave; NOTE › OKTAVE rückt sie hier um ganze Oktaven
    // (Vorbild Digitakt TUNE je Trig; Willi 2026-10-25: eigenes Sample auf Spur 3 klang bei +2 gleich).
    toene: (n.toene.length ? n.toene : [57])
      .slice(0, STEP_TOENE)
      .map((m) => Math.max(0, Math.min(127, Math.round(spurTon(t, spur, m, n.oct) + (schlag ? 12 * (wert(n.oct, -2, 2) ?? 0) : 0) + (wert(lk.t, -12, 12) ?? 0))))),
    // Drum- und FX-Teile (Einmal-Schläge): Länge 0 = voll ausklingen, bis LÄNGE gedreht wurde (Willi, Lauf 2, F5).
    // Entschieden am Klang, nicht an der Spurnummer (Prüfbefund M3: FX auf Spur 9–16 wurden sonst gekürzt).
    // Ganzzahlig (Prüfbefund 7, Zwischenhalt Lauf 7): eine Kommazahl aus einer Datei ließ sonst den ganzen
    // Befehlsstapel scheitern.
    laenge: voll ? 0 : wert(n.len, 1, 128)!, // eine Frage, eine Antwort (Zwischenhalt Lauf 10, Befund 13)
    // Lauf 16 (B45): Mini-Note nur, wenn sie gekürzt klingt; fehlt sonst (alte Projekte schicken dieselben Befehle).
    ...(miniBruch(n, schlag) ? { bruchteil: miniBruch(n, schlag) } : {}),
    velo: wert(n.v, 1, 127)!,
    chance: wert(n.prob, 0, 100)!,
    gleiten: wert(n.g, 0, 10)!,
    ratchet: wert(n.rat ?? 1, 1, 4)!,
    mikro: wert(n.mik ?? 0, -50, 50)!,
    bedingung: wert(n.cond ?? 0, 0, 4)!,
    // Lauf 9, T8: Spielart ARP und ARP-TEMPO des Steps; ZUSAMMEN wird nicht geschickt (Grundstellung im Motor).
    ...(wert(n.art ?? 0, 0, 3) ? { spielart: wert(n.art, 0, 3)!, arpTempo: wert(n.arpT ?? 1, 0, 2)! } : {}),
    ...locks,
  };
}

/** Befehle, die aus dem Übergang `alt` → `neu` folgen (`alt = null`: alles senden). */
/** F17 (Willi 2026-11-29, Regel 14; Vorbild Hardware-Sampler, bei denen der gewählte Klang sofort im Muster klingt):
 * Der Stand, wie ihn der Motor spielt — beim Mithören trägt die Spur im laufenden Teil den markierten Klang. Projekt,
 * Rückgängig und Speichern sehen ihn nie (nur `App.tsx` gleicht diesen Stand ab). */
export function mitMithoeren<Z extends Zustand & { mithoer?: { spur: number; sound: string } | null }>(st: Z): Z {
  const mh = st.mithoer, t = mh ? st.tracks[mh.spur] : undefined;
  if (!mh || !t || t.sound === mh.sound) return st;
  const tracks = st.tracks.slice();
  tracks[mh.spur] = { ...t, sound: mh.sound };
  return { ...st, tracks };
}
export function befehleAus(alt: Zustand | null, neu: Zustand): JsBefehl[] {
  const b: JsBefehl[] = [];
  if (!alt) b.push({ art: 'leeren' });
  if (!alt || alt.projId !== neu.projId || alt.seedVon !== neu.seedVon) b.push({ art: 'seed', seed: projektSeed(neu) });
  if (!alt || alt.bpm !== neu.bpm) b.push({ art: 'tempo', bpm: neu.bpm });
  if (!alt || alt.master !== neu.master) b.push({ art: 'master', wert: pegel(neu.master) });
  // Lauf 9, T14: TAKTART vor den Teil-Längen (der Motor rundet sie auf ganze Takte).
  if (!alt || alt.meter !== neu.meter) b.push({ art: 'taktart', wert: wert(neu.meter ?? 0, 0, 2)! });
  // Lauf 9: Anzahl der Teile vor allem anderen (der Motor wählt sonst einen Teil, den es dort noch nicht gibt).
  if (!alt || alt.teile.length !== neu.teile.length) b.push({ art: 'teilAnzahl', anzahl: neu.teile.length });
  // Muster und Längen je Teil. Beim Teilwechsel tauschen `tracks` und `teile[t].pat` dieselben Felder — dann ergibt
  // der Vergleich nichts, der Motor hat alle Teile schon. Klang oder STIMMUNG neu (T15): die Tonhöhe aller Steps der
  // Spur in diesem Teil ändert sich (T1: jeder Teil hat seinen Klang).
  const sn = neu.teile.map((_, t) => teilSpuren(neu, t));
  const sa = alt ? alt.teile.map((_, t) => teilSpuren(alt, t)) : [];
  for (let tl = 0; tl < neu.teile.length; tl++) {
    const pa = alt && tl < alt.teile.length ? motorMuster(alt, tl) : null, pn = motorMuster(neu, tl);
    pn.forEach((t, i) => {
      const a = pa?.[i], spur = sn[tl][i], vor = sa[tl]?.[i];
      const klangNeu = !vor || vor.sound !== spur.sound || (vor.form?.tune ?? 0) !== (spur.form?.tune ?? 0) || sampleAnders(alt!, neu, spur.sound);
      if (a === t && !klangNeu) return;
      if (!a || a.notes !== t.notes || a.tl !== t.tl || klangNeu) {
        for (let k = 0; k < 128; k++) {
          // Ohne alten Stand dieses Teils (neuer Teil, ganzer Stand) auch Löschungen, damit nichts Altes im Motor bleibt.
          const leer = t.tl?.[k];
          const geaendert = !a || a.notes[k] !== t.notes[k] || a.tl?.[k] !== leer;
          if ((geaendert && (a || t.notes[k] || leer || alt)) || (klangNeu && t.notes[k])) b.push(stepBefehl(tl, i, k, t.notes[k], spur, leer));
        }
      }
      if (!a || a.len !== t.len) b.push({ art: 'spurLaenge', teil: tl, spur: i, laenge: wert(t.len, 1, 128)! });
    });
    // Teil-Länge (eine Quelle: `teilSechzehntel`), wenn sich Längen oder Spur-Tempo geändert haben.
    const l = teilSechzehntel(pn, taktSteps(neu.meter)), la = pa && alt ? teilSechzehntel(pa, taktSteps(alt.meter)) : null;
    if (la === null || alt!.meter !== neu.meter || la !== l) b.push({ art: 'teilLaenge', teil: tl, sechzehntel: l });
    // B4: Summen-Bahn des Teils — Steps, wenn sich die Bahn, die Teil-Länge oder die Plätze der Summen-Effekte geändert
    // haben; Länge und Raster (folgen der Teil-Länge) nur, solange die Bahn etwas trägt. Ein Projekt ohne Bewegungen in
    // MASTER schickt damit dieselben Befehle wie vor B4.
    const bahnAlt = la !== null ? alt!.teile[tl].summe : undefined, bahnNeu = neu.teile[tl].summe, teilNeu = la === null && !!alt;
    if ((bahnAlt || bahnNeu || teilNeu) && (la === null || la !== l || bahnAlt !== bahnNeu || alt!.masterFx !== neu.masterFx)) {
      const bn = bahnBild(neu, tl, l), ba = la !== null ? bahnBild(alt!, tl, la) : null;
      const war = !!ba && ba.steps.size > 0, ist = bn.steps.size > 0, anders = war && ist && ba!.stufe !== bn.stufe;
      if (ist && (!war || ba!.laenge !== bn.laenge)) b.push({ art: 'spurLaenge', teil: tl, spur: SUMMEN_BAHN, laenge: bn.laenge });
      if (ist && (!war || anders)) b.push({ art: 'spurTempo', teil: tl, spur: SUMMEN_BAHN, stufe: bn.stufe });
      for (let k = 0; k < BAHN_STEPS; k++) {
        const jetzt = bn.text.get(k), vorher = ba ? ba.text.get(k) : undefined;
        if (jetzt === vorher && !anders) continue;
        if (jetzt !== undefined) b.push({ art: 'step', teil: tl, spur: SUMMEN_BAHN, index: k, toene: [60], laenge: 1, velo: 100, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0, ohneTon: true, locks: bn.steps.get(k) });
        // Ein neuer Teil (ohne alten Stand) löscht auch, damit nichts von einem früheren Teil im Motor bleibt.
        else if (ba ? vorher !== undefined : teilNeu) b.push({ art: 'stepLoeschen', teil: tl, spur: SUMMEN_BAHN, index: k });
      }
    }
  }
  if (!alt || !!alt.kette !== !!neu.kette) b.push({ art: 'teilKette', an: !!neu.kette });
  // T1: Einstellungen je Teil — für Spur `i` in jedem Teil, dessen Spur sich geändert hat (`a` = vorher, fehlt bei einem
  // neuen Teil oder dem ganzen Stand).
  const jeTeil = (i: number, f: (a: Spur | undefined, t: Spur, tl: number) => void) => {
    for (let tl = 0; tl < sn.length; tl++) {
      const a = sa[tl]?.[i], t = sn[tl][i];
      if (a !== t) f(a, t, tl);
    }
  };
  neu.tracks.forEach((_, i) => {
    jeTeil(i, (a, t, tl) => {
      if (!a || a.knobs.SWING !== t.knobs.SWING) b.push({ art: 'swing', teil: tl, spur: i, anteil: t.knobs.SWING / 100 });
    });
    jeTeil(i, (a, t, tl) => {
      if (!a || a.vol !== t.vol) b.push({ art: 'lautstaerke', teil: tl, spur: i, wert: pegel(t.vol) });
    });
    // Seite KLANG (Lauf 4): Grundstellung Filter 50 (offen), Decay 100 (natürlich), Hall 0. Lauf 16: Auf einer
    // Vocals-Spur bleibt DECAY natürlich (sonst kürzte er jeden Take).
    jeTeil(i, (a, t, tl) => {
      const k = t.knobs, ka = a?.knobs, voc = istVocals(t.sound), artNeu = !a || istVocals(a.sound) !== voc;
      if (!ka || artNeu || ka.FILTER !== k.FILTER || ka.DECAY !== k.DECAY || ka.HALL !== k.HALL) {
        b.push({ art: 'klangformung', teil: tl, spur: i, filter: k.FILTER ?? 50, decay: voc ? 100 : k.DECAY ?? 100, hall: k.HALL ?? 0 });
      }
    });
  });
  neu.tracks.forEach((_, i) => {
    jeTeil(i, (a, t, tl) => {
      if (!a || a.tf !== t.tf) b.push({ art: 'spurTempo', teil: tl, spur: i, stufe: t.tf });
    });
    jeTeil(i, (a, t, tl) => {
      if (!a || (a.pan ?? 0) !== (t.pan ?? 0)) b.push({ art: 'pan', teil: tl, spur: i, wert: (wert(t.pan ?? 0, -50, 50) ?? 0) / 50 });
    });
    // Lauf 16 (Regel 13): Eine Vocals-Spur hat keine FORMEN — der Motor bekommt die Grundstellung, die gespeicherte
    // Form der Spur bleibt für den Rückweg zur normalen Spur.
    jeTeil(i, (a, t, tl) => {
      const voc = istVocals(t.sound);
      if (!a || a.form !== t.form || istVocals(a.sound) !== voc) b.push(formBefehl(tl, i, voc ? { ...t, form: FORM_GRUND } : t));
    });
    // Spur-Effekte (Lauf 5): drei Plätze; unbekannte Namen (alte Mockup-Ketten) bleiben ohne Wirkung.
    jeTeil(i, (a, t, tl) => {
      if (a && a.chain === t.chain && a.chainMenge === t.chainMenge) return;
      const plaetze: [number | null, number][] = [0, 1, 2].map((k) => {
        const n = t.chain?.[k];
        const nr = n === undefined ? undefined : PRESET_NR.get(n);
        return [nr ?? null, Math.max(0, Math.min(100, t.chainMenge?.[k] ?? 100)) / 100];
      });
      b.push({ art: 'kette', teil: tl, spur: i, plaetze });
    });
  });
  // Lauf 17 (B46): Stimm-Effekte — neu, sobald sich Einstellung, TONART oder (VOCODER) die Spur mit den Tönen ändert.
  neu.tracks.forEach((_, i) => {
    for (let tl = 0; tl < neu.teile.length; tl++) {
      const n = stimmBefehl(neu, tl, i);
      if (n && (!alt || tl >= alt.teile.length || JSON.stringify(stimmBefehl(alt, tl, i)) !== JSON.stringify(n))) b.push(n);
    }
  });
  // V2 (Willi 2026-11-16): Versatz des aktiven Takes je Teil und Vocals-Spur — im ganzen Stand für jede, sonst nur, was
  // sich geändert hat (anderer Take, gedreht, Spur wird Vocals).
  const versatzVon = (st: Zustand, tl: number, i: number) =>
    tl < st.teile.length && istVocals(teilSpuren(st, tl)[i]?.sound) ? takeVersatz(st, tl, i).join(',') : null;
  for (let tl = 0; tl < neu.teile.length; tl++) {
    for (let i = 0; i < neu.tracks.length; i++) {
      const v = versatzVon(neu, tl, i);
      // Der ganze Stand beginnt mit LEEREN (Versatz 0): nur, was davon abweicht — alte Projekte laden mit denselben Befehlen.
      if (v === null || (alt ? versatzVon(alt, tl, i) === v : v === '0,0')) continue;
      const [sechzehntel, ms] = takeVersatz(neu, tl, i);
      b.push({ art: 'takeVersatz', teil: tl, spur: i, sechzehntel, ms });
    }
  }
  if (!alt || punchMaske(alt) !== punchMaske(neu)) b.push({ art: 'punchIn', maske: punchMaske(neu) });
  // MASTER (T12): die vier Plätze der Summe, wenn sich etwas geändert hat.
  if (!alt || alt.masterFx !== neu.masterFx) {
    const fx = (neu.masterFx ?? []).filter((x) => MASTER_FX.includes(x.n)).slice(0, MASTER_PLAETZE);
    const plaetze: [number | null, number][] = Array.from({ length: MASTER_PLAETZE }, (_, i) =>
      fx[i] ? [MASTER_FX.indexOf(fx[i].n), (wert(fx[i].m, 0, 100) ?? 100) / 100] : [null, 1]);
    b.push({ art: 'summe', plaetze });
  }
  // MASTER · HALL und ECHO (Lauf 12, T5): fehlt der Wert (alte Stände im Speicher), gilt die Grundstellung.
  if (!alt || alt.raum !== neu.raum) {
    const r = { ...RAUM_GRUND, ...(neu.raum ?? {}) };
    b.push({ art: 'raum', groesse: wert(r.g, 0, 100) ?? 50, daempfung: wert(r.d, 0, 100) ?? 30, vor: wert(r.v, 0, 100) ?? 0, pegel: wert(r.p, 0, 100) ?? 50 });
  }
  if (!alt || alt.echoW !== neu.echoW) {
    const e = { ...ECHO_GRUND, ...(neu.echoW ?? {}) };
    b.push({ art: 'echoWerte', zeit: wert(e.z, 0, 4) ?? 1, rueck: wert(e.r, 0, 90) ?? 30, filter: wert(e.f, 0, 90) ?? 30, pingPong: !!e.pp });
  }
  // MIX · ECHO je Spur: quadratisch wie HALL (die kleinen Werte fein).
  neu.tracks.forEach((_, i) => {
    jeTeil(i, (a, t, tl) => {
      if (a && (a.echo ?? 0) === (t.echo ?? 0)) return;
      b.push({ art: 'echo', teil: tl, spur: i, anteil: ((wert(t.echo ?? 0, 0, 100) ?? 0) / 100) ** 2 });
    });
  });
  if (!alt || (alt.drumKleber ?? 0) !== (neu.drumKleber ?? 0)) {
    b.push({ art: 'drumKleber', menge: Math.max(0, Math.min(100, neu.drumKleber ?? 0)) / 100 });
  }
  // F11: die Pedale. Nach LEEREN steht im Motor überall die Grundstellung und auf den Drums ist keins an: Der ganze
  // Stand schickt darum nur, was davon abweicht (ein Projekt ohne Pedale lädt mit denselben Befehlen wie vorher).
  for (const p of PEDALE) {
    neu.tracks.forEach((_, i) => {
      jeTeil(i, (a, t, tl) => {
        const w = pedalWerte(t.pedale, p.id);
        if (a ? pedalGleich(pedalWerte(a.pedale, p.id), w) : !alt && pedalGleich(p.grund, w)) return;
        b.push(pedalBefehl(p.id, 'spur', w, { teil: tl, spur: i }));
      });
    });
    const wd = pedalWerte(neu.pedaleDrums, p.id), wm = pedalWerte(neu.pedaleMaster, p.id);
    const mix = (st: Zustand) => Math.max(0, Math.min(100, st.drumPedal?.[p.id] ?? 0)), dm = mix(neu);
    if (alt ? !pedalGleich(pedalWerte(alt.pedaleDrums, p.id), wd) : !pedalGleich(p.grund, wd)) b.push(pedalBefehl(p.id, 'drums', wd));
    if (alt ? !pedalGleich(pedalWerte(alt.pedaleMaster, p.id), wm) : !pedalGleich(p.grund, wm)) b.push(pedalBefehl(p.id, 'summe', wm));
    if (alt ? mix(alt) !== dm : dm > 0) b.push({ art: 'drumPedal', pedal: p.id, menge: dm / 100 });
  }
  if (!alt || alt.tracks !== neu.tracks || alt.teile !== neu.teile || alt.teil !== neu.teil || alt.solo !== neu.solo) {
    // Je Teil (Prüfbefund 12, Zwischenhalt Lauf 7): beim Wechsel kennt der Motor die Kick-Spuren jedes Teils.
    for (let t = 0; t < neu.teile.length; t++) {
      const k = kickMaskeTeil(neu, t);
      if (!alt || t >= alt.teile.length || kickMaskeTeil(alt, t) !== k) b.push({ art: 'kickSpuren', teil: t, maske: k });
    }
  }
  for (let t = 0; t < neu.teile.length; t++) {
    const h = hoerbarTeil(neu, t);
    if (!alt || t >= alt.teile.length || hoerbarTeil(alt, t) !== h) b.push({ art: 'hoerbar', teil: t, maske: h });
  }
  // Teil wählen: im Stand wechselt die Oberfläche sofort, laufend merkt der Motor ihn fürs Taktende vor.
  // Nur bei einer Bedienhandlung (Zähler `teilNr`) oder einem anderen Projekt — nie als Echo eines Wechsels, den
  // der Motor selbst gemacht und gemeldet hat (FEHLER 64). Der ganze Stand (Start, Neuaufbau des Audio-Stroms) schickt
  // nur den laufenden Teil, keine Vormerkung.
  if (!alt || alt.projId !== neu.projId) b.push({ art: 'teilWahl', teil: neu.teil });
  else if ((alt.teilNr ?? 0) !== (neu.teilNr ?? 0)) b.push({ art: 'teilWahl', teil: neu.queued ?? neu.teil });
  // Metronom (T8): klickt nur, während aufgenommen wird (und im Vorzähler, den der Motor selbst zählt).
  const metro = (st: Zustand) => [!!st.rec, st.metro ?? 60, st.setup?.[METRO_KLANG] ?? 0].join();
  if (!alt || metro(alt) !== metro(neu)) {
    b.push({ art: 'metronom', an: !!neu.rec, pegel: pegel(neu.metro ?? 60), klang: neu.setup?.[METRO_KLANG] ?? 0 });
  }
  // Lauf 13 (B40, Regel B11): Gesamtpegel der Bediengeräusche aus SETUP (AUS = 0); der ganze Stand schickt ihn mit.
  // Lauf 15 (Regel 7): Während AUFNEHMEN sind die Bediengeräusche stumm (sonst klickte die Taste ins Mikro).
  // Lauf 16 (B34, Regel 5): ebenso während einer Take-Aufnahme (auch solange sie auf den Anfang der Spur wartet).
  const geraeusch = (st: Zustand) => (st.aufnahme || st.takeAufn ? 0 : GERAEUSCH_PEGEL[st.setup?.[BEDIENGERAEUSCHE] ?? 0] ?? GERAEUSCH_PEGEL[0]);
  if (!alt || geraeusch(alt) !== geraeusch(neu)) b.push({ art: 'geraeuschPegel', pegel: geraeusch(neu) });
  if (alt && !alt.playing && neu.playing) {
    // T2: PLAY setzt die Abspielstelle bei jedem Start (Cursor bzw. Anfang), auch wenn sie schon dort steht — eine
    // Vormerkung gilt damit sofort. Mitten im Teil geht der Anfang des Teils mit.
    if (neu.g !== alt.g || (alt.startNr ?? 0) !== (neu.startNr ?? 0)) {
      const anfang = neu.tStart ?? neu.g;
      b.push(anfang !== neu.g ? { art: 'springen', pos: neu.g, start: anfang } : { art: 'springen', pos: neu.g });
    }
    // Vorzähler (T8): REC im Stand an, PLAY → erst der Vorzähler, dann Aufnahme.
    // Lauf 16 (Regel 3, Gegenprüfung B8): Eine Take-Aufnahme beginnt immer mit Vorzähler, mindestens 1 Takt.
    const vor = neu.rec ? Math.max(neu.setup?.[VORZAEHLER] ?? 0, neu.takeAufn ? 1 : 0) : 0;
    b.push(vor > 0 ? { art: 'startVorzaehler', takte: vor } : { art: 'start' });
  } else if (alt && alt.playing && !neu.playing) {
    b.push({ art: 'halt' });
    if (neu.g !== alt.g) b.push({ art: 'springen', pos: neu.g });
  } else if (alt && !neu.playing && neu.g !== alt.g) {
    b.push({ art: 'springen', pos: neu.g });
  } else if (!alt && neu.playing) {
    b.push({ art: 'start' });
  }
  return b;
}

/** FORMEN einer Spur (Lauf 9, T11) wie im Display: 0–100 bzw. Index einer Auswahl. Feld, Bereich, Grundstellung —
 * eine Quelle für Werkseinstellung, Datei, Kits und Bedienung. Grundstellung klingt wie Build 11. */
const FORM_FELDER: [string, number, number, number][] = [
  ['start', 0, 99, 0], ['laenge', 1, 100, 100], ['tune', -STIMMUNG_MAX, STIMMUNG_MAX, 0], ['rev', 0, 1, 0], // SAMPLE
  ['att', 0, 100, 0], ['sus', 0, 100, 0], ['rel', 0, 100, 100], // HÜLLKURVE (DECAY = knobs.DECAY)
  ['typ', 0, 2, 0], ['freq', 0, 100, 100], ['reso', 0, 100, 0], ['fenv', 0, 100, 0], // FILTER
  ['lziel', 0, 2, 0], ['ltempo', 0, 8, 2], ['ltiefe', 0, 100, 0], ['lform', 0, 4, 0], // BEWEGUNG
  ['drive', 0, 100, 0], ['crush', 0, 100, 0], // DRECK
  ['mono', 0, 2, 0], ['glide', 0, 100, 0], ['unison', 1, 4, 1], ['choke', 0, 2, 0], // STIMME
  // Lauf 13 (B35, Regeln A3–A6): Reihe 3. Grundstellung klingt wie vorher — DICHTE 0 = Granular aus, START 0 = keine
  // Tonhöhen-Hüllkurve, ART 0 = WIE KLANG (Schleife des Instruments), Zufall 0.
  ['gpos', 0, 100, 0], ['ggroesse', 0, 100, 40], ['gdichte', 0, 100, 0], ['gstreu', 0, 100, 0], // GRANULAR
  ['pstart', -24, 24, 0], ['pzeit', 0, 100, 30], ['pkurve', 0, 100, 50], // TONHÖHE
  ['sart', 0, 2, 0], ['sstart', 0, 99, 0], ['slaenge', 1, 100, 100], ['sblende', 0, 100, 0], // SCHLEIFE
  ['zton', 0, 100, 0], ['zlaut', 0, 100, 0], ['zstart', 0, 100, 0], ['zfilter', 0, 100, 0], // ZUFALL
  // F27 (Willi 2026-11-30): Kennung der DEPTH-Kurve. Fehlt sie (Stand vor F27), rechnet `formEinsetzen` DEPTH um.
  ['lv', 0, 1, 1],
];
export type Form = Record<string, number>;
export const FORM_GRUND: Form = Object.fromEntries(FORM_FELDER.map(([f, , , v]) => [f, v]));

/** FORMEN aus einer Datei, einem Kit oder einem eigenen Klang: jede Zahl ganzzahlig im Bereich, sonst Grundstellung. */
export function formEinsetzen(x: unknown): Form {
  const o = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const f: Form = Object.fromEntries(
    FORM_FELDER.map(([f, lo, hi, v]) => {
      const w = o[f];
      return [f, typeof w === 'number' && Number.isFinite(w) ? Math.max(lo, Math.min(hi, Math.round(w))) : v];
    }),
  );
  // F27: Stände vor der neuen DEPTH-Kurve (ohne `lv`) klingen nach der Umrechnung gleich tief; ebenso ZUFALL · PITCH
  // (B9) und BITCRUSH (B12), die mit 1.2.0 ihre Kurve bekommen haben.
  if (o.lv === undefined) { f.ltiefe = ltiefeNeu(f.ltiefe); f.zton = ltiefeNeu(f.zton); f.crush = crushNeu(f.crush); }
  return f;
}

/** B12 (Effekt-Prüfung, Willi 2026-11-30): BITCRUSH hörbar ab den ersten Stufen — Regler 1 entspricht der alten Menge
 * 20,8, 100 bleibt 100 (die Formel im Motor, `crush_werte`, ist unverändert). */
export const crushMenge = (c: number) => (c <= 0 ? 0 : 0.2 + 0.8 * Math.min(100, c) / 100);
/** Alter BITCRUSH-Wert (vor 1.2.0) → neuer mit gleichem Klang; 1–19 waren unhörbar und werden 1. */
export const crushNeu = (alt: number) => (alt <= 0 ? 0 : Math.max(1, Math.round((Math.min(100, alt) - 20) / 0.8)));

/** F27 (Willi 2026-11-30): DEPTH wirkt quadratisch (Tiefe = (DEPTH/100)², auf die Tonhöhe in Oktaven: DEPTH 10 = ±12 Cent,
 * 20 = ±48 Cent, 100 = ±1 Oktave), damit ein Vibrato nicht nur auf den ersten Stufen liegt. Wert vor F27 (linear) → neu. */
export const ltiefeNeu = (alt: number) => Math.round(10 * Math.sqrt(Math.max(0, Math.min(100, alt))));
/** Wirksame Tiefe 0–1 aus DEPTH 0–100 (F27). */
export const lfoTiefe = (d: number) => (Math.max(0, Math.min(100, d)) / 100) ** 2;

/** F26 (XMAS-Update, Willi 2026-11-30): fertige Einstellungen vorhandener Instrumente — Klang, FORMEN und DECAY wie ein
 * eigener Klang, aber ab Werk. Sie stehen im Unterordner `WERK_ORDNER` der Kategorie ihres Instruments (`klanglisten.ts`
 * `ordnerVon`), lassen sich nicht löschen oder umbenennen; das Original bleibt in seinem Ordner. */
const EIN = einstellungen as unknown as { ordner: string; einstellungen: { name: string; klang: string; decay: number; form: Record<string, number> }[] };
export const WERK_ORDNER = EIN.ordner;
export const WERK_KLAENGE: { name: string; sound: string; form: Form; decay: number }[] = EIN.einstellungen.map((e) => ({
  name: e.name, sound: NAME_VON.get(e.klang) ?? e.klang, form: formEinsetzen(e.form), decay: e.decay,
}));
/** F25 (Willi 2026-11-30): fertige Kits ab Werk unter KIT › LOAD KIT, oben vor den eigenen. Acht Teile in
 * Grundstellung; laden wie ein eigenes Kit, lassen sich nicht löschen, umbenennen oder unter ihrem Namen überschreiben. */
export const WERK_KITS = (kitsAbWerk as { kits: { name: string; slots: string[] }[] }).kits.map((k) => ({
  name: k.name,
  slots: k.slots.map((s) => ({ sound: NAME_VON.get(s) ?? s, pan: 0, vol: 80, decay: 100, filter: 50, form: formEinsetzen({}) })),
}));

/** DECAY 0–99 → Zeit bis zur Stille, 50 ms … knapp 6 s (wie `decay_t60` im Motor); 100 = natürlich. */
export const decaySek = (d: number) => 0.05 * (6 / 0.05) ** (Math.max(0, Math.min(99, d)) / 100);
/** RELEASE 0–99 → 10 ms … 4 s (logarithmisch), 100 = Ausklang des Klangs. */
export const releaseSek = (rel: number) => (rel >= 100 ? null : 0.01 * 400 ** (Math.max(0, rel) / 100));
/** ATTACK 0–100 → 0–500 ms (quadratisch: die kurzen Werte fein, wie an Drum-Maschinen). */
export const zeitQuadrat = (x: number) => (Math.max(0, x) / 100) ** 2 * 0.5;
/** GLIDE 0 = aus, 1–100 → 60–500 ms (der Motor gleitet nie kürzer als 60 ms; Zwischenhalt 2, Befund 15). */
export const glideSek = (g: number) => (g > 0 ? 0.06 + (Math.min(100, g) / 100) ** 2 * 0.44 : 0);
/** FREQUENZ 0–100 → 20 Hz … 20 kHz (wie im Motor). */
export const frequenzHz = (f: number) => 20 * 1000 ** (Math.max(0, Math.min(100, f)) / 100);
/** GRANULAR · KORNGRÖSSE 0–100 → 10 … 250 ms (logarithmisch). */
export const kornSek = (g: number) => 0.01 * 25 ** (Math.max(0, Math.min(100, g)) / 100);
/** GRANULAR · DICHTE 0 = aus, 1–100 → 4 … 100 Körner je Sekunde (logarithmisch). */
export const kornJeSek = (d: number) => (d > 0 ? 4 * 25 ** ((Math.min(100, d) - 1) / 99) : 0);
/** TONHÖHE · ZEIT 0–100 → 5 ms … 2 s (logarithmisch), bis die Tonhöhe beim Ton ist. */
export const tonZeitSek = (z: number) => 0.005 * 400 ** (Math.max(0, Math.min(100, z)) / 100);
/** SCHLEIFE · ART (Regel A5: WIE KLANG · AN · AUS). „WIE KLANG“ passt nicht ins Wertefeld über dem Regler und heißt dort
 * „KLANG“ — wie die Grundstellung von MONO/POLY. */
export const SCHLEIFE_ARTEN = ['AUTO', 'ON', 'OFF'];

function formBefehl(teil: number, spur: number, t: Spur): JsBefehl {
  const f = formEinsetzen(t.form);
  const r = releaseSek(f.rel);
  return {
    art: 'form', teil, spur, start: f.start / 100, laenge: f.laenge / 100, attack: zeitQuadrat(f.att), sustain: f.sus / 100,
    ...(r === null ? {} : { release: r }),
    filter: f.typ, frequenz: f.freq / 100, resonanz: f.reso / 100, filterHuelle: f.fenv / 100,
    lfoZiel: f.lziel, lfoTempo: f.ltempo, lfoTiefe: lfoTiefe(f.ltiefe), lfoForm: f.lform,
    drive: f.drive / 100, bitcrush: crushMenge(f.crush), stimmen: f.mono, glide: glideSek(f.glide), unison: f.unison, choke: f.choke,
    kornPos: f.gpos / 100, kornGroesse: kornSek(f.ggroesse), kornDichte: kornJeSek(f.gdichte), kornStreuung: f.gstreu / 100,
    tonStart: f.pstart, tonZeit: tonZeitSek(f.pzeit), tonKurve: f.pkurve / 100,
    schleife: f.sart, schleifeStart: f.sstart / 100, schleifeLaenge: f.slaenge / 100, schleifeBlende: f.sblende / 100,
    zufallTon: lfoTiefe(f.zton), zufallLautst: f.zlaut / 100, zufallStart: f.zstart / 100, zufallFilter: f.zfilter / 100,
  };
}

/** Kennung, die eine Spur lädt: RÜCKWÄRTS lädt Kit-Teile umgedreht (`#rueckwaerts`, Lauf 8 — der Motor bekommt einen
 * vorab umgedrehten Puffer). */
export function spurKennung(t: Spur, spur: number): string | null {
  const k = t.sound ? kennung(t.sound, spur) : null;
  return k && t.form?.rev ? `${k}#rueckwaerts` : k;
}

/** Bildschirmsperre aussetzen (Analyse 2026-11-17): solange der Beat läuft oder aufgenommen wird, sperrt das iPhone
 * nicht von selbst — sonst hielte iOS die App an und der Ton wäre weg. Im Stand gilt die Einstellung des iPhones. */
export function wachBleiben(st: Zustand): boolean {
  return !!st.playing || !!st.aufnahme || !!st.takeAufn;
}

/** Klänge, die aus dem Übergang neu zu laden sind: (Teil, Spur) → Kennung. Ein Name ohne Klang in der Bibliothek (z. B. aus
 * einer Datei mit einem Klang, den es nicht mehr gibt) macht die Spur still — sonst zeigte die Anzeige ihn, während der
 * alte Klang weiterspielt (Regel 3: man hört, was angezeigt ist; Prüfbefund B8). */
export function klangWahl(alt: Zustand | null, neu: Zustand): { teil: number; spur: number; kennung: string | null }[] {
  const aus: { teil: number; spur: number; kennung: string | null }[] = [];
  // T1: je Teil; ein weggefallener Teil gibt seine Klänge frei (sonst hielte der Motor sie fest).
  const sn = neu.teile.map((_, t) => teilSpuren(neu, t)), sa = alt ? alt.teile.map((_, t) => teilSpuren(alt, t)) : [];
  for (let i = 0; i < 16; i++) {
    for (let tl = 0; tl < sn.length; tl++) {
      const t = sn[tl][i], a = sa[tl]?.[i];
      if (a && a.sound === t.sound && !a.form?.rev === !t.form?.rev && !sampleAnders(alt!, neu, t.sound)) continue;
      aus.push({ teil: tl, spur: i, kennung: spurKennung(t, i) });
    }
    for (let tl = sn.length; tl < sa.length; tl++) if (spurKennung(sa[tl][i], i)) aus.push({ teil: tl, spur: i, kennung: null });
  }
  return aus;
}
