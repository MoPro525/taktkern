// F12 · Rundgang (Regeln von Willi bestätigt 2026-11-28, nach seinem ersten Durchspielen überarbeitet; Ablauf in
// `docs/design/rundgang/vorschlag.md`): Der Rundgang baut mit dem Nutzer den ersten Beat — Four-to-the-floor, 120 BPM,
// A-Moll. Jede Handlung ist ein eigener Schritt.
//   MACHEN  geht weiter, sobald genau das Verlangte steht (`fertig`) bzw. das genannte Pad gedrückt wurde (`tipp`).
//   ZEIGEN  erklärt nur und geht mit NEXT weiter (kein `fertig`, kein `tipp`).
//   SKIP    erledigt den Schritt für den Nutzer (`tun`) und geht weiter.
//   BACK    spult zum vorigen Tipp zurück: Ansicht, Funktion, SHIFT und Inhalt stehen wieder wie bei diesem Tipp.
// Alles, was der Nutzer anfassen soll, ist umrandet und blinkt (`ziele`). Eingerastet (Willi 2026-11-28, nach dem Test
// mit einer Erstnutzerin, die sich verlief): Es wirkt nur, was der Tipp gerade verlangt (`ziele`, dazu `darf`); alles
// andere ist gesperrt, bis ein späterer Tipp es braucht. Pads klingen in PLAY, CHORD und SHAPE weiter, ändern aber
// nichts. ▶ wirkt immer (Willi 2026-11-29: spontan reinhören). Regler-Tipps gehen erst mit NEXT weiter, bis dahin
// wirken alle vier Regler (sonst war der Regler nach dem ersten Klick gesperrt).
// So steht bei jedem Tipp genau das, was der Rundgang vorsieht. Wer etwas Gesperrtes drückt oder 15 Sekunden nichts
// Richtiges tut, bekommt einen Schatten über alles außer dem Ziel; NEXT ist bei Erklär-Tipps nach 5 Sekunden umrandet,
// bei Tipps zum Umschauen spätestens nach 10.
// Vorbild: Einführungen zum Mitmachen in Musik-Apps (ein Schritt, eine Handlung); am Gerät selbst hat das keine
// Hardware-Groovebox.
// Seit dem XMAS-Update 1.2.0 gibt es zwei Touren (`touren.ts`): diese Anfänger-Tour (BASICS) und die Weihnachts-Tour
// (`tour-xmas.ts`). Typen, Regeln und Bausteine hier gelten für beide.
import type { Maschine } from './maschine';
import { BRUECHE, padTon, taktSteps } from './musik';
import { OKT_MAX, oktaveVon, stepGrenze } from './noten';
import type { Datei } from './projekt';
import type { Stand } from './typen';

/** Ein umrandetes Ziel: ein Bedienteil (bei Schiebern mit der Stellung, in die er soll; `vor` und `zurueck` sind die
 * Tasten ▶ und ◀ neben dem Rad), eine Funktionstaste (ihr Name
 * ohne SHIFT), ein Pad (Platz 0–15 oder sein Name), ein Step im Raster oder die Tippfläche NEXT. */
export interface Ziel {
  teil?: 'ansicht' | 'seite' | 'rad' | 'regler0' | 'regler1' | 'regler2' | 'regler3' | 'set' | 'play' | 'rec' | 'shift' | 'next' | 'vor' | 'zurueck';
  stopp?: number; taste?: string; pad?: number | string; step?: number;
  /** Das Pad wird gehalten: in STEP, bis der Step gewählt ist (ein kurzer Tipp setzt oder löscht dann nichts, und das
   * Rad wirkt nur, solange er liegt); in PLAY, während weitere Töne und das Rad für die Länge dazukommen. `los`: Jetzt
   * wird es losgelassen. */
  halten?: boolean; los?: boolean;
  /** Wohin Regler oder Rad sollen, in ihren eigenen Stufen (z. B. Tempo 113; die Prüfung von Hand dreht genau dorthin). */
  wert?: number;
}
export interface Schritt {
  kap: number;
  /** Zwei kurze Zeilen fürs Display, je höchstens `ZEILE_MAX` Zeichen. */
  zeilen: [string, string];
  ziele?: Ziel[] | ((st: Stand) => Ziel[]);
  /** Steps im Raster, die leicht leuchten (dort sollen Schläge oder Noten hin). Über mehrere Takte nennt der Schritt
   * nur die des Takts, an dem er gerade arbeitet: Bei offenem Feld zeigt das Raster diesen Takt (`anzeige.ts`). */
  soll?: number[] | ((st: Stand) => number[]);
  /** MACHEN: erfüllt? `start` = Stand, als der Schritt begann. */
  fertig?: (st: Stand, start: Stand) => boolean;
  /** Der Druck auf das Ziel-Pad genügt (Handlungen ohne sichtbaren Stand, z. B. COPY PART). */
  tipp?: boolean;
  /** Zum Umschauen: Ist `fertig` erreicht, leuchtet NEXT; weiter geht es erst mit NEXT. */
  vonHand?: boolean;
  /** SKIP: den Schritt für den Nutzer erledigen. */
  tun?: (m: Maschine) => void;
  /** Vor dem Schritt (nur vorwärts) und beim Verlassen nach vorn: Voraussetzungen herstellen, still aufräumen. */
  beginn?: (m: Maschine) => void;
  verlassen?: (m: Maschine) => void;
  /** Was über die Ziele hinaus wirkt: alle Pads (frei einspielen), REC (eine Aufnahme neu ansetzen), alle vier Regler
   * (Klang formen, solange der Tipp steht). ▶ wirkt ohnehin immer. */
  darf?: ('pads' | 'rec' | 'regler')[];
  /** Zum Vorhören: Mit dem Feld der Tour zeigt ALL nur sieben Spuren; solange ▶ läuft, blättert es mit jedem Takt
   * weiter, damit man alle 16 sieht. */
  wandern?: boolean;
  /** Zum Anhören: ▶ spielt vom Anfang des Teils, nicht vom Cursor (Willi, Build 58: man hörte das eben Gebaute nicht,
   * weil der Cursor dahinter stand). */
  vonVorn?: boolean;
  /** Das Ziel-Pad schreibt nur im Stand (Akkorde, Teile): Läuft der Beat, hält der Druck ihn erst an. */
  steht?: boolean;
}
/** Projektstand am Anfang eines Kapitels, dazu, wo das Gerät dort steht (Ansicht, Funktion, Spur …). Drei Arten:
 * eine Projektdatei; ohne Datei die Werkseinstellung; oder `gespielt` (Weihnachts-Tour, Willi 2026-12-02: Die Tour
 * ändert nie etwas von selbst): der Stand, der dasteht, wenn jeder Schritt vom Kapitel `TourDef.gespieltAb` bis vor
 * Kapitel `gespielt` erledigt ist (für `gespielt` = Anzahl der Kapitel das Ende der Tour). So enthält ein Stand nichts,
 * das nicht aus den Griffen des Nutzers folgt; der Ort ist dann der des Geräts an dieser Stelle, `ort` geht darüber. */
export interface Kapitelstand {
  datei?: () => Datei;
  gespielt?: number;
  /** Projektwerte über der Datei bzw. der Werkseinstellung (Tempo, Taktart, Tonart, CHAIN …). */
  werte?: Partial<Stand>;
  /** Klänge über der Werkseinstellung, je Spur (Listenname): Die Weihnachts-Tour beginnt mit den Schlagzeug-Klängen
   * des Songs auf den Spuren 1 bis 8 (Willi, Build 58: kein Kit laden, bevor der erste Ton kommt). */
  klaenge?: Record<number, string>;
  ort: Partial<Stand>;
}
export type TourId = 'basics' | 'xmas';
export interface TourDef {
  id: TourId; kapitel: string[]; schritte: Schritt[];
  /** Name des Projekts, in dem die Tour baut. */
  projekt: string;
  /** Stand am Anfang von Kapitel `kap`; für `kap` = Anzahl der Kapitel der Stand am Ende der Tour. `null` = nicht
   * hinterlegt (die Anfänger-Tour kennt nur ihren Anfang). */
  stand: (kap: number) => Kapitelstand | null;
  /** Das Kapitel, von dessen Stand aus die Stände mit `gespielt` gerechnet werden. */
  gespieltAb?: number;
  /** Weitermachen am Anfang des Kapitels, in dem man war (Weihnachts-Tour, Regeln von Willi bestätigt 2026-12-01; für
   * die Anfänger-Tour am 2026-11-29 abgelehnt): ab diesem Kapitel bietet das Gerät es an, davor beginnt die Tour
   * einfach vorn. `null` = die Tour beginnt immer vorn. */
  weiterAb: number | null;
}
/** Schatten nach so langer Zeit ohne eine richtige Bedienung; NEXT umrandet bei Erklär-Tipps bzw. beim Umschauen. */
export const TOUR_DUNKEL_MS = 15000, TOUR_NEXT_ZEIGEN_MS = 5000, TOUR_NEXT_SCHAUEN_MS = 10000;
export const ZEILE_MAX = 44;
export const KAPITEL = ['PROJECT', 'DRUMS', 'KEY AND CHORDS', 'BASS', 'MELODY', 'EFFECTS', 'AUTOMATION', 'MIX AND MASTER', 'PARTS AND SONG', 'DONE'];
/** Das leere Projekt, in dem der Rundgang beginnt: Name, Tempo, C-Dur (der Nutzer stellt 120 und A-Moll selbst ein),
 * gewählt ist Spur 6 (damit das Rad zu 01 KICK wirklich gedreht wird). */
