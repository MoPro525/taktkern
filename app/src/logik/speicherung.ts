// Speicherung (Lauf 4, G6): verbindet die Bedienlogik mit der Ablage nach Willis Regeln 1–3 (siehe projekt.ts).
// Alle Schreibvorgänge laufen nacheinander über eine Kette, damit sich Speichern, Löschen und „zuletzt“ nie
// überholen.
import { demoDatei } from './demo';
import { SEASON_LEER, seasonEinsetzen, seasonJetzt, seasonStart, verfuegbar } from './season';
import { xmasSong90er } from './xmas-song-90er';
import { tourStandEinsetzen } from './touren';
import {
  AUTO_SPEICHERN, auszug, BEDIEN_FELDER, geraetAuszug, eigeneEinsetzen, einsetzen, GERAET_FELDER, geaendert, kitsEinsetzen, masterEinsetzen, neueId, projekteLesen, projektSchreiben,
  samplesLesen, type Ablage, type Kopf,
} from './projekt';
import { fehlendeSamples, sampleSound, type SampleInfo } from './musik';
import { SETUP_FORMAT, SETUP_ITEMS, setupEinsetzen, SKIN } from './setup';

type Z = Record<string, unknown>;

/** Skins (S3): Index des Skins, mit dem das Gerät startet, schon vor dem ersten Bild (main.tsx), damit nicht erst SILVER
 * aufblitzt — der gespeicherte, oder XMAS beim ersten Start in der Season (dieselbe Entscheidung wie `startAnbieten`).
 * Fehlt oder bricht die Geräte-Datei, gilt der Werkswert. */
export async function skinLesen(ablage: Ablage | null): Promise<number> {
  let skin = SETUP_ITEMS[SKIN].d, season = SEASON_LEER;
  try {
    const g = await ablage?.lesen('geraet', 'einstellungen');
    if (g) {
      const d = JSON.parse(g) as Z;
      skin = setupEinsetzen(d.setup, d.setupFormat)[SKIN];
      season = seasonEinsetzen(d.season);
    }
  } catch {
    // Werkswert
  }
  return seasonStart(season, skin, seasonJetzt()).skin;
}

export interface Maschine {
  state: Z;
  setState(o: Z): void;
  say(msg: string, label?: string): void;
  /** Probe nach dem Einsetzen einer Datei: zeichnet die Oberfläche mit dem neuen Zustand (wirft bei Unsinn). */
  renderVals?: () => unknown;
  /** RÜCKGÄNGIG (Lauf 8, B4): LADEN und App-Start beginnen einen leeren Verlauf; Korrekturen der Speicherung legen keine
   * Stufe an. */
  verlaufLeeren?: () => void;
  /** F5 (W3): ein Projekt wurde von Hand gespeichert — Anlass für den Bewertungsdialog. */
  bewertungAnlass?: (anlass: 'speichern') => void;
  ohneVerlauf?: (fn: () => void) => void;
  /** F12: leeres Projekt FIRST BEAT einsetzen (erster Start); nach dem Start Season, Weihnachts-Fenster oder die Frage
   * „TOUR“ (season.ts). */
  tourProjekt?: () => void;
  startAnbieten?: () => void;
  /** Lauf 10 (B18): gespeicherten Bedienzustand einsetzen (begrenzt; Unlesbares → Grundstellung). */
  bedienungSetzen?: (roh: unknown) => void;
}

const GERAET_UND_BEDIENUNG = [...GERAET_FELDER, ...BEDIEN_FELDER];

/**
 * Höchstens so lange bleibt eine Änderung ungespeichert (Regel 1). Kurz, weil iOS das JavaScript der WebView beim
 * Wechsel in den Hintergrund sofort einfriert: Weder `visibilitychange` noch ein Zeitgeber laufen dann zu Ende
 * (im Simulator gemessen, Lauf 4 T5). Darum wird während einer Reglerbewegung alle 250 ms geschrieben, nicht erst
 * nach einer Ruhepause.
 */
export const PAUSE_MS = 250;

/** NEU-Namenseingabe: Das neue Projekt entsteht erst, wenn der Name fertig ist (danach ist das Tempo ein normaler Wert). */
function assistent(st: Z): boolean {
  const ed = st.nameEd as { mode?: string } | null;
  return ed?.mode === 'new';
}

