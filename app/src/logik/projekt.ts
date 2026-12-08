import { crushNeu, ltiefeNeu, AKKORD_GRUND, AKKORD_STUFEN, BRUECHE, DRUM_GENRE_START, istDrumGenre, klangLaden, klangSpeichern, presetLaden, ECHO_GRUND, formEinsetzen, istPreset, MASTER_FX, MASTER_PLAETZE, melodieOhneZuschlag, RAUM_GRUND, STEP_TOENE, pedaleEinsetzen, pedalMixEinsetzen, stimmFxEinsetzen, summeEinsetzen, takesEinsetzen, taktSteps, TEIL_FELDER, type SampleInfo } from './musik';

// Projekte behalten (G6, D8, S2; Lauf 4). Willis Regeln (2026-10-11):
//   1. Auto-Speichern ab Werk AN: jede Änderung nach kurzer Pause, sofort beim Wechsel in den Hintergrund.
//   2. App-Start öffnet das zuletzt benutzte Projekt; fehlt es oder ist es kaputt: neues Projekt, kein Absturz.
//   3. SPEICHERN sofort mit „GESPEICHERT“; gleicher Name überschreibt; jedes neue Projekt hat eigenen Chance-Seed.
//
// Ein Projekt hat eine feste Kennung (`projId`); daraus entsteht der Chance-Seed, darum ändert Umbenennen nichts am
// Klang. Gespeichert wird nur, was zum Stück gehört (`FELDER`); Bedienzustand (Cursor, Ansicht, Overlays, PLAY)
// nicht. Fehlt beim Laden ein Feld oder hat es die falsche Art, gilt der Standardwert der Vorlage. Dateien eines
// anderen `FORMAT` werden nicht übersetzt, sondern nicht geladen (Testphase: Songs dürfen brechen, Willi 2026-10-12).

/** Kennung des Demo-Beats: ergibt den Seed, mit dem er seit Lauf 1 klingt (`projektSeed`). */
export const DEMO_ID = 'groovebox-projekt-1';

/** Speicherformat. Ändert sich die Bedeutung gespeicherter Felder, wird es angehoben; Dateien mit anderem Format lädt
 * die App nicht (kein Übersetzungscode für alte Stände). Neue Felder brauchen das nicht, sie bekommen den Standardwert. */
export const FORMAT = 3; // Lauf 9: Teile statt Szenen und Song-Blöcke

/** Zustandsfelder, die zum Stück gehören. */
export const FELDER = [
  'projId', 'projName', 'bpm', 'root', 'scale', 'tracks', 'teile', 'teil', 'kette', 'akk',
  'gswing', 'metro', 'meter', 'recLen', 'korr', 'recMode',
  'drumKleber', 'kleberMerk', 'masterFx', 'raum', 'echoW', // Lauf 12, T5: MASTER · HALL und ECHO
  'drumPedal', 'drumPedalMerk', 'pedaleDrums', 'pedaleMaster', // F11: die Pedale auf allen Drums zusammen und in MASTER
  'interpret', 'seedVon', // B60 (P2): Interpret im Export; B59 (P1): Seed des Originals bei einer Kopie
  'drumGenre', // D3: das zuletzt gewählte Drum-Genre (offen in den Drum-Listen)
] as const;

/** Geräte-Einstellungen (gelten für alle Projekte): SETUP-Werte, die feste Master-Lautstärke am Gehäuse und die eigenen
 * Kits (Lauf 7, T15, D4). */
export const GERAET_FELDER = ['setup', 'master', 'kits', 'eigene', 'tourStand' /* F12: Rundgang einmal gefragt, bis wohin gekommen */, 'season' /* XMAS-Update 1.2.0: Weihnachts-Inhalte freigeschaltet, Fenster gezeigt */] as const;

/** Bedienzustand (Lauf 10, B18, Willi): Die App öffnet dort, wo man war — gewählte Spur, Pad-Funktion (samt SHIFT-Ebene),
 * Ansicht, Seite, Cursor und die zuletzt offene Seite je Funktion (Motorfader, B25). Liegt in einer eigenen kleinen Datei
 * `geraet/bedienung` (Abschluss-Prüfung Lauf 10, Befund 5: sonst schrieb jeder Cursor-Schritt Kits und Klänge mit); der Teil gehört zum Projekt (`teil` in FELDER). Eingesetzt und begrenzt wird er in der Bedienlogik
 * (`bedienungSetzen`), Listen, Nachfragen und die Namenseingabe sind nach dem Start zu. */
export const BEDIEN_FELDER = ['sel', 'padMode', 'view', 'page', 'cursor', 'seiten', 'okt'] as const; // SHIFT folgt der Funktion; okt: Lauf 11 (B28)

/** Index von AUTO-SPEICHERN in `state.setup` (Mockup `SETUP_ITEMS`, Wert 1 = AN). */
export { AUTO_SPEICHERN } from './setup';

type Z = Record<string, unknown>;