const TOUR_PROJEKT = 'FIRST BEAT';
const TOUR_START = { bpm: 90, root: 0, scale: 1, sel: 5 };
const BPM = 120, A = 9, MOLL = 0;

// Spuren (0 = Spur 1) und die Vorgaben des Beats.
const KICK = 0, CLAP = 2, HIHAT = 3, BASS = 8, PIANO = 9, MELODIE = 10;
const KICKS = [0, 4, 8, 12], CLAPS = [4, 12], HATS = [2, 6, 10, 14];
/** Am · F · C · G in A-Moll: Pad und Stufe sind dieselbe Zahl (CHORD, Reihe 1–2), je ein Takt. */
const AKKORDE: [string, number][] = [['Am', 0], ['F', 5], ['C', 2], ['G', 6]];
/** Klänge mit ihrem Platz in der Liste ihres Ordners (SOUND bzw. KIT › PICK SAMPLE). */
const KICK_909 = { name: 'Kick · Analog 909', zeile: 3 };
const STAGE_PIANO = { name: 'Stage Piano · analog', zeile: 3 };
// Ein Bass, der den Ton über den ganzen Takt hält (gemessen: gehalten so laut wie beim Anschlag), damit PUMP hörbar
// duckt. „FM Bass · Lately Bass“ fällt gehalten auf rund ein Viertel ab (Willi 2026-11-28: am Ende des Takts weg).
const HOUSE_BASS = { name: 'Fat Bass · 80s analog synth', zeile: 2 };
const LEAD = { name: 'Square Wave Lead · ZynAddSubFX', zeile: 6 };
const EFFEKT = 'MORE SPACE';
/** Die Melodie, die SKIP einspielt: Pads der Tonart (0 = Grundton), auf jedem Viertel, vier Takte. */
const MELODIE_PADS = [0, 2, 4, 2, 5, 4, 2, 0, 0, 2, 4, 2, 6, 4, 2, 0];

// ---- Abfragen ----
export const spur = (st: Stand, i: number) => st.tracks[i];
const belegt = (st: Stand, i: number) => spur(st, i).notes.map((n, k) => (n ? k : -1)).filter((k) => k >= 0);
/** Die Spur trägt Schläge genau auf diesen Steps und sonst keine. */
const genau = (st: Stand, i: number, steps: number[]) => { const da = belegt(st, i); return da.length === steps.length && steps.every((k) => da.includes(k)); };
const akkordAuf = (st: Stand, i: number, takt: number, stufe: number) => { const n = spur(st, i).notes[takt * 16]; return !!n && !!n.akk && n.akk.c === stufe; };
const noten = (st: Stand, i: number) => spur(st, i).notes.filter(Boolean).length;
const bewegung = (st: Stand, i: number, key: string) => {
  const t = spur(st, i);
  return t.notes.filter((n) => n && n.lk && n.lk[key] !== undefined).length + Object.values(t.tl || {}).filter((l) => l[key] !== undefined).length;
};
const hatEffekt = (st: Stand, i: number, name: string) => spur(st, i).chain.some((x) => x.toUpperCase() === name);
export const form = (st: Stand, i: number, k: string) => ((spur(st, i).form || {}) as Record<string, number>)[k] ?? 0;
const modus = (m: string) => (st: Stand) => st.padMode === m;
export const laeuft = (st: Stand) => !!st.playing;
export const steht = (st: Stand) => !st.playing;

// ---- Handlungen (für SKIP): über die echten Bedienwege, damit das Gerät so dasteht wie nach der Handlung ----
type Taste = { label: string; down: () => void; up: () => void };
export type Anzeige = { toggle: () => void; togglePlay: () => void; recTaste: () => void; onViewSlide: (e: unknown) => void; onPageSlide: (e: unknown) => void;
  pads: { main: string; down: () => void; up: () => void }[]; fkShift: Taste; fkTop: Taste[]; fkBottom: Taste[] };
const V = (m: Maschine) => m.renderVals() as unknown as Anzeige;
export const ansicht = (i: number) => (m: Maschine) => V(m).onViewSlide({ target: { value: String(i) } });
export const seite = (i: number) => (m: Maschine) => V(m).onPageSlide({ target: { value: String(i) } });
export const taste = (name: string) => (m: Maschine) => { const v = V(m), k = [v.fkShift, ...v.fkTop, ...v.fkBottom].find((x) => x.label === name); if (k) { k.down(); k.up(); } };
export const pad = (p: number | string) => (m: Maschine) => { const ps = V(m).pads, x = typeof p === 'number' ? ps[p] : ps.find((q) => q.main === p); if (x) { x.down(); x.up(); } };
export const stoppen = (m: Maschine) => { if (m.state.playing) V(m).togglePlay(); };
/** SET drücken (lädt den Eintrag unter dem Rad, öffnet eine Gruppe …). */
export const setDruecken = (m: Maschine) => V(m).toggle();
/** In den Modus `ziel` kommen, ohne SHIFT. */
export const inModus = (ziel: string, name: string) => (m: Maschine) => {
  if (m.state.shift) taste('SHIFT')(m);
  if (m.state.padMode !== ziel) taste(name)(m);
};
/** Schläge der Spur genau auf `steps` bringen: Cursor auf den Step, SET — wie von Hand. */
const schlaegeSetzen = (i: number, steps: number[]) => (m: Maschine) => {
  stoppen(m);
  inModus('spiel', 'PLAY')(m);
  for (let k = 0; k < spur(m.state, i).len; k++) {
    if (!!spur(m.state, i).notes[k] === steps.includes(k)) continue;
    m.setState({ view: 'spur', sel: i, cursor: k, overlay: null });
    V(m).toggle();
  }
  m.setState({ view: 'spur', sel: i, cursor: 0 });
};
const akkordSetzen = (i: number, takt: number, stufe: number) => (m: Maschine) => {
  stoppen(m);
  m.setState({ sel: i, view: 'spur' });
  inModus('akkord', 'CHORD')(m);
  m.setState({ cursor: takt * 16 });
  m.akkordPad(stufe, true); m.akkordPad(stufe, false);
};
const klangLaden = (i: number, name: string) => (m: Maschine) => { m.updTrack(i, (t) => { t.sound = name; }); };
const spurNehmen = (i: number) => (m: Maschine) => { inModus('spiel', 'PLAY')(m); m.setState({ sel: i }); };
/** XMAS-Update 1.2.0: KIT liegt auf SHIFT + STEP. */
const inKit = (m: Maschine) => { if (m.state.padMode === 'kit') return; inModus('step', 'STEP')(m); taste('SHIFT')(m); };

// ---- Bausteine ----
/** Schläge nacheinander setzen: Liegt der Cursor auf dem nächsten Step, blinkt SET, sonst das Rad und der Step. Ein
 * Schlag daneben ist als Nächstes dran (SET nimmt ihn weg). */
