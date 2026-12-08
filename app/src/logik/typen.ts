// Typen der Bedienlogik (`maschine.ts`): der ganze Zustand des Geräts. Was der Klangmotor davon liest, steht als
// `Zustand` in `musik.ts`; `Stand` hier ist dieselbe Sache mit allem, was nur Bedienung und Display brauchen.
import type { AkkordWahl, Eintrag, Form, PedalName, PedalSatz, SampleInfo, Teil, TeilSpur, Zustand } from './musik';

/** Ein Slot eines Kits bzw. die Zwischenablage SLOT KOPIEREN: Klang und Einstellungen einer Kit-Spur. */
export interface KitSlot { sound: string; pan: number; vol: number; decay: number; filter?: number; form: Form }
/** Eigenes Kit des Geräts (Lauf 7, T15): acht Slots, `null` = leer. */
interface Kit { name: string; slots: (KitSlot | null)[] }
/** Eigener Klang des Geräts (Lauf 9, T11): Bibliotheksklang oder Sample mit FORMEN. */
interface EigenerKlang { name: string; sound: string; form: Form; decay: number }
/** Zeile der Projektliste. `id` fehlt bei den drei Namen der Grundstellung. */
export interface ProjektZeile { id?: string; name: string; bpm: number; zeit?: number }

/** Namenseingabe im Display: zwölf Zeichen, Stelle des Cursors, wofür der Name ist. */
export interface NameEingabe {
  chars: string[]; pos: number;
  mode: 'new' | 'rename' | 'interpret' | 'als' | 'teil' | 'kit' | 'kitname' | 'form' | 'sample';
  /** Kennung des Samples (`mode` 'sample'), Nummer des Kits ('kitname') bzw. des Teils ('teil'). */
  sample?: string; kit?: number; teil?: number;
}
/** Kurze Meldung im Display: Zeile `l` (Titel) und `v` (Wert); `k` = Regler, dessen Wert sie zeigt. */
interface Toast { l?: string; v?: string; k?: number }

/** AUFNEHMEN eines Samples (Lauf 15): Phase aus dem Motor, Pegel in dBFS, Dauer, Name des Mikrofons, Laufnummer. */
export interface Aufnahme { phase: string; mikro: string; pegel: number; sek: number; nr: number }
/** Take-Aufnahme einer Vocals-Spur (Lauf 16). */
export interface TakeAufnahme { phase: string; nr: number; teil: number; spur: number; mikro: string; kopfhoerer: boolean; sek: number }
/** TAKE LÖSCHEN wartet auf SET. */
interface TakeFrage { teil: number; spur: number; platz: number; id: string }
/** SAMPLE LÖSCHEN wartet auf SET; `n` = wo das Sample noch benutzt wird (Projekte, Kits, eigene Klänge). */
export interface SampleFrage { id: string; n?: { p: number; k: number; e: number } | null }

/** Pegelanzeige (Lauf 12, T6) in dB: je Spur Anzeige `a` und gehaltene Spitze `s`, Summe links/rechts (`l`, `r`) mit
 * Spitzen (`sl`, `sr`), Eingriff des Limiters; `t` = Zeit der Messung. */
export interface Pegel { t: number; spuren: { a: number; s: number }[]; l: number; r: number; sl: number; sr: number; eingriff: number; zuLaut: boolean }

/** Der ganze Zustand der Bedienlogik. Ein `type` statt `interface`, damit er dort passt, wo Speicherung und Ablage
 * ihn als Feldliste (`Record<string, unknown>`) lesen. */
