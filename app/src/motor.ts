// Verbindung zum Klangmotor (Tauri-Befehle aus `src-tauri/src/lib.rs`). Im normalen Browser (Vorschau, Tests)
// gibt es keinen Motor; dann bleibt es still und die Oberfläche läuft trotzdem.
import type { JsBefehl, Sammlung, SampleInfo } from './logik/musik';
import type { Konto } from './logik/season-konto';

export interface Stand {
  laeuft: boolean;
  pos: number;
  steps: number[];
  /** Laufender Teil im Motor und Position seines Anfangs (Lauf 9). */
  teil: number;
  start: number;
  rate: number;
  puffer: number;
  latenz_ms: number;
  neustarts: number;
  unterbrechungen: number;
  routenwechsel: number;
  sitzung_puffer: number;
  fehler: string[];
  /** Zählt jede neue Störung des Motors (Klang lädt nicht, kein Audio-Ausgang); `fehler_kurz` ist ihr Display-Text. */
  fehler_nr: number;
  fehler_kurz: string;
  /** Es gibt einen Audio-Ausgang; ohne ihn kommen Befehle nicht an, bis der Wächter ihn neu aufgebaut hat. */
  ausgang: boolean;
  /** Lauf 12, T6: Spitzenpegel seit der letzten Abfrage (linear) je Spur und Summe L/R, Eingriff des Limiters in dB. */
  pegel: number[];
  summe: [number, number];
  eingriff_db: number;
  /** B75: zählt PLAY und STOP vom Sperrbildschirm; ändert sich die Zahl, gilt `laeuft` für die Anzeige. */
  fern: number;
}

export type Aufruf = <T>(befehl: string, args?: Record<string, unknown>) => Promise<T>;

/**
 * Mindestabstand zwischen zwei Abfragen des Motors (Willi 2026-11-18: „Ja, jedes zweite Bild“). Bei 60 Bildern je
 * Sekunde ist das jedes zweite Bild (30 Abfragen), bei 120 jedes dritte (40). Jede Abfrage geht als Anfrage durch
 * WebKit und kostete in jedem Bild allein rund 9 % eines Kerns in der Oberfläche und 10 % in der App (Analyse,
 * Nachtrag 2). Lauflicht und Pegel folgen dadurch bis zu 17 ms später.
 */
export const ABFRAGE_MS = 25;

/** Ist seit der letzten Abfrage (`zuletzt`, `null` = noch keine) genug Zeit vergangen? */
export const abfrageFaellig = (jetzt: number, zuletzt: number | null) => zuletzt === null || jetzt - zuletzt >= ABFRAGE_MS;

export class MotorVerbindung {
  private aufruf: Aufruf | null = null;
  private laden: Promise<void> = Promise.resolve();
  ladend = 0;
  /** Befehle kamen nicht (alle) beim Motor an (kein Ausgang, Warteschlange voll). Die App gleicht dann mit dem nächsten
   * Stand alles neu ab und setzt die Marke zurück; sonst bliebe etwa eine Note hängen, deren Ende verloren ging. */
  gestoert = false;
  /** Der Motor konnte so viele Befehle nicht lesen (Unsinn im Zustand); sie fehlen, der Rest kam an. */
  beiAbgelehnt: ((n: number) => void) | null = null;