const schlaege = (kap: number, i: number, steps: number[], name: string): Schritt => ({
  kap, zeilen: [name + ' ON STEPS ' + steps.map((k) => k + 1).join(', ').replace(/, (\d+)$/, ' AND $1'), 'WHEEL TO THE BLINKING STEP · SET PLACES IT'],
  soll: steps,
  ziele: (st) => {
    const da = belegt(st, i), k = steps.find((x) => !da.includes(x)) ?? da.find((x) => !steps.includes(x));
    return k === undefined ? [] : st.cursor === k ? [{ teil: 'set' }, { step: k }] : [{ teil: 'rad' }, { step: k }];
  },
  beginn: (m) => { if (!m.state.playing) m.setState({ cursor: 0 }); },
  fertig: (st) => genau(st, i, steps), tun: schlaegeSetzen(i, steps),
});
const anhoeren = (kap: number, text: string): Schritt[] => [
  { kap, zeilen: ['PRESS ▶ (TOP LEFT) TO LISTEN', text], ziele: [{ teil: 'play' }], fertig: laeuft },
  { kap, zeilen: ['PRESS ▶ AGAIN TO STOP', 'THE NEXT STEPS ARE SET WHILE IT STANDS'], ziele: [{ teil: 'play' }], fertig: steht, tun: stoppen },
];
export const funktion = (kap: number, name: string, ziel: string, text: string): Schritt =>
  ({ kap, zeilen: ['PRESS FUNCTION BUTTON ' + name, text], ziele: [{ taste: name }], fertig: (st) => st.padMode === ziel && !st.shift, tun: inModus(ziel, name) });
/** SHIFT legt die Funktionstaste auf ihre zweite Funktion (und zurück). */
export const shift = (kap: number, von: string, nach: string, ziel: string, zurueck = false): Schritt => ({
  kap, zeilen: [zurueck ? 'FLIP THE SHIFT LEVER BACK' : 'FLIP THE SHIFT LEVER', 'FUNCTION BUTTON ' + von + ' BECOMES ' + nach], ziele: [{ teil: 'shift' }],
  fertig: (st) => st.padMode === ziel, tun: (m) => { if (m.state.padMode !== ziel) taste('SHIFT')(m); },
});
/** Spur wählen über SHIFT + PLAY (TRACK). Nach dem Pad steht das Gerät wieder in PLAY, SHIFT ist aus. */
const spurWaehlen = (kap: number, i: number, name: string): Schritt[] => [
  { kap, zeilen: ['PRESS FUNCTION BUTTON PLAY', 'NEXT: ANOTHER TRACK'], ziele: [{ taste: 'PLAY' }], fertig: (st) => st.padMode === 'spiel' || st.padMode === 'spuren' || st.sel === i, tun: spurNehmen(i) },
  { kap, zeilen: ['FLIP THE SHIFT LEVER', 'FUNCTION BUTTON PLAY BECOMES TRACK'], ziele: [{ teil: 'shift' }], fertig: (st) => st.padMode === 'spuren' || st.sel === i, tun: spurNehmen(i) },
  { kap, zeilen: ['TAP PAD ' + String(i + 1).padStart(2, '0') + ' · ' + name, 'THE PADS ARE THE 16 TRACKS'], ziele: [{ pad: i }], fertig: (st) => st.sel === i && st.padMode === 'spiel', tun: spurNehmen(i) },
];
/** Klang laden: SOUND, Kategorie, (Ordner,) Rad auf den Klang, SET. */
const klang = (kap: number, i: number, kat: [string, number], ordner: [string, number] | null, k: { name: string; zeile: number }, kurz: string): Schritt[] => [
  funktion(kap, 'SOUND', 'sound', 'EVERY SOUND OF THE DEVICE'),
  { kap, zeilen: ['TAP THE PAD ' + kat[0], 'THE TOP PADS ARE THE CATEGORIES'], ziele: [{ pad: kat[1] }], fertig: (st) => st.padMode === 'sound' && st.cat === kat[1], tun: (m) => { inModus('sound', 'SOUND')(m); pad(kat[1])(m); } },
  ...(ordner ? [{ kap, zeilen: ['TAP THE PAD ' + ordner[0], 'THE LOWER PADS ARE THE FOLDERS'] as [string, string], ziele: [{ pad: 8 + ordner[1] }], fertig: (st: Stand) => st.padMode === 'sound' && st.cat === kat[1] && st.ordner === ordner[1], tun: pad(8 + ordner[1]) }] : []),
  { kap, zeilen: ['TURN THE WHEEL TO ' + kurz, 'EVERY SOUND PLAYS · PRESS SET TO LOAD IT'], ziele: (st) => (st.padMode === 'sound' && st.sel2 === k.zeile ? [{ teil: 'set' }] : [{ teil: 'rad' }]),
    fertig: (st) => spur(st, i).sound === k.name, tun: klangLaden(i, k.name) },
];
const akkorde = (kap: number, i: number, erste: string): Schritt[] => AKKORDE.map(([name, stufe], takt): Schritt => ({
  kap, zeilen: ['TAP THE PAD ' + name, takt === 0 ? erste : 'IT LANDS ON BAR ' + (takt + 1)], ziele: [{ pad: stufe }], steht: true,
  beginn: takt === 0 ? (m) => { if (!m.state.playing) m.setState({ cursor: 0 }); } : undefined,
  fertig: (st) => akkordAuf(st, i, takt, stufe), tun: akkordSetzen(i, takt, stufe),
}));
/** Regler drehen, so lange man mag: Hat sich der Wert geändert, ist NEXT umrandet, weiter geht es erst mit NEXT
 * (Willi 2026-11-29: Nach dem ersten Klick kam sonst schon der nächste Tipp und der Regler war gesperrt). Solange der
 * Tipp steht, wirken alle vier Regler der Seite. NEXT ohne Dreh setzt einen Wert. */
const drehen = (kap: number, r: 0 | 1 | 2 | 3, zeilen: [string, string], lesen: (st: Stand) => unknown, setzen: (m: Maschine) => void): Schritt =>
  ({ kap, zeilen, ziele: [{ teil: ('regler' + r) as Ziel['teil'] }], vonHand: true, darf: ['regler'], fertig: (st, a) => JSON.stringify(lesen(st)) !== JSON.stringify(lesen(a)), tun: setzen });
export const formWert = (i: number, k: string, w: number) => (m: Maschine) => m.updTrack(i, (t) => { t.form = Object.assign({}, t.form, { [k]: w }); });

// ---- Mehrere Handlungen unter einem Text (Weihnachts-Tour ohne Band, Willi 2026-12-02: Ein Schritt darf mehrere
// Tipps bündeln). Umrandet ist immer, was als Nächstes dran ist; SKIP erledigt, was noch fehlt. Die Teile sind Schritte
// mit `fertig`, und jedes `fertig` bleibt wahr, wenn die späteren Teile erledigt sind. ----
export const buendel = (zeilen: [string, string], teile: Schritt[]): Schritt => {
  const erledigt = (s: Schritt, st: Stand) => !!s.fertig && s.fertig(st, st);
  const darf = teile.flatMap((s) => s.darf || []);
  return {
    kap: teile[0].kap, zeilen,
    ziele: (st) => { const s = teile.find((x) => !erledigt(x, st)); return s ? zieleVon(s, st) : []; },
    fertig: (st) => teile.every((s) => erledigt(s, st)),
    tun: (m) => { for (const s of teile) if (!erledigt(s, m.state) && s.tun) s.tun(m); },
    soll: (st) => { const s = teile.find((x) => !erledigt(x, st)); return s ? sollVon(s, st) : []; },
    ...(darf.length ? { darf } : {}), ...(teile.some((s) => s.steht) ? { steht: true } : {}),
    beginn: (m) => { for (const s of teile) if (s.beginn) s.beginn(m); },
    verlassen: (m) => { for (const s of teile) if (s.verlassen) s.verlassen(m); },
  };
};

// ---- Bausteine für STEP (XMAS-Update 1.2.0, F22 und F28): Die Pads sind die Steps des Takts am Cursor, das Rad wählt
// die Spur, ◀ ▶ blättern die Takte, ein gehaltener Step ist gewählt und bekommt auf einer melodischen Spur mit dem Rad
// seinen Ton. Steps zählen ab 0 über die ganze Spur; das Pad eines Steps ist seine Stelle im Takt. ----
const takt = (st: Stand) => taktSteps(st.meter);
/** Die Bausteine führen selbst zu ihrer Funktion: Steht das Gerät woanders, ist erst ihre Funktionstaste umrandet (ein
 * eigener Schritt „PRESS FUNCTION BUTTON …“ ist nur dort nötig, wo die Taste erklärt wird). */
export const inFunktion = (modus: string, name: string, ziele: (st: Stand) => Ziel[]) => (st: Stand): Ziel[] => (st.padMode !== modus || st.shift ? [{ taste: name }] : ziele(st));
const imStep = (ziele: (st: Stand) => Ziel[]) => inFunktion('step', 'STEP', ziele);
/** Zeigen die Pads den Takt des Steps `step`? Sonst das Ziel, das dorthin blättert (▶ oder ◀). Die Pads zeigen den Takt
 * am Cursor, auf einer kürzeren Spur ihren letzten. */