export class Speicherung {
  private bereit = false;
  private startLauf: Promise<void> | null = null;
  private basis: Z | null = null; // Zustand der zuletzt angestoßenen Projekt-Speicherung
  private geraetBasis: Z | null = null;
  private geraetUhr: ReturnType<typeof setTimeout> | null = null;
  /** Zustand beim letzten Schreiben der Geräte-Dateien: geschrieben wird nur die, deren Felder sich geändert haben. */
  private geraetGeschrieben: Z | null = null;
  private wartet: Z | null = null;
  private uhr: ReturnType<typeof setTimeout> | null = null;
  private kette: Promise<unknown> = Promise.resolve();
  private liste: Kopf[] = [];
  /** Stand des alten Projekts, solange der NEU-Assistent läuft. */
  private vorNeu = false;
  /** Kennung, auf die der Zeiger `geraet/zuletzt` in der Ablage steht (`null` = unbekannt oder keiner). */
  private zeiger: string | null = null;

  constructor(
    private m: Maschine,
    private ablage: Ablage,
    /** Zustand einer frischen Maschine: Standardwerte für fehlende Felder. */
    private vorlage: Z,
    private fehler: (e: unknown) => void = (e) => console.error('Ablage:', e),
  ) {}

  private schreiben<T>(f: () => Promise<T>): Promise<T | undefined> {
    const p = this.kette.then(f).catch((e) => {
      this.fehler(e);
      return undefined;
    });
    this.kette = p;
    return p;
  }

  private listeZeigen() {
    this.m.setState({ projects: this.liste.map((k) => ({ id: k.id, name: k.name, bpm: k.bpm })) });
  }

  private get auto() {
    const setup = this.m.state.setup as number[] | undefined;
    return (setup?.[AUTO_SPEICHERN] ?? 1) === 1;
  }

  /** App-Start: Geräte-Einstellungen, Projektliste, zuletzt benutztes Projekt (Regel 2). Reacts StrictMode ruft Effekte
   * im Entwicklungsmodus doppelt auf; gestartet wird einmal, ein zweiter Aufruf endet mit demselben Start (wer danach
   * etwas anstößt, etwa die Season am Apple-Konto, wartet so auf den fertigen Start). */
  starten() {
    return (this.startLauf ??= this.startenEinmal());
  }

