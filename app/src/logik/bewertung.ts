// Bewertungsdialog (Backlog F5, Regeln W1–W6 von Willi 2026-11-27; Vorbild: Apple „Requesting App Store reviews“ und
// HIG „Ratings and reviews“). Die App bittet Apples System-Dialog nur an zwei Stellen und höchstens einmal je
// App-Version; ob er erscheint, entscheidet Apple (höchstens dreimal in 365 Tagen). Hier stehen die Zähler und die
// Regeln ohne Oberfläche; wann ein Anlass eintritt und ob gerade Ruhe ist, weiß die Bedienlogik (`maschine.ts`).
import type { Ablage } from './projekt';

/** W2: nach einem Export, sobald die Export-Liste zu ist. W3: beim Speichern eines Projekts. */
export type Anlass = 'export' | 'speichern';

/** Zähler in `geraet/bewertung`. Tage als `JJJJ-MM-TT` in Ortszeit. */
export interface Bewertung {
  /** Erster Tag, an dem die App lief. */
  erster: string;
  /** Zuletzt gezählter Tag. */
  zuletzt: string;
  /** An wie vielen verschiedenen Tagen die App lief. */
  tage: number;
  /** App-Version, in der zuletzt gefragt wurde (W5). */
  gefragt: string;
}

/** W1: nie in den ersten zwei Tagen. */
const WARTE_TAGE = 2;
/** W3: wer nicht exportiert, wird erst nach so vielen Nutzungstagen gefragt. */
const TAGE_OHNE_EXPORT = 5;
/** W2: Ruhe nach dem Anlass, bevor gefragt wird (ms). */
export const BEWERTUNG_RUHE = 2000;

const TAG = /^\d{4}-\d{2}-\d{2}$/;
const zwei = (n: number) => String(n).padStart(2, '0');

export const heuteLokal = (d = new Date()) => d.getFullYear() + '-' + zwei(d.getMonth() + 1) + '-' + zwei(d.getDate());

/** Ganze Kalendertage von `a` bis `b`. */
const tageZwischen = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/** Zähler aus der Ablage; Unlesbares beginnt neu (dann fragt die App frühestens in zwei Tagen wieder). */
export function bewertungEinsetzen(roh: unknown): Bewertung | null {
  const d = roh as Partial<Bewertung> | null;
  if (!d || typeof d !== 'object' || typeof d.erster !== 'string' || !TAG.test(d.erster) || typeof d.zuletzt !== 'string' || !TAG.test(d.zuletzt)) return null;
  return { erster: d.erster, zuletzt: d.zuletzt, tage: Number.isInteger(d.tage) && d.tage! > 0 ? d.tage! : 1, gefragt: typeof d.gefragt === 'string' ? d.gefragt : '' };
}

/** Zählt den heutigen Tag, falls er neu ist. Eine zurückgestellte Uhr zählt nicht doppelt und nicht rückwärts. */
export function tagZaehlen(b: Bewertung | null, heute: string): Bewertung {
  if (!b) return { erster: heute, zuletzt: heute, tage: 1, gefragt: '' };
  return heute > b.zuletzt ? { ...b, zuletzt: heute, tage: b.tage + 1 } : b;
}

/** W1, W3, W5. Der Export (W2) reicht als Anlass allein; das Speichern nur nach fünf Nutzungstagen. */
export function darfFragen(b: Bewertung, heute: string, version: string, anlass: Anlass): boolean {
  if (b.gefragt === version) return false;
  if (tageZwischen(b.erster, heute) < WARTE_TAGE) return false;
  return anlass === 'export' || b.tage >= TAGE_OHNE_EXPORT;
}

/** Hält die Zähler in der Ablage und bittet um den Dialog, wenn die Regeln es erlauben. */
export class Bewertungen {
  private stand: Bewertung | null = null;
  private bereit: Promise<void> | null = null;

  constructor(private ablage: Ablage, private version: string, private fragen: () => void, private heute: () => string = heuteLokal) {}

  /** Beim Start der App: Zähler lesen und den Tag zählen. Gefragt wird hier nie (W1: nie beim Öffnen). */
  starten() {
    return (this.bereit = this.zaehlen(true));
  }

  private async zaehlen(lesen: boolean) {
    try {
      if (lesen) {
        const text = await this.ablage.lesen('geraet', 'bewertung');
        this.stand = bewertungEinsetzen(text ? JSON.parse(text) : null);
      }
    } catch { /* unlesbar: neu beginnen */ }
    const neu = tagZaehlen(this.stand, this.heute());
    if (neu !== this.stand) await this.schreiben(neu);
  }

  private async schreiben(neu: Bewertung) {
    this.stand = neu;
    try { await this.ablage.schreiben('geraet', 'bewertung', JSON.stringify(neu)); } catch (e) { console.error('Bewertung:', e); }
  }

  /** Ein Anlass nach der Ruhezeit. Liefert, ob um den Dialog gebeten wurde. */
  async anlass(anlass: Anlass): Promise<boolean> {
    await (this.bereit || this.starten());
    await this.zaehlen(false); // die App kann über Mitternacht offen geblieben sein
    const b = this.stand;
    if (!b || !darfFragen(b, this.heute(), this.version, anlass)) return false;
    // Vor dem Aufruf merken: Apple meldet nicht zurück, ob der Dialog erschien, und zweimal je Version fragt die App nie.
    await this.schreiben({ ...b, gefragt: this.version });
    this.fragen();
    return true;
  }
}