const blaettern = (st: Stand, i: number, step: number): Ziel[] | null => {
  const B = takt(st), soll = Math.floor(step / B), ist = Math.min(Math.floor(st.cursor / B), Math.max(1, Math.ceil(spur(st, i).len / B)) - 1);
  return ist === soll ? null : [{ teil: ist < soll ? 'vor' : 'zurueck' }];
};
/** In STEP auf Spur `i`, im Takt des Steps `step` (für SKIP). */
const inStep = (i: number, step = 0) => (m: Maschine) => {
  inModus('step', 'STEP')(m);
  m.stepHaltEnde();
  if (m.state.view !== 'spur' || m.state.sel !== i || m.state.overlay) m.setState({ view: 'spur', sel: i, overlay: null });
  // ◀ und ▶ blättern taktweise: Der Cursor behält seine Stelle im Takt.
  const B = takt(m.state);
  if (Math.floor(m.state.cursor / B) !== Math.floor(step / B)) m.setState({ cursor: Math.floor(step / B) * B + (m.state.cursor % B) });
};
/** Ton auf Platz `platz` (0–13) der 14 Töne der Spur, mit ihrer Oktave. */
const platzTon = (st: Stand, i: number, platz: number) => padTon(platz, st.root, st.scale) + 12 * oktaveVon(st, i);
/** STEP: mit dem Rad zur Spur `i` (in STEP geht das Rad durch alle 16 Spuren). */
export const stepSpur = (kap: number, i: number, name: string, text: string): Schritt => ({
  kap, zeilen: ['TURN THE WHEEL TO ' + name, text], ziele: imStep(() => [{ teil: 'rad', wert: i }]), fertig: (st) => st.padMode === 'step' && !st.shift && st.view === 'spur' && st.sel === i,
  tun: (m) => { inModus('step', 'STEP')(m); m.stepHaltEnde(); if (m.state.view !== 'spur' || m.state.sel !== i || m.state.overlay) m.setState({ view: 'spur', sel: i, overlay: null }); },
});
/** STEP: mit ▶ bzw. ◀ zum Takt `nr` (ab 0) blättern. */
export const taktAuf = (kap: number, nr: number, zeilen: [string, string]): Schritt => ({
  kap, zeilen, ziele: imStep((st) => [{ teil: Math.floor(st.cursor / takt(st)) < nr ? 'vor' : 'zurueck' }]), fertig: (st) => Math.floor(st.cursor / takt(st)) === nr,
  tun: (m) => { const B = takt(m.state); m.setState({ cursor: nr * B + (m.state.cursor % B) }); },
});
/** STEP: die Steps der Spur in einem Takt tippen (`steps` liegen alle im selben Takt). Umrandet ist das nächste
 * fehlende Pad; ein Schlag daneben ist als Nächstes dran (ein Tipp nimmt ihn weg). */
export const stepTippen = (kap: number, i: number, steps: number[], zeilen: [string, string]): Schritt => {
  /** Belegte Steps im Takt von `steps`. */
  const imTakt = (st: Stand) => { const B = takt(st), ab = Math.floor(steps[0] / B) * B; return belegt(st, i).filter((k) => k >= ab && k < ab + B); };
  return {
    kap, zeilen, soll: steps,
    ziele: imStep((st) => { const da = imTakt(st), k = steps.find((x) => !da.includes(x)) ?? da.find((x) => !steps.includes(x)); return blaettern(st, i, steps[0]) ?? (k === undefined ? [] : [{ pad: k % takt(st) }]); }),
    fertig: (st) => { const da = imTakt(st); return da.length === steps.length && steps.every((k) => da.includes(k)); },
    tun: (m) => {
      inStep(i, steps[0])(m);
      const B = takt(m.state), ab = Math.floor(steps[0] / B) * B;
      for (let k = ab; k < ab + B; k++) if (!!spur(m.state, i).notes[k] !== steps.includes(k)) pad(k - ab)(m);
    },
  };
};
/** STEP: einen Step halten, bis er gewählt ist, und loslassen — NOTE, TIMING und LOCK wirken dann auf ihn. */
export const stepWaehlen = (kap: number, i: number, step: number, zeilen: [string, string]): Schritt => ({
  kap, zeilen, ziele: imStep((st) => blaettern(st, i, step) ?? [st.stepHalt === step ? { pad: step % takt(st), los: true } : { pad: step % takt(st), halten: true }]),
  fertig: (st) => st.sel === i && st.cursor === step && st.stepHalt == null,
  tun: (m) => { inStep(i, step)(m); m.setState({ cursor: step }); },
});
/** STEP (F28): einen Step halten, mit dem Rad seinen Ton wählen (Platz `platz` der 14 Töne) und loslassen. Das ist der
 * Weg, einen Ton zu korrigieren; eine Melodie schreibt man in PLAY (`spielen`). */
export const stepTon = (kap: number, i: number, step: number, platz: number, zeilen: [string, string]): Schritt => {
  const stimmt = (st: Stand) => { const n = spur(st, i).notes[step]; return !!n && n.toene.length === 1 && n.toene[0] === platzTon(st, i, platz); };
  return {
    kap, zeilen,
    ziele: imStep((st) => blaettern(st, i, step) ?? (st.stepHalt !== step ? [{ pad: step % takt(st), halten: true }] : stimmt(st) ? [{ pad: step % takt(st), los: true }] : [{ pad: step % takt(st), halten: true }, { teil: 'rad', wert: platz }])),
    fertig: (st) => st.stepHalt == null && stimmt(st),
    tun: (m) => {
      inStep(i, step)(m);
      m.setState({ cursor: step, stepHalt: step });
      m.stepTonDrehen(platz);
      m.stepHaltEnde();
      // Fehlt die Note (weggetippt), setzt ein Tipp sie mit dem eben gewählten Ton.
      if (!spur(m.state, i).notes[step]) pad(step % takt(m.state))(m);
    },
  };
};
/** Das Rad fährt den Cursor auf einen Step (die Kontextzeile nennt Takt und Step). */
export const cursorAuf = (kap: number, step: number, zeilen: [string, string]): Schritt => ({
  kap, zeilen, ziele: [{ teil: 'rad', wert: step }, { step }], fertig: (st) => st.cursor === step, tun: (m) => m.setState({ cursor: step }),
});
/** Das Rad fährt den Cursor in den Takt `nr` (ab 0), auf seinen ersten Step: EDIT wirkt auf den Takt am Cursor. */
export const cursorInTakt = (kap: number, nr: number, zeilen: [string, string]): Schritt => ({
  kap, zeilen, ziele: (st) => [{ teil: 'rad', wert: nr * takt(st) }, { step: nr * takt(st) }], fertig: (st) => Math.floor(st.cursor / takt(st)) === nr,
  tun: (m) => m.setState({ cursor: nr * takt(m.state) }),
});
/** CHORD, der Reihe nach: Akkorde `c` (0–6 Tonart, 7–10 Reihe 3; ihre Pads liegen in Reihe 1–2 bzw. 3) auf ihre Steps,
 * mit TYPE, INVERSION und RANGE, wie sie gerade gestellt sind. Ein Akkord landet nur im Stand (`steht`). Steht der Cursor nicht auf dem nächsten Step, ist das Rad dran, sonst das Pad; nach jedem
 * Akkord springt der Cursor um ADVANCE weiter. */
export const akkordFolge = (kap: number, i: number, akkorde: { step: number; c: number }[], zeilen: [string, string]): Schritt => {
  const liegt = (st: Stand, a: { step: number; c: number }) => { const n = spur(st, i).notes[a.step], w = st.akk; return !!n && !!n.akk && n.akk.c === a.c && n.akk.st === w.st && n.akk.inv === w.inv && n.akk.lage === w.lage; };
  return {
    kap, zeilen, steht: true,
    // Die Steps der Akkorde im Takt des nächsten, der fehlt.
    soll: (st) => { const a = akkorde.find((x) => !liegt(st, x)); return !a ? [] : akkorde.filter((x) => Math.floor(x.step / takt(st)) === Math.floor(a.step / takt(st))).map((x) => x.step); },
    ziele: inFunktion('akkord', 'CHORD', (st) => { const a = akkorde.find((x) => !liegt(st, x)); return !a ? [] : st.cursor !== a.step ? [{ teil: 'rad', wert: a.step }, { step: a.step }] : [{ pad: a.c < 7 ? a.c : a.c + 1 }]; }),
    fertig: (st) => akkorde.every((a) => liegt(st, a)),
    tun: (m) => {
      stoppen(m);
      if (m.state.sel !== i || m.state.view !== 'spur') m.setState({ sel: i, view: 'spur' });
      inModus('akkord', 'CHORD')(m);
      for (const a of akkorde) if (!liegt(m.state, a)) { m.setState({ cursor: a.step }); m.akkordPad(a.c, true); m.akkordPad(a.c, false); }
    },
  };
};
/** Ein Wert der Note am gewählten Step über seinen Regler, genau vorgegeben (RATCHET und MICRO auf TIMING, GLIDE und
 * VELO auf NOTE; der Regler zählt in denselben Stufen wie der Wert). */