  private async startenEinmal() {
    let bedienung: unknown = null;
    try {
      const b = await this.ablage.lesen('geraet', 'bedienung');
      if (b) bedienung = JSON.parse(b) as unknown;
    } catch (e) {
      this.fehler(e);
    }
    try {
      const g = await this.ablage.lesen('geraet', 'einstellungen');
      if (g) {
        const d = JSON.parse(g) as Z;
        const teil: Z = {};
        for (const f of GERAET_FELDER) if (d[f] !== undefined) teil[f] = d[f];
        if (teil.kits !== undefined) teil.kits = kitsEinsetzen(teil.kits);
        if (teil.eigene !== undefined) teil.eigene = eigeneEinsetzen(teil.eigene);
        // SETUP geprüft; anderes `setupFormat` → Werkswerte.
        if (teil.setup !== undefined) teil.setup = setupEinsetzen(teil.setup, d.setupFormat);
        // MASTER 0–100; ein unlesbarer Wert käme als Nicht-Zahl beim Motor an.
        if (teil.master !== undefined) teil.master = masterEinsetzen(teil.master, this.vorlage.master);
        if (teil.tourStand !== undefined) teil.tourStand = tourStandEinsetzen(teil.tourStand);
        if (teil.season !== undefined) teil.season = seasonEinsetzen(teil.season);
        this.m.setState(teil);
      }
    } catch (e) {
      this.fehler(e);
    }
    // Lauf 15 (B33): die Samples vor dem Projekt — sonst wären seine Sample-Spuren beim ersten Abgleich still.
    try {
      this.m.setState({ samples: await samplesLesen(this.ablage) });
    } catch (e) {
      this.fehler(e);
    }
    try {
      this.liste = await projekteLesen(this.ablage);
    } catch (e) {
      this.fehler(e);
    }
    let zuletzt: string | null = null;
    try {
      const z = await this.ablage.lesen('geraet', 'zuletzt');
      zuletzt = z ? String((JSON.parse(z) as Z).id) : null;
      this.zeiger = zuletzt;
    } catch (e) {
      this.fehler(e);
    }
    // Fehlt der Zeiger „zuletzt“ (oder ist er unlesbar), ist das zuletzt benutzte Projekt das jüngste der Liste.
    zuletzt ??= this.liste[0]?.id ?? null;
    let geladen = false;
    // Allererster Start (kein Projekt in der Ablage; F12, Willi 2026-11-28): Der Demo-Beat (`demo.ts`) liegt als Projekt
    // unter LOAD, offen ist das leere FIRST BEAT, in dem der Rundgang den ersten Beat baut.
    const ersterStart = !zuletzt;
    if (ersterStart) {
      try {
        this.liste = await projektSchreiben(this.ablage, demoDatei(), this.liste, false);
      } catch (e) {
        this.fehler(e);
      }
      try {
        if (this.m.tourProjekt) this.ohneVerlauf(() => this.m.tourProjekt!());
        else this.einsetzenGeprueft(JSON.stringify(demoDatei()), { sel: 9, cursor: 0 });
        this.m.verlaufLeeren?.();
      } catch (e) {
        this.fehler(e);
      }
    }
    if (zuletzt) {
      try {
        const text = await this.ablage.lesen('projekte', zuletzt);
        if (text) {
          this.einsetzenGeprueft(text);
          geladen = true;
        }
      } catch (e) {
        this.fehler(e);
      }
      if (!geladen) this.m.say('NEW PROJECT', 'CAN\'T READ');
      else this.fehlendMelden();
    }
    // Neues Projekt (erster Start oder Ersatz): Die Demo-Kennung nur, solange es die Datei noch nicht gibt — sonst
    // eine eigene, damit nichts Vorhandenes überschrieben wird (Prüfbefund 2).
    if (!geladen && (zuletzt || this.liste.some((k) => k.id === this.m.state.projId))) {
      this.m.setState({ projId: neueId() });
    }
    // Lauf 10 (B18): dort weiter, wo man war — nach dem Projekt, weil Cursor und Spur an dessen Spuren begrenzt werden.
    if (bedienung !== null) {
      // Abschluss-Prüfung Lauf 10, Befund 11: zeichnet die Oberfläche damit nicht, gilt die Grundstellung der Bedienung.
      const vorher = this.m.state;
      try {
        this.ohneVerlauf(() => this.m.bedienungSetzen?.(bedienung));
        this.m.renderVals?.();
      } catch (e) {
        this.fehler(e);
        this.ohneVerlauf(() => this.m.setState(vorher));
      }
    }
    this.listeZeigen();
    this.geraetBasis = this.m.state;
    this.geraetGeschrieben = this.m.state;
    this.bereit = true;
    // Erster Start (oder Ersatzprojekt): sofort in die Ablage, damit es in der Liste steht und „zuletzt“ ist.
    if (!geladen && this.auto) {
      this.basis = this.m.state;
      await this.projektSpeichern(this.m.state);
    } else this.basis = this.m.state;
    // Season, Weihnachts-Fenster oder die Frage „TOUR“ (die Maschine weiß, was schon kam).
    this.m.startAnbieten?.();
    await this.weihnachtssong();
  }

  /** Season, Regel 8: Hat der Merker aus dem iCloud-Konto das Gerät nach dem Start freigeschaltet, kommt der
   * Weihnachtssong wie beim Start unter LOAD (in der Schreib-Kette, damit er kein Speichern überholt). */
  weihnachtssongNachreichen() {
    return this.schreiben(() => this.weihnachtssong());
  }

