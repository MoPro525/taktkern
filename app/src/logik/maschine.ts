// Bedienlogik der App: der Zustand des Geräts und alles, was ihn ändert (Noten, Teile, Aufnahme, Samples, Takes,
// Rückgängig). Was die Oberfläche daraus zeichnet, rechnet `anzeige.ts` (`renderVals`); kleine Hilfen stehen in
// `noten.ts`, `klanglisten.ts`, `verlauf.ts`, `zustandsregeln.ts`, `konstanten.ts`, der Demo-Beat in `grundstellung.ts`.
// Herkunft: der Skriptteil des Mockups v10 (`docs/design/mockup-v10/Maschine-v10.dc.html`). Seit Lauf 2 ist die App die
// Referenz und weit über v10 hinausgewachsen (Teile, Vocals, SHAPE, Kits, Skins, Automation …); die Regeln stehen in der
// Funktionskarte, die Tests je Funktion in `*.test.ts` daneben (Grundregeln über alle Zustände: `bedienregeln.test.ts`).
// Die Typen des Zustands stehen in `typen.ts`, die der Anzeige in `anzeige-typen.ts`, die Rückrufe an die App in
// `rueckrufe.ts`.
import { anzeige } from './anzeige';
import { BEWERTUNG_RUHE } from './bewertung';
import type { Anlass } from './bewertung';
import { DEMO_TEILE, SOUND0, TRACKS } from './grundstellung';
import { CATS, eigenVon, ersterKlang, gruppeVon, ordnerVon, ortVon } from './klanglisten';
import { FADER_MODUS, FADER_MS, IMPORT_FRIST_MS, KEY_MODES, LEERER_NAME, LOCK_SEITEN, MODUS_OF, PAGES_FIXED, PEGEL_FALL, PEGEL_HALT, PEGEL_MIN, REC_LEN, REC_TEIL, VIEWS, VORHOER_MS, ZU_LAUT_DB, fehlerText, keyOfMode } from './konstanten';
import type { AkkordWahl, Lk, Note, PedalName, SampleInfo, Spur, TakeListe, Teil, TeilSpur } from './musik';
import { AKKORD_GRUND, DRUM_GENRE_START, kategorieVon, ECHO_GRUND, FORM_GRUND, LOCK_SCHLUESSEL, MASTER_PLAETZE, RAUM_GRUND, SUMME, VOCALS, ZUSATZ_LOCKS, akkordGrundton, akkordToene, einstimmig, spurArt as artVon, spurFxListe, istVocals, spurName as nameVon, padTon, sampleSound, samplesSetzen, takeVersatz, takeVerweise, takesVon, taktSteps, teilSechzehntel, tonName, vorschubSteps } from './musik';
import { TOUR_DUNKEL_MS, TOUR_NEXT_SCHAUEN_MS, TOUR_NEXT_ZEIGEN_MS, TOUR_ORT, istZeigen, kapitelStart } from './tour';
import type { TourDef, TourId, TourStand } from './tour';
import { TOUREN } from './touren';
import { OKT_MAX, akkordWerte, copyNotes, emptyNotes, leeresMuster, lockAenderung, lockSicht, locksAn, mitLocks, mitTon, musterVon, ohneUeberlappen, oktaveVon, owners, stepGrenze, taktAbschneiden, teilNameVon, teilSpurIn, tlUmsetzen } from './noten';
import { FELDER, einsetzen } from './projekt';
import type { Rueckrufe, TakeBild } from './rueckrufe';
import { SEASON_LEER, XMAS_SKIN, seasonFrei, seasonJetzt, seasonStart } from './season';
import { SETUP_ITEMS, SKIN, TOUR, TOUR_XMAS, latenzKorrektur } from './setup';
import type { Aenderung, Klangzeile, Pegel, SampleFrage, Stand, TakeAufnahme } from './typen';
import type { Stufe } from './verlauf';
import { VERLAUF_STUFEN, beschreiben, imAssistenten, standSetzen, standVon } from './verlauf';
import { aendert, ohneStimmFx, ohneTakes, ohneZuschlag, takeAbbruch } from './zustandsregeln';
/** F22, Regel 5: So lange liegt ein Step-Pad, bis es den Step wählt statt ihn zu setzen. */
export const STEP_HALTEN_MS = 300;

type Zeitgeber = ReturnType<typeof setTimeout>;
/** Eine Note, die REC gerade aufnimmt: Spur; `fertig` = die Lage aus dem Motor ist da; Step (`null` = nichts gesetzt);
 * Lage beim Drücken; `aus` = Lage beim Loslassen, falls es vor der Antwort kam. */