export const noteWert = (kap: number, i: number, step: number, r: 0 | 1 | 2 | 3, feld: 'mik' | 'g' | 'rat' | 'v', wert: number, zeilen: [string, string]): Schritt => ({
  kap, zeilen, ziele: [{ teil: ('regler' + r) as Ziel['teil'], wert }], fertig: (st) => { const n = spur(st, i).notes[step]; return !!n && n[feld] === wert; },
  tun: (m) => { if (spur(m.state, i).notes[step]) m.putNote(i, step, { [feld]: wert }); },
});
/** Ein Regler genau auf einen Wert: `wert` in den Stufen des Reglers, `ist` prüft den Stand, `tun` stellt ihn für SKIP. */
export const reglerAuf = (kap: number, r: 0 | 1 | 2 | 3, wert: number, ist: (st: Stand) => boolean, tun: (m: Maschine) => void, zeilen: [string, string]): Schritt => ({
  kap, zeilen, ziele: [{ teil: ('regler' + r) as Ziel['teil'], wert }], fertig: ist, tun,
});

// ---- Bausteine für PLAY im Stand (Weihnachts-Tour ohne Band, Regel 3 von Willi 2026-12-02): Das Rad stellt den Cursor
// auf den Step, ein Tipp auf das Ton-Pad schreibt die Note, der Cursor springt hinter sie. Ein gehaltenes Pad bleibt
// offen: Weitere Pads legen ihre Töne dazu (Akkord), das Rad zieht die Note länger. ----
/** Eine Note, wie sie nach dem Schreiben steht: Step, Töne (wie gespeichert) und Länge in Steps. */
export interface Ton { step: number; toene: number[]; len: number }
/** PLAY: Platz (0–13) der 14 Töne auf jedem Pad; oben rechts liegen OCT ↓ und OCT ↑. */
const PLAY_PLATZ = [12, 13, -1, -1, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3];
const OKT_AB = 'OCT ↓', OKT_AUF = 'OCT ↑';
/** Pad des Tons `m` in der Oktave `okt` der Spur; −1, wenn er dort auf keinem Pad liegt. */
const tonPad = (st: Stand, m: number, okt: number) => { for (let p = 0; p < 14; p++) if (padTon(p, st.root, st.scale) + 12 * okt === m) return PLAY_PLATZ.indexOf(p); return -1; };
/** Die Oktave, in der alle Töne auf den Pads liegen: die jetzige, sonst die nächste dazu. */
const oktaveFuer = (st: Stand, toene: number[], jetzt: number) => {
  for (const o of [0, -1, 1, -2, 2].map((d) => jetzt + d)) if (Math.abs(o) <= OKT_MAX && toene.every((m) => tonPad(st, m, o) >= 0)) return o;
  return jetzt;
};
const tonLiegt = (st: Stand, i: number, x: Ton) => { const n = spur(st, i).notes[x.step]; return !!n && n.len === x.len && !n.bruch && n.toene.length === x.toene.length && x.toene.every((m) => n.toene.includes(m)); };
/** In PLAY auf Spur `i` (für SKIP). */
const inPlay = (i: number) => (m: Maschine) => {
  stoppen(m);
  inModus('spiel', 'PLAY')(m);
  if (m.state.view !== 'spur' || m.state.sel !== i || m.state.overlay) m.setState({ view: 'spur', sel: i, overlay: null });
};
/** NOTE · LENGTH (Regler 1) zählt auf einer melodischen Spur erst die Bruchteile eines Steps, dann ganze Steps. */
export const laengeStufe = (len: number) => BRUECHE.length + len - 1;
/** PLAY: die Noten `noten` der Reihe nach schreiben (Töne der Tonart). Umrandet ist, was als Nächstes dran ist: PLAY
 * und die Spur (SHIFT, ihr Pad), wenn das Gerät woanders steht; OCT ↑ oder OCT ↓, wenn der Ton in dieser Oktave auf
 * keinem Pad liegt; das Rad, wenn der Cursor nicht auf dem Step steht; sonst das Pad. Eine längere Note: das Pad halten
 * und das Rad drehen. Ein Akkord (Willi, Build 58: drei Finger und dazu das Rad sind am Touchscreen kaum zu greifen):
 * ein Pad halten, die anderen dazu tippen, loslassen; er ist dann einen Step lang, die Länge kommt danach mit
 * NOTE · LENGTH (das Rad zurück auf den Akkord, PAGE-Schieber auf NOTE, Regler 1). Liegt auf dem Step schon eine Note,
 * ersetzt der Tipp ihren Ton; Länge und GLIDE bleiben. */
export const spielen = (kap: number, i: number, noten: Ton[], zeilen: [string, string]): Schritt => ({
  kap, zeilen, steht: true,
  // Die Steps der Noten im Takt der nächsten, die fehlt (bzw. der, deren Pad gerade liegt).
  soll: (st) => {
    const x = (st.hold !== null && noten.find((y) => y.step === st.hold)) || noten.find((y) => !tonLiegt(st, i, y));
    return !x ? [] : noten.filter((y) => Math.floor(y.step / takt(st)) === Math.floor(x.step / takt(st))).map((y) => y.step);
  },
  ziele: (st) => {
    // Erst nach PLAY und auf die Spur: PLAY, dann SHIFT (TRACK) und ihr Pad; danach steht das Gerät wieder in PLAY.
    if (st.padMode === 'spuren') return [{ pad: i }];
    if (st.padMode !== 'spiel' || st.shift) return [{ taste: 'PLAY' }];
    if (st.sel !== i) return [{ teil: 'shift' }];
    const okt = oktaveVon(st, i);
    if (st.hold !== null) {
      // Ein Pad liegt: erst die fehlenden Töne, bei einem Ton dann die Länge mit dem Rad, dann loslassen.
      const x = noten.find((y) => y.step === st.hold), n = spur(st, i).notes[st.hold];
      if (!x || !n) return [];
      const erstes = tonPad(st, x.toene[0], okt), fehlt = x.toene.find((m) => !n.toene.includes(m));
      if (fehlt !== undefined) return [{ pad: erstes, halten: true }, { pad: tonPad(st, fehlt, okt) }];
      if (x.toene.length === 1 && n.len !== x.len) return [{ pad: erstes, halten: true }, { teil: 'rad', wert: x.step + x.len - 1 }, { step: x.step + x.len - 1 }];
      return [{ pad: erstes, los: true }];
    }
    const x = noten.find((y) => !tonLiegt(st, i, y));
    if (!x) return [];
    const n = spur(st, i).notes[x.step];
    // Ein Akkord mit allen Tönen, aber noch nicht in seiner Länge: NOTE · LENGTH.
    if (x.toene.length > 1 && n && n.toene.length === x.toene.length && x.toene.every((m) => n.toene.includes(m))) {
      if (st.cursor !== x.step) return [{ teil: 'rad', wert: x.step }, { step: x.step }];
      if (st.page !== 'note') return [{ teil: 'seite', stopp: 1 }];
      return [{ teil: 'regler0', wert: laengeStufe(x.len) }];
    }
    const o = oktaveFuer(st, x.toene, okt);
    if (o !== okt) return [{ pad: o > okt ? OKT_AUF : OKT_AB }];
    if (st.cursor !== x.step) return [{ teil: 'rad', wert: x.step }, { step: x.step }];
    return [x.toene.length > 1 || x.len !== (n ? n.len : 1) ? { pad: tonPad(st, x.toene[0], okt), halten: true } : { pad: tonPad(st, x.toene[0], okt) }];
  },
  fertig: (st) => st.hold === null && noten.every((x) => tonLiegt(st, i, x)),
  tun: (m) => {
    inPlay(i)(m);
    for (const x of noten) {
      if (tonLiegt(m.state, i, x)) continue;
      const okt = oktaveVon(m.state, i), o = oktaveFuer(m.state, x.toene, okt);
      if (o !== okt) m.setState({ okt: Object.assign({}, m.state.okt, { [i]: o }) });
      m.putNote(i, x.step, { toene: x.toene.slice().sort((a, b) => a - b), akk: null });
      if (spur(m.state, i).notes[x.step]!.len !== x.len) m.putNote(i, x.step, { len: x.len });
      m.setState({ cursor: Math.min(stepGrenze(m.state.meter) - 1, x.step + x.len), hold: null });
    }
  },
});