  /** Season, Regel 5: Ein freigeschaltetes Gerät bekommt den vollen Weihnachtssong TINSEL SWING einmal als Projekt
   * unter LOAD (hinter den eigenen Projekten; das offene Projekt bleibt offen). Der Merker steht in der Geräte-Datei:
   * Wer den Song löscht, bekommt ihn nicht wieder. */
  private async weihnachtssong() {
    const season = seasonEinsetzen(this.m.state.season);
    if (!season.xmas2026 || season.song) return;
    try {
      const d = xmasSong90er();
      if (!verfuegbar({ season }, 'songs', d.name)) return;
      if (!this.liste.some((k) => k.id === d.id)) {
        const mit = await projektSchreiben(this.ablage, d, this.liste, false);
        this.liste = mit.filter((k) => k.id !== d.id).concat(mit.filter((k) => k.id === d.id));
      }
      this.ohneVerlauf(() => this.m.setState({ season: { ...season, song: true } }));
      this.listeZeigen();
    } catch (e) {
      this.fehler(e);
    }
  }

  /** Nach jeder Zustandsänderung aufrufen. Billig: vergleicht nur Referenzen. */
  beobachten() {
    if (!this.bereit) return;
    const st = this.m.state;
    // Geräte-Einstellungen ebenso gedrosselt (Prüfbefund 8: sonst eine Datei je Raste am Master-Regler).
    if (geaendert(this.geraetBasis, st, GERAET_UND_BEDIENUNG)) {
      this.geraetBasis = st;
      this.geraetUhr ??= setTimeout(() => this.geraetJetzt(), PAUSE_MS);
    }
    // NEU-Namenseingabe: altes Projekt beim Start sofort schreiben, während der Eingabe nichts speichern.
    const imAssistenten = assistent(st);
    if (imAssistenten && !this.vorNeu) {
      this.vorNeu = true;
      void this.jetzt();
      return;
    }
    if (imAssistenten) return;
    this.vorNeu = false;
    if (!geaendert(this.basis, st)) return;
    // Anderes Projekt (NEU, LADEN): Was vom alten noch wartet, sofort schreiben.
    if (this.wartet && this.wartet.projId !== st.projId) this.jetzt();
    this.basis = st;
    if (!this.auto) return;
    this.wartet = st;
    // Gedrosselt, nicht entprellt: Die erste Änderung startet die Uhr, weitere warten mit (spätestens nach PAUSE_MS).
    if (!this.uhr) this.uhr = setTimeout(() => this.jetzt(), PAUSE_MS);
  }

  private geraetJetzt() {
    if (this.geraetUhr) clearTimeout(this.geraetUhr);
    this.geraetUhr = null;
    const st = this.m.state, alt = this.geraetGeschrieben;
    this.geraetGeschrieben = st;
    if (geaendert(alt, st, GERAET_FELDER)) {
      const teil: Z = geraetAuszug(st);
      teil.setupFormat = SETUP_FORMAT;
      void this.schreiben(() => this.ablage.schreiben('geraet', 'einstellungen', JSON.stringify(teil)));
    }
    // Lauf 10 (B18): Bedienzustand in eigener kleiner Datei (Abschluss-Prüfung, Befund 5).
    if (geaendert(alt, st, BEDIEN_FELDER)) {
      const bedienung: Z = {};
      for (const f of BEDIEN_FELDER) bedienung[f] = st[f];
      void this.schreiben(() => this.ablage.schreiben('geraet', 'bedienung', JSON.stringify(bedienung)));
    }
    return this.kette;
  }

  /** Eine gelesene Datei einsetzen und einmal zeichnen; wirft, und der alte Zustand bleibt, wenn das scheitert. */
  private einsetzenGeprueft(text: string, extra: Z = {}) {
    const teil = einsetzen(this.vorlage, text);
    const vorher = this.m.state;
    this.ohneVerlauf(() => this.m.setState({ ...teil, ...extra }));
    try {
      this.m.renderVals?.();
    } catch (e) {
      this.ohneVerlauf(() => this.m.setState(vorher));
      throw e;
    }
    this.m.verlaufLeeren?.();
  }

  /** Lauf 15 (B33, T1): Spielt das Projekt ein Sample, das es nicht mehr gibt, bleibt die Spur still und das Display
   * sagt es (kein Absturz, kein alter Klang — FEHLER E13). */
  private fehlendMelden(): boolean {
    const n = fehlendeSamples((this.m.state.tracks as { sound: string }[]) ?? []);
    if (n) this.m.say(`${n} ${n === 1 ? 'TRACK' : 'TRACKS'} STILL`, 'SAMPLE MISSING');
    return n > 0;
  }