export interface Kopf { id: string; name: string; bpm: number; zeit: number }
export interface Datei extends Kopf { format: number; projekt: Z }

export function neueId(jetzt = Date.now(), zufall = Math.random()): string {
  return `p-${jetzt.toString(36)}-${Math.floor(zufall * 36 ** 4).toString(36).padStart(4, '0')}`;
}

/** Auszug der Projektfelder aus dem Zustand. */
export function auszug(st: Z, zeit = Date.now()): Datei {
  const projekt: Z = {};
  for (const f of FELDER) projekt[f] = st[f];
  // Glossar A2: Bibliotheksklänge über ihre Kennung (`klangLaden` macht beim Laden wieder den Listennamen daraus).
  const spur = (t: Z) => (typeof t.sound === 'string' ? { ...t, sound: klangSpeichern(t.sound) } : t);
  projekt.tracks = (st.tracks as Z[]).map(spur);
  projekt.teile = (st.teile as Z[]).map((x) => (Array.isArray(x.pat) ? { ...x, pat: (x.pat as Z[]).map(spur) } : x));
  return {
    format: FORMAT, id: String(st.projId), name: String(st.projName), bpm: Number(st.bpm),
    zeit, projekt,
  };
}

/** Hat sich ein Projektfeld geändert? Vergleich der Referenzen: Der Zustand wird nie verändert, nur ersetzt. */
export function geaendert(alt: Z | null, neu: Z, felder: readonly string[] = FELDER): boolean {
  return !alt || felder.some((f) => alt[f] !== neu[f]);
}

const NOTE0 = { toene: [45], len: 1, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: {} };
const ist = (x: unknown): x is Z => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Passt ein gelesener Wert zur Art des Standardwerts? Sonst gilt der Standardwert (Prüfbefund 3: gültiges JSON mit
 * falschen Typen, z. B. `scenes: null`, ließ jeden Start abstürzen). */
function passt(v: unknown, vor: unknown): boolean {
  if (v === undefined) return false;
  if (Array.isArray(vor)) {
    if (!Array.isArray(v)) return false;
    // Listen aus Objekten (Teile, Akkorde): jedes Element ein Objekt; Teile (1–16) mit Stumm-Maske.
    if (vor.length && ist(vor[0])) {
      if (!v.every(ist)) return false;
      if ('mute' in vor[0] && (v.length < 1 || v.length > 16 || !v.every((x) => ist(x.mute)))) return false;
    }
    if (vor.length && Array.isArray(vor[0]) && !v.every((x) => Array.isArray(x) && x.every(Number.isFinite))) return false;
    return true;
  }
  if (typeof vor === 'number') return typeof v === 'number' && Number.isFinite(v);
  if (ist(vor)) return ist(v);
  return typeof v === typeof vor;
}