export const SCHRITTE: Schritt[] = [
  // 1 · PROJECT
  { kap: 0, zeilen: ['MOVE THE VIEW SLIDER TO PROJECT', 'EVERYTHING ABOUT YOUR PROJECT LIVES HERE'], ziele: [{ teil: 'ansicht', stopp: 3 }], fertig: (st) => st.view === 'projekt', tun: ansicht(3) },
  { kap: 0, zeilen: ['TURN THE BIG WHEEL TO THE END OF THE LIST', 'NAME · SAVE · LOAD · EXPORT · SET RUNS IT'], ziele: [{ teil: 'rad' }], vonHand: true,
    fertig: (st) => st.view === 'projekt' && st.projSel >= 9 },
  { kap: 0, zeilen: ['KNOB 1 IS THE TEMPO · TURN IT TO ' + BPM, 'TURN SLOWLY FOR SINGLE STEPS'], ziele: [{ teil: 'regler0' }], fertig: (st) => st.bpm === BPM, tun: (m) => m.setState({ bpm: BPM }) },
  // 2 · DRUMS
  { kap: 1, zeilen: ['MOVE THE VIEW SLIDER TO ALL', 'ALL 16 TRACKS AT A GLANCE'], ziele: [{ teil: 'ansicht', stopp: 1 }], fertig: (st) => st.view === 'alle', tun: ansicht(1),
    beginn: (m) => { if (m.state.sel === KICK) m.setState({ sel: TOUR_START.sel }); } },
  { kap: 1, zeilen: ['TURN THE WHEEL TO 01 KICK, THEN PRESS SET', 'SET OPENS THE TRACK'], ziele: (st) => (st.sel === KICK ? [{ teil: 'set' }] : [{ teil: 'rad' }]),
    fertig: (st) => st.view === 'spur' && st.sel === KICK, tun: (m) => m.setState({ sel: KICK, view: 'spur', overlay: null }) },
  // XMAS-Update 1.2.0: KIT ist die zweite Funktion von STEP (inhaltlich bleibt die Tour, der Umbau auf STEP folgt in Phase 3).
  funktion(1, 'STEP', 'step', 'ITS SECOND FUNCTION IS THE KIT'),
  shift(1, 'STEP', 'KIT', 'kit'),
  { kap: 1, zeilen: ['TAP THE PAD PICK SAMPLE', 'IT LISTS EVERY KICK OF THE DEVICE'], ziele: [{ pad: 'PICK SAMPLE' }], fertig: (st) => st.overlay === 'samples', tun: (m) => { inKit(m); pad('PICK SAMPLE')(m); } },
  { kap: 1, zeilen: ['TURN THE WHEEL TO KICK · ANALOG 909', 'THEN PRESS SET TO LOAD IT'], ziele: (st) => (st.overlay === 'samples' && st.smpSel === KICK_909.zeile ? [{ teil: 'set' }] : [{ teil: 'rad' }]),
    fertig: (st) => spur(st, KICK).sound === KICK_909.name, tun: klangLaden(KICK, KICK_909.name) },
  shift(1, 'KIT', 'STEP', 'step', true),
  { kap: 1, zeilen: ['PRESS FUNCTION BUTTON PLAY', 'THE PADS PLAY THE KIT AGAIN'], ziele: [{ taste: 'PLAY' }], fertig: (st) => st.padMode === 'spiel' && !st.overlay, tun: (m) => { m.setState({ overlay: null }); inModus('spiel', 'PLAY')(m); } },
  schlaege(1, KICK, KICKS, 'KICK'),
  ...anhoeren(1, 'YOUR KICK, FOUR ON THE FLOOR'),
  { kap: 1, zeilen: ['MOVE THE PAGE SLIDER (LEFT) TO TRACK', 'IT SETS WHAT THE 4 KNOBS DO'], ziele: [{ teil: 'seite', stopp: 4 }], fertig: (st) => st.page === 'spur', tun: seite(4) },
  { kap: 1, zeilen: ['KNOB 1 = LENGTH OF THE TRACK', 'UP TO 128 STEPS = 8 BARS · KEEP 16 FOR NOW'],
    // Hat der Nutzer die Länge verstellt, steht sie danach still wieder auf einem Takt (sonst spielte der Beat mit Pausen).
    verlassen: (m) => { if (spur(m.state, m.state.sel).len !== 16) m.updTrack(m.state.sel, (t) => { t.len = 16; }); } },
  { kap: 1, zeilen: ['MOVE THE PAGE SLIDER BACK TO TONE', 'DJ FILTER · DECAY · SWING · REVERB'], ziele: [{ teil: 'seite', stopp: 0 }], fertig: (st) => st.page === 'klang', tun: seite(0) },
  { kap: 1, zeilen: ['TAP THE PAD CLAP', 'A KIT PAD SWITCHES TO ITS TRACK'], ziele: [{ pad: CLAP }], fertig: (st) => st.sel === CLAP, tun: spurNehmen(CLAP) },
  schlaege(1, CLAP, CLAPS, 'CLAP'),
  { kap: 1, zeilen: ['TAP THE PAD HI-HAT', 'THE FOURTH PAD'], ziele: [{ pad: HIHAT }], fertig: (st) => st.sel === HIHAT, tun: spurNehmen(HIHAT) },
  schlaege(1, HIHAT, HATS, 'HI-HAT'),
  ...anhoeren(1, 'YOUR FIRST GROOVE'),
  // 3 · KEY AND CHORDS
  ...spurWaehlen(2, PIANO, 'E-PIANO'),
  ...klang(2, PIANO, ['KEYS', 2], ['E-PIANO', 1], STAGE_PIANO, 'STAGE PIANO'),
  funktion(2, 'CHORD', 'akkord', 'CHORDS THAT FIT YOUR KEY'),
  shift(2, 'CHORD', 'KEY', 'tonart'),
  { kap: 2, zeilen: ['TAP THE PAD A', 'THE ROOT NOTE OF YOUR SONG'], ziele: [{ pad: A }], fertig: (st) => st.root === A, tun: (m) => m.setState({ root: A }) },
  { kap: 2, zeilen: ['TAP THE PAD MINOR', 'THE SCALE · YOUR KEY IS NOW A MINOR'], ziele: [{ pad: 12 }], fertig: (st) => st.root === A && st.scale === MOLL, tun: (m) => m.setState({ root: A, scale: MOLL }) },
  shift(2, 'KEY', 'CHORD', 'akkord', true),
  ...akkorde(2, PIANO, 'IT LANDS ON BAR 1 · THE CURSOR JUMPS A BAR'),
  ...anhoeren(2, 'FOUR BARS OF CHORDS'),
  // 4 · BASS
  ...spurWaehlen(3, BASS, 'SYNTH BASS'),
  ...klang(3, BASS, ['BASS', 1], null, HOUSE_BASS, 'FAT BASS'),
  funktion(3, 'CHORD', 'akkord', 'ON A BASS TRACK A CHORD PAD WRITES ITS ROOT'),
  ...akkorde(3, BASS, 'THE SAME FOUR PADS AS BEFORE'),
  // Der Bass wie im Four-to-the-floor-House: Die Noten bleiben, PUMP (Sidechain) duckt ihn bei jeder Kick weg
  // (Willi 2026-11-28, nach dem zweiten Durchspielen: Weg A statt eigener Offbeat-Noten).
  funktion(3, 'FX', 'spurfx', 'ONE EFFECT TURNS IT INTO A HOUSE BASS'),
  { kap: 3, zeilen: ['TAP THE PAD PUMP', 'THE BASS DUCKS ON EVERY KICK'], ziele: [{ pad: 'PUMP' }], fertig: (st) => hatEffekt(st, BASS, 'PUMP'), tun: pad('PUMP') },
  ...anhoeren(3, 'HEAR THE BASS PUMP AGAINST THE KICK'),
  // 5 · MELODY, PLAYED LIVE
  ...spurWaehlen(4, MELODIE, 'PLUCK'),
  ...klang(4, MELODIE, ['LEADS', 5], null, LEAD, 'SQUARE WAVE LEAD'),
  shift(4, 'SOUND', 'SHAPE', 'formen'),
  { kap: 4, zeilen: ['TAP THE PAD DIRT', 'EVERY PAD IS ONE SECTION OF THE SOUND'], ziele: [{ pad: 'DIRT' }], fertig: (st) => st.padMode === 'formen' && st.formAb === 4, tun: (m) => m.setState({ formAb: 4 }) },
  drehen(4, 0, ['TURN KNOB 1 · DRIVE', 'THE PADS OF ROW 4 PLAY THE SOUND'], (st) => form(st, MELODIE, 'drive'), formWert(MELODIE, 'drive', 40)),
  drehen(4, 1, ['TURN KNOB 2 · BITCRUSH', 'A LITTLE GRIT'], (st) => form(st, MELODIE, 'crush'), formWert(MELODIE, 'crush', 20)),
  { kap: 4, zeilen: ['TAP THE PAD FILTER', 'ANOTHER SECTION'], ziele: [{ pad: 'FILTER' }], fertig: (st) => st.padMode === 'formen' && st.formAb === 2, tun: (m) => m.setState({ formAb: 2 }) },
  drehen(4, 1, ['TURN KNOB 2 · CUTOFF', 'DARKER OR BRIGHTER'], (st) => form(st, MELODIE, 'freq'), formWert(MELODIE, 'freq', 60)),
  shift(4, 'SHAPE', 'SOUND', 'sound', true),
  funktion(4, 'PLAY', 'spiel', 'EVERY PAD FITS THE KEY · ROOT IS A'),
  // Live einspielen in eigenen Tipps (Willi 2026-11-29: Dem Nutzer muss klar sein, dass er jetzt die Melodie an den Pads
  // spielt): REC, ▶ mit Vorzähler, dann spielen. Die Melodie geht über die vier Takte der Akkorde; auf einer Spur von
  // einem Takt ersetzte jede Runde die vorige. Der Cursor steht nach den Bass-Akkorden hinter Takt 4; die Aufnahme
  // beginnt am Cursor, also zurück an den Anfang.
  { kap: 4, zeilen: ['PRESS REC (NEXT TO ▶)', 'YOU WILL PLAY THE MELODY LIVE · 4 BARS'], ziele: [{ teil: 'rec' }], fertig: (st) => !!st.rec, tun: (m) => { if (!m.state.rec) V(m).recTaste(); },
    beginn: (m) => { if (spur(m.state, MELODIE).len < 64) m.updTrack(MELODIE, (t) => { t.len = 64; }); if (!m.state.playing) m.setState({ cursor: 0 }); } },
  { kap: 4, zeilen: ['PRESS ▶ · ONE BAR COUNT-IN', 'THE RECORDING STARTS AFTER THE COUNT-IN'], ziele: [{ teil: 'play' }], fertig: laeuft,
    tun: (m) => { if (!m.state.rec) V(m).recTaste(); if (!m.state.playing) V(m).togglePlay(); } },
  // Frei einspielen: alle Pads wirken. Steht der Beat oder ist REC schon aus (Ende des Teils), zeigt der Tipp, womit
  // es weitergeht.
  { kap: 4, zeilen: ['NOW PLAY A MELODY LIVE ON THE PADS', 'IT IS RECORDED · EVERY PAD FITS THE KEY'], ziele: (st) => (!st.rec ? [{ teil: 'rec' }] : !st.playing ? [{ teil: 'play' }] : []), darf: ['pads', 'rec'],
    fertig: (st, a) => noten(st, MELODIE) >= noten(a, MELODIE) + 4,
    tun: (m) => { stoppen(m); if (m.state.rec) V(m).recTaste(); MELODIE_PADS.forEach((p, k) => m.putNote(MELODIE, k * 4, { toene: [padTon(p, m.state.root, m.state.scale)], len: 2, v: 100 })); } },
  { kap: 4, zeilen: ['PRESS ▶ TO STOP', 'YOUR MELODY IS RECORDED'], ziele: [{ teil: 'play' }], fertig: steht, tun: stoppen,
    // Wer vor dem Ende des Teils anhält, hat REC noch an: Es geht hier still aus, sonst schrieben die Regler der
    // nächsten Kapitel Werte auf einzelne Steps statt die Effekte zu stellen (REC ist dort gesperrt).
    verlassen: (m) => { if (m.state.rec) V(m).recTaste(); } },
  { kap: 4, zeilen: ['NOT HAPPY WITH IT?', 'SHIFT + SET TAKES THE LAST STEP BACK'] },
  // 6 · EFFECTS
  { kap: 5, zeilen: ['PRESS FUNCTION BUTTON FX', 'EFFECTS FOR THE SELECTED TRACK'], ziele: [{ taste: 'FX' }], fertig: modus('spurfx'), tun: (m) => { if (m.state.rec) V(m).recTaste(); inModus('spurfx', 'FX')(m); } },
  { kap: 5, zeilen: ['TAP THE PAD ' + EFFEKT, 'UP TO 3 EFFECTS PER TRACK'], ziele: [{ pad: EFFEKT }], fertig: (st) => hatEffekt(st, st.sel, EFFEKT), tun: pad(EFFEKT) },
  { kap: 5, zeilen: ['MOVE THE PAGE SLIDER TO MODE', 'THE KNOBS NOW SET THE EFFECT AMOUNTS'], ziele: [{ teil: 'seite', stopp: 5 }], fertig: (st) => st.page === 'modus', tun: seite(5) },
  drehen(5, 0, ['TURN KNOB 1', 'IT SETS HOW MUCH OF THE EFFECT YOU HEAR'], (st) => spur(st, st.sel).chainMenge, (m) => m.updTrack(m.state.sel, (t) => { const mg = (t.chainMenge || []).slice(); mg[0] = 60; t.chainMenge = mg; })),
  { kap: 5, zeilen: ['TAP THE PAD PEDALS ▸', 'MORE EFFECTS WITH THEIR OWN KNOBS'], ziele: [{ pad: 15 }], fertig: (st) => st.padMode === 'spurfx' && !!st.pedalPads, tun: (m) => { inModus('spurfx', 'FX')(m); if (!m.state.pedalPads) pad(15)(m); } },
  { kap: 5, zeilen: ['TAP THE PAD OCTAVE FUZZ', 'THE FIRST TAP SWITCHES A PEDAL ON'], ziele: [{ pad: 0 }], fertig: (st) => hatEffekt(st, st.sel, 'OCTAVE FUZZ'), tun: pad('OCTAVE FUZZ') },
  drehen(5, 3, ['TURN KNOB 4 · MIX', 'HOW MUCH OF THE PEDAL YOU HEAR'], (st) => spur(st, st.sel).chainMenge, (m) => m.updTrack(m.state.sel, (t) => { const mg = (t.chainMenge || []).slice(), i = t.chain.indexOf('Octave Fuzz'); if (i >= 0) mg[i] = 50; t.chainMenge = mg; })),
  // 7 · AUTOMATION
  funktion(6, 'PLAY', 'spiel', 'NOW RECORD A KNOB MOVE (AUTOMATION)'),
  { kap: 6, zeilen: ['MOVE THE PAGE SLIDER TO TONE', 'KNOB 1 IS THE DJ FILTER'], ziele: [{ teil: 'seite', stopp: 0 }], fertig: (st) => st.page === 'klang', tun: seite(0) },
  { kap: 6, zeilen: ['PRESS REC', 'RECORDING IS ARMED'], ziele: [{ teil: 'rec' }], fertig: (st) => !!st.rec, tun: (m) => { if (!m.state.rec) V(m).recTaste(); } },
  { kap: 6, zeilen: ['PRESS ▶ · THEN TURN KNOB 1 SLOWLY', 'THE MOVE IS RECORDED STEP BY STEP'], ziele: (st) => (st.playing ? [{ teil: 'regler0' }] : [{ teil: 'play' }]), darf: ['rec'],
    fertig: (st, a) => bewegung(st, st.sel, 'f') >= bewegung(a, a.sel, 'f') + 4,
    tun: (m) => { stoppen(m); if (m.state.rec) V(m).recTaste(); for (let k = 0; k < 16; k++) m.lockSetzen(m.state.sel, k, { f: 50 - 2 * k }); } },
  { kap: 6, zeilen: ['PRESS REC TO END THE RECORDING', 'THE BEAT KEEPS PLAYING · HEAR YOUR MOVE'], ziele: [{ teil: 'rec' }], darf: ['regler'] /* weiterdrehen, bis REC aus ist */, fertig: (st) => !st.rec, tun: (m) => { if (m.state.rec) V(m).recTaste(); } },
  { kap: 6, zeilen: ['PRESS ▶ TO STOP', 'EVERY KNOB WITH A NUMBER RECORDS LIKE THIS'], ziele: [{ teil: 'play' }], fertig: steht, tun: stoppen },
  // 8 · MIX AND MASTER
  funktion(7, 'MIX', 'mix', 'THE PADS ARE THE 16 TRACKS'),
  { kap: 7, zeilen: ['PRESS ▶ (TOP LEFT)', 'THE BARS IN THE DISPLAY SHOW THE LEVELS'], ziele: [{ teil: 'play' }], fertig: laeuft },
  { kap: 7, zeilen: ['TAP PAD 09 · SYNTH BASS', 'KNOBS: LEVEL · PAN · REVERB · ECHO'], ziele: [{ pad: BASS }], fertig: (st) => st.padMode === 'mix' && st.sel === BASS, tun: (m) => { inModus('mix', 'MIX')(m); m.setState({ sel: BASS }); } },
  drehen(7, 0, ['TURN KNOB 1 · LEVEL', 'WATCH THE BAR OF TRACK 09'], (st) => spur(st, BASS).vol, (m) => m.updTrack(BASS, (t) => { t.vol = Math.max(0, t.vol - 10); })),
  shift(7, 'MIX', 'MASTER', 'master'),
  { kap: 7, zeilen: ['TAP THE PAD GLUE', 'EFFECTS FOR THE WHOLE MIX · UP TO 4'], ziele: [{ pad: 'GLUE' }], fertig: (st) => (st.masterFx || []).some((x) => x.n === 'GLUE'), tun: (m) => { if (m.state.padMode !== 'master') { inModus('mix', 'MIX')(m); taste('SHIFT')(m); } pad('GLUE')(m); } },
  { kap: 7, zeilen: ['PRESS ▶ TO STOP', 'NEXT: A SECOND PART FOR YOUR SONG'], ziele: [{ teil: 'play' }], fertig: steht, tun: stoppen },
  // 9 · PARTS AND SONG
  shift(8, 'MASTER', 'MIX', 'mix', true),
  funktion(8, 'EDIT', 'bearbeiten', 'COPY, PASTE AND CLEAR'),
  { kap: 8, zeilen: ['TAP THE PAD COPY PART', 'THE WHOLE PART IS COPIED'], ziele: [{ pad: 0 }], steht: true, tipp: true, tun: (m) => { inModus('bearbeiten', 'EDIT')(m); pad(0)(m); } },
  { kap: 8, zeilen: ['TAP THE PAD NEW PART', 'AN EMPTY PART 2'], ziele: [{ pad: 14 }], steht: true, fertig: (st) => st.teile.length >= 2 && st.teil === 1, tun: (m) => { inModus('bearbeiten', 'EDIT')(m); pad(14)(m); } },
  { kap: 8, zeilen: ['TAP THE PAD PASTE PART', 'PART 2 IS NOW A COPY OF PART 1'], ziele: [{ pad: 1 }], steht: true, fertig: (st) => st.teil === 1 && genau(st, KICK, KICKS), tun: (m) => { inModus('bearbeiten', 'EDIT')(m); pad(1)(m); } },
  funktion(8, 'MUTE', 'stumm', 'THE PADS ARE THE 16 TRACKS'),
  { kap: 8, zeilen: ['TAP PAD 01 · KICK', 'IT MUTES THE KICK IN THIS PART ONLY'], ziele: [{ pad: KICK }], fertig: (st) => st.teil === 1 && !!(st.teile[1] && st.teile[1].mute[KICK]),
    tun: (m) => { inModus('stumm', 'MUTE')(m); if (!(m.state.teile[m.state.teil] && m.state.teile[m.state.teil].mute[KICK])) pad(KICK)(m); } },
  { kap: 8, zeilen: ['PART 2 HAS NO KICK NOW', 'PART 1 STAYS AS IT IS'] },
  funktion(8, 'EDIT', 'bearbeiten', 'ONE MORE PAD'),
  { kap: 8, zeilen: ['TAP THE PAD CHAIN', 'IT PLAYS THE PARTS ONE AFTER THE OTHER'], ziele: [{ pad: 15 }], fertig: (st) => !!st.kette, tun: (m) => m.setState({ kette: true }) },
  { kap: 8, zeilen: ['PRESS ▶ (TOP LEFT) TO LISTEN', 'PART 2 WITHOUT KICK, THEN PART 1 WITH IT'], ziele: [{ teil: 'play' }], fertig: laeuft },
  { kap: 8, zeilen: ['MOVE THE VIEW SLIDER TO SONG', 'YOUR SONG IS A LIST OF PARTS · UP TO 16'], ziele: [{ teil: 'ansicht', stopp: 2 }], fertig: (st) => st.view === 'song', tun: ansicht(2) },
  { kap: 8, zeilen: ['PRESS ▶ TO STOP', 'THE BRIGHT LINE IS THE PART THAT PLAYS'], ziele: [{ teil: 'play' }], fertig: steht, tun: stoppen },
  // 10 · DONE
  { kap: 9, zeilen: ['MOVE THE VIEW SLIDER TO PROJECT', 'ONE LAST LOOK'], ziele: [{ teil: 'ansicht', stopp: 3 }], fertig: (st) => st.view === 'projekt', tun: ansicht(3) },
  { kap: 9, zeilen: ['AUTOSAVE IS ON · NOTHING GETS LOST', 'EXPORT WAV TURNS YOUR BEAT INTO A FILE'] },
  { kap: 9, zeilen: ['THIS IS YOUR FIRST BEAT', 'HELP AND TOUR: VIEW SLIDER › SETUP'] },
];