  private ohneVerlauf(fn: () => void) {
    if (this.m.ohneVerlauf) this.m.ohneVerlauf(fn);
    else fn();
  }

  /** Wartende Änderung sofort schreiben (Pause abgelaufen, App geht in den Hintergrund). */
  jetzt(): Promise<unknown> {
    if (this.geraetUhr) void this.geraetJetzt();
    if (this.uhr) clearTimeout(this.uhr);
    this.uhr = null;
    const w = this.wartet;
    this.wartet = null;
    return w ? this.projektSpeichern(w) : this.kette;
  }

  /** Der Zeiger „zuletzt“ (Regel 2) wird nur geschrieben, wenn er wechselt: Beim Reglerdrehen wäre er sonst alle 250 ms
   * eine zweite Datei je Speichern. */
  private async zeigerSetzen(id: string) {
    if (this.zeiger === id) return;
    await this.ablage.schreiben('geraet', 'zuletzt', JSON.stringify({ id }));
    this.zeiger = id;
  }

  private projektSpeichern(st: Z, ueberschreiben = false) {
    return this.schreiben(async () => {
      const d = auszug(st);
      this.liste = await projektSchreiben(this.ablage, d, this.liste, ueberschreiben);
      await this.zeigerSetzen(d.id);
      this.listeZeigen();
      return true;
    });
  }

  /** SPEICHERN-Pad (Regel 3): sofort, mit Meldung. */
  async speichern() {
    if (this.uhr) clearTimeout(this.uhr);
    this.uhr = null;
    this.wartet = null;
    const st = this.m.state;
    this.basis = st;
    const ok = await this.projektSpeichern(st, true);
    this.m.say(String(st.projName), ok ? 'SAVED' : 'ERROR');
    if (ok) this.m.bewertungAnlass?.('speichern'); // F5 (W3)
  }

  /**
   * SPEICHERN ALS (B59, Regel P1, Willi 2026-10-25): Kopie unter `name`, danach geht es in der Kopie weiter. Das Original
   * bekommt vorher, was noch wartet (mit AUTO-SPEICHERN aus bleibt es beim letzten SPEICHERN). Die Kopie hat eine neue
   * Kennung, zieht CHANCE aber wie das Original (`seedVon`) und bekommt eigene Kopien der Takes, bevor die Oberfläche auf
   * sie wechselt. Ein anderes Projekt mit dem Namen ersetzt sie wie SPEICHERN (die Nachfrage stellt die Bedienung).
   */
  async speichernAls(name: string, takesKopieren?: (von: string, nach: string) => Promise<void>) {
    await this.jetzt();
    const st = this.m.state, alt = String(st.projId), neu = neueId();
    // In der Kette, damit kein Löschen dazwischenkommt; scheitert das Kopieren, bleibt alles beim Original.
    const kopiert = await this.schreiben(async () => {
      await takesKopieren?.(alt, neu);
      return true;
    });
    // Prüfung nach Build 34 (P2): Wurde während des Kopierens ein anderes Projekt geladen oder angelegt, gehören die
    // kopierten Takes nicht zu dessen Inhalt — dann entsteht keine Kopie.
    if (!kopiert || String(this.m.state.projId) !== alt) {
      this.m.say(name, 'ERROR');
      return;
    }
    // Neue Kennung = leerer RÜCKGÄNGIG-Verlauf (wie LADEN): eine Stufe zurück hieße sonst, im Original weiterzuschreiben.
    this.ohneVerlauf(() => this.m.setState({ projId: neu, projName: name, seedVon: String(st.seedVon || '') || alt }));
    this.m.verlaufLeeren?.();
    if (this.uhr) clearTimeout(this.uhr);
    this.uhr = null;
    this.wartet = null;
    this.basis = this.m.state;
    const ok = await this.projektSpeichern(this.m.state, true);
    this.m.say(name, ok ? 'SAVED AS' : 'ERROR');
    if (ok) this.m.bewertungAnlass?.('speichern'); // F5 (W3)
  }