const ganz = (x: unknown, lo: number, hi: number, vor: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : vor;

/** Zahl aus einer Datei im Bereich, ohne zu runden (MASTER kommt von einem Schieber); sonst der Standardwert. */
const zahl = (x: unknown, lo: number, hi: number, vor: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : vor;

/** Fehlt eine Spur in der Datei oder ist sie unlesbar, bleibt sie leer: Klang und Lautstärke der Werkseinstellung, keine
 * Noten, keine Effekte. Vorher bekam sie die Noten des Demo-Beats, der mit dem Projekt nichts zu tun hat. */
function leereSpur(vorlage: Z): Z {
  const t: Z = { ...vorlage, len: 16, notes: Array.from({ length: 128 }, () => null), chain: [], chainMenge: [] };
  delete t.tl;
  return t;
}

/** Reglerwerte einer Spur (FILTER, DECAY, SWING, HALL …): jede Zahl 0–100, alles andere bekommt den Standardwert. Ein
 * Text an dieser Stelle wurde im Befehl an den Motor zur Nicht-Zahl. */
function knobsEinsetzen(vor: Z, s: unknown): Z {
  const aus: Z = { ...vor };
  if (ist(s)) for (const [k, v] of Object.entries(s)) aus[k] = ganz(v, 0, 100, typeof vor[k] === 'number' ? (vor[k] as number) : 0);
  return aus;
}

function spurEinsetzen(vorlage: Z, s: unknown, altLfo = false): Z {
  if (!ist(s)) return leereSpur(vorlage);
  const t: Z = { ...vorlage, ...s };
  // Glossar A2: Kennung bzw. deutscher Name von vorher; ohne lesbaren Klang gilt der der Werkseinstellung.
  t.sound = typeof s.sound === 'string' ? klangLaden(s.sound) : vorlage.sound;
  // Zahlen der Spur im Bereich der Regler (Lautstärke 0–100, Tempo ½×/1×/2×); Unlesbares → Werkseinstellung.
  t.vol = ganz(s.vol, 0, 100, vorlage.vol as number);
  t.tf = ganz(s.tf, 0, 2, 1);
  // Spur-Effekte: nur bekannte Presets; ein unbekannter Name würde als aktiv angezeigt, ohne zu klingen (FEHLER.md Nr. 47).
  const kette = Array.isArray(s.chain) ? s.chain.map((n) => (typeof n === 'string' ? presetLaden(n) : n)) : [];
  const menge = Array.isArray(s.chainMenge) ? s.chainMenge : [];
  const behalten = kette
    .map((n, i) => [n, menge[i]] as const)
    .filter(([n]) => typeof n === 'string' && istPreset(n));
  t.chain = behalten.map(([n]) => n);
  t.chainMenge = behalten.map(([, m]) => ganz(m, 0, 100, 100));
  t.knobs = knobsEinsetzen(vorlage.knobs as Z, s.knobs);
  delete t.arp; // Spur-ARP bis Lauf 8; seit Lauf 9 ist ARP die Spielart eines Steps
  delete t.name; delete t.type; // bis Lauf 9 gespeichert; seit Lauf 10 (B24) folgen Name und Art dem Klang
  // PAN ganzzahlig im Bereich; FORMEN (Lauf 9, T11) im Bereich, fehlt etwas, gilt die Grundstellung.
  t.pan = ganz(t.pan, -50, 50, 0);
  t.echo = ganz(t.echo, 0, 100, 0);
  t.form = formEinsetzen(s.form);
  // Lauf 17 (B46): Einstellungen der Stimm-Effekte nur mit bekannten Feldern im Bereich; fehlt etwas, gilt die Grundstellung.
  const sfx = stimmFxEinsetzen(s.stimmFx);
  if (sfx) t.stimmFx = sfx;
  else delete t.stimmFx;
  // F11: Regler der Pedale der Spur.
  const pd = pedaleEinsetzen(s.pedale);
  if (pd) t.pedale = pd;
  else delete t.pedale;
  const notes = Array.isArray(s.notes) ? s.notes : [];
  t.notes = Array.from({ length: 128 }, (_, k) => (ist(notes[k]) ? noteEinsetzen(notes[k]) : null));
  // Automation L3: leere Steps mit Locks (Step 0–127 → Locks); Unlesbares fällt weg, ein leerer Eintrag auch.
  const tl: Record<number, Z> = {};
  if (ist(s.tl)) {
    for (const [k, v] of Object.entries(s.tl)) {
      const i = Number(k), lk = lkEinsetzen(v);
      if (Number.isInteger(i) && i >= 0 && i < 128 && Object.keys(lk).length) tl[i] = lk;
    }
  }
  if (Object.keys(tl).length) t.tl = tl;
  else delete t.tl;
  // F27: DEPTH-, ZUFALL-PITCH- und BITCRUSH-Locks aus Ständen vor 1.2.0 gleich klingend umrechnen (die FORMEN rechnet
  // `formEinsetzen` um).
  if (altLfo) {
    const um = (lk: Z | undefined) => {
      if (!lk) return;
      if (typeof lk.ltiefe === 'number') lk.ltiefe = ltiefeNeu(lk.ltiefe);
      if (typeof lk.zton === 'number') lk.zton = ltiefeNeu(lk.zton); // B9
      if (typeof lk.crush === 'number') lk.crush = crushNeu(lk.crush); // B12
    };
    for (const n of t.notes as (Z | null)[]) if (n) um(n.lk as Z);
    for (const lk of Object.values(tl)) um(lk);
  }
  return t;
}

/** Locks eines Steps aus einer Datei: nur endliche Zahlen (den Bereich setzt der Befehl an den Motor). */
function lkEinsetzen(x: unknown): Z {
  const aus: Z = {};
  if (ist(x)) for (const [k, v] of Object.entries(x)) if (typeof v === 'number' && Number.isFinite(v)) aus[k] = v;
  return aus;
}

/** Akkord einer Note: Stufe plus (seit 2026-10-29) STIMMEN 3–5, UMKEHRUNG 0–2, LAGE 0–2; Ungültiges fällt weg. */
function akkEinsetzen(a: Z): Z {
  const aus: Z = { c: a.c };
  for (const [k, min, max] of [['st', 3, 5], ['inv', 0, 2], ['lage', 0, 2]] as const) if (Number.isInteger(a[k]) && (a[k] as number) >= min && (a[k] as number) <= max) aus[k] = a[k];
  return aus;
}

/** Eine Note aus einer Datei (Lauf 9): Töne ganzzahlig 0–127, aufsteigend, ohne Doppelte, 1–8; sonst A2. */
function noteEinsetzen(n: Z): Z {
  const roh = Array.isArray(n.toene) ? n.toene.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : [];
  const toene = [...new Set(roh.map((x) => Math.max(0, Math.min(127, Math.round(x)))))].sort((a, b) => a - b).slice(0, STEP_TOENE);
  // BEDINGUNG: nur IMMER, JEDES 2., JEDES 4. (Gegenprüfung Lauf 9, Befund 5). T7: Akkord-Stufe 0–6 (seit „Akkorde neu“,
  // A3: 0–10), Spielart 0–3, ARP-TEMPO 0–2.
  // Fehlt ein Feld, bleibt es weg (wie im Speicher: ZUSAMMEN, kein Akkord).
  // Jede Zahl der Note im Bereich ihres Reglers (Länge bis 128, weil die Live-Aufnahme länger als der Regler schreibt;
  // OKTAVE weiter als ±2, weil alte Stände sie als Zuschlag trugen); Unlesbares → neutral.
  const aus: Z = {
    ...NOTE0, ...n, toene: toene.length ? toene : NOTE0.toene, cond: ganz(n.cond, 0, 2, 0), lk: lkEinsetzen(n.lk),
    len: ganz(n.len, 1, 128, NOTE0.len), g: ganz(n.g, 0, 10, NOTE0.g), v: ganz(n.v, 1, 127, NOTE0.v), prob: ganz(n.prob, 0, 100, NOTE0.prob),
    rat: ganz(n.rat, 1, 4, NOTE0.rat), mik: ganz(n.mik, -50, 50, NOTE0.mik), oct: ganz(n.oct, -10, 10, NOTE0.oct),
  };
  if ('akk' in n) aus.akk = ist(n.akk) && Number.isInteger(n.akk.c) && (n.akk.c as number) >= 0 && (n.akk.c as number) < AKKORD_STUFEN ? akkEinsetzen(n.akk) : null;
  if ('art' in n) aus.art = ganz(n.art, 0, 3, 0);
  if ('arpT' in n) aus.arpT = ganz(n.arpT, 0, 2, 1);
  // Lauf 16 (B45): Mini-Länge nur als 2, 4, 8 (1/2, 1/4, 1/8 ST); alles andere fällt weg (Note klingt dann 1 Step).
  if ('bruch' in n && !(BRUECHE as readonly unknown[]).includes(n.bruch)) delete aus.bruch;
  return aus;
}

/** Was ein Teil von Spur `t` trägt (`TEIL_FELDER`, jedes Feld da, auch leer — beim Teilwechsel überschreibt es die Spur). */
function teilFelder(t: Z): Z {
  const aus: Z = {};
  for (const f of TEIL_FELDER) aus[f] = t[f];
  return aus;
}

/** Muster einer Spur in einem Teil aus einer Datei (wie `spurEinsetzen`): Noten, Länge und seit dem Teile-Umbau (T1) die
 * Einstellungen dieses Teils. Fehlt eine Einstellung (gespeichert vor dem Umbau), gilt die der Spur `spur` — so klingt
 * ein altes Projekt in jedem Teil wie vorher. */
function teilSpurEinsetzen(vorlage: Z, spur: Z, s: unknown, altLfo = false): Z {
  if (!ist(s)) return teilFelder(spurEinsetzen(vorlage, s));
  const geerbt: Z = {};
  for (const f of TEIL_FELDER) if (f !== 'notes' && f !== 'tl' && f !== 'len' && !(f in s) && spur[f] !== undefined) geerbt[f] = spur[f];
  return teilFelder(spurEinsetzen(vorlage, { ...geerbt, ...s }, altLfo));
}

const LAENGE_OK = (x: unknown) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 128;

/**
 * Zustands-Teil zum Einsetzen einer gelesenen Datei. `vorlage` ist der Zustand einer frischen Maschine (liefert die
 * Standardwerte). Wirft bei einer Datei, die kein Projekt ist — der Aufrufer fällt dann auf ein neues Projekt zurück.
 */
export function einsetzen(vorlage: Z, text: string): Z {
  const d = JSON.parse(text) as unknown;
  if (!ist(d) || !ist(d.projekt) || typeof d.id !== 'string') throw new Error('not a project');
  if (d.format !== FORMAT) throw new Error(`Format ${String(d.format)} statt ${FORMAT}`);
  const p = d.projekt;
  const aus: Z = {};
  for (const f of FELDER) aus[f] = passt(p[f], vorlage[f]) ? p[f] : vorlage[f];
  // Zahlen des Projekts im Bereich ihrer Regler (TEMPO weiter, weil TAP TEMPO über den Regler hinaus schreibt und der
  // Motor 20–400 spielt); `passt` hat nur die Art geprüft.
  const v = (f: string) => vorlage[f] as number;
  aus.bpm = ganz(aus.bpm, 20, 400, v('bpm'));
  aus.root = ganz(aus.root, 0, 11, v('root'));
  aus.scale = ganz(aus.scale, 0, 3, v('scale'));
  aus.gswing = ganz(aus.gswing, 0, 100, v('gswing'));
  aus.metro = ganz(aus.metro, 0, 100, v('metro'));
  aus.recLen = ganz(aus.recLen, 0, 5, v('recLen'));
  aus.korr = ganz(aus.korr, 0, 100, v('korr'));
  aus.recMode = ganz(aus.recMode, 0, 1, v('recMode'));
  aus.drumKleber = ganz(aus.drumKleber, 0, 100, v('drumKleber'));
  aus.kleberMerk = ganz(aus.kleberMerk, 0, 100, v('kleberMerk'));
  // F11: die Pedale — MIX und Regler im Bereich, nur bekannte Pedale; sonst Grundstellung.
  aus.drumPedal = pedalMixEinsetzen(aus.drumPedal);
  aus.drumPedalMerk = pedalMixEinsetzen(aus.drumPedalMerk);
  aus.pedaleDrums = pedaleEinsetzen(aus.pedaleDrums) ?? {};
  aus.pedaleMaster = pedaleEinsetzen(aus.pedaleMaster) ?? {};
  const spuren = vorlage.tracks as Z[];
  // F27: Stand vor der neuen DEPTH-Kurve, wenn eine gespeicherte Spur FORMEN ohne Kennung `lv` hat.
  const altLfo = Array.isArray(p.tracks) && p.tracks.some((t) => ist(t) && ist(t.form) && (t.form as Z).lv === undefined);
  aus.tracks = spuren.map((t, i) => spurEinsetzen(t, Array.isArray(p.tracks) ? p.tracks[i] : undefined, altLfo));
  for (const t of aus.tracks as Z[]) if (!LAENGE_OK(t.len)) t.len = 16;
  // Lauf 9: Teile mit eigenen Mustern. Ist ein Muster kaputt, bekommt der Teil das Muster der Spuren, statt die App
  // zu stoppen. Der laufende Teil steht in `tracks`.
  const teile = aus.teile as Z[];
  const laufend = Math.max(0, Math.min(teile.length - 1, ganz(aus.teil, 0, 15, 0)));
  aus.teil = laufend;
  const muster = (aus.tracks as Z[]).map(teilFelder);
  aus.teile = teile.map((x, t) => {
    const mute = ist(x.mute) ? x.mute : {};
    // Lauf 16 (B34): Takes der Vocals-Spuren (nur Verweise; das Audio liegt in der Ablage `takes`).
    const takes = takesEinsetzen(x.takes);
    // T4 (Willi 2026-10-25): Name des Teils, höchstens 12 Zeichen wie in der Namenseingabe.
    const name = typeof x.name === 'string' ? x.name.trim().slice(0, 12) : '';
    // B4: aufgenommene Bewegungen der MASTER-Regler dieses Teils.
    const summe = summeEinsetzen(x.summe);
    const mitTakes: Z = { ...(Object.keys(takes).length ? { takes } : {}), ...(name ? { name } : {}), ...(summe ? { summe } : {}) };
    if (t === laufend) return { mute, pat: null, ...mitTakes };
    const pat = Array.isArray(x.pat) && x.pat.length === 16
      ? (x.pat as unknown[]).map((y, i) => {
        const e = teilSpurEinsetzen(spuren[i], (aus.tracks as Z[])[i], y, altLfo);
        if (!LAENGE_OK(e.len)) e.len = 16;
        return e;
      })
      : muster;
    return { mute, pat, ...mitTakes };
  });
  aus.kette = !!aus.kette;
  // TAKTART (Lauf 9, T14): 0–2; höchstens 8 Takte je Spur — längere Spuren werden auf 8 Takte gekürzt.
  aus.meter = ganz(aus.meter, 0, 2, 0);
  const maxLen = 8 * taktSteps(aus.meter as number);
  const kuerzen = (t: Z) => (typeof t.len === 'number' && t.len > maxLen ? { ...t, len: maxLen } : t);
  aus.tracks = (aus.tracks as Z[]).map(kuerzen);
  aus.teile = (aus.teile as Z[]).map((x) => (Array.isArray(x.pat) ? { ...x, pat: (x.pat as Z[]).map(kuerzen) } : x));
  // Hotfix B44 (T4): Oktave und TONHÖHE-Lock auf Melodie-Noten (bis Build 18 Zuschläge) werden zur Note selbst, in jedem
  // Teil, damit das Projekt gleich klingt. Die Spurart folgt dem geladenen Klang (Samples sind vorher bekannt,
  // speicherung.ts); Drum- und FX-Spuren behalten beides.
  const spurenNeu = aus.tracks as { sound: string; notes: [] }[];
  aus.tracks = melodieOhneZuschlag(spurenNeu, spurenNeu);
  // T1: Ob eine Spur Melodie ist, entscheidet der Klang dieses Teils.
  aus.teile = (aus.teile as Z[]).map((x) => (Array.isArray(x.pat) ? { ...x, pat: melodieOhneZuschlag(x.pat as { notes: []; sound: string }[], x.pat as { sound: string }[]) } : x));
  // MASTER (Lauf 9, T12): nur bekannte Effekte, ohne Doppelte, höchstens 4, Menge im Bereich.
  const fx = Array.isArray(aus.masterFx) ? aus.masterFx : [];
  const mfx = fx.map((x) => (ist(x) && typeof x.n === 'string' ? { ...x, n: presetLaden(x.n) } : x));
  aus.masterFx = mfx
    .filter((x, i): x is Z => ist(x) && MASTER_FX.includes(x.n as string) && mfx.findIndex((y) => ist(y) && y.n === x.n) === i)
    .slice(0, MASTER_PLAETZE)
    .map((x) => ({ n: x.n, m: ganz(x.m, 0, 100, 100) }));
  // MASTER · HALL und ECHO (Lauf 12, T5): jede Zahl im Bereich, sonst die Grundstellung.
  const r = ist(aus.raum) ? aus.raum : {}, e = ist(aus.echoW) ? aus.echoW : {};
  aus.raum = { g: ganz(r.g, 0, 100, RAUM_GRUND.g), d: ganz(r.d, 0, 100, RAUM_GRUND.d), v: ganz(r.v, 0, 100, RAUM_GRUND.v), p: ganz(r.p, 0, 100, RAUM_GRUND.p) };
  aus.echoW = { z: ganz(e.z, 0, 4, ECHO_GRUND.z), r: ganz(e.r, 0, 90, ECHO_GRUND.r), f: ganz(e.f, 0, 90, ECHO_GRUND.f), pp: ganz(e.pp, 0, 1, 0) };
  // AKKORD-Einstellung (Lauf 9, T7; A5: VORSCHUB statt LÄNGE in Takten): jede Zahl im Bereich, sonst die Grundstellung.
  const w = ist(aus.akk) ? aus.akk : {};
  aus.akk = {
    vor: ganz(w.vor, 0, 3, AKKORD_GRUND.vor), inv: ganz(w.inv, 0, 2, 0), lage: ganz(w.lage, 0, 2, 1),
    st: ganz(w.st, 3, 5, 3), art: ganz(w.art, 0, 3, 0), arpT: ganz(w.arpT, 0, 2, 1),
  };
  // B60 (P2): höchstens 12 Zeichen wie in der Namenseingabe.
  aus.interpret = String(aus.interpret).trim().slice(0, 12);
  // D3: ein Genre der Bibliothek oder '' (alles zugeklappt); unbekannt bzw. fehlend = das des Startkits.
  aus.drumGenre = aus.drumGenre === '' || istDrumGenre(aus.drumGenre) ? aus.drumGenre : DRUM_GENRE_START;
  aus.projId = d.id;
  return aus;
}

/** Geräte-Felder zum Schreiben: eigene Kits und Klänge mit der Kennung ihrer Bibliotheksklänge (Glossar A2). */
export function geraetAuszug(st: Z): Z {
  const teil: Z = {};
  for (const f of GERAET_FELDER) teil[f] = st[f];
  if (Array.isArray(st.kits)) teil.kits = (st.kits as Z[]).map((k) => ({ ...k, slots: (k.slots as Z[]).map((s) => ({ ...s, sound: klangSpeichern(s.sound as string) })) }));
  if (Array.isArray(st.eigene)) teil.eigene = (st.eigene as Z[]).map((e) => ({ ...e, sound: klangSpeichern(e.sound as string) }));
  return teil;
}

/** MASTER aus der Geräte-Datei: 0–100, sonst der Werkswert. */
export const masterEinsetzen = (x: unknown, vor: unknown) => zahl(x, 0, 100, typeof vor === 'number' ? vor : 80);

/** Eigene Klänge aus der Geräte-Datei (Lauf 9, T11): Name, Klang, FORMEN, DECAY; Unlesbares fällt weg. */
export function eigeneEinsetzen(x: unknown): Z[] {
  if (!Array.isArray(x)) return [];
  return x
    .filter((e): e is Z => ist(e) && typeof e.name === 'string' && typeof e.sound === 'string' && e.sound !== '')
    .slice(0, 99)
    .map((e) => ({ name: e.name, sound: klangLaden(e.sound as string), form: formEinsetzen(e.form), decay: ganz(e.decay, 0, 100, 100) }));
}

/** Lauf 15 (B33): Beschreibung eines Samples aus der Ablage `samples` (geschrieben von der App beim Aufnehmen,
 * Importieren, RESAMPLE; geändert von ART, GRUNDTON, NAME). Unlesbares → `null` (das Sample erscheint nicht, eine Spur
 * damit bleibt still — die Datei bleibt liegen). */
export function sampleEinsetzen(x: unknown): SampleInfo | null {
  if (!ist(x) || typeof x.id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(x.id) || typeof x.name !== 'string') return null;
  const art = x.art === 'melodie' ? 'melodie' : x.art === 'schlag' ? 'schlag' : null;
  if (!art) return null;
  return {
    id: x.id, name: x.name.slice(0, 12), art, grundton: ganz(x.grundton, 0, 127, 60),
    laenge: typeof x.laenge === 'number' && Number.isFinite(x.laenge) && x.laenge >= 0 ? x.laenge : 0,
    zeit: typeof x.zeit === 'number' && Number.isFinite(x.zeit) ? x.zeit : 0,
    // F21, F18: Gruppe und langer Name (fehlen in Beschreibungen vor 1.2.0).
    ...(typeof x.gruppe === 'string' && x.gruppe.trim() ? { gruppe: x.gruppe.slice(0, 32) } : {}),
    ...(typeof x.datei === 'string' && x.datei.trim() ? { datei: x.datei.slice(0, 48) } : {}),
  };
}

/** Alle Samples der Ablage, neueste zuerst. */
export async function samplesLesen(ablage: Ablage): Promise<SampleInfo[]> {
  const aus: SampleInfo[] = [];
  for (const id of await ablage.liste('samples')) {
    try {
      const x = sampleEinsetzen(JSON.parse((await ablage.lesen('samples', id)) ?? ''));
      if (x && x.id === id) aus.push(x);
    } catch {
      // Unlesbare Beschreibung: nicht anbieten, nicht löschen (wie bei Projekten).
    }
  }
  return aus.sort((a, b) => b.zeit - a.zeit);
}

/** Eigene Kits aus der Geräte-Datei (Lauf 7, T15): nur Einträge mit Namen und 8 Slots; Werte im Bereich. Unlesbares
 * fällt weg statt die App zu stoppen. */
export function kitsEinsetzen(x: unknown): Z[] {
  if (!Array.isArray(x)) return [];
  return x
    .filter((k): k is Z => ist(k) && typeof k.name === 'string' && Array.isArray(k.slots) && k.slots.length === 8)
    .slice(0, 99)
    .map((k) => ({
      name: k.name,
      slots: (k.slots as unknown[]).map((s) => {
        const o = ist(s) ? s : {};
        return {
          sound: typeof o.sound === 'string' ? klangLaden(o.sound) : '',
          pan: ganz(o.pan, -50, 50, 0),
          vol: ganz(o.vol, 0, 100, 80),
          decay: ganz(o.decay, 0, 100, 100),
          filter: ganz(o.filter, 0, 100, 50),
          form: formEinsetzen(o.form),
        };
      }),
    }));
}

/**
 * NEU = Werkseinstellung (Willi nach Build 8, 2026-10-11; wie Elektron): Startbelegung der Klänge, keine Spur-Effekte,
 * alle Regler in Grundstellung, keine Noten, nichts gemutet, ein Teil, 16 Steps je Spur und keine Akkordfolge. Name und Tempo setzt der NEU-Assistent. `vorlage` = Zustand einer frischen Maschine (der
 * Demo-Beat); jedes Projektfeld wird hier einzeln auf „leer“ gesetzt oder bewusst aus der Vorlage übernommen.
 */
export function werkseinstellung(vorlage: Z): Z {
  // Prüfbefund 3 (Lauf 6): Erst JEDES Projektfeld aus der Vorlage (Tonart A Moll, 4/4, Metronom, Arp- und REC-Regler,
  // …), dann die Demo-Reste leeren. So bleibt nie etwas vom alten Projekt übrig.
  const aus: Z = {};
  for (const f of FELDER) aus[f] = vorlage[f];
  const spuren = (vorlage.tracks as Z[]).map((t) => ({
    ...t, // Klang (Startbelegung), Lautstärke und Kit-Werte der Vorlage (Name und Art folgen dem Klang)
    len: 16,
    notes: Array.from({ length: 128 }, () => null),
    tl: {}, // Automation L3
    tf: 1,
    knobs: { FILTER: 50, DECAY: 100, SWING: 0, HALL: 0 },
    chain: [],
    chainMenge: [],
    echo: 0,
    pan: 0,
  }));
  // Lauf 9: ein leerer Teil (nichts stumm), KETTE aus.
  return {
    ...aus,
    tracks: spuren,
    teile: [{ mute: {}, pat: null }],
    teil: 0,
    kette: false,
    tSel: 0,
    akk: { ...AKKORD_GRUND },
    drumGenre: DRUM_GENRE_START, // D3
    gswing: 0,
    drumKleber: 0,
    drumPedal: {}, // F11
    drumPedalMerk: {},
    pedaleDrums: {},
    pedaleMaster: {},
    masterFx: [],
    seedVon: '', // B59: ein neues Projekt zieht CHANCE mit eigener Kennung (Regel 3)
    raum: { ...RAUM_GRUND }, // Lauf 12, T5 (Regel D15): NEU = Grundstellung, klingt wie der Raum vor Lauf 12
    echoW: { ...ECHO_GRUND },
    // Bedienzustand des alten Projekts, der sonst sichtbar bliebe
    solo: {},
    queued: null,
    held: {},
    latch: {},
    cursor: 0,
    okt: {}, // Gegenprüfung Lauf 11, Befund 5: die OKTAVE je Spur gehört zum Stück, das man spielt
    kitName: vorlage.kitName,
  };
}

// -----------------------------------------------------------------------------------------------------------------
// Ablage: am iPhone/Mac über Tauri (`src-tauri/src/ablage.rs`), im Browser (Vorschau, Tests) über localStorage.

export interface Ablage {
  liste(bereich: string): Promise<string[]>;
  lesen(bereich: string, name: string): Promise<string | null>;
  schreiben(bereich: string, name: string, inhalt: string): Promise<void>;
  loeschen(bereich: string, name: string): Promise<void>;
}

type Aufruf = <T>(befehl: string, args?: Record<string, unknown>) => Promise<T>;

/** Eine Kette für alle Tauri-Ablagen (der Start liest den Skin über eine eigene, ein Neuaufbau der App legt eine neue
 * an): Was die eine bestellt hat, ist fertig, bevor die andere liest. */
let kette: Promise<unknown> = Promise.resolve();

/** Die Ablage-Befehle laufen in Rust neben dem Hauptfaden (damit Speichern keine Pad-Anschläge aufhält) und könnten
 * sich dort überholen. Darum geht hier jeder Aufruf erst hinaus, wenn der vorige fertig ist: Ein Lesen sieht immer, was
 * vorher geschrieben oder gelöscht wurde. */
export function tauriAblage(aufruf: Aufruf): Ablage {
  const derReiheNach = <T>(befehl: string, args: Record<string, unknown>): Promise<T> => {
    const p = kette.then(() => aufruf<T>(befehl, args));
    kette = p.catch(() => undefined);
    return p;
  };
  return {
    liste: (bereich) => derReiheNach<string[]>('ablage_liste', { bereich }),
    lesen: (bereich, name) => derReiheNach<string | null>('ablage_lesen', { bereich, name }),
    schreiben: (bereich, name, inhalt) => derReiheNach<void>('ablage_schreiben', { bereich, name, inhalt }),
    loeschen: (bereich, name) => derReiheNach<void>('ablage_loeschen', { bereich, name }),
  };
}

function speicherAblage(speicher: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>): Ablage {
  const k = (b: string, n: string) => `groovebox/${b}/${n}`;
  return {
    async liste(bereich) {
      const aus: string[] = [];
      for (let i = 0; i < speicher.length; i++) {
        const key = speicher.key(i);
        if (key?.startsWith(`groovebox/${bereich}/`)) aus.push(key.slice(bereich.length + 11));
      }
      return aus.sort();
    },
    lesen: async (b, n) => speicher.getItem(k(b, n)),
    schreiben: async (b, n, inhalt) => speicher.setItem(k(b, n), inhalt),
    loeschen: async (b, n) => speicher.removeItem(k(b, n)),
  };
}

/** Ablage: am Gerät Dateien über Tauri, im Browser localStorage (fehlt er, bleibt es beim Spielen ohne Speichern). */
export function ablageWaehlen(): Ablage | null {
  if ((globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) {
    return tauriAblage(async (b, a) => (await import('@tauri-apps/api/core')).invoke(b, a));
  }
  try {
    return globalThis.localStorage ? speicherAblage(globalThis.localStorage) : null;
  } catch {
    return null;
  }
}

/** Projektliste fürs PROJEKT-Menü (Mockup-Form `{ name, bpm }` plus Kennung), neueste zuerst. */
export async function projekteLesen(ablage: Ablage): Promise<Kopf[]> {
  const koepfe: Kopf[] = [];
  for (const id of await ablage.liste('projekte')) {
    try {
      const d = JSON.parse((await ablage.lesen('projekte', id)) ?? '') as Datei;
      // Anderes Format: nicht anbieten, weil LADEN es ablehnt (`einsetzen`); die Datei bleibt liegen.
      if (d.format !== FORMAT) continue;
      koepfe.push({ id, name: d.name, bpm: d.bpm, zeit: d.zeit });
    } catch {
      // Unlesbare Datei: nicht anbieten (Regel 2), aber auch nicht löschen.
    }
  }
  return koepfe.sort((a, b) => b.zeit - a.zeit);
}

/**
 * Speichert ein Projekt. Regel 3: Mit `ueberschreiben` (nur das SPEICHERN-Pad) wird ein anderes Projekt mit gleichem
 * Namen ersetzt (gelöscht). Auto-Speichern löscht nie etwas (Prüfbefund 1: NEU mit einem schon vergebenen
 * Namensvorschlag oder Umbenennen hätte sonst still ein anderes Projekt gelöscht). Gibt die neue Liste zurück. Den
 * Zeiger „zuletzt“ setzt die Speicherung (`zeigerSetzen`), nur wenn er wechselt.
 */
export async function projektSchreiben(ablage: Ablage, d: Datei, liste: Kopf[], ueberschreiben = false): Promise<Kopf[]> {
  await ablage.schreiben('projekte', d.id, JSON.stringify(d));
  const gleich = ueberschreiben ? liste.filter((k) => k.id !== d.id && k.name === d.name) : [];
  for (const k of gleich) await ablage.loeschen('projekte', k.id);
  const kopf: Kopf = { id: d.id, name: d.name, bpm: d.bpm, zeit: d.zeit };
  return [kopf, ...liste.filter((k) => k.id !== d.id && !gleich.includes(k))];
}