interface Einspielung { ti: number; fertig: boolean; aus?: number | null; idx?: number | null; lage?: number; akkord?: boolean }
/** Ein ohne REC gespielter Ton, für Capture (SHIFT + REC). */
interface Mitschnitt { ti: number; m: number; glide: boolean; v: number; g: number; teil: number; proj: string; lage: number | null; ende: number | null }
/** Stand einer Take-Aufnahme, wie ihn die App jedes Bild meldet. */
interface TakeMeldung { phase: string; nr: number; sekunden: number; fehler: string | null; take: { id: string; sekunden: number; spitzen: number[] } | null }
/** Zwischenablage von BEARBEITEN (lebt, solange die App läuft). */
interface Ablage {
  spur?: Spur; takt?: (Note | null)[]; taktTl?: Record<number, Lk>;
  teil?: { pat: TeilSpur[]; mute: Record<number, boolean>; takes?: Record<number, TakeListe>; summe?: Record<number, Lk>; proj: string; von: string };
} // App: PROJEKT als Stellung des ANSICHT-Schiebers (Willi, Lauf 6; Vorbild Elektron/TE: Projekt und Einstellungen als Display-Menü)
/** Ein gerechneter Stand der Tour (`tourGespielt`): die Projektfelder und wo das Gerät steht. */
interface TourBild { projekt: Aenderung; ort: Aenderung }
/** Die gerechneten Stände je Tour (Index = Kapitel, vor dem der Stand gilt). */
const TOUR_BILDER = new WeakMap<TourDef, TourBild[]>();
export class Maschine {
  props: Rueckrufe; state!: Stand; beiAenderung: (() => void) | null;
  // Zeitgeber: Meldung, Pad-Blitz, Vorhören, Motorfader.
  _nT?: Zeitgeber; _t?: Zeitgeber; _vT?: Zeitgeber; _fT?: Zeitgeber;
  /** F5: Ruhezeit vor dem Bewertungsdialog. */
  _bewT?: Zeitgeber;
  /** F12: gerade im Weiterschalten (kein zweites Prüfen); Stand, als der laufende Schritt begann. */
  _tourIn?: boolean; _tourAb?: Stand; _tourWeg?: { i: number; stand: Stand }[]; _tourT1?: Zeitgeber; _tourT2?: Zeitgeber;
  /** Ziel des Motorfaders (Regler-Seite), ob sein Motor surrt. */
  _fZiel?: string | null; _motorAn?: boolean; _faderSofort?: boolean;
  /** RÜCKGÄNGIG: abgelegte Stufen, die offene Stufe der laufenden Geste, gelöschte Takes, „diese Änderung zählt nicht“. */
  _setZugNeu?: number | null; _setZugGedreht?: boolean; _setZugKann?: { neu: number | null; weg: number } | null; _verlauf?: Stufe[]; _stufe?: Stufe | null; _takesWeg?: Record<string, boolean> | null; _ohneVerlauf?: boolean;
  /** BEARBEITEN: kopierte Spur, kopierter Takt, kopierter Teil. */
  _ablage?: Ablage;
  /** Gehaltene Töne je Pad (Schlüssel wie `spiel:3`), offene Noten der Live-Aufnahme, schon aufgenommene Steps. */
  _klingt?: Record<string, { ti: number; m: number }[]>; _aufnahme?: Record<string, Einspielung>; _offen?: Record<string, Mitschnitt>; _aufgenommen?: Record<string, number>;
  /** REPLACE (A4): Runde der gewählten Spur seit Beginn der Aufnahme und ihre letzte Stelle; bis wohin die Spur in
   * dieser Runde schon geleert ist (`undefined` = noch kein Anschlag in dieser Runde); Anschlag, der auf den ersten Step
   * der nächsten Runde fällt. */
  _runde?: number; _rundeLage?: number; _ersetztBis?: number; _ersetztSpur?: number;
  /** Reglerbewegung aufnehmen (B1, B2): was die Hand seit Beginn der Aufnahme gedreht hat (Lock-Schlüssel → Wert), die
   * Stelle des letzten Drehs je Schlüssel und der letzte Step, der diese Werte trägt. */
  _hand?: { spur: number; werte: Lk; zuletzt: Record<string, number> } | null; _handLage?: number;
  /** B4: dasselbe für die Regler der Summe (MASTER, GLUE) auf der Summen-Bahn des Teils. */
  _handS?: { werte: Lk; zuletzt: Record<string, number> } | null; _handSLage?: number;
  /** B6: Die Frage nach dem Löschen einer Bewegung steht im Display; der Reglername verdeckt sie nicht. */
  _frageGestellt?: boolean;
  /** Laufnummern, an denen späte Antworten des Motors erkannt werden; Riegel für IMPORT und RESAMPLE. */
  _aufnNr?: number; _takeNr?: number; _importNr?: number; _import?: number; _resample?: boolean;
  /** Wellenformen der Takes (Kennung → Spitzen) und die, die gerade geholt werden. */
  _spitzen?: Record<string, TakeBild>; _spitzenOffen?: Record<string, boolean>;
  _lockVoll?: boolean; _tap0?: number;
  /** Pegelanzeige: gehaltene Spitzen je Spur und Zeitpunkt von „ZU LAUT“. */
  _halt?: Record<string, { db: number; t: number }>; _zuLaut?: number;
  _tap: Record<number, number>; _buf: Mitschnitt[];
  /** STEP (F22, Regel 5): das Step-Pad, das gerade liegt; `gewaehlt` = es liegt lange genug und ist jetzt der Cursor. */
  _stepHalt?: { idx: number; t: Zeitgeber; gewaehlt: boolean } | null;
  constructor(props?: Rueckrufe) {
    this.props = props || {}; this.beiAenderung = null;
    const tracks = TRACKS.map(function (t, i) {
      const notes = emptyNotes();
      t.seq.forEach(function (n) { notes[n[0]] = { toene: [padTon(n[1])], len: n[2], g: n[3] || 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: {} }; });
      return { len: t.len, notes: notes, sound: SOUND0[i], chain: [] /* App: Demo-Beat ohne Mockup-Kette, klingt wie bisher (Willi, Lauf 5) */, chainMenge: [] /* App: Menge je Effekt 0–100 */,
        tf: 1, vol: 80, pan: 0, echo: 0 /* Lauf 9, T12: MIX · ECHO */, form: Object.assign({}, FORM_GRUND) /* Lauf 9, T11: FORMEN in Grundstellung */ /* App (Lauf 7, T15): KIT-Seite LAUTST./DECAY = `vol`/`knobs.DECAY` der Spur (eine Quelle), `kvol`/`kdec` entfallen */,
        knobs: { FILTER: 50, DECAY: 100, SWING: i === 3 ? 18 : 0, HALL: 0 } /* App: Grundstellung klingt neutral — DJ-Filter offen, Decay natürlich, kein Hall (Willi, Lauf 4) */ };
    });
    // Stummschaltung lebt im Teil: mute[i] = true heißt in diesem Teil stumm.
    const teile = DEMO_TEILE.map(function (an, ti) {
      const mute: Record<number, boolean> = {}; for (let i = 0; i < 16; i++) if (an.indexOf(i) < 0) mute[i] = true;
      return { mute: mute, pat: ti === 0 ? null : musterVon(tracks) };
    });
    this.state = { tracks: tracks, teile: teile, sel: 8, view: 'spur', padMode: 'spiel', overlay: null, page: 'klang', prevPage: 'klang',
      cursor: 42, cat: 1, ordner: 0, sel2: 0 /* App: Liste steht auf dem geladenen Bass (unten, `ortVon`) */, hit: -1, held: {}, latch: {}, hold: null, setZug: null, stepHalt: null, pressed: null, shift: false,
      playing: false, ovHide: false, g: 0, rec: false, korr: 100, recMode: 1 /* A2 (Willi 2026-11-27): ab Werk REPLACE */, recStart: null /* App (Lauf 7, T9): Position, ab der die laufende Aufnahme zählt */, note: '', solo: {},
      teil: 0, queued: null, kette: false, teilNr: 0 /* Lauf 9: Teil-Wahl durch Willi (nur dann geht sie an den Motor) */, tSel: 0 /* Ansicht SONG: gewählter Teil */,
      krot: [0, 0, 0, 0], kitWahl: null /* Lauf 13 (D16) */, ablageVon: {}, root: 9, scale: 0, toast: null, bpm: 90, projSel: 0,
      master: 80, gswing: 0, metro: 60, meter: 0, recLen: 4,
      akk: Object.assign({}, AKKORD_GRUND) /* Lauf 9, T7: Einstellung für den nächsten Akkord */, drumGenre: DRUM_GENRE_START /* D3: offenes Drum-Genre */, tStart: 0 /* Lauf 9: Position, an der der laufende Teil begann (meldet der Motor) */,
      kits: [] /* App (Lauf 7, T15, D4): eigene Kits des Geräts {name, slots[8]}; die drei Mockup-Namen waren ohne Inhalt */, eigene: [] /* Lauf 9, T11: eigene Klänge des Geräts {name, sound, form, decay} */, samples: [] /* Lauf 15 (B33): eigene Samples des Geräts (musik.ts `SampleInfo`), neueste zuerst */, aufnahme: null, schwelle: -40 /* Lauf 15: AUFNEHMEN und Schwelle (dBFS, Regler 1) */, takeAufn: null /* Lauf 16: Take-Aufnahme einer Vocals-Spur */, takeLoesch: null /* Lauf 16: TAKE LÖSCHEN wartet auf SET {teil, spur, platz, id} */, fxSeite: null /* Lauf 18 (R2): Regler-Seite eines Stimm-Effekts {spur, name} */, sampleLoesch: null /* Lauf 15: LÖSCHEN wartet auf SET {id, n} */, projLoesch: null /* Willi 2026-10-25: PROJEKT › LÖSCHEN wartet auf SET (Kennung) */, formAb: 0, formFrage: false, eigenFrage: null, kitLoesch: null /* Lauf 9, T13 */, kitName: 'KIT TR-808', kitSel: 0, smpSel: 0, slotClip: null,
      masterFx: [] /* Lauf 9, T12: MASTER */, drumPedal: {}, drumPedalMerk: {}, pedaleDrums: {}, pedaleMaster: {}, pedalPads: false /* F11: die Pedale */, tour: null, tourDunkel: false, tourReif: false, tourFrage: false, tourWeiterFrage: false, tourNeu: false, tourKlein: false, tourStand: { gefragt: false } /* F12: Rundgang */, season: SEASON_LEER, xmasFrage: false /* XMAS-Update 1.2.0: Season */, drumKleber: 0 /* App: „Drums zusammenkleben“ auf allen Drum-Spuren, Menge 0–100 (Willi, Lauf 6) */, kleberMerk: 100 /* App: zuletzt eingestellte Menge (Lauf 7) */, projName: 'BEAT 01', projId: 'groovebox-projekt-1' /* App: feste Kennung, ergibt den Chance-Seed (Lauf 4) */, seedVon: '' /* B59 (P1): Kennung des Originals einer Kopie */, interpret: '' /* B60 (P2): Interpret im Export */, projects: [{ name: 'BEAT 01', bpm: 90 }, { name: 'NIGHT BUS', bpm: 130 }, { name: 'DUSTLIGHT', bpm: 80 }], plSel: 0,
      newConfirm: false, nameEd: null, teilFrage: false /* Lauf 9: TEIL LÖSCHEN wartet auf das zweite Tippen */, projFrage: null /* Lauf 11 (B26): SPEICHERN wartet aufs zweite SET */,
      setup: SETUP_ITEMS.map(function (x) { return x.d; }), setupSel: 0, helpIdx: 0, recSeite: false /* Lauf 18 (R1): REC im Stand an → die Regler zeigen REC */, resetConfirm: false,
      seiten: {} /* Lauf 10 (B25): zuletzt offene Seite je Pad-Funktion */, seiteGehalten: false, okt: {} /* Lauf 11 (B28): Oktave der SPIEL-Pads je Spur */,
      exportFertig: null, exportSel: 0 /* Lauf 12 (B41): Auswahl nach dem Export {titel, n} */,
      raum: Object.assign({}, RAUM_GRUND), echoW: Object.assign({}, ECHO_GRUND) /* Lauf 12, T5: MASTER · HALL und ECHO, im ganzen Song */,
      masterSeite: null /* Lauf 12, T5: 'hall' | 'echo' — die Regler stellen den Raum statt der Summen-Mengen */,
      stepTon: {} /* F22: Ton je melodischer Spur, den ein Step-Tipp setzt (Platz 0–13 der PLAY-Pads) */, ebene1: 'spiel' /* Regel 2: zuletzt ohne SHIFT gewählte Funktion */ };
    const ort = ortVon(this.state, SOUND0[8]);
    if (ort) Object.assign(this.state, ort);
    this._tap = {}; this._buf = [];
  }
  /** `setState` wie React (neues Zustandsobjekt, sofort wirksam, FEHLER.md Nr. 32); die Oberfläche hört über
   * `beiAenderung` zu. Regeln, die auf jedem Weg gelten sollen (Nachfragen enden, Take-Aufnahme endet), stehen hier. */
  setState(o: Aenderung) {
    if (o && 'samples' in o) samplesSetzen(o.samples); // Lauf 15 (B33): eine Stelle für das Sample-Verzeichnis in musik.ts
    const alt: Stand | undefined = this.state;
    // Lauf 16 (B34; FEHLER E3, 124): Die Take-Aufnahme endet zentral, an einer Stelle statt an jedem Aufrufer. Tempo,
    // Ansicht und Spurwahl lassen sie laufen. V1 (Willi 2026-11-16, Vorbild GarageBand/MPC: Stopp beendet, verwirft
    // nicht): Stopp, REC aus, Funktions- und Teilwechsel behalten, was schon gesungen ist (Phase `endet`, bis die App
    // den Take liefert); ein anderes Projekt und eine Aufnahme, die noch nicht lief (Vorzähler, Warten), verwerfen.
    const takeLauf = alt && alt.takeAufn && o && !('takeAufn' in o) ? alt.takeAufn : null;
    const takeProjWeg = !!takeLauf && !!alt && 'projId' in o && o.projId !== alt.projId;
    const takeEnde = takeLauf && (takeProjWeg || (takeLauf.phase !== 'endet' && !!alt && takeAbbruch(alt, o))) ? takeLauf : null;
    const takeHalten = takeEnde && !takeProjWeg && takeEnde.phase === 'laeuft' ? takeEnde : null;
    const takeWeg = takeEnde && !takeHalten ? takeEnde : null;
    // Lauf 16 (Regel 9; FEHLER E3, 124): Die Frage „TAKE LÖSCHEN?“ überlebt keinen Ansichts-, Spur-, Teil- oder
    // Funktionswechsel und keine andere Änderung an Spuren oder Teilen; ebenso nicht das Rad und keine startende Aufnahme
    // (Gegenprüfung B7).
    if (alt && alt.takeLoesch && o && !('takeLoesch' in o) && aendert(alt, o, ['view', 'sel', 'teil', 'queued', 'padMode', 'overlay', 'teile', 'tracks', 'projId', 'shift', 'cursor', 'takeAufn'])) o = Object.assign({}, o, { takeLoesch: null });
    if (takeWeg) o = Object.assign({}, o, { takeAufn: null, rec: false, recStart: null });
    if (takeHalten) o = Object.assign({}, o, { takeAufn: Object.assign({}, takeHalten, { phase: 'endet' }), rec: false, recStart: null });
    // Lauf 18 (R2, B51; FEHLER E3): Die Regler-Seite eines Stimm-Effekts bleibt, bis die Funktion, die Ansicht, die Spur,
    // die SEITE oder das Projekt wechselt (ein anderes Pad beendet sie in `fxUmschalten`).
    if (alt && alt.fxSeite && o && !('fxSeite' in o) && aendert(alt, o, ['padMode', 'view', 'sel', 'page', 'projId'])) o = Object.assign({}, o, { fxSeite: null });
    // Lauf 18 (R1, B50; FEHLER E3): Die REC-Seite endet zentral — REC aus (auf jedem Weg, auch am Ende eines Takes), SEITE,
    // Funktion, Ansicht oder Projekt wechseln, eine andere Regler-Seite (Stimm-Effekt, HALL/ECHO) öffnet sich. PLAY und
    // eine SEITE-Taste ohne Wechsel beenden sie an ihrer Stelle.
    if (alt && alt.recSeite && o && !('recSeite' in o) && (('rec' in o && !o.rec) || o.fxSeite || o.masterSeite || aendert(alt, o, ['padMode', 'view', 'page', 'projId']))) o = Object.assign({}, o, { recSeite: false });
    // Lauf 15 (Gegenprüfung Befund 1, FEHLER E3/E5): Die LÖSCHEN-Nachfrage gilt nur, solange nichts anderes geschieht — jede
    // Änderung an Kategorie, Ordner, Markierung, Funktion, Ansicht, Overlay oder Samples beendet sie, an einer Stelle.
    // Willi 2026-10-25: Die Frage „… LÖSCHEN?“ der Projektliste endet bei jedem anderen Schritt — Rad, Overlay, Ansicht,
    // Funktion, Projektwechsel oder geänderte Liste —, an einer Stelle (Lehre E2/E3: „Ende kommt nie“).
    if (alt && alt.projLoesch && o && !('projLoesch' in o) && aendert(alt, o, ['plSel', 'overlay', 'view', 'padMode', 'projId', 'projects'])) o = Object.assign({}, o, { projLoesch: null });
    if (alt && alt.sampleLoesch && o && !('sampleLoesch' in o) && aendert(alt, o, ['cat', 'ordner', 'sel2', 'padMode', 'view', 'overlay', 'samples', 'sel'])) o = Object.assign({}, o, { sampleLoesch: null });
    // Rückweg aus Listen (FEHLER E2/E3): Die Markierung auf „‹ BACK“ gilt nur in der Liste, in der sie gesetzt wurde.
    if (alt && alt.zurueckZeile && o && !('zurueckZeile' in o) && aendert(alt, o, ['overlay', 'view', 'padMode', 'projId', 'nameEd'])) o = Object.assign({}, o, { zurueckZeile: false });
    // F11 (FEHLER E2/E3): Die Pad-Seite der Pedale gilt nur in der Funktion, in der sie geöffnet wurde (FX oder MASTER).
    if (alt && alt.pedalPads && o && !('pedalPads' in o) && aendert(alt, o, ['padMode', 'projId'])) o = Object.assign({}, o, { pedalPads: false });
    // B6 (FEHLER E2/E3: „Ende kommt nie“): Die Frage nach dem Löschen einer Reglerbewegung endet mit jedem anderen
    // Schritt — Spur, Teil, Funktion, Ansicht, SEITE, Overlay, Cursor, SHIFT, REC, Stopp, Projekt, geänderte Spuren.
    if (alt && alt.moveFrage && o && !('moveFrage' in o) && aendert(alt, o, ['sel', 'teil', 'padMode', 'view', 'page', 'overlay', 'cursor', 'shift', 'rec', 'playing', 'projId', 'tracks', 'formAb', 'masterSeite', 'fxSeite'])) o = Object.assign({}, o, { moveFrage: null });
    // F12 (FEHLER E2/E3): Die Nachfrage vor dem neuen Projekt endet mit jedem anderen Schritt. Die Frage „TOUR“ selbst
    // bleibt, bis START oder DISMISS gedrückt ist (Willi 2026-11-28: nicht jede Bedienung soll sie beenden).
    if (alt && alt.tourNeu && o && !('tourNeu' in o) && aendert(alt, o, ['view', 'padMode', 'overlay', 'setupSel', 'setup' /* VALUE wählt eine andere Tour */, 'projId', 'shift', 'playing'])) o = Object.assign({}, o, { tourNeu: false });
    if (alt && o && 'sel' in o && o.sel !== alt.sel && !('kitWahl' in o)) o = Object.assign({}, o, { kitWahl: null });
    // F23 (FEHLER E2/E3): Der Löschzug mit gehaltenem SET endet auch, wenn Ansicht, Funktion, Liste, Spur, Teil, Projekt,
    // SHIFT oder eine Aufnahme wechseln — nicht nur beim Loslassen.
    if (alt && alt.setZug != null && o && !('setZug' in o) && aendert(alt, o, ['view', 'padMode', 'overlay', 'ovHide', 'sel', 'teil', 'projId', 'shift', 'aufnahme', 'takeAufn'])) o = Object.assign({}, o, { setZug: null });
    // F28 (FEHLER E2/E3): Ein gehaltener Step endet auch mit Ansicht, Funktion, Liste, Spur, Teil, Projekt oder SHIFT.
    if (alt && alt.stepHalt != null && o && !('stepHalt' in o) && aendert(alt, o, ['view', 'padMode', 'overlay', 'ovHide', 'sel', 'teil', 'projId', 'shift', 'aufnahme', 'takeAufn'])) {
      o = Object.assign({}, o, { stepHalt: null });
      if (this._stepHalt) { clearTimeout(this._stepHalt.t); this._stepHalt = null; }
    }
    // F17 (Regel 14; FEHLER E2/E3): Das Mithören endet, sobald das Rad weiterdreht, SET lädt, die Liste, Funktion, Ansicht,
    // Spur, der Teil oder das Projekt wechselt oder der Beat steht — dann gilt wieder der Klang der Spur.
    if (alt && alt.mithoer && o && !('mithoer' in o) && (('playing' in o && !o.playing) || aendert(alt, o, ['sel2', 'smpSel', 'ordner', 'cat', 'padMode', 'overlay', 'ovHide', 'view', 'sel', 'teil', 'projId', 'tracks', 'shift']))) o = Object.assign({}, o, { mithoer: null }); // Lauf 13 (D16): nur ein Kit-Pad wählt „im Kit“
    o = ohneZuschlag(alt, o); // Hotfix B44 (H3–H5): Oktave und TONHÖHE-Lock auf Melodie-Spuren werden zur Note, an einer Stelle
    o = ohneStimmFx(alt, o); // Fixes nach Build 21 (F2, B49)
    this.state = Object.assign({}, alt, o);
    if (alt) this.verlaufMerken(alt, o);
    // F5 (W2): Der Export ist fertig und seine Liste geht zu — auf jedem Weg (DONE, Ansicht, Funktion, anderes Projekt).
    if (alt && alt.overlay === 'export' && alt.exportFertig && this.state.overlay !== 'export') this.bewertungAnlass('export');
    if (this.beiAenderung) this.beiAenderung();
    if (this.state.tour && !this._tourIn) this.tourPruefen();
    if (takeWeg) this.takeVerworfen(takeWeg);
    if (takeHalten) this.takeBehalten(takeHalten);
  }
  // Lauf 12, T6 (B37, Regeln E16/E17; Vorbild Spitzenpegel-Anzeige am Mischpult/PPM): Pegel aus dem Motor (Spitzen seit
  // der letzten Abfrage, linear). Die Anzeige steigt sofort und fällt mit PEGEL_FALL dB/s; ★ der Spitzenwert bleibt
  // PEGEL_HALT ms stehen. Summe L/R vor dem Limiter; greift er mit ZU_LAUT_DB oder mehr, steht „ZU LAUT“ (so lange wie
  // ein Spitzenwert).
  pegelSetzen(spuren: number[] | undefined, summe: [number, number] | undefined, eingriff: number, jetzt: number) {
    const self = this, alt = this.state.pegel, dt = alt ? Math.max(0, (jetzt - alt.t) / 1000) : 0, h = this._halt || (this._halt = {});
    const fall = function (vor: number | undefined, neu: number) { return Math.max(neu, (vor === undefined ? PEGEL_MIN : vor) - PEGEL_FALL * dt); };
    // Neue Spitze: steht PEGEL_HALT ms; danach fällt sie wie die Anzeige, bis eine neue kommt.
    const spitze = function (k: number | string, neu: number) {
      const x = h[k];
      if (!x || neu >= x.db) h[k] = { db: neu, t: jetzt };
      else if (jetzt - x.t > PEGEL_HALT) h[k] = { db: Math.max(neu, x.db - PEGEL_FALL * dt), t: x.t };
      return h[k].db;
    };
    const db = function (x: number) { return x > 0 ? Math.max(PEGEL_MIN, 20 * Math.log10(x)) : PEGEL_MIN; };
    const sp = (spuren || []).slice(0, 16).map(function (x, i) { const d = db(x); return { a: fall(alt && alt.spuren[i] ? alt.spuren[i].a : undefined, d), s: spitze(i, d) }; });
    const l = db(summe ? summe[0] : 0), r = db(summe ? summe[1] : 0), e = eingriff > 0 ? eingriff : 0;
    if (e >= ZU_LAUT_DB) this._zuLaut = jetzt;
    const neu: Pegel = { t: jetzt, spuren: sp, l: fall(alt ? alt.l : undefined, l), r: fall(alt ? alt.r : undefined, r), sl: spitze('l', l), sr: spitze('r', r),
      eingriff: Math.max(e, alt ? alt.eingriff - 10 * dt : 0), zuLaut: self._zuLaut !== undefined && jetzt - self._zuLaut <= PEGEL_HALT };
    // In der Stille steht jede Anzeige auf ihrem alten Wert: dann nichts setzen, sonst zeichnet MIX/MASTER auch im Stand
    // jedes Bild neu. Die Zeit `t` bleibt die alte; alles fällt ohnehin nicht tiefer als bis zum Boden.
    if (alt && neu.l === alt.l && neu.r === alt.r && neu.sl === alt.sl && neu.sr === alt.sr && neu.eingriff === alt.eingriff && neu.zuLaut === alt.zuLaut
      && sp.length === alt.spuren.length && sp.every(function (x, i) { return x.a === alt!.spuren[i].a && x.s === alt!.spuren[i].s; })) return;
    this.setState({ pegel: neu });
  }
  // Lauf 12 (B41, Willi; Vorbild Export-Dialog an Elektron/MPC: Rad wählt, SET bestätigt): Der Export liegt im Ordner der
  // App; das Display sagt das und bietet IN DATEIEN SICHERN · TEILEN · FERTIG an. Kein Fenster öffnet sich von selbst.
  exportGespeichert(titel: string, n: number) { this.setState({ overlay: 'export', exportFertig: { titel: titel, n: n }, exportSel: 1, toast: null }); }
  // NEU (Willi 2026-10-29): Das Projekt entsteht, sobald der Name fertig ist; danach fragt das Display nur noch das
  // Tempo dieses Projekts ab (wer es stehen lässt, hat trotzdem ein gespeichertes Projekt).
  // App (Willi nach Build 8): NEU = Werkseinstellung; Name aus dem Assistenten, Tempo wie bisher (Lauf 9: ohne Stil).
  // App (Lauf 7, Prüfbefund 10): NEU stoppt wie LADEN (Elektron) — das neue Projekt beginnt in Teil 1 am Anfang.
  neuesProjekt(nm: string) {
    const st = this.state, id = this.props.neueId ? this.props.neueId() : st.projId /* App: eigene Kennung = eigener Chance-Seed (Lauf 4) */;
    if (this.props.werk) this.setState(Object.assign(this.props.werk(), { projName: nm, bpm: st.bpm, interpret: st.interpret /* B60: der Interpret bleibt fürs nächste Stück */, projId: id, nameEd: null, overlay: 'wizTempo', playing: false, g: 0, tStart: 0 }));
    else {
      const tracks = st.tracks.map(function (t) { const x: Spur = Object.assign({}, t, { notes: emptyNotes() }); delete x.tl; return x; });
      this.setState({ projName: nm, projId: id, held: {}, latch: {} /* App: PUNCH-IN gehört nicht ins neue Stück (Lauf 5) */, tracks: tracks, nameEd: null, overlay: 'wizTempo' });
    }
    this.say(nm, 'NEW PROJECT');
  }
  // Die Meldung verschwindet nach 1,4 s — aber nur sie: Steht inzwischen eine andere da (RENDERING …, LOADING SOUNDS), bleibt die stehen.
  say(msg: string, label?: string) { const self = this, t = { l: label || '', v: msg }; this.setState({ toast: t }); clearTimeout(this._nT); this._nT = setTimeout(function () { if (self.state.toast === t) self.setState({ toast: null }); }, 1400); }
  updTrack(i: number, fn: (t: Spur) => void) { const tracks = this.state.tracks.slice(), t = Object.assign({}, tracks[i]); fn(t); tracks[i] = t; this.setState({ tracks: tracks }); }
  // App (Willi, Lauf 5): SPUR-FX-Pad an/aus — höchstens 3 je Spur, neue Menge 100 %. Lauf 17 (Regel 16): Ein anderes Pad
  // beendet die Regler-Seite eines Stimm-Effekts.
  fxUmschalten(f: string) {
    const fs = this.state.fxSeite, kette = this.state.tracks[this.state.sel].chain;
    // Alle drei Plätze belegt: Das Display sagt es (wie MASTER „MAX 4“), statt dass der Tipp wortlos nichts tut.
    if (kette.indexOf(f) < 0 && kette.length >= 3) this.say('MAX 3', 'TRACK FX');
    this.updTrack(this.state.sel, function (t) { const ch = t.chain.slice(), mg = (t.chainMenge || []).slice(), i = ch.indexOf(f); while (mg.length < ch.length) mg.push(100); if (i >= 0) { ch.splice(i, 1); mg.splice(i, 1); } else if (ch.length < 3) { ch.push(f); mg.push(100); } t.chain = ch; t.chainMenge = mg; });
    if (fs && fs.name !== f) this.setState({ fxSeite: null });
  }
  // Lauf 18 (R2, B51, Willi 2026-10-21; Vorbild Elektron-Spur-FX: erst wählen, dann schalten): KORRIGIEREN, HARMONIE,
  // VOCODER — ein Tipp auf einen ausgeschalteten schaltet ihn an und zeigt seine Regler; auf einen eingeschalteten, dessen
  // Regler nicht zu sehen sind, zeigt er sie; auf einen, dessen Regler zu sehen sind, schaltet er ihn aus. Kein Halten.
  // F11 (Regel P3): Ein Pedal auf einer Spur wählt und schaltet wie ein Stimm-Effekt (`stimmFxTipp`). Dasselbe für das
  // Pad „alle Drums zusammen“ (kein Platz der Spur; aus = MIX 0, die Menge merkt sich das Pad wie GLUE DRUMS) und für
  // ein Pedal in MASTER (ein Summen-Effekt mit eigener Regler-Seite).
  pedalDrumsTipp(p: { id: PedalName; drums: string }) {
    const st = this.state, mix = st.drumPedal[p.id] || 0, an = mix > 0;
    const sichtbar = !st.recSeite && st.fxSeite && st.fxSeite.spur === st.sel && st.fxSeite.name === p.drums;
    if (an && !sichtbar) { this.setState({ fxSeite: { spur: st.sel, name: p.drums } }); return; }
    if (an) {
      this.setState({ drumPedal: Object.assign({}, st.drumPedal, { [p.id]: 0 }), drumPedalMerk: Object.assign({}, st.drumPedalMerk, { [p.id]: mix }), fxSeite: null });
      this.say('OFF', p.drums); return;
    }
    this.setState({ drumPedal: Object.assign({}, st.drumPedal, { [p.id]: st.drumPedalMerk[p.id] || 100 }), fxSeite: { spur: st.sel, name: p.drums } });
    this.say('ON', p.drums);
  }
  pedalMasterTipp(p: { id: PedalName; summe: string }) {
    const st = this.state, fx = st.masterFx || [], an = fx.some(function (x) { return x.n === p.summe; }), sichtbar = st.masterSeite === p.id;
    if (an && !sichtbar) { this.setState({ masterSeite: p.id, ovHide: false }); return; }
    if (an) { this.setState({ masterFx: fx.filter(function (x) { return x.n !== p.summe; }), masterSeite: null }); this.say('OFF', p.summe); return; }
    if (fx.length >= MASTER_PLAETZE) { this.say('MAX ' + MASTER_PLAETZE, 'MASTER'); return; }
    this.setState({ masterFx: fx.concat([{ n: p.summe, m: 100 }]), masterSeite: p.id, ovHide: false });
    this.say('ON', p.summe);
  }
  stimmFxTipp(f: string) {
    const st = this.state, an = st.tracks[st.sel].chain.indexOf(f) >= 0;
    const sichtbar = !st.recSeite && st.fxSeite && st.fxSeite.spur === st.sel && st.fxSeite.name === f;
    if (an && !sichtbar) { this.setState({ fxSeite: { spur: st.sel, name: f } }); return; }
    this.fxUmschalten(f);
    if (an) this.setState({ fxSeite: null });
    else if (this.state.tracks[st.sel].chain.indexOf(f) >= 0) this.setState({ fxSeite: { spur: st.sel, name: f } });
  }
  // Automation L3/L4: Ziel-Step eines Drehs im Lock-Modus — mit REC der laufende Step (PLAY) bzw. der unter dem Cursor
  // (Stand); `null` ohne REC, während einer Aufnahme und auf Seiten ohne lockbare Regler. Auch auf einer Vocals-Spur
  // (B3, Rest) — dort nur, solange keine Stimmaufnahme läuft.
  lockStep(page: string, playPos: number) {
    const st = this.state;
    if (!st.rec || st.takeAufn || st.aufnahme || LOCK_SEITEN.indexOf(page) < 0) return null;
    return st.playing ? playPos : st.cursor;
  }
  // Ein Dreh im Lock-Modus: Der Regler stellt wie sonst (auf einer Kopie der Spur mit den Werten von Step `k`); was er an
  // einem lockbaren Wert ändert, wird ein Lock auf `k`. Ein Regler ohne lockbaren Wert (TYP, SWING, PAN …) stellt wie
  // bisher den Grundwert.
  lockDreh(f: (v: number) => void, v: number, k: number) {
    const self = this, sel = this.state.sel; let gefangen = null as ((t: Spur) => void) | null; const orig = this.updTrack;
    this.updTrack = function (i: number, fn: (t: Spur) => void) { if (i === sel && !gefangen) gefangen = fn; else orig.call(self, i, fn); };
    try { f(v); } finally { this.updTrack = orig; }
    if (!gefangen) return;
    const t = this.state.tracks[sel], vorher = lockSicht(t, this.lockWerte(t, k)), nachher = Object.assign({}, vorher);
    gefangen(nachher);
    const d = lockAenderung(vorher, nachher);
    if (!Object.keys(d).length) { orig.call(this, sel, gefangen); return; }
    // B1, B2: Bei laufender Aufnahme merkt sich die Maschine, was die Hand gedreht hat. Der Regler zeigt diesen Stand
    // weiter (statt den Wert des nächsten Steps), und `handSchreiben` trägt ihn auf jeden Step, über den der Beat läuft.
    if (this.state.playing) {
      if (!this._hand || this._hand.spur !== sel) this._hand = { spur: sel, werte: {}, zuletzt: {} };
      Object.assign(this._hand.werte, d);
      for (const x of Object.keys(d)) this._hand.zuletzt[x] = this.state.g;
      this._handLage = k;
    }
    this.lockSetzen(sel, k, d);
  }
  // Locks von Step `k`, bei laufender Aufnahme mit dem Stand der Hand darüber (B1): diese Werte zeigt der Regler.
  lockWerte(t: Spur, k: number): Lk {
    const st = this.state, hand = this._hand;
    return Object.assign(locksAn(t, k), st.rec && st.playing && hand && hand.spur === st.sel ? hand.werte : null);
  }
  // B5: Ohne REC ändert ein Dreh den Grundwert. Trägt der Step, der gerade spielt, für diesen Regler eine aufgenommene
  // Bewegung, gilt sie weiter; die Maschine fragt, ob sie gelöscht werden soll (B6: SET löscht sie).
  mitlaufDreh(f: (v: number) => void, v: number, k: number, name: string) {
    const self = this, sel = this.state.sel; let gefangen = null as ((t: Spur) => void) | null; const orig = this.updTrack;
    this.updTrack = function (i: number, fn: (t: Spur) => void) { if (i === sel && !gefangen) gefangen = fn; else orig.call(self, i, fn); };
    try { f(v); } finally { this.updTrack = orig; }
    if (!gefangen) return;
    const t = this.state.tracks[sel], da = locksAn(t, k), vorher = lockSicht(t, da), nachher = Object.assign({}, vorher);
    gefangen(nachher);
    const keys = Object.keys(lockAenderung(vorher, nachher)).filter(function (x) { return da[x] !== undefined; });
    if (!keys.length) { orig.call(this, sel, gefangen); return; }
    this.setState({ moveFrage: { spur: sel, keys: keys, name: name } });
    this.say('SET CLEARS IT', name + ' HAS A MOVE'); this._frageGestellt = true;
  }
  // B6: die aufgenommene Bewegung der Regler `keys` von Spur `ti` in diesem Teil löschen (Noten bleiben, leere Steps
  // ohne weiteren Lock verschwinden).
  bewegungLoeschen(ti: number, keys: string[]) {
    if (ti === SUMME) { // B4: Regler der Summe — aus der Summen-Bahn dieses Teils
      const st = this.state, teile = st.teile.slice(), t = teile[st.teil], bahn: Record<number, Lk> = {};
      Object.entries(t.summe || {}).forEach(function ([k, l]) { const rest = Object.assign({}, l); for (const x of keys) delete rest[x]; if (Object.keys(rest).length) bahn[Number(k)] = rest; });
      teile[st.teil] = Object.assign({}, t, { summe: Object.keys(bahn).length ? bahn : undefined });
      this.setState({ teile: teile });
      return;
    }
    this.updTrack(ti, function (x) {
      const ohne = function (lk: Lk | undefined) { const aus = Object.assign({}, lk); for (const k of keys) delete aus[k]; return aus; };
      x.notes = x.notes.map(function (n) { return n && n.lk && keys.some(function (k) { return n.lk![k] !== undefined; }) ? Object.assign({}, n, { lk: ohne(n.lk) }) : n; });
      const tl: Record<number, Lk> = {};
      Object.entries(x.tl || {}).forEach(function ([k, l]) { const rest = ohne(l); if (Object.keys(rest).length) tl[Number(k)] = rest; });
      x.tl = tl;
    });
  }
  // ---- B4 (Willi 2026-11-27): Bewegungen der MASTER-Regler und von GLUE. Sie gehören zum Teil, nicht zu einer Spur,
  // und stehen in `teile[teil].summe` (Step der Summen-Bahn = Sechzehntel ab dem Anfang des Teils). Ein Wert bleibt
  // stehen, bis der nächste kommt, auch über das Ende des Teils hinweg (wie die Mengen der Spur-Effekte, L2).
  /** Step der Summen-Bahn, der gerade spielt; `null` im Stand und im Vorzähler. */
  summeLage(st0?: Stand): number | null {
    const st = st0 || this.state;
    if (!st.playing) return null;
    const rel = st.g - (st.tStart || 0), l = this.teilLaenge(st.teil, st);
    return rel < 0 || l <= 0 ? null : rel % l;
  }
  /** Der stehende Wert von `key` an Step `k`: der letzte davor, rückwärts über das Ende hinweg; `undefined` = keiner. */
  summeStehend(key: string, k: number, st0?: Stand): number | undefined {
    const st = st0 || this.state, bahn = st.teile[st.teil] && st.teile[st.teil].summe;
    if (!bahn) return undefined;
    const l = this.teilLaenge(st.teil, st);
    let best: number | undefined, wert: number | undefined;
    for (const [x, lk] of Object.entries(bahn)) {
      const n = Number(x), w = lk[key];
      if (w === undefined || n < 0 || n >= l) continue;
      const weg = (k - n + l) % l; // wie weit der Lock zurückliegt
      if (best === undefined || weg < best) { best = weg; wert = w; }
    }
    return wert;
  }
  /** Was der Regler `key` zeigt: bei laufender Aufnahme den Stand der Hand (B1), bei laufendem Beat die Bewegung (B5),
   * sonst den Grundwert. */
  summeWert(key: string, grund: number): number {
    const st = this.state, k = this.summeLage(st);
    if (k === null) return grund;
    const hand = this._handS;
    if (st.rec && hand && hand.werte[key] !== undefined) return hand.werte[key] as number;
    const w = this.summeStehend(key, k, st);
    return w === undefined ? grund : w;
  }
  /** Ein Dreh an einem Regler der Summe: Mit REC bei laufendem Beat wird er aufgenommen (B2); ohne REC fragt die Maschine,
   * wenn der Regler eine Bewegung trägt (B5, B6); sonst stellt er den Grundwert (`grund`). */
  summeDreh(key: string, v: number, name: string, grund: () => void) {
    const st = this.state, k = this.summeLage(st);
    if (k !== null && st.rec && !st.takeAufn && !st.aufnahme) {
      if (!this._handS) this._handS = { werte: {}, zuletzt: {} };
      this._handS.werte[key] = v; this._handS.zuletzt[key] = st.g; this._handSLage = k;
      const teile = st.teile.slice(), t = teile[st.teil], bahn = Object.assign({}, t.summe);
      bahn[k] = Object.assign({}, bahn[k], { [key]: v });
      teile[st.teil] = Object.assign({}, t, { summe: bahn });
      this.setState({ teile: teile });
      return;
    }
    if (k !== null && this.summeStehend(key, k, st) !== undefined) {
      this.setState({ moveFrage: { spur: SUMME, keys: [key], name: name } });
      this.say('SET CLEARS IT', name + ' HAS A MOVE'); this._frageGestellt = true;
      return;
    }
    grund();
  }
  /** B2 für die Summe: Der Stand der Hand landet auf jedem Step der Bahn, über den der Beat gelaufen ist (wie
   * `handSchreiben`). */
  handSummeSchreiben(patch: Aenderung, st: Stand, g: number, ende: boolean) {
    const hand = this._handS;
    if (!hand) return;
    const l = this.teilLaenge(st.teil, st), rel = g - (st.tStart || 0);
    if (rel < 0 || l <= 0) return;
    const jetzt = rel % l, letzte = this._handSLage;
    this._handSLage = jetzt;
    if (letzte === undefined || letzte === jetzt) return;
    const teile = (patch.teile || st.teile).slice(), t = teile[st.teil], bahn = Object.assign({}, t.summe); let neu = false;
    const schreiben = function (k: number) { if (Object.keys(hand.werte).length) { bahn[k] = Object.assign({}, bahn[k], hand.werte); neu = true; } };
    const rund = jetzt < letzte;
    for (let k = letzte + 1; k <= (rund ? l - 1 : ende ? jetzt - 1 : jetzt); k++) schreiben(k);
    if (rund) {
      for (const x of Object.keys(hand.zuletzt)) if (g - hand.zuletzt[x] > 2) { delete hand.werte[x]; delete hand.zuletzt[x]; }
      if (!ende) for (let k = 0; k <= jetzt; k++) schreiben(k);
    }
    if (neu) { teile[st.teil] = Object.assign({}, t, { summe: bahn }); patch.teile = teile; }
  }
  // Locks `d` auf Step `k` von Spur `ti`: auf die Note, die dort beginnt, sonst als leerer Step (L3). Höchstens
  // `ZUSATZ_LOCKS` weitere Ziele je Step (wie im Motor).
  lockSetzen(ti: number, k: number, d: Lk) {
    const t = this.state.tracks[ti], neu = Object.assign(locksAn(t, k), d);
    if (Object.keys(neu).filter(function (x) { return LOCK_SCHLUESSEL.has(x); }).length > ZUSATZ_LOCKS) { this._lockVoll = true; this.say('MAX ' + ZUSATZ_LOCKS, 'LOCKS · STEP ' + (k + 1)); return; }
    const n = t.notes[k];
    if (n) this.putNote(ti, k, { lk: Object.assign({}, n.lk, d) });
    else this.updTrack(ti, function (x) { const tl = Object.assign({}, x.tl); tl[k] = Object.assign({}, tl[k], d); x.tl = tl; });
  }
  putNote(ti: number, start: number, patch: Partial<Note>) {
    this.updTrack(ti, function (t) {
      const notes = t.notes.slice(), n: Note = notes[start] ? Object.assign({}, notes[start], patch) : Object.assign({ toene: [45], len: 1, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: {} }, patch);
      if ('len' in patch && !('bruch' in patch)) delete n.bruch; // Lauf 16 (B45): eine neue Länge ab 1 ST beendet die Mini-Länge
      n.len = Math.max(1, Math.min(n.len, 128 - start));
      // Lauf 9, B15 (Willi): Eine Note verlängern stoppt an der nächsten Note der Spur, statt sie zu überschreiben.
      for (let k = 1; k < n.len; k++) if (notes[start + k]) { n.len = k; break; }
      const own = owners(notes);
      if (own[start] !== undefined && own[start] !== start) { const o = Object.assign({}, notes[own[start]]) as Note; o.len = start - own[start]; notes[own[start]] = o; }
      notes[start] = n; t.notes = notes;
    });
  }
  // App (Willi, Lauf 6): BEARBEITEN. Zwischenablage und Rückgängig leben in der Logik, solange die App läuft.
  // Nach der Gegenprüfung (Vorbild Elektron): Takt-Aktionen nur im hörbaren Bereich (ein Takt der Taktart, am Spurende
  // kürzer); TAKT VERDOPPELN fügt die Kopie direkt dahinter ein und verlängert die Spur um diesen Takt; lange Noten
  // überlappen nie (wie beim Setzen). S1 (Willi 2026-10-25): SPUR EINFÜGEN übernimmt Noten, Länge, Spur-Tempo,
  // Spur-Effekte, Lautstärke, Panorama und Echo — Klang, FORMEN und Klang-Regler der Ziel-Spur bleiben (Vorbild Elektron:
  // Spur-Daten und Sound kopiert man getrennt). SPUR MIT KLANG (Willi 2026-10-26) fügt dieselbe Kopie samt Instrument,
  // FORMEN (mit den Sample-Einstellungen) und Klang-Reglern ein. Zurücknehmen mit SHIFT + SET (Lauf 8, B4).
  bearbeiten(a: string) {
    const st = this.state, sel = st.sel, tr = st.tracks[sel], self = this;
    const B = taktSteps(st.meter), L = tr.len, takt = Math.floor(st.cursor / B), von = takt * B, bis = Math.min(von + B, L);
    // Lauf 9 (Willi): Die Meldung nennt Teil, Spur und (bei Takt-Aktionen) den Takt.
    const spurOrt = teilNameVon(st, st.teil) + ' · ' + String(sel + 1).padStart(2, '0') + ' ' + this.spurName(sel);
    const taktName = spurOrt + ' · BAR ' + (takt + 1);
    this._ablage = this._ablage || {};
    if (a !== 'DELETE PART' && st.teilFrage) this.setState({ teilFrage: false });
    if (a === 'CHAIN' || a === 'NEW PART' || a === 'DELETE PART' || a === 'COPY PART' || a === 'PASTE PART' || a === 'NAME PART') { this.teilAktion(a); return; }
    const FELDER_SPUR: (keyof Spur)[] = ['notes', 'tl' /* Automation L3 */, 'len', 'tf', 'chain', 'chainMenge', 'stimmFx', 'vol', 'pan', 'echo'] /* S1: ohne Klang, FORMEN, Klang-Regler */;
    const FELDER_KLANG = FELDER_SPUR.concat(['sound', 'form', 'knobs'] as const) /* SPUR MIT KLANG */;
    const setzen = function (fn: (t: Spur) => void, meldung?: string, ort?: string) {
      const t = Object.assign({}, tr); fn(t);
      t.notes = ohneUeberlappen(t.notes);
      const tracks = st.tracks.slice(); tracks[sel] = t; self.setState({ tracks: tracks });
      self.hinweis(a);
      self.say(meldung || a, ort || spurOrt);
    };
    const imTakt = function () { if (von >= L) { self.say('BAR PAST TRACK END', taktName); return false; } return true; };
    if (a === 'COPY TRACK') {
      const kopie: Record<string, unknown> = {}; FELDER_KLANG.forEach(function (f) { kopie[f] = f === 'notes' ? copyNotes(tr.notes) : tr[f]; });
      this._ablage.spur = kopie as unknown as Spur; this.setState({ ablageVon: Object.assign({}, st.ablageVon, { spur: st.projId + ':' + st.teil + ':' + sel }) }); this.say('COPIED', spurOrt); return;
    }
    if (a === 'PASTE TRACK' || a === 'PASTE + SOUND') {
      const sp = this._ablage.spur, felder = a === 'PASTE + SOUND' ? FELDER_KLANG : FELDER_SPUR; if (!sp) { this.say('NOTHING COPIED', 'TRACK'); return; }
      setzen(function (t) { const ziel = t as unknown as Record<string, unknown>; felder.forEach(function (f) { ziel[f] = f === 'notes' ? copyNotes(sp.notes) : sp[f]; }); }, a === 'PASTE + SOUND' ? 'PASTED + SOUND' : 'PASTED'); return;
    }
    // Automation L3: leere Steps mit Locks gehen mit den Noten mit (Leeren, Takt kopieren, Verdoppeln, Verschieben).
    const imBereich = function (k: number) { return k >= von && k < bis; };
    if (a === 'CLEAR TRACK') { setzen(function (t) { t.notes = emptyNotes(); delete t.tl; }, 'CLEARED'); return; }
    if (a === 'COPY BAR') { if (!imTakt()) return; this._ablage.takt = copyNotes(tr.notes.slice(von, bis)); this._ablage.taktTl = tlUmsetzen(tr.tl, function (k) { return imBereich(k) ? k - von : null; }); this.setState({ ablageVon: Object.assign({}, st.ablageVon, { takt: st.projId + ':' + st.teil + ':' + sel + ':' + takt }) }); this.say('COPIED', taktName); return; }
    if (a === 'PASTE BAR') {
      const tk = this._ablage.takt, tkl = this._ablage.taktTl || {}; if (!tk) { this.say('NOTHING COPIED', 'BAR'); return; } if (!imTakt()) return;
      setzen(function (t) {
        const n = t.notes.slice(); for (let k = von; k < bis; k++) { const x = tk[k - von]; n[k] = x ? Object.assign({}, x) : null; } t.notes = taktAbschneiden(n, von);
        t.tl = tlUmsetzen(t.tl, function (k) { return imBereich(k) ? null : k; }, tlUmsetzen(tkl, function (k) { return k + von < bis ? k + von : null; }));
      }, 'PASTED', taktName); return;
    }
    if (a === 'CLEAR BAR') {
      if (!imTakt()) return;
      setzen(function (t) { const n = t.notes.slice(); for (let k = von; k < bis; k++) n[k] = null; t.notes = taktAbschneiden(n, von); t.tl = tlUmsetzen(t.tl, function (k) { return imBereich(k) ? null : k; }); }, 'CLEARED', taktName); return;
    }
    if (a === 'DOUBLE BAR') {
      if (!imTakt()) return;
      const breite = bis - von;
      if (L + breite > stepGrenze(st.meter)) { this.say('FULL', taktName); return; }
      setzen(function (t) {
        const n = emptyNotes();
        for (let k = 0; k < 128; k++) { const x = t.notes[k]; if (!x) continue; if (k < bis) n[k] = x; else if (k < L) n[k + breite] = x; else n[k] = x; }
        for (let j = von; j < bis; j++) { const y = t.notes[j]; if (y) n[j + breite] = Object.assign({}, y); }
        t.notes = n; t.len = L + breite;
        t.tl = tlUmsetzen(t.tl, function (k) { return k < bis || k >= L ? k : k + breite; }, tlUmsetzen(t.tl, function (k) { return imBereich(k) ? k + breite : null; }));
      }, 'DOUBLED → BAR ' + (takt + 2), taktName); return;
    }
    if (a === 'NUDGE ←' || a === 'NUDGE →') {
      const d = a === 'NUDGE ←' ? -1 : 1;
      setzen(function (t) {
        const n = emptyNotes();
        for (let k = 0; k < 128; k++) { const x = t.notes[k]; if (!x) continue; if (k >= L) { n[k] = x; continue; } n[(k + d + L) % L] = x; }
        t.notes = n;
        t.tl = tlUmsetzen(t.tl, function (k) { return k >= L ? k : (k + d + L) % L; });
      }, d < 0 ? '← 1 STEP' : '1 STEP →');
    }
  }
  // App (Lauf 9, Willi): Teil-Aktionen in BEARBEITEN. NEUER TEIL legt einen leeren Teil hinter dem laufenden an (mit
  // dessen Klängen und Einstellungen) und wählt ihn (gestoppt sofort, laufend am Taktende — wie ein Teil-Tipp); TEIL
  // LÖSCHEN fragt nach (zweimal tippen, wie NEU), der folgende Teil rückt nach, der letzte Teil bleibt. KETTE schaltet
  // an/aus. T2–T4 (Willi 2026-10-25): TEIL KOPIEREN merkt sich den ganzen laufenden Teil, TEIL EINFÜGEN überschreibt den
  // laufenden damit (die Kopie ist danach unabhängig; der Name bleibt), TEIL NAME öffnet die Namenseingabe.
  teilAktion(a: string) {
    const st = this.state, n = st.teile.length, i = st.teil, name = teilNameVon(st, i);
    if (a === 'CHAIN') { this.setState({ kette: !st.kette }); this.say(st.kette ? 'OFF' : 'ON', 'CHAIN'); return; }
    if (a === 'COPY PART') {
      this._ablage = this._ablage || {};
      this._ablage.teil = { pat: musterVon(st.tracks), mute: st.teile[i].mute, takes: st.teile[i].takes, summe: st.teile[i].summe /* B4 */, proj: st.projId, von: name };
      this.setState({ ablageVon: Object.assign({}, st.ablageVon, { teil: st.projId + ':' + i }) });
      this.say('COPIED', name); return;
    }
    if (a === 'PASTE PART') {
      const k = this._ablage && this._ablage.teil;
      if (!k) { this.say('NOTHING COPIED', 'PART'); return; }
      // Lauf 16 (Regel 11): Takes als Verweis auf dieselben Dateien (Vorbild Elektron: kopierte Pattern zeigen auf dieselben
      // Samples); gelöscht wird eine Datei erst, wenn kein Teil mehr auf sie zeigt.
      // Prüfung nach Build 34 (P2): In einem anderen Projekt gibt es die Dateien nicht — dort kommt der Teil ohne Takes an;
      // ein seit dem Kopieren gelöschter Take kommt nicht wieder.
      const ti = st.teile.slice(), x: Teil = Object.assign({}, ti[i], { mute: Object.assign({}, k.mute) });
      const takes = k.takes && k.proj === st.projId ? (this._takesWeg ? ohneTakes([{ mute: {}, takes: k.takes }], this._takesWeg)[0].takes : k.takes) : null;
      if (takes && Object.keys(takes).length) x.takes = takes; else delete x.takes;
      if (k.summe) x.summe = k.summe; else delete x.summe; // B4: die Bewegungen der MASTER-Regler gehören zum Teil
      ti[i] = x;
      this.setState({ teile: ti, tracks: st.tracks.map(function (t, j) { return teilSpurIn(t, k.pat[j]); }) });
      this.hinweis(a);
      this.say('COPY OF ' + k.von, name); return;
    }
    if (a === 'NAME PART') {
      const nm0 = ((st.teile[i].name || '') + LEERER_NAME).slice(0, 12).split('');
      this.setState({ overlay: 'name', nameEd: { chars: nm0, pos: Math.min(11, (st.teile[i].name || '').length), mode: 'teil', teil: i } });
      return;
    }
    if (a === 'NEW PART') {
      if (n >= 16) { this.say('ALL 16 USED', a); return; }
      const neu: Teil = { mute: {}, pat: leeresMuster(st.tracks, taktSteps(st.meter)) };
      const teile = st.teile.slice(); teile.splice(i + 1, 0, neu);
      const nr = (st.teilNr || 0) + 1, p = { teile: teile, teilNr: nr };
      this.setState(p);
      if (st.playing) this.setState({ queued: i + 1, tSel: i + 1 });
      else this.setState(Object.assign(this.teilPatch(i + 1), { queued: null }));
      this.hinweis(a);
      this.say('NEW', 'PART ' + (i + 2) + (st.playing ? ' · AT BAR END' : ''));
      return;
    }
    // TEIL LÖSCHEN
    if (n <= 1) { this.say('STAYS', 'LAST PART'); return; }
    if (!st.teilFrage) { this.setState({ teilFrage: true }); this.say('TAP AGAIN', 'DELETE ' + name + '?'); return; }
    const rest = st.teile.slice(); rest.splice(i, 1);
    const ziel = Math.min(i, rest.length - 1), nach = rest[ziel], pat = nach.pat || leeresMuster(st.tracks, taktSteps(st.meter));
    rest[ziel] = Object.assign({}, nach, { pat: null });
    // Gegenprüfung Lauf 9, Befund 7: `teilNr` + 1 schickt `teilWahl` — die Vormerkung endet auch im Motor.
    this.setState({ teile: rest, teil: ziel, tSel: ziel, queued: null, teilNr: (st.teilNr || 0) + 1, teilFrage: false, tracks: st.tracks.map(function (t, k) { return teilSpurIn(t, pat[k]); }) });
    this.hinweis(a);
    this.say('DELETED', name);
  }
  // Bewertungsdialog (F5, Regeln W2–W4, Willi 2026-11-27): Nach einem Anlass (Export-Liste zu, Projekt gespeichert)
  // wartet die App BEWERTUNG_RUHE. Jede Berührung in dieser Zeit beendet das Warten ohne Frage (der nächste Anlass kommt
  // wieder); ebenso fragt sie nicht, wenn danach eine Aufnahme läuft, eine Nachfrage offen ist oder ein Name eingegeben
  // wird. Zähler, Version und Apples Dialog liegen hinter dem Rückruf `bewertung` (`bewertung.ts`).
  bewertungAnlass(anlass: Anlass) {
    if (!this.props.bewertung) return;
    const self = this;
    clearTimeout(this._bewT);
    this._bewT = setTimeout(function () { self._bewT = undefined; if (self.bewertungRuhig() && self.props.bewertung) self.props.bewertung(anlass); }, BEWERTUNG_RUHE);
  }
  bewertungAbbrechen() { if (this._bewT !== undefined) { clearTimeout(this._bewT); this._bewT = undefined; } }
  /** W4: keine Aufnahme (Noten, Sample, Take), keine offene Nachfrage, keine Namenseingabe. */
  bewertungRuhig() {
    const st = this.state;
    if (st.rec || st.aufnahme || st.takeAufn || st.nameEd || st.tour || st.tourFrage || st.xmasFrage || st.tourWeiterFrage) return false; // F12: kein Dialog im Rundgang
    return !(st.takeLoesch || st.sampleLoesch || st.projLoesch || st.moveFrage || st.formFrage || st.eigenFrage || st.kitLoesch || st.kitFrage
      || st.newConfirm || st.teilFrage || st.projFrage || st.resetConfirm);
  }
  // ---- F12 · Rundgang (Willi 2026-11-28; Regeln in `docs/design/rundgang/vorschlag.md`, Schritte in tour.ts) ----
  /** Nach dem Start (Speicherung), Regeln in season.ts: Season prüfen und freischalten; beim ersten Start mit 1.2.0 in
   * der Season der XMAS-Skin und das Weihnachts-Fenster (einmal je Gerät, auch nach der Anfänger-Tour; ein neuer Nutzer
   * bekommt dann nicht mehr die Frage „TOUR“). Sonst die Frage „TOUR“, genau einmal je Gerät — beim ersten Start und
   * einmal nach dem Update. */
  startAnbieten() {
    const st = this.state, s = seasonStart(st.season, st.setup[SKIN], seasonJetzt());
    const o: Aenderung = {}; // nur Geändertes, sonst schriebe jeder Start die Geräte-Datei neu
    if (s.season.xmas2026 !== st.season.xmas2026 || s.season.fenster !== st.season.fenster) o.season = s.season;
    // Mit dem Fenster steht auch unter SETUP › TOUR die Weihnachts-Tour vorgewählt.
    if (s.skin !== st.setup[SKIN] || (s.fenster && st.setup[TOUR] !== TOUR_XMAS)) { const setup = st.setup.slice(); setup[SKIN] = s.skin; if (s.fenster) setup[TOUR] = TOUR_XMAS; o.setup = setup; }
    // Weitermachen, Regel 5: Lief die Tour, als das Gerät zuletzt schrieb, wurde die App mittendrin geschlossen. Dann
    // kommt die Frage einmal von selbst (nach END nicht).
    const da = st.tourStand.stelle, offen = !st.tour && !!da && da.laeuft;
    const stand = offen && da ? Object.assign({}, st.tourStand, { stelle: Object.assign({}, da, { laeuft: false }) }) : st.tourStand;
    if (offen) o.tourStand = stand;
    if (!st.tour && s.fenster) Object.assign(o, { xmasFrage: true, tourFrage: false, tourKlein: false, tourStand: Object.assign({}, stand, { gefragt: true }) });
    else if (offen && da && this.tourWeiterGeht(da)) Object.assign(o, { tourWeiterFrage: true, tourKlein: false });
    else if (!st.tour && !st.tourStand.gefragt) Object.assign(o, { tourFrage: true, tourKlein: false, tourStand: Object.assign({}, stand, { gefragt: true }) });
    this.ohneVerlauf(() => this.setState(o));
  }
  /** F19 (Regel 16): Ein Link von außen (`taktkern://tour`, Ziel des In-App-Events) bietet die Tour an, auch wer sie
   * schon einmal gesehen oder abgelehnt hat. Läuft sie schon, bleibt alles, wie es ist. Ein freigeschaltetes Gerät
   * bekommt das Weihnachts-Fenster, alle anderen die Frage nach der Anfänger-Tour. */
  linkOeffnen(url: string) {
    if (!/^taktkern:\/\/tour\b/i.test(url)) return;
    if (this.state.tour) { this.say('ALREADY RUNNING', 'TOUR'); return; }
    if (seasonFrei(this.state)) { this.ohneVerlauf(() => this.setState({ xmasFrage: true, tourFrage: false, tourWeiterFrage: false, tourKlein: false })); return; }
    this.ohneVerlauf(() => this.setState({ tourFrage: true, tourKlein: false, tourStand: Object.assign({}, this.state.tourStand, { gefragt: true }) }));
  }
  /** Weihnachts-Fenster · START: die Weihnachts-Tour (`tour-xmas.ts`); kennt das Gerät eine Stelle zum Weitermachen,
   * fragt es erst. */
  xmasStarten() { this.tourWaehlen(TOUREN.xmas, 'frei'); }
  /** Weihnachts-Fenster · SWITCH SKIN: wechselt zwischen XMAS und SILVER; das Fenster bleibt offen (Regel 3). */
  xmasSkinWechseln() {
    const setup = this.state.setup.slice();
    setup[SKIN] = setup[SKIN] === XMAS_SKIN ? 0 : XMAS_SKIN;
    this.ohneVerlauf(() => this.setState({ setup: setup }));
    this.say('SKIN · ' + SETUP_ITEMS[SKIN].v[setup[SKIN]], 'SETUP');
  }
  /** Weihnachts-Fenster · DISMISS: weg; der Hinweis nennt SETUP › TOUR und SETUP › SKIN. */
  xmasAblehnen() { this.ohneVerlauf(() => this.setState({ xmasFrage: false })); this.say('SETUP › TOUR · SKIN', 'XMAS LATER'); }
  /** DISMISS: die Frage weg; ein Hinweis nennt den Weg zurück. */
  tourAblehnen() { this.ohneVerlauf(() => this.setState({ tourFrage: false })); this.say('SETUP › TOUR', 'TOUR LATER'); }
  /** START auf die Frage „TOUR“: die Anfänger-Tour. */
  tourAnnehmen() { this.tourBeginnen(TOUREN.basics, 0); }
  /** Leeres Projekt FIRST BEAT bei 90 BPM in C-Dur, Ansicht ALL: der allererste Start (dort beginnt die Anfänger-Tour). */
  tourProjekt() { this.tourStandSetzen(TOUREN.basics, 0, 'neu'); }
  /** SETUP › TOUR (Willi 2026-12-01: „Ja, beides so“): VALUE wählt zwischen BASICS und XMAS (XMAS nur für freigeschaltete
   * Geräte), SET startet die gewählte Tour nach einer Nachfrage, weil sie ein neues Projekt anlegt. Kennt das Gerät
   * eine Stelle der Weihnachts-Tour zum Weitermachen, kommt stattdessen gleich die Frage CONTINUE · RESTART · DISMISS
   * (sie ist die Nachfrage). */
  tourStarten() {
    const st = this.state, def = st.setup[TOUR] === TOUR_XMAS && seasonFrei(st) ? TOUREN.xmas : TOUREN.basics;
    if (st.tourStand.stelle && st.tourStand.stelle.tour === def.id && this.tourWeiterGeht(st.tourStand.stelle)) { this.tourWaehlen(def, 'neu'); return; }
    if (!st.tourNeu) { this.setState({ tourNeu: true }); this.say('PRESS SET AGAIN', 'TOUR STARTS A NEW PROJECT'); return; }
    this.tourBeginnen(def, 0, 'neu');
  }
  // ---- Weitermachen in der Weihnachts-Tour (sechs Regeln, von Willi bestätigt 2026-12-01: „Ja, so bauen“) ----
  // 1. Das Gerät merkt sich das Kapitel, in dem ich bin; ist die Tour zu Ende gespielt, vergisst es die Stelle.
  // 2. END meldet „TOUR PAUSED · SETUP › TOUR CONTINUES IT“.
  // 3. Starte ich die Tour wieder (SETUP › TOUR, START im Weihnachts-Fenster, Link) und war ich schon über FIRST STEPS
  //    hinaus, fragt das Feld „YOU STOPPED IN <KAPITEL> · CONTINUE THERE OR START OVER?“ mit CONTINUE · RESTART · DISMISS.
  // 4. CONTINUE: Der Song steht wie am Anfang dieses Kapitels (der Stand der Tour), die Tour beginnt mit dem ersten
  //    Schritt des Kapitels. RESTART beginnt bei LISTEN. DISMISS schließt die Frage, die Stelle bleibt gemerkt.
  // 5. Schließe ich die App mitten in der Tour, kommt die Frage beim nächsten Öffnen einmal von selbst; nach END nicht.
  // 6. CONTINUE und RESTART legen ein neues Projekt an; was vorher offen war, bleibt unter LOAD.
  /** Bietet das Gerät an dieser Stelle Weitermachen an? (Regel 3: erst ab dem Kapitel `weiterAb`.) */
  tourWeiterGeht(s: NonNullable<TourStand['stelle']>) { const def = TOUREN[s.tour]; return def.weiterAb !== null && s.kap >= def.weiterAb && kapitelStart(def, s.kap) >= 0; }
  /** Eine Tour starten: mit einer gemerkten Stelle erst die Frage (Regel 3), sonst von vorn. */
  tourWaehlen(def: TourDef, wie: 'neu' | 'frei') {
    const s = this.state.tourStand.stelle;
    if (this.state.tour) return;
    if (s && s.tour === def.id && this.tourWeiterGeht(s)) { this.ohneVerlauf(() => this.setState({ tourWeiterFrage: true, tourFrage: false, xmasFrage: false, tourNeu: false, tourKlein: false, overlay: null })); return; }
    this.tourBeginnen(def, 0, wie);
  }
  /** Die Frage · CONTINUE: am Anfang des gemerkten Kapitels weiter (Regel 4). */
  tourFortsetzen() {
    const s = this.state.tourStand.stelle;
    if (s && !this.state.tour && this.tourWeiterGeht(s)) this.tourBeginnen(TOUREN[s.tour], s.kap);
  }
  /** Die Frage · RESTART: die Tour von vorn. */
  tourVonVorn() {
    const s = this.state.tourStand.stelle;
    if (s && !this.state.tour) this.tourBeginnen(TOUREN[s.tour], 0);
  }
  /** Die Frage · DISMISS: weg, die Stelle bleibt gemerkt. */
  tourWeiterAblehnen() { this.ohneVerlauf(() => this.setState({ tourWeiterFrage: false })); this.say('SETUP › TOUR', 'TOUR LATER'); }
  /** Die laufende Tour (Schritte, Kapitel, Kapitelstände) bzw. `null`. */
  tourDef(): TourDef | null { const t = this.state.tour; return t ? TOUREN[t.t] : null; }
  /** Projektfelder des Stands, mit dem Kapitel `kap` beginnt: aus seiner Projektdatei, die Werkseinstellung mit den
   * Werten der Tour, oder der Stand, den die Schritte bis dorthin hinterlassen (`gespielt`). `null`, wenn die Tour dort
   * keinen Stand kennt. */
  tourStand(def: TourDef, kap: number): Aenderung | null {
    const ks = def.stand(kap);
    if (!ks) return null;
    if (ks.gespielt !== undefined) return Object.assign({}, this.tourGespielt(def, ks.gespielt).projekt, ks.werte);
    const leer: Aenderung = (this.props.werk ? this.props.werk() : null) || { tracks: this.state.tracks.map(function (t) { const x: Spur = Object.assign({}, t, { notes: emptyNotes(), len: 16, chain: [], chainMenge: [] }); delete x.tl; return x; }), teile: [{ mute: {}, pat: null }], teil: 0, kette: false, masterFx: [] };
    if (!ks.datei) {
      // Ohne Datei: die Werkseinstellung, jede Spur einen Takt lang in der Taktart der Tour.
      const p = Object.assign({}, leer, ks.werte), takt = taktSteps(p.meter ?? this.state.meter), klaenge = ks.klaenge || {};
      return Object.assign(p, { tracks: (p.tracks || this.state.tracks).map(function (t, i) { return t.len === takt && !klaenge[i] ? t : Object.assign({}, t, { len: takt }, klaenge[i] ? { sound: klaenge[i] } : {}); }) });
    }
    return Object.assign(einsetzen(Object.assign({}, this.state, leer) as unknown as Record<string, unknown>, JSON.stringify(ks.datei())) as Aenderung, ks.werte);
  }
  /** Wo das Gerät am Anfang von Kapitel `kap` steht: bei einem gespielten Stand dort, wo die Schritte es hinterlassen,
   * darüber der Ort aus der Tour. */
  tourOrt(def: TourDef, kap: number): Aenderung {
    const ks = def.stand(kap);
    if (!ks) return {};
    return Object.assign({}, ks.gespielt !== undefined ? this.tourGespielt(def, ks.gespielt).ort : null, ks.ort);
  }
  /** Der Stand vor Kapitel `bis`, wenn jeder Schritt ab Kapitel `gespieltAb` erledigt ist (Willi 2026-12-02: Die Tour
   * ändert nie etwas von selbst, jeder Stand folgt aus den Griffen des Nutzers). Gerechnet wird einmal je Tour, auf
   * einem eigenen Gerät ohne Klang: Dort erledigt SKIP Schritt für Schritt, was der Nutzer von Hand tut. */
  tourGespielt(def: TourDef, bis: number): TourBild {
    let bilder = TOUR_BILDER.get(def);
    if (!bilder) {
      bilder = [];
      const ab = def.gespieltAb ?? 0, anfang = def.stand(ab);
      if (!anfang || anfang.gespielt !== undefined) throw new Error('Tour ' + def.id + ': Kapitel ' + ab + ' braucht einen festen Stand');
      const probe: Maschine = new Maschine({
        werk: this.props.werk,
        spurFx: function (i: number) { return spurFxListe(probe.state.tracks[i].sound, i, probe.state.tracks[i].chain || []); },
        einstimmig: function (i: number) { return einstimmig(probe.state.tracks[i].sound, i); },
      });
      // Was am Gerät hängt (Season, eigene Kits und Klänge), steht dort wie hier: Davon hängen die Listen ab.
      probe._faderSofort = true;
      probe.state = Object.assign({}, probe.state, { season: this.state.season, setup: this.state.setup, kits: this.state.kits, eigene: this.state.eigene });
      probe.tourStandSetzen(def, ab, 'hier');
      const bild = function (): TourBild {
        const z = probe.state as unknown as Record<string, unknown>, projekt: Record<string, unknown> = {}, ort: Record<string, unknown> = {};
        for (const f of FELDER) if (f !== 'projId' && f !== 'projName') projekt[f] = z[f];
        for (const f of TOUR_ORT) ort[f] = z[f];
        return { projekt: projekt as Aenderung, ort: ort as Aenderung };
      };
      for (let k = ab; k < def.kapitel.length; k++) {
        for (const s of def.schritte) {
          if (s.kap !== k) continue;
          if (s.beginn) s.beginn(probe);
          if (s.tun && !(s.fertig && s.fertig(probe.state, probe.state))) s.tun(probe);
          probe.stepHaltEnde();
          if (s.verlassen) s.verlassen(probe);
        }
        bilder[k + 1] = bild();
      }
      probe.zeitgeberAus();
      TOUR_BILDER.set(def, bilder);
    }
    const b = bilder[bis];
    if (!b) throw new Error('kein gespielter Stand vor Kapitel ' + bis);
    return b;
  }
  /** Den Stand am Anfang von Kapitel `kap` als Projekt der Tour hinlegen, samt dem Ort des Geräts dort. `wie`: 'neu' =
   * als neues Projekt (das offene schreibt die Speicherung vorher); 'frei' = ebenso, aber ein unberührtes leeres
   * Tour-Projekt wird weiterbenutzt (der allererste Start legt eines an); 'hier' = im offenen Projekt (ein Kapitel der
   * Tour tauscht seinen Inhalt). */
  tourStandSetzen(def: TourDef, kap: number, wie: 'neu' | 'frei' | 'hier') {
    const ks = def.stand(kap), p = this.tourStand(def, kap), st = this.state;
    if (!ks || !p) return;
    const unberuehrt = Object.keys(TOUREN).some(function (k) { return TOUREN[k as TourId].projekt === st.projName; }) && st.teile.length === 1 && st.tracks.every(function (t) { return !t.notes.some(Boolean); });
    const id = wie !== 'hier' && !(wie === 'frei' && unberuehrt) && this.props.neueId ? this.props.neueId() : st.projId;
    this.stepHaltEnde();
    // `teilNr` zählt weiter: Der Klangmotor erfährt den gewählten Teil nur bei einem anderen Projekt oder über diesen
    // Zähler (`befehleAus`, „teilWahl“). Tauscht ein Kapitel den Inhalt des offenen Projekts ('hier'), bliebe er sonst
    // auf dem Teil von vorher: Nach LISTEN spielte er Teil 1, während in Teil 2 gesetzt wurde (Willi, Build 56: die
    // ersten Schellen blieben stumm).
    this.setState(Object.assign({}, p, { projName: def.projekt, projId: id, teilNr: (st.teilNr || 0) + 1, shift: false, cursor: 0, playing: false, rec: false, g: 0, tStart: 0, queued: null, tSel: 0, held: {}, latch: {}, hold: null, okt: {}, stepTon: {}, overlay: null, nameEd: null }, this.tourOrt(def, kap)));
  }
  /** Eine Tour beginnen, am Anfang von Kapitel `kap` (0 = von vorn; sonst Weitermachen): Der Stand des Kapitels liegt als
   * neues Projekt da, und der erste Schritt des Kapitels steht im Feld. */
  tourBeginnen(def: TourDef, kap: number, wie: 'neu' | 'frei' = 'frei') {
    if (kapitelStart(def, kap) < 0 || !def.stand(kap)) return;
    this.tourUhrenAus();
    this.ohneVerlauf(() => {
      this.setState({ tour: null, tourFrage: false, xmasFrage: false, tourWeiterFrage: false, tourNeu: false, overlay: null });
      this.tourStandSetzen(def, kap, wie);
    });
    // Rückgängig-Stufen des vorigen Projekts passen nicht zu diesem.
    this.verlaufLeeren();
    this._tourWeg = [];
    this.tourSchritt(kapitelStart(def, kap), def);
  }
  /** Schritt `i` beginnt; ist er schon erfüllt (z. B. „STOP“, wenn nichts läuft), geht es gleich weiter. Schritte zum
   * Umschauen (`vonHand`) bleiben stehen, bis NEXT gedrückt ist. */
  tourSchritt(i: number, def0?: TourDef) {
    const def = def0 || this.tourDef();
    if (!def) return;
    this._tourIn = true;
    try {
      while (i < def.schritte.length) {
        const s = def.schritte[i];
        if (s.beginn) { const beginn = s.beginn; this.ohneVerlauf(() => beginn(this)); }
        // Die Stelle zum Weitermachen: das Kapitel dieses Schritts (nur Touren mit Weitermachen).
        const ts = this.state.tourStand, da = ts.stelle;
        const merk = def.weiterAb !== null && !(da && da.tour === def.id && da.kap === s.kap && da.laeuft) ? Object.assign({}, ts, { stelle: { tour: def.id, kap: s.kap, laeuft: true } }) : ts;
        this.ohneVerlauf(() => this.setState({ tour: { t: def.id, i: i }, tourKlein: false, tourDunkel: false, tourReif: false, tourStand: merk }));
        this._tourAb = this.state;
        const ok = !!s.fertig && s.fertig(this.state, this._tourAb);
        if (!ok || s.vonHand) {
          // Der Stand, mit dem dieser Tipp beginnt: Dorthin spult BACK zurück.
          (this._tourWeg = this._tourWeg || []).push({ i: i, stand: this.state });
          if (ok) this.ohneVerlauf(() => this.setState({ tour: { t: def.id, i: i, ok: true } }));
          this.tourUhr();
          return;
        }
        if (s.verlassen) { const weg = s.verlassen; this.ohneVerlauf(() => weg(this)); }
        i++;
      }
    } finally { this._tourIn = false; }
    this.tourEnde(true);
  }
  /** Nach jeder Änderung: Steht, was der Schritt verlangt? Dann weiter — bei einem Tipp zum Umschauen leuchtet
   * stattdessen NEXT. */
  tourPruefen() {
    const t = this.state.tour, def = this.tourDef();
    if (!t || !def) return;
    const s = def.schritte[t.i];
    if (!s.fertig || !s.fertig(this.state, this._tourAb || this.state)) return;
    if (s.vonHand) { if (!t.ok) this.tourStill({ tour: Object.assign({}, t, { ok: true }) }); return; }
    this.tourVor(t.i);
  }
  /** Eine Änderung, die nur den Rundgang selbst betrifft: ohne Stufe im Verlauf, ohne erneute Prüfung des Schritts. */
  tourStill(o: Aenderung) { const drin = this._tourIn; this._tourIn = true; try { this.ohneVerlauf(() => this.setState(o)); } finally { this._tourIn = drin; } }
  /** Zeitgeber eines Tipps: der Schatten nach 15 Sekunden ohne richtige Bedienung; NEXT umrandet nach 5 Sekunden
   * (Erklär-Tipp) bzw. 10 (Umschauen). Jeder neue Tipp und BACK setzen sie neu, END hält sie an. */
  tourUhr() {
    const self = this, t = this.state.tour, def = this.tourDef();
    clearTimeout(this._tourT2);
    this.tourUhrDunkel();
    if (!t || !def) return;
    const i = t.i, s = def.schritte[i];
    if (!istZeigen(s) && !s.vonHand) return;
    this._tourT2 = setTimeout(function () { const jetzt = self.state.tour; if (jetzt && jetzt.i === i && !self.state.tourReif) self.tourStill({ tourReif: true }); }, istZeigen(s) ? TOUR_NEXT_ZEIGEN_MS : TOUR_NEXT_SCHAUEN_MS);
  }
  tourUhrDunkel() {
    const self = this, t = this.state.tour;
    clearTimeout(this._tourT1);
    if (!t) return;
    const i = t.i;
    this._tourT1 = setTimeout(function () { const jetzt = self.state.tour; if (jetzt && jetzt.i === i && !self.state.tourDunkel) self.tourStill({ tourDunkel: true }); }, TOUR_DUNKEL_MS);
  }
  tourUhrenAus() { clearTimeout(this._tourT1); clearTimeout(this._tourT2); }
  /** Der Nutzer hat etwas bedient, das der Tipp verlangt: Der Schatten geht weg, die 15 Sekunden beginnen neu. */
  tourRege() {
    if (!this.state.tour) return;
    if (this.state.tourDunkel) this.tourStill({ tourDunkel: false });
    this.tourUhrDunkel();
  }
  /** Der Nutzer hat etwas Gesperrtes gedrückt: Der Schatten kommt sofort und zeigt, was stattdessen dran ist. */
  tourFalsch() { if (this.state.tour && !this.state.tourDunkel) this.tourStill({ tourDunkel: true }); }
  /** Ein Pad, das nur klingen darf (PLAY und CHORD): Es spielt, aber Inhalt und Ort stehen danach wie vorher. */
  tourProbe(fn: () => void) {
    const vor = this.state as unknown as Record<string, unknown>, drin = this._tourIn;
    this._tourIn = true;
    try {
      this.ohneVerlauf(fn);
      const jetzt = this.state as unknown as Record<string, unknown>, o: Record<string, unknown> = {};
      for (const f of [...FELDER, ...TOUR_ORT]) if (jetzt[f] !== vor[f]) o[f] = vor[f];
      if (Object.keys(o).length) this.ohneVerlauf(() => this.setState(o as Aenderung));
    } finally { this._tourIn = drin; }
  }
  /** Den Schritt nach vorn verlassen (still aufräumen) und den nächsten beginnen. */
  tourVor(i: number) {
    const def = this.tourDef();
    if (!def) return;
    this.stepHaltEnde(); // ein Step, der noch liegt, endet mit dem Tipp (FEHLER E2/E3)
    const s = def.schritte[i];
    if (s.verlassen) { const weg = s.verlassen; this._tourIn = true; try { this.ohneVerlauf(() => weg(this)); } finally { this._tourIn = false; } }
    this.tourSchritt(i + 1);
  }
  /** Das Ziel-Pad wurde gedrückt (Schritte ohne sichtbaren Stand, z. B. COPY PART). */
  tourTipp() {
    const t = this.state.tour, def = this.tourDef();
    if (t && def && def.schritte[t.i].tipp && !this._tourIn) this.tourVor(t.i);
  }
  /** NEXT bzw. SKIP: Ist der Schritt noch nicht erledigt, erledigt SKIP ihn für mich (Willi 2026-11-28: sonst fehlten
   * im nächsten Schritt z. B. die Kicks). */
  tourWeiter() {
    const t = this.state.tour, def = this.tourDef();
    if (!t || !def) return;
    const s = def.schritte[t.i], offen = !istZeigen(s) && !t.ok && !(s.fertig && s.fertig(this.state, this._tourAb || this.state));
    if (offen && s.tun) { const tun = s.tun; this._tourIn = true; try { tun(this); } finally { this._tourIn = false; } }
    this.tourVor(t.i);
  }
  /** BACK: der vorige Tipp, und alles steht wieder wie bei diesem Tipp — Ansicht, Funktion, SHIFT und der Inhalt; was
   * seither entstanden ist, ist weg (Willi 2026-11-28: „es soll sich alles zurückspulen“). Läuft oder ruht der Beat
   * anders als damals, schaltet ▶ bzw. REC über den echten Bedienweg um. */
  tourZurueck() {
    const t = this.state.tour, def = this.tourDef(), weg = this._tourWeg || [];
    if (!t || !def || weg.length < 2) return;
    this.stepHaltEnde();
    weg.pop();
    const p = weg[weg.length - 1], damals = p.stand as unknown as Record<string, unknown>, o: Record<string, unknown> = {};
    for (const f of [...FELDER, ...TOUR_ORT]) o[f] = damals[f];
    const drin = this._tourIn;
    this._tourIn = true;
    try {
      this.ohneVerlauf(() => {
        if (!!this.state.playing !== !!p.stand.playing) this.play(false);
        // BACK kann den gewählten Teil und die Teile zurückstellen: `teilNr` sagt es dem Klangmotor (siehe `tourStandSetzen`).
        this.setState(Object.assign(o as Aenderung, { tour: { t: def.id, i: p.i }, tourKlein: false, tourDunkel: false, tourReif: false, teilNr: (this.state.teilNr || 0) + 1, queued: null }));
        if (!!this.state.rec !== !!p.stand.rec) this.recSchalten();
      });
    } finally { this._tourIn = drin; }
    // Rückgängig-Stufen aus der Zeit danach passen nicht mehr zum Stand.
    this.verlaufLeeren();
    this._tourAb = this.state;
    const s = def.schritte[p.i];
    // Die Stelle zum Weitermachen folgt zurück über eine Kapitelgrenze.
    const ts = this.state.tourStand;
    if (ts.stelle && ts.stelle.tour === def.id && ts.stelle.kap !== s.kap) this.tourStill({ tourStand: Object.assign({}, ts, { stelle: { tour: def.id, kap: s.kap, laeuft: true } }) });
    if (s.vonHand && s.fertig && s.fertig(this.state, this._tourAb)) this.tourStill({ tour: { t: def.id, i: p.i, ok: true } });
    this.tourUhr();
  }
  /** Die Tour endet: durchgespielt (`fertig`) oder mit END. Durchgespielt vergisst das Gerät die Stelle zum Weitermachen; nach END bleibt das Kapitel gemerkt. */
  tourEnde(fertig?: boolean) {
    const def = this.tourDef();
    if (!def) return;
    this.stepHaltEnde();
    this.tourUhrenAus();
    const ts = this.state.tourStand, da = ts.stelle && ts.stelle.tour === def.id ? ts.stelle : null;
    const stand: TourStand = !da ? ts : fertig ? { gefragt: ts.gefragt } : Object.assign({}, ts, { stelle: Object.assign({}, da, { laeuft: false }) });
    this.ohneVerlauf(() => this.setState({ tour: null, tourDunkel: false, tourReif: false, tourStand: stand }));
    // Regel 2: Lässt sich die Tour an dieser Stelle fortsetzen, sagt END das.
    if (fertig) this.say('WELL DONE', 'TOUR FINISHED');
    else if (da && this.tourWeiterGeht(da)) this.say('SETUP › TOUR CONTINUES IT', 'TOUR PAUSED');
    else this.say('SETUP › TOUR', 'TOUR ENDED');
  }
  // App (Lauf 8, B4): Jede neue Berührung beginnt eine neue Stufe (App.tsx meldet jedes `pointerdown`). Ausnahmen, die
  // als eine Geste zählen: Pad halten + Rad (die Note wächst) und eine laufende REC-Aufnahme. Eine Stufe entsteht erst
  // mit der ersten Projektänderung der Geste — Tasten, Ansicht, Cursor, Transport legen keine an.
  geste() {
    const st = this.state;
    this.bewertungAbbrechen(); // F5 (W2): jede Berührung beendet die Ruhezeit

    if (st.hold !== null || (st.rec && st.playing && !st.takeAufn)) return; // Lauf 16 (B5): eine Take-Aufnahme ist keine Geste
    if (st.setZug != null) return; // F23: SET halten + Rad ist eine Geste (ein Schritt ZURÜCK)
    this._stufe = null;
  }
  verlaufMerken(alt: Stand, o: Aenderung) {
    if (this._ohneVerlauf) return;
    // Anderes Projekt (NEU, LADEN): leerer Verlauf.
    if ('projId' in o && o.projId !== alt.projId) { this.verlaufLeeren(); return; }
    // Teilwechsel ist Transport (Tipp im Stand, Wechsel am Taktende durch den Motor) und legt keine Stufe an — außer
    // derselbe Zustandsschritt ändert noch etwas anderes am Projekt (Gegenprüfung Lauf 8, Befund 3).
    let felder: readonly (typeof FELDER)[number][] = FELDER;
    // Ändert sich dabei die Zahl der Teile (TEIL LÖSCHEN am letzten Teil), ist es keine reine Wahl (Gegenprüfung
    // Lauf 9, Befund 4).
    if ('teil' in o && o.teil !== alt.teil && !('teile' in o && o.teile && o.teile.length !== alt.teile.length)) {
      felder = FELDER.filter(function (f) { return f !== 'teil' && f !== 'tracks' && f !== 'teile'; });
    }
    // Der NEU-Assistent setzt das Tempo schon unterwegs; am Ende kommt ein neues Projekt, ein Abbruch stellt es
    // wieder her (speicherung.ts) — keine Stufe.
    if (imAssistenten(alt) || imAssistenten(this.state)) return;
    if (this._stufe) return;
    const geaendert = felder.some(function (f) { return f in o && o[f] !== alt[f]; });
    if (!geaendert) return;
    this._verlauf = this._verlauf || [];
    // Während REC + PLAY ist die ganze Aufnahme eine Stufe (Gegenprüfung Befund 4: sonst hieß sie nach dem ersten Regler).
    this._stufe = { stand: standVon(alt), was: alt.rec && alt.playing && !alt.takeAufn ? 'RECORDING' : null };
    this._verlauf.push(this._stufe);
    if (this._verlauf.length > VERLAUF_STUFEN) this._verlauf.shift();
  }
  // Die gelöschten Takes gehören zum Projekt: Eine Kopie (SPEICHERN ALS) hat dieselben Kennungen, und Rückgängig im
  // Original dürfte deren Dateien sonst nicht löschen (Prüfung nach Build 34, P1).
  verlaufLeeren() { this._verlauf = []; this._stufe = null; this._takesWeg = null; }
  // Lauf 10 (B25): Motorfader — eine Stellung je FADER_MS Richtung `ziel`, je Stellung eine Raste (`props.raste`); die
  // Regler-Seite folgt dem Schieber, wie an einem echten Gerät mit motorisiertem Seiten-Schieber. Hält ein Finger den
  // Schieber, bleibt er stehen; von Hand bewegt, endet die Fahrt.
  // Lauf 13 (B40, Regel B9): Während der Fahrt surrt ein Autofokus-Motor (`props.motor(an)`), die Rasten bleiben.
  seiteFahren(ziel: string) {
    const self = this;
    clearTimeout(this._fT);
    this._fZiel = ziel;
    // Das Rechengerät der Tour wartet nicht auf die Fahrt: Der Schieber steht sofort am Ziel.
    if (this._faderSofort) { if (PAGES_FIXED.indexOf(ziel) >= 0 && PAGES_FIXED.indexOf(this.state.page) >= 0 && this.state.page !== ziel && !this.state.seiteGehalten) this.setState({ page: ziel }); return; }
    const schritt = function () {
      const st = self.state, a = PAGES_FIXED.indexOf(st.page), b = PAGES_FIXED.indexOf(ziel);
      if (st.seiteGehalten || a < 0 || b < 0 || a === b) { self.motorLaeuft(false); return; }
      self.motorLaeuft(true);
      self.setState({ page: PAGES_FIXED[a + (b > a ? 1 : -1)] });
      if (self.props.raste) self.props.raste();
      if (a + (b > a ? 1 : -1) !== b) self._fT = setTimeout(schritt, FADER_MS);
      else self.motorLaeuft(false);
    };
    if (this.state.seiteGehalten) { this._fZiel = null; this.motorLaeuft(false); return; } // der Finger hält ihn: kein Ziel
    this._fT = setTimeout(schritt, FADER_MS);
  }
  motorLaeuft(an: boolean) {
    if (!!this._motorAn === an) return;
    this._motorAn = an;
    if (this.props.motor) this.props.motor(an);
  }
  /** Alle Zeitgeber aus: Dieses Gerät wird nicht mehr gebraucht (das Rechengerät der Tour). */
  zeitgeberAus() { for (const t of [this._nT, this._t, this._vT, this._fT, this._bewT, this._tourT1, this._tourT2]) clearTimeout(t); this.stepHaltEnde(); }
  seiteVonHand(page: string) { clearTimeout(this._fT); this._fZiel = null; this.motorLaeuft(false); this.setState({ page: page, recSeite: false /* Lauf 18 (R1) */ }); }
  // Abschluss-Prüfung Lauf 10, Befunde 1, 2, 9: Die Seite, die eine Funktion „zuletzt offen“ hatte — mitten in einer Fahrt
  // ihr Ziel, nicht die Zwischenstellung; in PROJEKT/SETUP (dort steht der Schieber auf deren MODUS) bleibt der gemerkte
  // Wert der Funktion stehen.
  seiteDerFunktion(st: Stand): string | null {
    if (st.view === 'projekt' || st.view === 'setup') return (st.seiten || {})[st.padMode] || null;
    return this._fZiel && PAGES_FIXED.indexOf(this._fZiel) >= 0 && st.page !== this._fZiel ? this._fZiel : st.page;
  }
  // Ziel des Faders für Funktion `m`: MODUS bei eigener MODUS-Seite, sonst die gemerkte; ein gemerktes MODUS ohne Regler
  // und der erste Besuch von einem leeren MODUS aus → KLANG.
  seiteFuer(m: string, seiten: Record<string, string>, jetzt?: string | null) {
    if (FADER_MODUS.indexOf(m) >= 0) return 'modus';
    const z = seiten[m] || jetzt || 'klang';
    return z === 'modus' && !MODUS_OF[m] ? 'klang' : z;
  }
  // Lauf 10 (B18, Willi): Bedienzustand aus der Geräte-Datei — jeder Wert geprüft und begrenzt (unbekannte Funktion →
  // SPIEL, Spur 1–16, Cursor höchstens bis zum Ende der gewählten Spur). Wie ein Gerät, das man ausschaltet: offene
  // Listen, Nachfragen und die Namenseingabe sind zu (eine Liste der Funktion — SOUND, SPUR-FX, MASTER — bleibt
  // geschlossen, bis man sie mit der Taste öffnet).
  bedienungSetzen(roh: unknown) {
    // Die Form ist nur die Erwartung; jeder Wert wird darunter geprüft.
    const b = (roh && typeof roh === 'object' ? roh : {}) as { padMode?: string; sel?: number; view?: string; page?: string; cursor?: number; seiten?: Record<string, string>; okt?: Record<string, number> }, st = this.state;
    const ganz = function (x: unknown, lo: number, hi: number, vor: number): number { return typeof x === 'number' && isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : vor; };
    const mode = b.padMode && keyOfMode(b.padMode) ? b.padMode : 'spiel', sel = ganz(b.sel, 0, 15, st.sel);
    const seiten: Record<string, string> = {};
    if (b.seiten && typeof b.seiten === 'object') Object.entries(b.seiten).forEach(function ([k, s]) { if (keyOfMode(k) && PAGES_FIXED.indexOf(s) >= 0) seiten[k] = s; });
    const okt: Record<number, number> = {};
    if (b.okt && typeof b.okt === 'object') Object.entries(b.okt).forEach(function ([k, o]) { const i = Number(k); if (Number.isInteger(i) && i >= 0 && i < 16 && Number.isInteger(o) && Math.abs(o) <= OKT_MAX && o !== 0) okt[i] = o; });
    this.setState({
      padMode: mode, shift: KEY_MODES[keyOfMode(mode) as string][1] === mode, sel: sel,
      view: b.view && VIEWS.indexOf(b.view) >= 0 ? b.view : 'spur', page: b.page && PAGES_FIXED.indexOf(b.page) >= 0 ? b.page : 'klang',
      cursor: ganz(b.cursor, 0, Math.min(stepGrenze(st.meter), st.tracks[sel].len) - 1, 0), seiten: seiten, okt: okt,
      overlay: null, ovHide: true, nameEd: null, newConfirm: false, projFrage: null, resetConfirm: false, teilFrage: false, formFrage: false, eigenFrage: null, kitLoesch: null, kitFrage: null, sampleLoesch: null, hold: null, seiteGehalten: false
    });
  }
  // Lauf 10 (B19): Rad oder ◀ ▶ in SOUND bzw. KIT · SAMPLE WÄHLEN — der markierte Eintrag klingt, sobald das Rad
  // VORHOER_MS stehen bleibt; jede weitere Bewegung verschiebt das. Was markiert ist, sagt `renderVals` (eine Quelle).
  // Abschluss-Prüfung Lauf 10, Befund 7: Es klingt nur, wenn derselbe Eintrag noch markiert ist (ein Kategorie- oder
  // Ordnerwechsel dazwischen spielt nichts).
  // F17 (Regel 14): Läuft der Beat, spielt die Spur den Klang, auf dem das Rad stehen bleibt, gleich im Muster mit
  // (`mithoer`); SET übernimmt ihn, alles andere lässt den alten wieder gelten (zentral in `setState`). Im Stand wird
  // wie bisher kurz angespielt.
  vorhoerenPlanen() {
    const self = this, geplant = this.renderVals().vorhoerName;
    clearTimeout(this._vT);
    this._vT = setTimeout(function () {
      const n = self.renderVals().vorhoerName;
      if (!n || n !== geplant) return;
      if (self.state.playing) { self.setState({ mithoer: { spur: self.state.sel, sound: n } }); return; }
      if (self.props.klangVorhoeren) self.props.klangVorhoeren(n, self.state.sel);
    }, VORHOER_MS);
  }
  // Lauf 15 (B33): Aktionen in SOUND › SAMPLE (Regeln 3–13); `e` = markierte Zeile der Liste.
  sampleAktion(a: string, e?: Klangzeile | null) {
    const self = this;
    if (a === 'RECORD') { this.sampleAufnehmen(); return; }
    // Während einer Aufnahme bleiben die übrigen Aktionen ohne Wirkung (★ wie am SP-404: erst beenden).
    if (this.state.aufnahme) { this.say('STOP FIRST', 'RECORD'); return; }
    // Jede andere Aktion bricht die LÖSCHEN-Nachfrage ab (FEHLER E3).
    if (a !== 'DELETE' && this.state.sampleLoesch) this.setState({ sampleLoesch: null });
    // Lauf 16 (B34, Regel 1): VOCALS macht die gewählte Spur zur Vocals-Spur, sofort 8 Takte lang (im laufenden Teil).
    // Ein anderer Klang über SOUND macht sie wieder normal; ihre Takes bleiben im Projekt.
    if (a === 'VOCALS') {
      const ti = this.state.sel, L = 8 * taktSteps(this.state.meter);
      this.updTrack(ti, function (t) { t.sound = VOCALS; t.len = L; });
      this.say('8 BARS · REC RECORDS', String(ti + 1).padStart(2, '0') + ' VOCALS');
      return;
    }
    const x = e && e.sample ? e.sample : null;
    if (a === 'TYPE' || a === 'NAME' || a === 'DELETE') {
      if (!x) { this.say('NO SAMPLE', a); return; }
      if (a === 'TYPE') {
        // Regel 11 (★ Vorbild MPC „Program Type“ Drum/Keygroup): SCHLAG ⇄ MELODIE; der Grundton bleibt der gemessene
        // bzw. eingestellte (Regler 1). Die Spurart folgt an einer Stelle (musik.ts `sampleKennung` → `spurArt`).
        this.sampleAendern(Object.assign({}, x, { art: x.art === 'melodie' ? 'schlag' : 'melodie' }));
        this.say(x.art === 'melodie' ? 'ONE-SHOT' : 'MELODIC · ' + tonName(x.grundton).join(''), x.name);
        return;
      }
      if (a === 'NAME') {
        // Regel 13: umbenennen (Rad = Zeichen, FERTIG); die ID bleibt.
        this.setState({ overlay: 'name', nameEd: { chars: (x.name + LEERER_NAME).slice(0, 12).split(''), pos: Math.min(11, x.name.length), mode: 'sample', sample: x.id } });
        return;
      }
      // LÖSCHEN (Regel 13, FEHLER E5): nur nach „NOCHMAL SET · LÖSCHEN?“; die Frage nennt, wie viele Projekte und Kits es
      // benutzen. Die Zahl der Projekte liest die Speicherung aus der Ablage (Riegel: die Frage gilt dem markierten Sample).
      const frage: SampleFrage = { id: x.id, n: null };
      this.setState({ sampleLoesch: frage });
      const kits = (this.state.kits || []).filter(function (k) { return (k.slots || []).some(function (sl) { return sl && sl.sound === sampleSound(x.id); }); }).length;
      // Gegenprüfung Befund 11: auch mit FORMEN gespeicherte eigene Klänge aus diesem Sample (sie wären danach still).
      const eig = (this.state.eigene || []).filter(function (k) { return k.sound === sampleSound(x.id); }).length;
      const zeigen = function (proj: number) {
        const jetzt = self.state.sampleLoesch;
        if (!jetzt || jetzt.id !== x.id) return;
        self.setState({ sampleLoesch: Object.assign({}, jetzt, { n: { p: proj, k: kits, e: eig } }) });
        const wo = proj || kits || eig ? [proj ? proj + (proj === 1 ? ' PROJECT' : ' PROJECTS') : '', kits ? kits + (kits === 1 ? ' KIT' : ' KITS') : '', eig ? eig + ' USER' : ''].filter(Boolean).join(' · ') : 'NOT USED';
        self.say('PRESS SET AGAIN · DELETE?', x.name + ' · ' + wo);
      };
      Promise.resolve().then(function () { return self.props.sampleNutzung ? self.props.sampleNutzung(x.id) : 0; }).then(zeigen, function () { zeigen(0); });
      return;
    }
    if (a === 'RESAMPLE') {
      // Regel 10 (Vorbild SP-404/MPC „Resample“): ein Durchlauf des laufenden Teils, wie er klingt (über den Export-Weg,
      // ohne Bediengeräusche), als Sample in SAMPLE — nicht auf eine Spur (sie könnte Teil des Beats sein). Riegel (E10).
      if (this._resample) return;
      const resample = this.props.resample;
      if (!resample) { this.say('IPHONE ONLY', a); return; }
      this._resample = true;
      const teil = this.state.teil, rname = this.nameVorschlag('RESAMPLE');
      this.setState({ toast: { l: a, v: 'RENDERING …' } });
      Promise.resolve().then(function () { return resample(teil, rname); }).then(function (info) {
        self.sampleNeu(info, 'PART ' + (teil + 1) + ' · RESAMPLE');
      }, function (err) { self.say(String(err).indexOf('SILENT') >= 0 ? 'NOTHING TO HEAR' : 'FAILED', a); })
        .finally(function () { self._resample = false; });
      return;
    }
    if (a === 'IMPORT') {
      // Regel 9: Dateien-App, die Datei wird zum Sample (nach 30 s abgeschnitten, das Display sagt es). Riegel vor dem
      // ersten await (FEHLER E10): ein zweiter Tipp, solange der Dialog offen ist, öffnet keinen zweiten.
      // Gegenprüfung Befund 8: Der Riegel hält IMPORT_FRIST_MS; ein Tipp danach öffnet den Dialog neu (die App ersetzt einen
      // nie beendeten Dialog), die Antwort des alten zählt dann nicht mehr.
      if (this._import && Date.now() - this._import < IMPORT_FRIST_MS) return;
      const importieren = this.props.sampleImportieren;
      if (!importieren) { this.say('IPHONE ONLY', a); return; }
      const inr = (this._importNr = (this._importNr || 0) + 1);
      this._import = Date.now();
      this.setState({ toast: { l: a, v: 'FILES …' } });
      Promise.resolve().then(function () { return importieren(); }).then(function (r) {
        if (self._importNr !== inr) return;
        if (!r) { self.say('CANCELLED', a); return; }
        // F21 (Regel 11): Das Display meldet, wie viele angekommen sind (und was abgeschnitten, unlesbar, zu viel war).
        const n = r.infos.length, rest = [r.abgeschnitten ? r.abgeschnitten + ' CUT AT 30 S' : '', r.fehler ? r.fehler + ' UNREADABLE' : '', r.zuviel ? 'FIRST 200' : ''].filter(Boolean).join(' · ');
        if (!n) { self.say(r.fehler ? 'CAN\'T READ' : 'NO AUDIO FILES', a); return; }
        if (n === 1 && !r.fehler && !r.zuviel) self.sampleNeu(r.infos, r.abgeschnitten ? 'CUT AT 30 S' : 'IMPORTED');
        else self.sampleNeu(r.infos, 'IMPORTED' + (rest ? ' · ' + rest : ''), n === 1 ? '1 SAMPLE' : n + ' SAMPLES');
      }, function (err) { if (self._importNr === inr) self.say(String(err).indexOf('IPHONE ONLY') >= 0 ? 'IPHONE ONLY' : 'CAN\'T READ', a); })
        .finally(function () { if (self._importNr === inr) self._import = 0; });
      return;
    }
    this.say('NEXT', a);
  }
  // Lauf 15 (B33): ein neues Sample (IMPORTIEREN, AUFNEHMEN, RESAMPLE) steht vorn in der Liste — es liegt schon auf der
  // Platte (die App schreibt es, bevor sie es meldet). Ist SOUND › SAMPLE noch offen, wird es markiert.
  // F21: Mehrere neue (ein IMPORT) stehen in der Reihenfolge der Wahl; ihre Gruppe geht auf, das erste ist markiert.
  sampleNeu(neu: SampleInfo | SampleInfo[], meldung: string, wert?: string) {
    const liste = Array.isArray(neu) ? neu : [neu], info = liste[0], ids = liste.map(function (x) { return x.id; });
    const st = this.state, samples = liste.concat((st.samples || []).filter(function (x) { return ids.indexOf(x.id) < 0; }));
    const p: Aenderung = { samples: samples, sampleGruppe: gruppeVon(info) };
    if (st.padMode === 'sound' && CATS[st.cat] === 'SAMPLE') {
      const zeilen = ordnerVon(Object.assign({}, st, p), st.cat)[0].eintraege;
      Object.assign(p, { ordner: 0, sel2: Math.max(0, zeilen.findIndex(function (e) { return !!e.sample && e.sample.id === info.id; })), ovHide: false });
    }
    this.setState(p);
    this.say(wert || info.name, meldung);
  }
  // Lauf 15 (B33): Art, Grundton oder Name eines Samples ändern — Zustand und Ablage im selben Zug (FEHLER E14).
  sampleAendern(neu: SampleInfo) {
    this.setState({ samples: (this.state.samples || []).map(function (x) { return x.id === neu.id ? neu : x; }) });
    if (this.props.sampleSchreiben) this.props.sampleSchreiben(neu);
  }
  // LÖSCHEN, zweiter Schritt (nur SET nach der Nachfrage, E5): Beschreibung und Audiodatei weg; Spuren und Kits, die es
  // spielten, sind danach still („SAMPLE FEHLT“, T1).
  sampleLoeschen(x: SampleInfo) {
    const st = this.state, rest = (st.samples || []).filter(function (y) { return y.id !== x.id; });
    // F21: Die Markierung bleibt an ihrer Stelle, sofern dort noch ein Sample steht (sonst das erste der offenen Gruppe).
    const zeilen = ordnerVon(Object.assign({}, st, { samples: rest }), CATS.indexOf('SAMPLE'))[0].eintraege, bleibt = Math.max(0, Math.min(st.sel2, zeilen.length - 1));
    this.setState({ samples: rest, sampleLoesch: null, sel2: zeilen[bleibt] && zeilen[bleibt].sample ? bleibt : ersterKlang(zeilen) });
    if (this.props.sampleLoeschen) this.props.sampleLoeschen(x.id);
    this.say(x.name, 'DELETED');
  }
  // Lauf 15 (B33, Regeln 3–8; Vorbild SP-404 „Sampling mit Threshold“): AUFNEHMEN startet BEREIT (Pegel, Mikro), die
  // Aufnahme beginnt bei der Schwelle (Regler 1). Erneut AUFNEHMEN oder SET beendet, nach 30 s endet sie von selbst,
  // ein Funktions- oder App-Wechsel verwirft. Eine Quelle: `state.aufnahme` (null = keine), Phasen start → bereit →
  // laeuft → rechnet; `_aufnNr` zählt Starts, damit eine späte Antwort einer verworfenen Aufnahme nichts mehr tut.
  sampleAufnehmen() {
    const st = this.state, a = st.aufnahme, self = this;
    if (a && (a.phase === 'bereit' || a.phase === 'laeuft')) { this.aufnahmeEnde(true); return; }
    if (a) return; // Riegel (E10): startet oder rechnet gerade
    const starten = this.props.aufnahmeStarten;
    if (!starten) { this.say('IPHONE ONLY', 'RECORD'); return; }
    // `nr` = Lauf-Nummer auch in der App (Gegenprüfung Befund 9): Beenden trifft nur genau diese Aufnahme.
    const nr = (this._aufnNr = (this._aufnNr || 0) + 1);
    this.setState({ aufnahme: { phase: 'start', mikro: '', pegel: -90, sek: 0, nr: nr }, ovHide: false, toast: null });
    Promise.resolve().then(function () { return starten(self.state.schwelle, nr); }).then(function (mikro) {
      // Inzwischen verworfen (Funktionswechsel, während iOS nach dem Mikro fragte): die gestartete gleich wieder beenden.
      if (self._aufnNr !== nr || !self.state.aufnahme) { if (self.props.aufnahmeBeenden) self.props.aufnahmeBeenden(false, '', nr); return; }
      self.setState({ aufnahme: Object.assign({}, self.state.aufnahme, { phase: 'bereit', mikro: mikro }) });
    }, function (err) {
      if (self._aufnNr !== nr) return;
      self.setState({ aufnahme: null });
      // Regel 8: abgelehnt → „MIKRO AUS · EINSTELLUNGEN“ (dort schaltet man es wieder ein).
      if (String(err).indexOf('MIC OFF') >= 0) self.say('SETTINGS', 'MIC OFF'); else self.say('ERROR', 'RECORD');
    });
  }
  // Stand aus der App (jedes Bild, solange BEREIT oder LÄUFT): Pegel, Zeit, Mikro; „fertig“ = 30 s erreicht → behalten;
  // mit Fehler (Mikro weg) → verwerfen mit Meldung.
  aufnahmeStand(s: { phase: string; pegel_db: number; sekunden: number; mikro: string; fehler: string | null } | null) {
    const a = this.state.aufnahme;
    if (!a || (a.phase !== 'bereit' && a.phase !== 'laeuft')) return;
    if (!s) { this.setState({ aufnahme: null }); return; }
    if (s.phase === 'fertig') {
      if (s.fehler) { this.aufnahmeEnde(false); this.say(s.fehler, 'RECORD'); return; }
      this.aufnahmeEnde(true); return;
    }
    if (s.phase === a.phase && s.pegel_db === a.pegel && s.sekunden === a.sek && (s.mikro || a.mikro) === a.mikro) return; // nichts Neues: nicht neu zeichnen
    this.setState({ aufnahme: Object.assign({}, a, { phase: s.phase, pegel: s.pegel_db, sek: s.sekunden, mikro: s.mikro || a.mikro }) });
  }
  // Namensvorschlag „AUFN 01“ bzw. „RESAMPLE 01“, hochzählend über die vorhandenen Namen.
  nameVorschlag(praefix: string) {
    let n = 0; const muster = new RegExp('^' + praefix + ' (\\d+)$');
    (this.state.samples || []).forEach(function (x) { const m = muster.exec(x.name); if (m) n = Math.max(n, Number(m[1])); });
    return praefix + ' ' + String(n + 1).padStart(2, '0');
  }
  // Ende: behalten → Stille weg, normalisiert, als Sample angelegt (App), auf die gewählte Spur gelegt (eigene
  // Rückgängig-Stufe, SHIFT + SET nimmt sie zurück) und Namenseingabe mit dem Vorschlag. Verwerfen → nichts bleibt.
  aufnahmeEnde(behalten: boolean) {
    const a = this.state.aufnahme, self = this;
    if (!a || a.phase === 'rechnet') return;
    const nr = (this._aufnNr = (this._aufnNr || 0) + 1), lauf = a.nr;
    if (!behalten || a.phase === 'start') {
      this.setState({ aufnahme: null });
      if (this.props.aufnahmeBeenden) Promise.resolve(this.props.aufnahmeBeenden(false, '', lauf)).catch(function () { /* nichts zu retten */ });
      return;
    }
    // Prüfung nach Build 34 (P2): Das Sample gehört auf die Spur des Teils, in dem die Aufnahme endete — auch wenn die
    // Kette während des Rechnens weiterschaltet; in einem anderen Projekt bleibt es nur in der Sample-Liste.
    const name = this.nameVorschlag('REC'), spur = this.state.sel, teil = this.state.teil, proj = this.state.projId;
    this.setState({ aufnahme: Object.assign({}, a, { phase: 'rechnet' }) });
    Promise.resolve().then(function () { return self.props.aufnahmeBeenden!(true, name, lauf); /* fehlt er, meldet der Fehlerweg unten ERROR */ }).then(function (info) {
      if (self._aufnNr === nr) self.setState({ aufnahme: null });
      if (!info) { self.say('NOTHING RECORDED', 'RECORD'); return; }
      self.sampleNeu(info, 'RECORDED');
      self._stufe = null;
      const jetzt = self.state;
      if (jetzt.projId !== proj) return;
      if (jetzt.teil === teil) self.updTrack(spur, function (t) { t.sound = sampleSound(info.id); });
      else if (jetzt.teile[teil] && jetzt.teile[teil].pat) {
        const teile = jetzt.teile.slice(), pat = (teile[teil].pat as TeilSpur[]).slice();
        pat[spur] = Object.assign({}, pat[spur], { sound: sampleSound(info.id) });
        teile[teil] = Object.assign({}, teile[teil], { pat: pat });
        self.setState({ teile: teile });
      } else return;
      self.hinweis('SAMPLE ' + info.name);
      self._stufe = null;
      const st = self.state;
      if (st.padMode === 'sound' && CATS[st.cat] === 'SAMPLE' && st.view === 'spur') {
        self.setState({ overlay: 'name', nameEd: { chars: (info.name + LEERER_NAME).slice(0, 12).split(''), pos: 0, mode: 'sample', sample: info.id } });
      }
    }, function (err) {
      if (self._aufnNr === nr) self.setState({ aufnahme: null });
      self.say(String(err).indexOf('TOO QUIET') >= 0 ? 'TOO QUIET' : 'ERROR', 'RECORD');
    });
  }
  // Name der laufenden Stufe, wo ihn die Bedienung kennt (Reglername); sonst beschreibt `beschreiben` die Änderung.
  hinweis(was: string) { if (this._stufe && !this._stufe.was) this._stufe.was = was; }
  // Systemkorrekturen (z. B. Abbruch des NEU-Assistenten stellt das Tempo wieder her) legen keine Stufe an.
  ohneVerlauf(fn: () => void) { this._ohneVerlauf = true; try { fn(); } finally { this._ohneVerlauf = false; } }
  zurueck() {
    // Stufen ohne Wirkung (z. B. zweimal TAKT LEEREN) überspringen (Gegenprüfung Befund 5).
    const jetzt = JSON.stringify(standVon(this.state)); let stufe: Stufe | undefined;
    do stufe = (this._verlauf || []).pop(); while (stufe && JSON.stringify(stufe.stand) === jetzt);
    this._stufe = null;
    if (!stufe) { this.say('NOTHING TO UNDO', 'HISTORY EMPTY'); return; }
    const self = this, was = stufe.was || beschreiben(stufe.stand, standVon(this.state));
    const zurueckSt = standSetzen(stufe.stand, self.state);
    // Lauf 16 (Regel 9): Ein gelöschter Take ist endgültig weg (die Nachfrage ist der Schutz, wie SAMPLE › LÖSCHEN);
    // eine ältere Stufe bringt ihn nicht zurück.
    if (zurueckSt.teile && this._takesWeg) zurueckSt.teile = ohneTakes(zurueckSt.teile, this._takesWeg);
    // Gegenprüfung B5: Ein Take, den Rückgängig wegnimmt, ist neuer als jede ältere Stufe (es gibt kein Wiederholen) — seine
    // Datei geht weg und er kommt nicht wieder.
    if (zurueckSt.teile) {
      const bleiben = takeVerweise({ teile: zurueckSt.teile });
      takeVerweise(this.state).forEach(function (id) {
        if (bleiben.has(id)) return;
        self._takesWeg = self._takesWeg || {}; self._takesWeg[id] = true;
        if (self.props.takeLoeschen) self.props.takeLoeschen(self.state.projId, id);
      });
    }
    this.ohneVerlauf(function () { self.setState(Object.assign(zurueckSt, { hold: null })); });
    this.say(was, 'UNDO');
  }
  // App (Lauf 9): Zustands-Teil für den Wechsel zu Teil `neu` — der laufende legt sein Muster in `teile` ab, der neue
  // holt seines nach `tracks`.
  teilPatch(neu: number, st0?: Stand): Aenderung {
    const st = st0 || this.state, alt = st.teil;
    if (neu === alt) return { teil: neu };
    const teile = st.teile.slice();
    teile[alt] = Object.assign({}, teile[alt], { pat: musterVon(st.tracks) });
    const p = teile[neu].pat || leeresMuster(st.tracks, taktSteps(st.meter));
    const tracks = st.tracks.map(function (t, i) { return teilSpurIn(t, p[i]); });
    teile[neu] = Object.assign({}, teile[neu], { pat: null });
    return { teile: teile, tracks: tracks, teil: neu, tSel: neu };
  }
  // Muster eines Teils (laufender aus `tracks`), für Kopieren und die Anzeige.
  teilMuster(t: number, st0?: Stand): TeilSpur[] { const st = st0 || this.state; return t === st.teil ? musterVon(st.tracks) : (st.teile[t].pat || leeresMuster(st.tracks, taktSteps(st.meter))); }
  // Länge eines Teils in Sechzehnteln (eine Quelle mit dem Motor, `musik.ts`).
  teilLaenge(t: number, st0?: Stand) { const st = st0 || this.state; return teilSechzehntel(this.teilMuster(t, st), taktSteps(st.meter)); }
  // Lauf 9, T14 (G10): TAKTART wechseln. Höchstens 8 Takte je Spur — längere Spuren werden gekürzt (in allen Teilen;
  // die Noten dahinter bleiben gespeichert, klingen aber nicht).
  taktartSetzen(meter: number) {
    const st = this.state, max = stepGrenze(meter), alt = taktSteps(st.meter), neu = taktSteps(meter);
    // Eine leere Spur, die genau einen Takt lang ist, bleibt einen Takt lang (16 Steps in 4/4, 12 in 3/4 und 6/8): Ein
    // neues Projekt hätte nach dem Wechsel auf 6/8 sonst Spuren von 1⅓ Takten (Willi 2026-12-02, Weihnachts-Tour).
    // Spuren mit Noten oder Reglerbewegungen behalten ihre Länge und werden nur am Höchstmaß gekürzt, wie bisher.
    const kurz = function <P extends TeilSpur>(p: P): P {
      const leer = !p.notes.some(Boolean) && !(p.tl && Object.keys(p.tl).length);
      const len = leer && p.len === alt ? neu : Math.min(p.len, max);
      return len !== p.len ? Object.assign({}, p, { len: len }) : p;
    };
    this.setState({ meter: meter, cursor: Math.min(st.cursor, max - 1), tracks: st.tracks.map(kurz), teile: st.teile.map(function (x) { return x.pat ? Object.assign({}, x, { pat: x.pat.map(kurz) }) : x; }) });
  }
  // F22 (Regeln 4, 5; Vorbild Elektron: Trig halten = Step wählen): Ein Step-Pad liegt. Bleibt es STEP_HALTEN_MS liegen,
  // ist der Step gewählt (Cursor, TIMING/LOCK/NOTE wirken auf ihn) und nichts wird gesetzt; sonst entscheidet das
  // Loslassen. Ein zweites Pad löst das erste ab (es setzt dann nichts mehr).
  stepDruck(idx: number) {
    const self = this; this.stepHaltEnde();
    const h = { idx: idx, gewaehlt: false, t: setTimeout(function () { if (self._stepHalt !== h) return; h.gewaehlt = true; self.setState({ cursor: idx, stepHalt: idx }); }, STEP_HALTEN_MS) };
    this._stepHalt = h;
  }
  /** Loslassen: kurz getippt = setzen (mit Ton `m`, klingt einmal) bzw. löschen; gehalten = nichts weiter. */
  stepLos(idx: number, m: number) {
    const h = this._stepHalt;
    if (!h || h.idx !== idx) return;
    this.stepHaltEnde();
    if (h.gewaehlt) return;
    const st = this.state, ti = st.sel, t = st.tracks[ti], own = owners(t.notes), o = own[idx];
    if (o === idx) { this.delNote(ti, idx); return; }
    // Mitten in einer langen Note beginnt hier ein neuer Schlag; die alte endet davor (wie ein Ton in PLAY, Willi 2026-10-29).
    const len = o !== undefined ? o + (t.notes[o] as Note).len - idx : 1;
    this.putNote(ti, idx, { toene: [m], len: len, akk: null });
    if (this.props.vorhoeren) this.props.vorhoeren(ti, m, 0, artVon(t.sound, ti) === 'schlag' ? 0 : len);
  }
  /** Das Halten endet auf jedem Weg (Loslassen, anderes Pad, Funktionswechsel; FEHLER E2/E3). */
  stepHaltEnde() {
    if (this._stepHalt) { clearTimeout(this._stepHalt.t); this._stepHalt = null; }
    if (this.state && this.state.stepHalt != null) this.setState({ stepHalt: null });
  }
  // F28 (Regel 3; Vorbild Elektron: Trig halten und NOTE drehen, Novation Circuit: Step halten und Ton wählen): Liegt ein
  // Step einer melodischen Spur, wählt das Rad einen der 14 Töne der PLAY-Pads (Platz `k`, Oktave der Spur). Beginnt auf
  // dem Step eine Note, bekommt sie den Ton (mehrere Töne rücken gemeinsam um denselben Abstand) und klingt an; in jedem
  // Fall setzt der nächste Tipp diesen Ton.
  stepTonDrehen(k: number) {
    const st = this.state, ti = st.sel, idx = st.stepHalt;
    if (idx == null) return;
    k = Math.max(0, Math.min(13, k));
    const m = Math.max(0, Math.min(127, padTon(k, st.root, st.scale) + 12 * oktaveVon(st, ti)));
    const x = Object.assign({}, st.stepTon); x[ti] = k;
    const n = st.tracks[ti].notes[idx];
    if (n && n.toene.length && n.toene[0] !== m) {
      const d = m - n.toene[0];
      this.updTrack(ti, function (t) { const ns = t.notes.slice(); ns[idx] = Object.assign({}, n, { toene: n.toene.map(function (q) { return Math.max(0, Math.min(127, q + d)); }), akk: null }); t.notes = ns; });
    }
    if ((st.stepTon || {})[ti] !== k) this.setState({ stepTon: x });
    if (this.props.vorhoeren) this.props.vorhoeren(ti, m, 0, n ? n.len : 1);
  }
  // F23 (Willi 2026-11-30, aus einem Reddit-Kommentar; Vorbild MPC ERASE): In der Ansicht TRACK löscht das Rad bei
  // gehaltenem SET jede Note der gewählten Spur, über die der Cursor fährt — mit allen Tönen und ganz, auch wenn nur
  // ihre Mitte überfahren wird; der Step, auf dem SET gedrückt wurde, gehört dazu. Beide Richtungen, zurückdrehen holt
  // nichts wieder. Der Zug beginnt mit SET (`anzeige.ts`, toggle) und ist bis zum Loslassen ein Schritt ZURÜCK.
  setZugDrehen(v: number) {
    const st = this.state, z = st.setZug, ti = st.sel;
    if (z == null) return;
    v = Math.max(0, Math.min(stepGrenze(st.meter) - 1, v));
    const own = owners(st.tracks[ti].notes), weg: number[] = [];
    for (let i = Math.min(st.cursor, v); i <= Math.max(st.cursor, v); i++) { const o = own[i]; if (o !== undefined && weg.indexOf(o) < 0) weg.push(o); }
    if (weg.length) this.updTrack(ti, function (t) { const n = t.notes.slice(); weg.forEach(function (s) { n[s] = null; }); t.notes = n; });
    this._setZugGedreht = true;
    const neu = this._setZugNeu, gezaehlt = weg.filter(function (s) { return s !== neu; }).length;
    if (neu != null && weg.indexOf(neu) >= 0) this._setZugNeu = null;
    this.setState({ cursor: v, setZug: z + gezaehlt });
  }
  /** Der Finger bleibt auf SET: Hat der Druck eben in TRACK gesetzt oder gelöscht, beginnt der Löschzug. */
  setHalten() {
    const k = this._setZugKann;
    this._setZugKann = null;
    if (!k) return;
    this._setZugNeu = k.neu; this._setZugGedreht = false;
    this.setState({ setZug: k.weg });
  }
  /** SET losgelassen (auch Hinausgleiten, Abbruch, App-Wechsel): der Löschzug endet und meldet, wie viel weg ist. */
  setLos() {
    const z = this.state.setZug;
    if (z == null) return;
    this.setState({ setZug: null });
    this._stufe = null;
    // Ein einfacher SET-Tipp (ohne Drehen) meldet wie bisher nichts.
    if (z > 0 && this._setZugGedreht) this.say('CLEARED ' + z, 'TRACK ' + String(this.state.sel + 1).padStart(2, '0'));
  }
  delNote(ti: number, start: number) { this.updTrack(ti, function (t) { const n = t.notes.slice(); n[start] = null; t.notes = n; }); }
  flash(i: number) { const self = this; this.setState({ hit: i }); clearTimeout(this._t); this._t = setTimeout(function () { self.setState({ hit: -1 }); }, 150); }
  setCursor(v: number) {
    const st = this.state; v = Math.max(0, Math.min(stepGrenze(st.meter) - 1, v));
    if (st.hold !== null) this.putNote(st.sel, st.hold, { len: Math.max(1, v - st.hold + 1) });
    this.setState({ cursor: v });
  }
  // App: Den Takt gibt der Klangmotor vor (L11, ein Besitzer aller Termine). Die Oberfläche fragt die gehörte
  // Position ab (L9) und ruft `tick` auf; was im Mockup im Intervall je Step passierte, passiert hier.
  // App (Lauf 9): Der Motor wechselt den Teil selbst (Vormerkung am Taktende, Wiederholung und KETTE am Teilende) und
  // meldet Teil und Anfang (`teil`, `start`); die Oberfläche folgt. Ohne Motor (Browser, Tests) wechselt sie selbst.
  // Die App fragt etwa jedes zweite Bild (`ABFRAGE_MS`); gezeichnet wird nur, wenn sich etwas geändert hat (ein Step dauert viele Bilder, und jedes
  // `setState` zeichnet die ganze Maschine neu — gemessen 29,5 % gegen 4 % eines Kerns).
  tick(g: number, steps?: number[], teil?: number, start?: number) {
    const self = this, st = this.state, patch: Aenderung = {}, alt = st.steps;
    if (alt !== steps && !(alt && steps && alt.length === steps.length && steps.every(function (x, i) { return x === alt![i]; }))) patch.steps = steps;
    const wechsel = function (neu: number, ab: number) {
      const cur: Stand = Object.assign({}, st, patch);
      Object.assign(patch, self.teilPatch(neu, cur), { queued: cur.queued === neu ? null : cur.queued, tStart: ab });
    };
    if (teil !== undefined) {
      // Gegenprüfung Lauf 9, Befund 1: Meldet der Motor (noch) einen Teil, den es hier nicht mehr gibt, zählt nur die
      // Position; der Motor wechselt im nächsten Block selbst.
      if (teil >= st.teile.length) { /* nur Position */ }
      else if (teil !== st.teil) wechsel(teil, start as number);
      else if (start !== st.tStart) patch.tStart = start;
    } else {
      for (let ng = st.g + 1; ng <= g; ng++) {
        const cur: Stand = Object.assign({}, st, patch), q = cur.queued, ts = cur.tStart;
        if (q !== null && (ng - ts) % taktSteps(cur.meter) === 0) wechsel(q, ng);
        else if (ng - ts >= this.teilLaenge(cur.teil, cur)) {
          if (cur.kette && cur.teile.length > 1) wechsel((cur.teil + 1) % cur.teile.length, ng);
          else patch.tStart = ng;
        }
      }
    }
    // Lauf 16 (Gegenprüfung B2): Wechselt der Motor den Teil (KETTE), läuft die Take-Aufnahme weiter — sie endet im Motor
    // am Ende ihres Teils; abbrechen darf nur ein Teil, den Willi wählt oder vormerkt (Logik.setState).
    if (st.takeAufn && 'teil' in patch && patch.teil !== st.teil) patch.takeAufn = st.takeAufn;
    if (g !== st.g) patch.g = g;
    this.aufnahmeImTakt(patch, g, steps);
    if (Object.keys(patch).length) this.setState(patch);
  }
  // Aufnahme im Takt (Willi 2026-11-27, Regeln A3, A4, B2; Vorbild MPC Overdub/Replace, Elektron Live-Aufnahme):
  // REC LENGTH schaltet REC nach 1/2/4/8 Takten aus, PART am Ende des Teils, LOOP nie. REPLACE ersetzt nur, was ich
  // anfasse: Ab meinem ersten Anschlag in einer Runde der gewählten Spur verschwinden ihre alten Noten, über die der
  // Beat läuft, bis die Runde endet oder ich stoppe. Ein gedrehter Regler schreibt seinen Stand auf jeden Step.
  aufnahmeImTakt(patch: Aenderung, g: number, steps?: number[]) {
    const st: Stand = Object.assign({}, this.state, patch);
    // Lauf 16 (Gegenprüfung B1, B6): Während einer Take-Aufnahme ist REC die Stimme — REC LENGTH und REPLACE ruhen.
    if (!st.rec || !st.playing || st.takeAufn) { this.aufnahmeLeeren(); return; }
    const ab = st.recStart !== null && st.recStart !== undefined ? st.recStart : null;
    if (ab !== null && g < ab) return; // Vorzähler
    const teilNeu = 'teil' in patch && patch.teil !== this.state.teil;
    const ende = ab !== null && (st.recLen < REC_TEIL ? g - ab >= [1, 2, 4, 8][st.recLen] * taktSteps(st.meter) : st.recLen === REC_TEIL && ((st.tStart || 0) > ab || teilNeu));
    if (!teilNeu) { this.handSchreiben(patch, st, g, steps, ende); this.handSummeSchreiben(patch, st, g, ende); }
    else { this._handS = null; this._handSLage = undefined; } // der neue Teil hat seine eigene Summen-Bahn
    if (ende) { patch.rec = false; patch.recStart = null; this.say(REC_LEN[st.recLen], 'RECORDING DONE'); this.aufnahmeLeeren(); return; }
    if (!steps) return;
    const sel = st.sel, t = (patch.tracks || st.tracks)[sel], jetzt = ((steps[sel] % t.len) + t.len) % t.len;
    if (this._ersetztSpur !== sel || teilNeu) { this._ersetztSpur = sel; this._rundeLage = undefined; this._ersetztBis = undefined; }
    const letzte = this._rundeLage; this._rundeLage = jetzt;
    if (letzte !== undefined && jetzt < letzte) { // neue Runde: wieder erst ab dem ersten Anschlag
      this._runde = (this._runde || 0) + 1;
      // Willi 2026-11-28: REPLACE löscht nie, solange ich nichts spiele. Ein Anschlag kurz vor dem Ende, der auf den
      // ersten Step der nächsten Runde gerundet wurde, zählte bisher als ihr erster Anschlag — dann verschwand in der
      // neuen Runde alles, obwohl ich nichts mehr spielte. Jede Runde beginnt jetzt ohne Löschen.
      this._ersetztBis = undefined;
    }
    if (st.recMode !== 1 || this._ersetztBis === undefined || jetzt <= this._ersetztBis) return;
    let neu = null; const auf = this._aufgenommen || {}, runde = this._runde || 0;
    for (let n = this._ersetztBis + 1; n <= jetzt; n++) {
      if (t.notes[n] && auf[sel + ':' + n] !== runde) { neu = neu || t.notes.slice(); neu[n] = null; }
    }
    this._ersetztBis = jetzt;
    if (neu) { const tracks = (patch.tracks || st.tracks).slice(); tracks[sel] = Object.assign({}, t, { notes: neu }); patch.tracks = tracks; }
  }
  // B2: Was die Hand gedreht hat, landet auf jedem Step, über den der Beat seit dem letzten Aufruf gelaufen ist. Beginnt
  // die Spur von vorn, geben Regler frei, die seit mehr als zwei Sechzehnteln ruhen (sonst überschriebe die nächste
  // Runde die Bewegung der letzten); `ende` = die Aufnahme endet hier, es zählen nur noch die Steps bis dahin.
  handSchreiben(patch: Aenderung, st: Stand, g: number, steps: number[] | undefined, ende: boolean) {
    const hand = this._hand;
    if (!hand || !steps) return;
    if (hand.spur !== st.sel) { this._hand = null; this._handLage = undefined; return; }
    const tracks = patch.tracks || st.tracks; let t = tracks[hand.spur];
    const len = Math.max(1, t.len), jetzt = ((steps[hand.spur] % len) + len) % len, letzte = this._handLage;
    this._handLage = jetzt;
    if (letzte === undefined || letzte === jetzt) return;
    const schreiben = function (k: number) { if (Object.keys(hand.werte).length) t = mitLocks(t, k, hand.werte); };
    const rund = jetzt < letzte;
    for (let k = letzte + 1; k <= (rund ? len - 1 : ende ? jetzt - 1 : jetzt); k++) schreiben(k);
    if (rund) {
      for (const x of Object.keys(hand.zuletzt)) if (g - hand.zuletzt[x] > 2) { delete hand.werte[x]; delete hand.zuletzt[x]; }
      if (!ende) for (let k = 0; k <= jetzt; k++) schreiben(k);
    }
    if (t !== tracks[hand.spur]) { const neu = tracks.slice(); neu[hand.spur] = t; patch.tracks = neu; }
  }
  // Eine Aufnahme beginnt oder endet: nichts von der vorigen bleibt (Runden, REPLACE, Hand am Regler).
  aufnahmeLeeren() {
    this._aufgenommen = {}; this._runde = 0; this._rundeLage = undefined; this._ersetztBis = undefined; this._ersetztSpur = undefined;
    this._hand = null; this._handLage = undefined;
    this._handS = null; this._handSLage = undefined;
  }
  // Abspielstelle des Cursors in Sechzehnteln ab dem Anfang des Teils (T2): der Step der gewählten Spur in ihrem Tempo.
  cursorStelle(st: Stand) {
    const t = st.tracks[st.sel], laenge = this.teilLaenge(st.teil, st), pos = Math.floor(st.cursor / ([0.5, 1, 2][t.tf] || 1));
    return laenge > 0 ? pos % laenge : pos;
  }
  // Start und Stopp (Willi 2026-11-27, T1–T3; löst „PLAY im Stand springt erst an den Anfang“ aus Lauf 8 ab): Läuft der
  // Beat, hält PLAY an. Im Stand spielt jeder Druck sofort los, genau am Cursor; mit SHIFT (`vonVorn`) am Anfang des
  // Teils. Ein vorgemerkter Teil gilt dabei sofort (wie im Motor beim Setzen der Abspielstelle). Mit scharfem REC beginnt
  // dort die Aufnahme (A1), nach dem Vorzähler. Eine Take-Aufnahme beginnt am Anfang (sie wartet auf den Spuranfang).
  play(vonVorn?: boolean) {
    const st = this.state;
    if (st.recSeite) this.setState({ recSeite: false }); // Lauf 18 (R1): PLAY führt zur vorigen Seite zurück
    if (st.playing) { this.setState({ playing: false }); return; }
    const an: Aenderung = { playing: true, startNr: (st.startNr || 0) + 1, tStart: 0 };
    if (st.queued !== null && st.queued < st.teile.length) Object.assign(an, this.teilPatch(st.queued));
    an.queued = null;
    an.g = vonVorn || st.takeAufn ? 0 : this.cursorStelle(Object.assign({}, st, an));
    if (st.rec && !st.takeAufn) { an.recStart = an.g; this.aufnahmeLeeren(); }
    this.setState(an);
  }
  // B75 (Regel 5): PLAY oder STOP vom Sperrbildschirm. Der Motor läuft bzw. steht schon; die Anzeige zieht nach. Wie
  // PLAY am Gerät, nur ohne dessen Nebenwege (REC-Seite, Sprung an den Cursor): Der Motor macht dort weiter, wo er stand.
  fernbedient(laeuft: boolean) {
    const st = this.state;
    if (!!laeuft === !!st.playing) return;
    if (!laeuft) { this.setState({ playing: false }); return; }
    const an: Aenderung = { playing: true };
    if (st.rec && !st.takeAufn) { an.recStart = st.g; this.aufnahmeLeeren(); }
    this.setState(an);
  }
  // Ein gespielter Ton: Step-Eingabe (gestoppt), nur spielen (läuft) oder aufnehmen (läuft + REC).
  // Lauf 9, T7 (Willi): AKKORD. Ein Akkord ist eine echte Note mit seinen Tönen (`akk.c` = Stufe 0–10, damit die
  // MODUS-Regler ihn neu rechnen können); eine einstimmige Spur bekommt nur den Grundton.
  akkordNote(ti: number, c: number, w: AkkordWahl) {
    const st = this.state;
    // Willi 2026-11-28: Auf einem Bass-Instrument liegt jeder Akkord-Ton eine Oktave tiefer (alle RANGE-Stufen) — der
    // Grundton von Am klang sonst als A3, eine Oktave über dem tiefsten Pad der Bass-Spur.
    const tief = kategorieVon(st.tracks[ti].sound) === 'BASS' ? -12 : 0;
    const toene = (this.mehrstimmig(ti) ? akkordToene(c, w, st.root, st.scale) : [akkordGrundton(c, w, st.root, st.scale)]).map(function (x) { return x + tief; });
    // Willi 2026-10-29: Der Akkord merkt sich STIMMEN, UMKEHRUNG und LAGE, damit die Regler über ihm seine Werte zeigen.
    return { toene: toene, akk: { c: c, st: w.st, inv: w.inv, lage: w.lage }, art: w.art, arpT: w.arpT };
  }
  // Akkord-Pad: gestoppt auf den Cursor-Step schreiben, laufend nur spielen, mit REC aufnehmen (alle Töne zugleich
  // gehalten = ein Akkord, T5). „Akkorde neu“ (A5, Willi 2026-10-27; Vorbild Akkordspur in Logic/Cubase): Ein Akkord
  // klingt bis zum nächsten Akkord der Spur — er reicht bis zur nächsten Note bzw. zum Spurende, ein Akkord, in den er
  // fällt, endet hier, und ein Akkord davor, der vorher aufhört, reicht bis hierher. Der Cursor springt um den VORSCHUB;
  // liegt er hinter dem Spurende, wird die Spur so lang, dass der Akkord bis zum Ziel des Sprungs klingt.
  akkordPad(c: number, an: boolean) {
    const st = this.state, ti = st.sel, self = this;
    const n = this.akkordNote(ti, c, st.akk);
    if (!an) { this.verklingen('akk:' + c); return; }
    this.klingen('akk:' + c, ti, n.toene, 0);
    // Live klingt der Akkord zusammen; aufgenommen wird er mit Stufe, Spielart und ARP-TEMPO (T8).
    if (st.playing) { n.toene.forEach(function (m) { self.playNote(ti, m, false, { akk: n.akk, art: n.art, arpT: n.arpT }); }); return; }
    const grenze = stepGrenze(st.meter), start = st.cursor, vor = vorschubSteps(st.akk.vor, st.meter);
    if (start >= st.tracks[ti].len) this.updTrack(ti, function (t) { t.len = Math.min(grenze, start + vor); });
    const notes = this.state.tracks[ti].notes; let frueher = -1;
    for (let k = start - 1; k >= 0 && frueher < 0; k--) if (notes[k]) frueher = k;
    const davor = frueher >= 0 ? notes[frueher] : null;
    if (davor && davor.akk && frueher + davor.len < start) this.putNote(ti, frueher, { len: start - frueher });
    // Ein Akkord klingt bis zum nächsten der Spur (A5: der vorige wird oben bis hierher verlängert). Kommt keiner mehr,
    // ist er so lang wie ADVANCE (ab Werk ein Takt), mindestens bis zum Ende seines Takts (Willi 2026-11-28: Der erste
    // Akkord eines frischen Projekts lag sonst über dem ganzen Teil; sein Beispiel vom 27.10. — C auf Schlag 3 klingt den
    // Takt aus — bleibt). `putNote` endet an der nächsten Note und kürzt einen Akkord, in den der neue fällt (B15).
    const takt = taktSteps(st.meter), ende = Math.max(start + vor, (Math.floor(start / takt) + 1) * takt);
    this.putNote(ti, start, Object.assign({}, n, { len: Math.max(1, Math.min(ende, this.state.tracks[ti].len) - start) }));
    this.setState({ cursor: Math.min(grenze - 1, start + vor) });
  }
  // MODUS-Regler, Spielart, ARP-TEMPO: gelten für die nächsten Akkorde und den Step unter dem Cursor (ein Akkord wird
  // neu gerechnet; Spielart und ARP-TEMPO gelten für jeden Step mit Tönen). VORSCHUB (A5) ändert nur den Sprung des
  // Cursors.
  akkordWahl(patch: Partial<AkkordWahl>) {
    const st = this.state, w = Object.assign({}, st.akk, patch), ti = st.sel, t = st.tracks[ti];
    this.setState({ akk: w });
    if (this.spurArt(ti) === 'schlag' || this.spurArt(ti) === 'vocals') return;
    const own = owners(t.notes), start = own[st.cursor];
    if (start === undefined) return;
    // Ein Akkord unter dem Cursor ändert nur den gedrehten Wert, ausgehend von seinen eigenen (Willi 2026-10-29).
    const n = t.notes[start] as Note, neu = n.akk ? this.akkordNote(ti, n.akk.c, Object.assign(akkordWerte(n, st.akk), patch)) : null, p: Partial<Note> = {};
    // Jeder Regler ändert nur seinen Teil (Zwischenhalt 2, Befund 9): UMKEHRUNG/LAGE/STIMMEN die Töne eines Akkords,
    // Spielart/ARP-TEMPO diese — eine aufgenommene Spielart bleibt sonst.
    if (neu && ('inv' in patch || 'lage' in patch || 'st' in patch)) { p.toene = neu.toene; p.akk = neu.akk; }
    if ('art' in patch) p.art = w.art;
    if ('arpT' in patch) p.arpT = w.arpT;
    if (Object.keys(p).length) this.putNote(ti, start, p);
  }
  // Lauf 9 (Gegenprüfung Zwischenhalt 2, Befund 3; FEHLER 72/77): Was ein Pad klingen lässt, merkt sich die Logik je Pad;
  // Loslassen beendet genau das (samt Aufnahme-Länge), ein Moduswechsel alles — sonst hingen Töne, wenn das Loslassen
  // auf einem Pad des neuen Modus landete.
  // `velo`: Anschlag 1–127 (fehlt = 100; Lauf 10: Lautstärke-Pads).
  klingen(key: string, ti: number, toene: number[], gleiten?: number, velo?: number) {
    const self = this;
    this._klingt = this._klingt || {};
    this._klingt[key] = (this._klingt[key] || []).concat(toene.map(function (m) { return { ti: ti, m: m }; }));
    toene.forEach(function (m) { if (self.props.spielen) self.props.spielen(ti, m, 0, gleiten, velo); });
  }
  verklingen(key: string) {
    const self = this, klingt = this._klingt, l = klingt && klingt[key];
    if (!klingt || !l) return false;
    delete klingt[key];
    l.forEach(function (x) { if (self.props.loslassen) self.props.loslassen(x.ti, x.m, 0); self.aufnehmenAus(x.ti, x.m); });
    return true;
  }
  allesVerklingen() { const self = this; Object.keys(this._klingt || {}).forEach(function (k) { self.verklingen(k); }); }
  // Wie viele SPIEL-Pads gerade gehalten sind — aus dem gelesen, was klingt. Ein mitgezählter Zähler blieb stehen, wenn
  // zwei Finger auf demselben Pad lagen (das zweite Loslassen fand nichts mehr vor und zählte nicht herunter): Der Cursor
  // sprang dann nie mehr weiter, jeder Ton landete auf demselben Step (Analyse 2026-11-17).
  spielGehalten() { return Object.keys(this._klingt || {}).filter(function (k) { return k.indexOf('spiel:') === 0; }).length; }
  // Geht die App weg oder verliert sie den Fokus (Systemgeste, Kontrollzentrum, Teilen-Blatt), kommt das Loslassen eines
  // Fingers womöglich nie: Dann enden gehaltene Töne, gehaltene PUNCH-IN-Effekte (eingerastete bleiben), das gehaltene
  // SPIEL-Pad und das Druckbild einer Funktionstaste — wie beim Moduswechsel (Analyse 2026-11-17, Lehre E2/E3).
  allesLoslassen() {
    this.allesVerklingen(); this._aufnahme = {}; this._offen = {};
    const st = this.state, p: Aenderung = {};
    if (st.held && Object.keys(st.held).length) p.held = {};
    if (st.hold !== null) p.hold = null;
    if (st.pressed !== null) p.pressed = null;
    if (Object.keys(p).length) this.setState(p);
    this.setLos();
    this.stepHaltEnde(); // F28: ein liegender Step endet
  }
  // Lauf 10 (B24, Willi): Art und Name einer Spur folgen ihrem Klang (eine Quelle, `musik.ts`): DRUMS und FX = Schlag,
  // sonst Melodie, ohne Klang leer; Name = Unterordner des Klangs, bei einem eigenen Klang dessen Name.
  spurArt(ti: number) { return artVon(this.state.tracks[ti].sound, ti); }
  spurName(ti: number) { const e = eigenVon(this.state, this.state.tracks[ti]); return nameVon(this.state.tracks[ti].sound, ti, e && e.name); }
  // Lauf 9: Kann die Spur mehrere Töne zugleich spielen? Nicht einstimmig und kein Schlag (leere Spuren wie Melodie).
  mehrstimmig(ti: number) { return !this.einstimmig(ti) && this.spurArt(ti) !== 'schlag' && this.spurArt(ti) !== 'vocals'; }
  // Lauf 9 (Gegenprüfung Zwischenhalt 2, Befund 2): einstimmig wie im Motor — FORMEN · MONO/POLY, sonst wie der Klang.
  einstimmig(ti: number) { const f = this.state.tracks[ti].form, mono = f ? f.mono : 0; if (mono === 1) return true; if (mono === 2) return false; return !!(this.props.einstimmig && this.props.einstimmig(ti)); }
  // `extra`: Felder, die eine REC-Aufnahme mitnimmt (T8: Akkord-Stufe, Spielart, ARP-TEMPO eines Akkord-Pads).
  playNote(ti: number, m: number, glide?: boolean, extra?: Partial<Note>) {
    const st = this.state;
    if (!st.playing) return 'step';
    if (st.rec && !st.takeAufn) { this.aufnehmen(ti, m, glide, extra); return 'rec'; } // Lauf 16 (B6): Pads spielen während einer Take-Aufnahme nur
    this.mitschneiden(ti, m, glide, extra);
    return 'live';
  }
  // App (Lauf 7, T9, Willi): Live-Aufnahme (Vorbild MPC Timing Correct, Overdub/Replace). Die Abspielstelle fragt
  // die Oberfläche beim Motor ab (`props.lage`: gehörte Position samt Ausgabe-Latenz, als Step der Spur mit
  // Bruchteil). KORREKTUR 100 % = genau auf den nächsten Step, 0 % = wie gespielt (Versatz im Mikro-Timing),
  // dazwischen anteilig. DAZU behält vorhandene Noten. VELO 100. Länge = wie lange das Pad gehalten wurde (Drum- und
  // FX-Schläge klingen voll). Zweites Pad auf einer einstimmigen Spur, während das erste gehalten ist = Glide-Note.
  lageOhneMotor(ti: number) {
    const st = this.state;
    if (!st.playing) return null;
    return st.steps ? st.steps[ti] : Math.max(0, st.g - (st.tStart || 0));
  }
  // Lauf 9 (Willi): Pads, die zugleich gedrückt sind und auf denselben Step fallen, werden ein Akkord — auf einer
  // mehrstimmigen Spur (einstimmig bleibt es bei Glide bzw. einer Note, Drum-/FX-Schläge bei einem Schlag).
  aufnehmen(ti: number, m: number, glide?: boolean, extra?: Partial<Note>) {
    const self = this, schluessel = ti + ':' + m, eintrag: Einspielung = { ti: ti, fertig: false, aus: undefined };
    const korr = this.state.korr, ersetzen = this.state.recMode === 1;
    this._aufnahme = this._aufnahme || {}; this._aufgenommen = this._aufgenommen || {}; this._ersetztSpur = this._ersetztSpur === undefined ? this.state.sel : this._ersetztSpur;
    // Gleichzeitig = beim Drücken schon gehalten (Gegenprüfung Lauf 9, Befund 9: nicht erst, wenn die Lage zurückkommt).
    const auf = this._aufnahme, mitGehalten = Object.keys(auf).map(function (k) { return auf[k]; }).filter(function (x) { return x.ti === ti; });
    this._aufnahme[schluessel] = eintrag;
    Promise.resolve(this.props.lage ? this.props.lage(ti) : this.lageOhneMotor(ti)).then(function (l) {
      eintrag.fertig = true;
      if (l === null || l === undefined || !self.state.rec) { eintrag.idx = null; return; } // Vorzähler, schon aus
      const t = self.state.tracks[ti], k = Math.round(l), idx = ((k % t.len) + t.len) % t.len;
      const mik = Math.max(-50, Math.min(50, Math.round((l - k) * 100 * (1 - korr / 100)))) + 0; // + 0: keine −0
      eintrag.lage = l;
      const gehalten = mitGehalten.some(function (x) { return x.idx === idx; });
      if (t.notes[idx] && gehalten && self.mehrstimmig(ti)) {
        eintrag.idx = idx; eintrag.akkord = true;
        self.updTrack(ti, function (tt) { const n = tt.notes.slice(), da = n[idx] as Note; n[idx] = Object.assign({}, da, { toene: mitTon(da.toene, m) }, extra); tt.notes = n; });
        if (eintrag.aus !== undefined) self.aufnahmeLaenge(ti, eintrag, eintrag.aus);
        return;
      }
      if (!ersetzen && t.notes[idx]) { eintrag.idx = null; return; } // DAZU: vorhandene Note bleibt
      eintrag.idx = idx;
      // A4: Der Anschlag gehört zur laufenden Runde der Spur; fällt er (gerundet) schon auf den ersten Step der
      // nächsten, zur nächsten. Der erste Anschlag einer Runde schaltet REPLACE für die gewählte Spur scharf.
      const vor = k >= t.len, runde = (self._runde || 0) + (vor ? 1 : 0);
      self._aufgenommen![ti + ':' + idx] = runde;
      if (ti === self.state.sel && !vor && self._ersetztBis === undefined) self._ersetztBis = idx;
      self.updTrack(ti, function (tt) {
        const n = tt.notes.slice();
        n[idx] = Object.assign({ toene: [m], len: 1, g: glide ? 5 : 0, v: 100, prob: 100, rat: 1, mik: mik, cond: 0, oct: 0, lk: {} }, extra);
        tt.notes = ohneUeberlappen(n);
      });
      if (eintrag.aus !== undefined) self.aufnahmeLaenge(ti, eintrag, eintrag.aus);
    });
  }
  // App (Lauf 7, T10, E3): Capture — was ohne REC gespielt wird, merkt sich die Logik mit der Lage aus dem Motor
  // (wie bei REC), die Position der Anzeige (für „die letzten N Takte“) und den Teil. Höchstens 256 Töne.
  mitschneiden(ti: number, m: number, glide?: boolean, extra?: Partial<Note>) {
    const st = this.state, e: Mitschnitt = { ti: ti, m: m, glide: !!glide, v: extra && extra.v ? extra.v : 100 /* Zwischenhalt Lauf 10, Befund 5 */, g: st.g, teil: st.teil, proj: st.projId, lage: null, ende: null };
    this._buf.push(e); if (this._buf.length > 256) this._buf.shift();
    this._offen = this._offen || {}; this._offen[ti + ':' + m] = e;
    Promise.resolve(this.props.lage ? this.props.lage(ti) : this.lageOhneMotor(ti)).then(function (l) { e.lage = l; });
  }
  // SHIFT + REC: die letzten AUFN.-LÄNGE-Takte (PART und LOOP = ein Durchlauf des Teils) aus dem laufenden Teil, mit
  // derselben KORREKTUR, als DAZU (vorhandene Noten bleiben).
  capture() {
    const self = this, st = this.state;
    const fenster = st.recLen < REC_TEIL ? [1, 2, 4, 8][st.recLen] * taktSteps(st.meter) : this.teilLaenge(st.teil);
    const tracks = st.tracks.slice(); let n = 0; const korr = st.korr, neu: Record<string, Mitschnitt> = {};
    this._buf.forEach(function (e) {
      if (e.lage === null || e.lage === undefined || e.teil !== st.teil || e.proj !== st.projId || st.g - e.g > fenster || e.g > st.g) return;
      const t = tracks[e.ti], k = Math.round(e.lage), idx = ((k % t.len) + t.len) % t.len;
      // Lauf 9: zugleich gespielte Töne auf denselben Step = Akkord (mehrstimmige Spur).
      const e1 = neu[e.ti + ':' + idx];
      if (t.notes[idx] && e1 && (e1.ende === null || e1.ende === undefined || e.lage < e1.ende) && self.mehrstimmig(e.ti)) {
        // Länge = der am längsten gehaltene Ton (Gegenprüfung Lauf 9, Befund 8), bis zur nächsten Note.
        let lang = e.ende !== null && e.ende !== undefined ? Math.max(1, Math.min(Math.round(e.ende - e.lage), t.len - idx)) : 1;
        for (let q = 1; q < lang; q++) if (t.notes[idx + q]) { lang = q; break; }
        const nn = t.notes.slice(), da = nn[idx] as Note; nn[idx] = Object.assign({}, da, { toene: mitTon(da.toene, e.m), len: Math.max(da.len, lang) }); tracks[e.ti] = Object.assign({}, t, { notes: nn }); return;
      }
      if (t.notes[idx]) return; // DAZU
      const mik = Math.max(-50, Math.min(50, Math.round((e.lage - k) * 100 * (1 - korr / 100)))) + 0;
      let len = 1;
      if (e.ende !== null && e.ende !== undefined && self.spurArt(e.ti) !== 'schlag') {
        len = Math.max(1, Math.min(Math.round(e.ende - e.lage), t.len - idx));
        for (let j = 1; j < len; j++) if (t.notes[idx + j]) { len = j; break; }
      }
      const notes = t.notes.slice();
      notes[idx] = { toene: [e.m], len: len, g: e.glide ? 5 : 0, v: e.v, prob: 100, rat: 1, mik: mik, cond: 0, oct: 0, lk: {} };
      tracks[e.ti] = Object.assign({}, t, { notes: ohneUeberlappen(notes) });
      neu[e.ti + ':' + idx] = e;
      n++;
    });
    this._buf = [];
    this.setState({ tracks: tracks });
    this.say(n + (n === 1 ? ' NOTE' : ' NOTES'), 'CAPTURE');
  }
  aufnehmenAus(ti: number, m: number) {
    const offen = this._offen && this._offen[ti + ':' + m];
    if (this._offen && offen) {
      delete this._offen[ti + ':' + m];
      Promise.resolve(this.props.lage ? this.props.lage(ti) : this.lageOhneMotor(ti)).then(function (l) { offen.ende = l; });
    }
    const self = this, schluessel = ti + ':' + m, e = this._aufnahme && this._aufnahme[schluessel];
    if (!this._aufnahme || !e) return;
    delete this._aufnahme[schluessel];
    Promise.resolve(this.props.lage ? this.props.lage(ti) : this.lageOhneMotor(ti)).then(function (l) {
      if (!e.fertig) { e.aus = l; return; }
      self.aufnahmeLaenge(ti, e, l);
    });
  }
  aufnahmeLaenge(ti: number, e: Einspielung, l: number | null | undefined) {
    if (e.idx === null || e.idx === undefined || l === null || l === undefined) return;
    if (this.spurArt(ti) === 'schlag') return; // Drum-/FX-Schlag klingt voll
    const t = this.state.tracks[ti], n = t.notes[e.idx];
    if (!n) return;
    let len = Math.max(1, Math.round(l - (e.lage as number)));
    // Nicht über das Spurende und nicht über die nächste vorhandene Note (DAZU behält sie).
    let bis = t.len - e.idx;
    for (let k = 1; k < Math.min(len, bis); k++) if (t.notes[e.idx + k]) { bis = k; break; }
    len = Math.max(1, Math.min(len, bis));
    if (e.akkord || n.toene.length > 1) len = Math.max(len, n.len); // Akkord: das am längsten gehaltene Pad zählt
    if (len !== n.len) this.putNote(ti, e.idx, { len: len });
  }
  // Lauf 16 (B34, Regeln 3–7; Vorbild Elektron: REC nimmt auf, was die Spur ist): REC auf einer Vocals-Spur nimmt die
  // Stimme auf — Mikro auf, dann Vorzähler (PLAY im Stand) bzw. der nächste Anfang der Spur (läuft schon), genau ein
  // Durchlauf, danach geht REC von selbst aus, der Beat läuft weiter. Eine Quelle: `state.takeAufn` (null = keine),
  // Phasen start → wartet → laeuft; `_takeNr` zählt, damit eine späte Antwort einer verworfenen Aufnahme nichts tut.
  takeAufnehmen() {
    const st = this.state, self = this, ti = st.sel, teil = st.teil;
    if (st.takeAufn) { this.setState({ rec: false }); return; } // REC während der Aufnahme beendet sie (zentral; V1: behält, was läuft)
    if (!takesVon(st, teil, ti).ids.some(function (x) { return !x; })) { this.say('DELETE FIRST', '8 TAKES'); return; }
    const starten = this.props.takeAufnahmeStarten;
    if (!starten) { this.say('IPHONE ONLY', 'VOCALS'); return; }
    const nr = (this._takeNr = (this._takeNr || 0) + 1);
    // Riegel vor dem ersten await (FEHLER E10): ab hier ist die Aufnahme da.
    this.setState({ rec: true, recStart: null, recSeite: !st.playing /* Lauf 18 (R1) */, takeAufn: { phase: 'start', nr: nr, teil: teil, spur: ti, mikro: '', kopfhoerer: true, sek: 0 } });
    const aktuell = function () { const a = self.state.takeAufn; return a && a.nr === nr ? a : null; };
    Promise.resolve().then(function () { return aktuell() ? starten(self.state.projId, teil, ti, nr, latenzKorrektur(self.state.setup)) : null; }).then(function (r) {
      if (!r) return; // schon vor dem Start verworfen
      const a = aktuell();
      if (!a) { if (self.props.takeAufnahmeBeenden) self.props.takeAufnahmeBeenden(nr); return; }
      self.setState({ takeAufn: Object.assign({}, a, { phase: 'wartet', mikro: r.mikro, kopfhoerer: r.kopfhoerer }) });
    }, function (err) {
      if (!aktuell()) return;
      self.setState({ takeAufn: null, rec: false });
      // Wie AUFNEHMEN (Lauf 15, Regel 8): abgelehnt → „MIKRO AUS · EINSTELLUNGEN“.
      if (String(err).indexOf('MIC OFF') >= 0) self.say('SETTINGS', 'MIC OFF'); else self.say(fehlerText(err), 'VOCALS');
    });
  }
  // Stand aus der App (jedes Bild, solange die Aufnahme wartet oder läuft): Sekunden, Ende. Fertig → neuer Take.
  takeStand(s: TakeMeldung | null) {
    const a = this.state.takeAufn;
    if (!a || a.phase === 'start') return;
    if (!s) { this.setState({ takeAufn: null, rec: false }); this.say('DISCARDED', 'TAKE'); return; }
    if (s.nr !== a.nr) return;
    if (s.phase === 'fertig' && s.take) { this.takeNeu(a, s.take); return; }
    if (s.phase === 'verworfen') { this.setState({ takeAufn: null, rec: false }); this.say(s.fehler || (a.phase === 'endet' ? 'NOTHING RECORDED' : 'DISCARDED'), 'TAKE'); return; }
    if (a.phase === 'endet') return; // V1: wartet nur noch auf den Take bis zum Stopp
    if (s.phase !== a.phase || s.sekunden !== a.sek) this.setState({ takeAufn: Object.assign({}, a, { phase: s.phase, sek: s.sekunden }) });
  }
  // Regel 4, 8: Der neue Take kommt auf den ersten freien Platz seines Teils und spielt ab sofort.
  takeNeu(a: Pick<TakeAufnahme, 'teil' | 'spur'>, t: { id: string; sekunden: number; spitzen: number[] }) {
    const st = this.state, teile = st.teile.slice(), x = teile[a.teil];
    const l = takesVon(st, a.teil, a.spur), ids = l.ids.slice(), platz = ids.indexOf(null);
    if (!x || platz < 0) { this.setState({ takeAufn: null, rec: false }); this.say('NO ROOM', 'TAKE'); return; }
    ids[platz] = t.id;
    const takes: Record<number, TakeListe> = Object.assign({}, x.takes); takes[a.spur] = Object.assign({}, l, { ids: ids, aktiv: platz }); // V2: Versatz der anderen bleibt, der neue hat keinen
    teile[a.teil] = Object.assign({}, x, { takes: takes });
    this._spitzen = Object.assign({}, this._spitzen); this._spitzen[t.id] = { sekunden: t.sekunden, spitzen: t.spitzen }; // Wellenform (Regel 10)
    // Gegenprüfung B5 (Vorbild GarageBand): Der neue Take ist eine eigene Rückgängig-Stufe, getrennt von dem, was
    // während der Aufnahme gedreht wurde.
    this._stufe = null;
    this.setState({ teile: teile, takeAufn: null, rec: false });
    this.hinweis('TAKE ' + (platz + 1)); this._stufe = null;
    this.say('TAKE ' + (platz + 1), 'VOCALS · RECORDED');
  }
  // Verworfen (zentral aus setState oder App-Wechsel): Die App beendet genau diese Aufnahme, die Sitzung geht zurück.
  takeVerworfen(a: TakeAufnahme) {
    this._takeNr = (this._takeNr || 0) + 1;
    if (this.props.takeAufnahmeBeenden) Promise.resolve(this.props.takeAufnahmeBeenden(a.nr)).catch(function () { /* nichts zu retten */ });
    this.say('DISCARDED', 'TAKE');
  }
  // V1 (Willi 2026-11-16): Behalten — die App schneidet den Take bis jetzt und liefert ihn über `takeStand` (Phase fertig).
  takeBehalten(a: TakeAufnahme) {
    if (this.props.takeAufnahmeBeenden) Promise.resolve(this.props.takeAufnahmeBeenden(a.nr, true)).catch(function () { /* der Faden endet von selbst (Frist) */ });
  }
  // Regel 8: Tipp auf einen vorhandenen Take = ab sofort spielt dieser (der Motor setzt an derselben Stelle fort).
  takeWaehlen(platz: number) {
    const st = this.state, x = st.teile[st.teil], l = takesVon(st, st.teil, st.sel);
    if (!x || !l.ids[platz] || l.aktiv === platz) return;
    const teile = st.teile.slice(), takes: Record<number, TakeListe> = Object.assign({}, x.takes);
    takes[st.sel] = Object.assign({}, l, { aktiv: platz }); // V2: jeder Take behält seinen Versatz
    teile[st.teil] = Object.assign({}, x, { takes: takes });
    this.setState({ teile: teile });
    this.say('PLAYING', 'TAKE ' + (platz + 1));
  }
  // V2 (Willi 2026-11-16): OFFSET (k = 0, Sechzehntel) bzw. FINE (k = 1, ms) des aktiven Takes setzen; 0/0 fällt weg.
  takeVersetzen(k: 0 | 1, v: number) {
    const st = this.state, x = st.teile[st.teil], l = takesVon(st, st.teil, st.sel), id = l.aktiv !== null ? l.ids[l.aktiv] : null;
    if (!x || !id) return;
    const w = takeVersatz(st, st.teil, st.sel).slice();
    w[k] = Math.round(v);
    const ver = Object.assign({}, l.ver);
    if (w[0] || w[1]) ver[id] = [w[0], w[1]]; else delete ver[id];
    const neu: TakeListe = Object.assign({}, l, { ver: ver });
    if (!Object.keys(ver).length) delete neu.ver;
    const teile = st.teile.slice(), takes: Record<number, TakeListe> = Object.assign({}, x.takes);
    takes[st.sel] = neu;
    teile[st.teil] = Object.assign({}, x, { takes: takes });
    this.setState({ teile: teile });
  }
  // Regel 9 (Vorbild Lauf 15 SAMPLE › LÖSCHEN): TAKE LÖSCHEN fragt nach, SET löscht den aktiven Take dieses Teils.
  takeLoeschFrage() {
    const st = this.state, l = takesVon(st, st.teil, st.sel);
    if (st.takeLoesch) { this.setState({ takeLoesch: null }); return; } // zweimal tippen bricht ab
    if (l.aktiv === null || !l.ids[l.aktiv]) { this.say('NO TAKE', 'DELETE TAKE'); return; }
    this.setState({ takeLoesch: { teil: st.teil, spur: st.sel, platz: l.aktiv, id: l.ids[l.aktiv] as string } });
  }
  takeLoeschen() {
    const st = this.state, q = st.takeLoesch;
    if (!q) return;
    const x = st.teile[q.teil], l = takesVon(st, q.teil, q.spur);
    if (!x || l.ids[q.platz] !== q.id) { this.setState({ takeLoesch: null }); return; }
    const ids = l.ids.slice(); ids[q.platz] = null;
    // Danach spielt der nächste vorhandene darunter, sonst der erste darüber (★ Vorbild GarageBand: ein Take bleibt aktiv).
    let aktiv: number | null = null;
    for (let i = q.platz - 1; i >= 0 && aktiv === null; i--) if (ids[i]) aktiv = i;
    for (let j = q.platz + 1; j < ids.length && aktiv === null; j++) if (ids[j]) aktiv = j;
    const teile = st.teile.slice(), takes: Record<number, TakeListe> = Object.assign({}, x.takes);
    const ver = Object.assign({}, l.ver); delete ver[q.id]; // V2: der Versatz geht mit dem Take
    if (aktiv === null) delete takes[q.spur]; else takes[q.spur] = Object.keys(ver).length ? { ids: ids, aktiv: aktiv, ver: ver } : { ids: ids, aktiv: aktiv };
    teile[q.teil] = Object.assign({}, x, { takes: takes });
    this.setState({ teile: teile, takeLoesch: null });
    // Löschsicher (Regel 11): Die Datei geht erst, wenn kein Teil mehr auf sie zeigt (KOPIE DAHINTER teilt sie).
    if (!takeVerweise(this.state).has(q.id)) {
      this._takesWeg = this._takesWeg || {}; this._takesWeg[q.id] = true;
      if (this.props.takeLoeschen) this.props.takeLoeschen(st.projId, q.id);
    }
    this.say('DELETED', 'TAKE ' + (q.platz + 1));
  }
  // Wellenform eines Takes (Regel 10): aus der Aufnahme bekannt oder einmal von der App geholt.
  takeBild(id: string): TakeBild | null {
    const self = this, c = this._spitzen || {}, holen = this.props.takeSpitzen;
    if (c[id] || !holen || !this.state.projId) return c[id] || null;
    this._spitzenOffen = this._spitzenOffen || {};
    if (this._spitzenOffen[id]) return null;
    this._spitzenOffen[id] = true;
    const proj = this.state.projId;
    Promise.resolve().then(function () { return holen(proj, id); }).then(function (b) {
      self._spitzen = Object.assign({}, self._spitzen); self._spitzen[id] = b;
      self.setState({ spitzenNr: (self.state.spitzenNr || 0) + 1 });
    }, function () { /* Datei fehlt: keine Wellenform */ });
    return null;
  }
  // App (Lauf 7, T9): REC an/aus. An = neue Aufnahme ab hier (AUFN.-LÄNGE zählt ab hier, ERSETZEN ab dem nächsten
  // Step).
  recSchalten() {
    const st = this.state;
    // Lauf 16: Auf einer Vocals-Spur nimmt REC die Stimme auf. B3 (Rest; Willi 2026-11-28: „ja“): In FX und MIX schaltet
    // REC auch dort die Aufnahme der Regler (dort dreht man Regler, man singt nicht), ebenso in MASTER (die Bewegungen
    // gehören zum Teil, nicht zur Spur). Ist REC schon scharf, schaltet der Druck es überall aus.
    const regler = st.padMode === 'spurfx' || st.padMode === 'mix' || st.padMode === 'master';
    if (st.takeAufn || (istVocals(st.tracks[st.sel].sound) && !st.rec && !regler)) { this.takeAufnehmen(); return; }
    this.aufnahmeLeeren();
    // Lauf 18 (R1, B50; Vorbild MPC/Elektron: wer die Aufnahme scharf schaltet, sieht ihre Einstellungen): REC im Stand an
    // → die Regler zeigen die REC-Seite.
    this.setState(st.rec ? { rec: false, recStart: null } : { rec: true, recStart: st.playing ? st.g : null, recSeite: !st.playing });
  }
  renderVals() { return anzeige(this); }
}