  constructor(aufruf?: Aufruf) {
    if (aufruf) {
      this.aufruf = aufruf;
      return;
    }
    const tauri = (globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    if (tauri) {
      this.aufruf = async (b, args) => (await import('@tauri-apps/api/core')).invoke(b, args);
    }
  }

  get verbunden() {
    return this.aufruf !== null;
  }

  /** Befehle in Reihenfolge; während Klänge laden, warten sie (L12: ein früher Pad-Druck spielt danach). */
  befehle(liste: JsBefehl[]) {
    if (!this.aufruf || !liste.length) return;
    const a = this.aufruf;
    this.laden = this.laden.then(() => a<number | undefined>('befehle', { liste })).then(
      (abgelehnt) => {
        if (abgelehnt) this.beiAbgelehnt?.(abgelehnt);
      },
      (e) => {
        this.gestoert = true;
        console.error('Motor:', e);
      },
    );
  }

  /** Ein Abgleich: Klänge laden, dann die Befehle. Ein `leeren` vorneweg geht vor den Klängen, weil der Motor dabei auch
   * die Takes wegwirft — sonst wären die eben geladenen nach einem Audio-Neustart wieder weg (Prüfung nach Build 34, P1). */
  abgleich(klaenge: { spur: number; kennung: string | null; teil?: number; take?: boolean }[], befehle: JsBefehl[], fertig?: () => void) {
    const vorab = befehle[0]?.art === 'leeren' ? befehle.slice(0, 1) : [];
    this.befehle(vorab);
    this.klaenge(klaenge, fertig);
    this.befehle(befehle.slice(vorab.length));
  }

  klaenge(liste: { spur: number; kennung: string | null; teil?: number; take?: boolean }[], fertig?: () => void) {
    if (!this.aufruf || !liste.length) return;
    const a = this.aufruf;
    this.ladend++;
    this.laden = this.laden
      .then(() => a('klaenge', { liste }))
      .then(
        () => undefined,
        (e) => console.error('sounds:', e),
      )
      .finally(() => {
        this.ladend--;
        fertig?.();
      });
  }

  private vorhoerNr = 0;

  /** Vorhören aus den Listen (Lauf 10, B19): nicht in der Befehlskette, damit ein langsames Laden keine Pad-Befehle
   * aufhält; jede Anfrage bekommt eine Nummer, der Motor spielt nur die jüngste. Die Nummer steigt auch über ein
   * Neuladen der Oberfläche hinweg (Zeit in Millisekunden × 1000), weil der Motor seine letzte behält (Abschluss-Prüfung
   * Lauf 10, Befund 3). */
  vorhoeren(kennung: string, ton: number, velo: number, dauer: number) {
    if (!this.aufruf) return;
    const nr = (this.vorhoerNr = Math.max(this.vorhoerNr + 1, Date.now() * 1000));
    this.aufruf<boolean>('vorhoeren_klang', { kennung, ton, velo, dauer, nr }).catch((e) => console.error('preview:', e));
  }

  /** Export (Lauf 7, G6): wartet, bis die Klänge geladen sind, rechnet aber neben den Befehlen her — die laufende
   * Wiedergabe bekommt ihre Befehle weiter sofort. Gibt die geschriebenen Dateien zurück. Titel (= `name`) und
   * `interpret` stehen in den Dateien (B60). */
  async exportieren(liste: JsBefehl[], art: 'wav' | 'stems', name: string, interpret: string, spurnamen: string[]): Promise<string[]> {
    if (!this.aufruf) throw new Error('no engine');
    await this.laden;
    return this.aufruf<string[]>('exportieren', { liste, art, name, interpret, spurnamen });
  }

  /** Lauf 15 (B33), F21: IMPORT — Dateien-App mit mehreren Dateien und Ordnern; die neuen Samples (schon angelegt) oder
   * `null` bei Abbruch. */
  async sampleImportieren(): Promise<Sammlung | null> {
    if (!this.aufruf) throw new Error('no engine');
    return this.aufruf<Sammlung | null>('sample_importieren');
  }

  /** Lauf 15 (B33): RESAMPLE — ein Durchlauf von Teil `teil` des ganzen Stands; wartet wie der Export, bis die Klänge
   * geladen sind. Gibt das neue Sample zurück (schon angelegt). */
  async resample(liste: JsBefehl[], teil: number, name: string): Promise<SampleInfo> {
    if (!this.aufruf) throw new Error('no engine');
    await this.laden;
    return this.aufruf<SampleInfo>('sample_resample', { liste, teil, name });
  }

  /** Lauf 15 (B33): AUFNEHMEN starten; gibt das Mikro zurück (AIRPODS, IPHONE, WIRED). Wirft „MIC OFF“, wenn abgelehnt. */
  async aufnahmeStarten(schwelle: number, nr: number): Promise<string> {
    if (!this.aufruf) throw new Error('no engine');
    return this.aufruf<string>('aufnahme_starten', { schwelle, nr });
  }

  aufnahmeSchwelle(schwelle: number) {
    if (!this.aufruf) return;
    this.aufruf<void>('aufnahme_schwelle', { schwelle }).catch((e) => console.error('Schwelle:', e));
  }

  /** Stand der Aufnahme (jedes Bild, solange sie läuft); `null` = keine. */
  async aufnahmeStand(): Promise<{ phase: string; pegel_db: number; sekunden: number; mikro: string; fehler: string | null } | null> {
    if (!this.aufruf) return null;
    try {
      return await this.aufruf('aufnahme_stand');
    } catch {
      return null;
    }
  }

  /** Aufnahme beenden: behalten → das neue Sample (schon angelegt) oder `null` (nichts kam über die Schwelle). */
  async aufnahmeBeenden(behalten: boolean, name: string, nr: number): Promise<SampleInfo | null> {
    if (!this.aufruf) return null;
    return this.aufruf<SampleInfo | null>('aufnahme_beenden', { behalten, name, nr });
  }

  /** Lauf 16 (B34): Take-Aufnahme einer Vocals-Spur starten (Mikro auf, im Motor vorgemerkt). `korrektur` = SETUP › LATENZ
   * in ms je AIRPODS, IPHONE, WIRED. Wirft „MIC OFF“, wenn abgelehnt. */
  async takeAufnahmeStarten(projekt: string, teil: number, spur: number, nr: number, korrektur: number[]): Promise<{ mikro: string; kopfhoerer: boolean; id: string }> {
    if (!this.aufruf) throw new Error('no engine');
    return this.aufruf('take_aufnahme_starten', { projekt, teil, spur, nr, korrektur });
  }

  /** Stand der Take-Aufnahme (jedes Bild); `null` = keine. Fertig mit dem neuen Take (schon geschrieben). */
  async takeAufnahmeStand(): Promise<{ phase: string; nr: number; sekunden: number; fehler: string | null; take: { id: string; sekunden: number; spitzen: number[] } | null } | null> {
    if (!this.aufruf) return null;
    try {
      return await this.aufruf('take_aufnahme_stand');
    } catch {
      return null;
    }
  }

  /** Lauf 16 (Regel 10): Wellenform (256 Spitzen) und Länge eines Takes. */
  async takeSpitzen(projekt: string, id: string): Promise<{ sekunden: number; spitzen: number[] }> {
    if (!this.aufruf) throw new Error('no engine');
    return this.aufruf('take_spitzen', { projekt, id });
  }

  /** Lauf 16 (Regel 9): Audiodatei eines gelöschten Takes entfernen. */
  takeLoeschen(projekt: string, id: string) {
    if (!this.aufruf) return;
    this.aufruf<void>('take_loeschen', { projekt, id }).catch((e) => console.error('delete take:', e));
  }

  /** SPEICHERN ALS (B59): die Takes von Projekt `von` in Projekt `nach` kopieren (wirft, wenn das scheitert). */
  takesKopieren(von: string, nach: string): Promise<void> {
    if (!this.aufruf) return Promise.resolve();
    return this.aufruf<void>('takes_kopieren', { von, nach });
  }

  /** Take-Aufnahme `nr` beenden: verwerfen, oder (V1, `behalten`) bis jetzt als Take behalten — den liefert dann
   * `takeAufnahmeStand`. */
  takeAufnahmeBeenden(nr: number, behalten = false) {
    if (!this.aufruf) return Promise.resolve();
    return this.aufruf<void>('take_aufnahme_beenden', { nr, behalten }).catch((e) => console.error('Take:', e));
  }

  /** Lauf 12 (B41): Dateien des letzten Exports in die Ordnerwahl der Dateien-App oder ins Teilen-Menü (iPhone). */
  exportZeigen(weg: 'dateien' | 'teilen') {
    if (!this.aufruf) return;
    this.aufruf<void>('export_zeigen', { weg }).catch((e) => console.error('Export zeigen:', e));
  }

  /** F5 (W2, W3): Apples Bewertungsdialog erbitten; ob er erscheint, entscheidet Apple. */
  bewertungFragen() {
    if (!this.aufruf) return;
    this.aufruf<void>('bewertung_fragen').catch((e) => console.error('Bewertung:', e));
  }

  /** F19: der Link `taktkern://…`, mit dem die App geöffnet wurde (einmal; danach `null`). */
  async linkAbholen(): Promise<string | null> {
    if (!this.aufruf) return null;
    return (await this.aufruf<string | null>('link_abholen').catch(() => null)) ?? null;
  }

  /** F19: meldet jeden Link, der die laufende App öffnet (Ereignis `link` aus `lib.rs`). */
  beiLink(fn: () => void) {
    if (!this.aufruf) return;
    void import('@tauri-apps/api/event').then((e) => e.listen('link', fn)).catch((e) => console.error('Link:', e));
  }

  /** Season (Regeln 7–10): das iCloud-Konto für `season-konto.ts`; ohne Tauri `null`. Antwortet der Speicher nicht,
   * gilt „nicht freigeschaltet“. */
  get seasonKonto(): Konto | null {
    const a = this.aufruf;
    if (!a) return null;
    return {
      lesen: async () => (await a<boolean>('season_icloud_lesen').catch(() => false)) === true,
      merken: () => void a<void>('season_icloud_merken').catch((e) => console.error('Season iCloud:', e)),
      beiAenderung: (fn) => void import('@tauri-apps/api/event')
        .then((e) => e.listen<boolean>('season-icloud', (x) => fn(x.payload === true)))
        .catch((e) => console.error('Season iCloud:', e)),
    };
  }

  /** F5 (W6): Bewertungsseite im App Store öffnen. */
  bewertungOeffnen() {
    if (!this.aufruf) return;
    this.aufruf<void>('bewertung_oeffnen').catch((e) => console.error('Bewertung:', e));
  }

  /** F13: SETUP › MANUAL — das Handbuch-PDF in Apples PDF-Ansicht. */
  handbuchZeigen() {
    if (!this.aufruf) return;
    this.aufruf<void>('handbuch_zeigen').catch((e) => console.error('Handbuch:', e));
  }

  /** Live-Aufnahme (Lauf 7, T9): Lage der Spur in Steps bei der gerade gehörten Position; `null` im Vorzähler. */
  async hoerlage(spur: number): Promise<number | null> {
    if (!this.aufruf) return null;
    try {
      return await this.aufruf<number | null>('hoerlage', { spur });
    } catch {
      return null;
    }
  }

  /** FORMEN · SAMPLE (seit Lauf 8, B12): Wellenform eines Klangs fürs Display — Spitzenwerte 0–1 und Dauer in Sekunden. */
  async wellenform(kennung: string, punkte: number): Promise<{ punkte: number[]; sekunden: number; schleife: [number, number] | null } | null> {
    if (!this.aufruf) return null;
    try {
      return await this.aufruf<{ punkte: number[]; sekunden: number; schleife: [number, number] | null }>('wellenform', { kennung, punkte });
    } catch (e) {
      console.error('Wellenform:', e);
      return null;
    }
  }

  /** SETUP → AUDIO-PUFFER (Lauf 7, T16): Wunsch in Frames; der Strom wird neu aufgebaut, wenn er sich ändert. */
  async audioPuffer(frames: number): Promise<void> {
    if (!this.aufruf) return;
    try {
      await this.aufruf<boolean>('audio_puffer', { frames });
    } catch (e) {
      console.error('Audio-Puffer:', e);
    }
  }

  private wach: boolean | null = null;

  /** Bildschirmsperre aussetzen bzw. wieder zulassen (`wachBleiben` in musik.ts); geht nur bei einer Änderung hinaus. */
  wachBleiben(an: boolean) {
    if (!this.aufruf || an === this.wach) return;
    this.wach = an;
    this.aufruf<void>('wach_bleiben', { an }).catch((e) => console.error('wach_bleiben:', e));
  }

  private feld = '';

  /** B75 (Regel 5): Projektname und Interpret für das Feld auf dem Sperrbildschirm; geht nur bei einer Änderung hinaus. */
  jetztLaeuft(titel: string, interpret: string) {
    const neu = titel + '\n' + interpret;
    if (!this.aufruf || neu === this.feld) return;
    this.feld = neu;
    this.aufruf<void>('jetzt_laeuft', { titel, interpret }).catch((e) => console.error('jetzt_laeuft:', e));
  }

  private hinten: boolean | null = null;

  /** B75: SETUP › BACKGROUND PLAY an den Motor; geht nur bei einer Änderung hinaus. */
  hintergrundSpiel(an: boolean) {
    if (!this.aufruf || an === this.hinten) return;
    this.hinten = an;
    this.aufruf<void>('hintergrund_spiel', { an }).catch((e) => console.error('hintergrund_spiel:', e));
  }

  async stand(): Promise<Stand | null> {
    if (!this.aufruf) return null;
    try {
      return await this.aufruf<Stand>('stand');
    } catch {
      return null;
    }
  }
}