export const BASICS: TourDef = {
  id: 'basics', kapitel: KAPITEL, schritte: SCHRITTE, projekt: TOUR_PROJEKT, weiterAb: null,
  stand: (kap) => (kap === 0 ? { werte: { bpm: TOUR_START.bpm, root: TOUR_START.root, scale: TOUR_START.scale }, ort: { sel: TOUR_START.sel, view: 'alle', padMode: 'spiel', page: 'klang', shift: false, cursor: 0 } } : null),
};

/** Erster Schritt von Kapitel `kap` (Index in den Schritten der Tour). */
export const kapitelStart = (t: TourDef, kap: number) => t.schritte.findIndex((s) => s.kap === kap);
/** Schritt `i` in seinem Kapitel: [Nummer ab 1, Anzahl]; das Feld zeigt „DRUMS 7/18“. */
export function imKapitel(t: TourDef, i: number): [number, number] {
  const kap = t.schritte[i].kap;
  return [i - kapitelStart(t, kap) + 1, t.schritte.filter((s) => s.kap === kap).length];
}

export const istZeigen = (s: Schritt) => !s.fertig && !s.tipp;
export const zieleVon = (s: Schritt, st: Stand): Ziel[] => (typeof s.ziele === 'function' ? s.ziele(st) : s.ziele || []);
export function sollVon(s: Schritt, st: Stand): number[] { return typeof s.soll === 'function' ? s.soll(st) : s.soll || []; }

/** Wo das Gerät steht (Ansicht, Seite, Funktion, Auswahl). BACK stellt das und den Inhalt wieder her; ein Pad, das
 * nur klingen darf, bekommt beides sofort zurückgesetzt. */
export const TOUR_ORT = ['view', 'page', 'padMode', 'shift', 'sel', 'cursor', 'overlay', 'cat', 'ordner', 'sel2', 'smpSel', 'pedalPads', 'fxSeite', 'masterSeite', 'formAb', 'projSel', 'okt', 'stepTon', 'ablageVon'] as const;

/** Stand der Touren im Gerät: `gefragt` = die Frage „TOUR“ kam schon einmal. `stelle` = wo eine Tour mit Weitermachen
 * steht: das Kapitel, in dem man ist oder war; `laeuft` = die Tour lief, als das Gerät das zuletzt schrieb (steht das
 * beim Start noch da, wurde die App mitten in der Tour geschlossen). Die Anfänger-Tour beginnt immer vorn (ältere
 * Gerätedateien tragen dafür noch `merk`; es wird nicht gelesen). Eingesetzt wird in `touren.ts`. */
export interface TourStand { gefragt: boolean; stelle?: { tour: TourId; kap: number; laeuft: boolean } }