export type Stand = Zustand & {
  // ---- Projekt (wird gespeichert, siehe `FELDER` in projekt.ts) ----
  solo: Record<number, boolean>; queued: number | null; kette: boolean; teilNr: number;
  rec: boolean; metro: number; setup: number[]; meter: number; root: number; scale: number;
  masterFx: { n: string; m: number }[]; raum: { g: number; d: number; v: number; p: number }; echoW: { z: number; r: number; f: number; pp: number };
  drumKleber: number; kleberMerk: number; gswing: number; korr: number;
  /** F11: die Pedale auf allen Drums zusammen (MIX 0–100 je Pedal, 0 = aus; zuletzt eingestellter MIX) und ihre Regler
   * dort und in MASTER. */
  drumPedal: Partial<Record<PedalName, number>>; drumPedalMerk: Partial<Record<PedalName, number>>; pedaleDrums: PedalSatz; pedaleMaster: PedalSatz;
  /** F11: Die Pads zeigen in FX bzw. MASTER die Pedale statt der Effekte („PEDALS ▸“). */
  pedalPads: boolean;
  /** F12 · Rundgang: läuft er, stehen hier die Tour (`touren.ts`) und ihr Schritt; `ok` = das Ziel eines Tipps zum
   * Umschauen ist erreicht und NEXT leuchtet. `tourDunkel` = der Schatten liegt über allem außer dem Ziel (etwas
   * Gesperrtes gedrückt oder 15 Sekunden nichts Richtiges getan); `tourReif` = NEXT darf umrandet sein. `tourFrage` = die Frage „TOUR“ steht im Display; `tourNeu` =
   * Nachfrage vor dem neuen Projekt (SETUP › TOUR); `tourKlein` = das Feld ist
   * auf seine Kopfzeile verkleinert; `tourStand` bleibt im Gerät (einmal gefragt, bis wohin gekommen). */
  tour: { t: import('./tour').TourId; i: number; ok?: boolean } | null; tourFrage: boolean; /** die Frage „weitermachen oder von vorn?“ der Weihnachts-Tour steht im Display */ tourWeiterFrage: boolean; tourNeu: boolean; tourKlein: boolean; tourDunkel: boolean; tourReif: boolean; tourStand: import('./tour').TourStand;
  /** Season (XMAS-Update 1.2.0): Freischaltung im Gerät; `xmasFrage` = das Weihnachts-Fenster steht im Display. */
  season: import('./season').SeasonStand; xmasFrage: boolean;
  projName: string; projId: string; seedVon: string; interpret: string;
  akk: AkkordWahl; kitName: string; drumGenre: string; recMode: number; recLen: number;
  // ---- Gerät (bleibt über Projekte hinweg) ----
  kits: Kit[]; eigene: EigenerKlang[]; samples: SampleInfo[]; projects: ProjektZeile[];
  // ---- Bedienung ----
  /** Gewählte Spur, Ansicht des Displays, Funktion der Pads, Liste über dem Display, Regler-Seite. */
  sel: number; view: string; padMode: string; overlay: string | null; page: string; prevPage: string;
  /** Cursor (Step im Teil); Kategorie, Unterordner und Zeile der Klangliste. */
  cursor: number; cat: number; ordner: number; sel2: number;
  shift: boolean; held: Record<number, boolean>; latch: Record<number, boolean>;
  /** Pad, das gerade aufblitzt (−1 = keins); Step, dessen Länge gezogen wird; gehaltene Taste. */
  hit: number; hold: number | null; pressed: string | null;
  ovHide: boolean; recStart: number | null; note: string;
  /** Position, an der der laufende Teil begann, und gehörter Step je Spur (meldet der Motor). */
  tStart: number; steps?: number[];
  /** T1–T3: zählt jeden Start mit PLAY (der Motor setzt dabei die Abspielstelle). */
  startNr?: number;
  /** Ansicht SONG: gewählter Teil. */
  tSel: number;
  /** Drehstellung der vier Regler-Bilder in Rasten. */
  krot: number[];
  kitWahl: number | null; toast: Toast | null; projSel: number; plSel: number;
  /** EDIT: woher die Zwischenablage stammt (`Projekt:Teil:Spur`, bei einem Takt dazu `:Takt`, bei einem Teil `Projekt:Teil`).
   * Die Tour prüft daran, dass COPY gedrückt wurde; der Inhalt lebt in der Maschine (`_ablage`). */
  ablageVon: { spur?: string; takt?: string; teil?: string };
  aufnahme: Aufnahme | null; schwelle: number; takeAufn: TakeAufnahme | null; takeLoesch: TakeFrage | null;
  fxSeite: { spur: number; name: string } | null; sampleLoesch: SampleFrage | null; projLoesch: string | null;
  /** Rückweg aus Listen: die feste erste Zeile „‹ BACK“ ist markiert. */
  zurueckZeile?: boolean;
  /** B5, B6: offene Frage „Bewegung dieses Reglers löschen?“ (SET löscht sie). */
  moveFrage?: { spur: number; keys: string[]; name: string } | null;
  formAb: number; formFrage: boolean; eigenFrage: string | null; kitLoesch: string | null; kitFrage?: string | null;
  kitSel: number; smpSel: number; slotClip: KitSlot | null;
  newConfirm: boolean; nameEd: NameEingabe | null; teilFrage: boolean; projFrage: string | null;
  setupSel: number; helpIdx: number; recSeite: boolean; resetConfirm: boolean;
  /** Zuletzt offene Regler-Seite je Pad-Funktion (Motorfader, B25); SEITE-Taste liegt. */
  seiten: Record<string, string>; seiteGehalten: boolean;
  /** Oktave der SPIEL-Pads je Spur (−2 … +2). */
  okt: Record<number, number>;
  exportFertig: { titel: string; n: number } | null; exportSel: number;
  /** MASTER · HALL/ECHO: Die Regler stellen den Raum statt der Summen-Mengen. */
  masterSeite: 'hall' | 'echo' | PedalName /* F11: Regler eines Pedals */ | null;
  pegel?: Pegel;
  infoSel?: number; ossSel?: number; ossZeile?: number;
  /** Zähler, die nur ein neues Bild auslösen (Wellenform bzw. Take-Spitzen sind geladen). */
  welleGeladen?: string; spitzenNr?: number;
  /** F22 · STEP: Platz (0–13 der PLAY-Pads) des Tons, den ein Step-Tipp auf einer melodischen Spur setzt, je Spur;
   * die zuletzt ohne SHIFT gewählte Funktion (Regel 2: Spurwahl über TRACK kehrt dorthin zurück, wenn es STEP war). */
  stepTon: Record<number, number>; ebene1: string;
  /** F17: Läuft der Beat und bleibt das Rad in einer Klangliste stehen, spielt diese Spur schon den markierten Klang
   * (nur im Motor; SET übernimmt ihn, alles andere lässt den alten wieder gelten). */
  mithoer?: { spur: number; sound: string } | null;
  /** F23: SET gehalten in TRACK — Zahl der dabei gelöschten Noten; null = kein Löschzug. */
  setZug?: number | null;
  /** F28 (Regel 3): in STEP gehaltener Step (ab STEP_HALTEN_MS); solange er liegt, ändert das Rad auf einer melodischen
   * Spur seinen Ton. null = keiner. */
  stepHalt?: number | null;
  /** F21: die aufgeklappte Gruppe der eigenen Samples (Name der Gruppe). */
  sampleGruppe?: string;
  /** Gemessene Puffergröße des Audio-Ausgangs (SETUP › INFO). */
  pufferIst?: number;
};

/** Zeile einer Klangliste: Eintrag der Bibliothek, eigenes Sample oder eigener Klang. */
export interface Klangzeile extends Eintrag { sample?: SampleInfo; eigen?: EigenerKlang; /** F26: Einstellung ab Werk (XMAS) */ werk?: boolean }
/** Eine Änderung am Zustand, wie `setState` sie nimmt. */
export type Aenderung = Partial<Stand>;
/** Teil, dessen Muster ausgeschrieben ist (auch das des laufenden Teils, das sonst in `tracks` steht). */
type VollerTeil = Teil & { pat: TeilSpur[] };
/** Stufe von RÜCKGÄNGIG: die Projektfelder (`FELDER` in projekt.ts) und der Name des Kits, alle Muster ausgeschrieben. */
export type Schnappschuss = Omit<Stand, 'teile'> & { teile: VollerTeil[] };