  /**
   * PROJEKT › LÖSCHEN (Willi 2026-10-25; die Nachfrage stellt die Bedienung): löscht ein anderes Projekt aus der Ablage.
   * Das geladene Projekt lässt sich nicht löschen. Seine Takes nimmt die Ablage der App im selben Zug mit
   * (`loeschen_in` in `lib.rs`: erst die Datei, dann die Takes; scheitern nur die Takes, ist das Projekt trotzdem weg).
   */
  async loeschen(p: { id?: string; name: string }) {
    const id = p.id;
    if (!id || id === String(this.m.state.projId)) return;
    await this.jetzt();
    const ok = await this.schreiben(async () => {
      await this.ablage.loeschen('projekte', id);
      this.liste = this.liste.filter((k) => k.id !== id);
      this.listeZeigen();
      return true;
    });
    const n = (this.m.state.projects as unknown[]).length;
    this.m.setState({ plSel: Math.max(0, Math.min(Number(this.m.state.plSel) || 0, n - 1)) });
    this.m.say(p.name, ok ? 'DELETED' : 'ERROR');
  }

  /** Projekt aus der Liste laden. Das laufende Stück stoppt; Wartendes vom alten wird vorher geschrieben. */
  async laden(p: { id?: string; name: string }) {
    await this.jetzt();
    let text: string | null | undefined;
    try {
      text = p.id ? await this.ablage.lesen('projekte', p.id) : null;
      if (!text) throw new Error('not found');
      // PUNCH-IN (gehalten/eingerastet) ist Spielzustand des alten Stücks (Lauf 5, Gegenprüfung Frage 4). Der Cursor
      // beginnt vorn, weil er sonst hinter dem Ende einer kürzeren Taktart stehen kann (Abschluss-Prüfung Lauf 9).
      this.einsetzenGeprueft(text, {
        playing: false, g: 0, tStart: 0, queued: null, tSel: 0, held: {}, latch: {}, cursor: 0, okt: {},
      });
      this.basis = this.m.state;
      const id = p.id;
      if (id) void this.schreiben(() => this.zeigerSetzen(id));
      if (!this.fehlendMelden()) this.m.say(p.name, 'LOADED');
    } catch (e) {
      this.fehler(e);
      this.m.say(p.name, 'CAN\'T READ');
    }
  }

  /** Lauf 15 (B33): Name, Art oder Grundton eines Samples sofort sichern (FEHLER E14) — in der Kette, damit zwei
   * schnelle Änderungen in ihrer Reihenfolge ankommen. */
  sampleSchreiben(x: SampleInfo) {
    return this.schreiben(() => this.ablage.schreiben('samples', x.id, JSON.stringify(x)));
  }

  /** Lauf 15 (Regel 13): Wie viele gespeicherte Projekte das Sample spielen — das laufende aus dem Zustand, alle anderen
   * aus der Ablage (Kennung `sample:<id>` irgendwo in Spuren oder Teilen). */
  async sampleNutzung(id: string): Promise<number> {
    const k = JSON.stringify(sampleSound(id));
    const st = this.m.state;
    let n = JSON.stringify({ t: st.tracks, s: st.teile }).includes(k) ? 1 : 0;
    for (const p of await this.ablage.liste('projekte')) {
      if (p === st.projId) continue;
      try {
        if ((await this.ablage.lesen('projekte', p))?.includes(k)) n++;
      } catch {
        // Unlesbar: zählt nicht.
      }
    }
    return n;
  }

  /** Lauf 15 (Regel 13, FEHLER E5): ein Sample löschen — nur nach LÖSCHEN und SET (`sampleLoeschen` in maschine.ts). */
  sampleLoeschen(id: string) {
    return this.schreiben(() => this.ablage.loeschen('samples', id));
  }

  /** Was noch auf das Schreiben wartet, verfällt, und nichts Neues wird mehr geschrieben: Der Zustand ließ sich nicht
   * zeichnen (App.tsx), in der Ablage soll der letzte bleiben, der es noch tat. Danach beginnt die App neu. */
  verwerfen() {
    if (this.uhr) clearTimeout(this.uhr);
    if (this.geraetUhr) clearTimeout(this.geraetUhr);
    this.uhr = null;
    this.geraetUhr = null;
    this.wartet = null;
    this.bereit = false;
  }

  /** Für Tests: alle Schreibvorgänge abgeschlossen. */
  fertig() {
    return this.kette;
  }
}
