// Die Rückrufe, über die die Bedienlogik (`maschine.ts`) die App erreicht: Klangmotor, Ablage, Haptik.
// Jeder ist freiwillig, weil die Tests die Logik ohne App bauen und der Browser keinen Motor hat; die Logik fragt
// darum vor jedem Aufruf `if (this.props.x)`. `App.tsx` muss alle liefern (`satisfies Record<keyof Rueckrufe, unknown>`).
// Ein Tippfehler auf einer der beiden Seiten ist seit der Umstellung auf TypeScript ein Typfehler im Build.
import type { Anlass } from './bewertung';
import type { SampleInfo } from './musik';
import type { ProjektZeile, Stand } from './typen';

/** Wellenform eines Klangs für FORMEN · SAMPLE: Spitzen je Punkt, Länge, Schleife als Anteil 0–1. */
interface Welle { punkte: number[]; sekunden: number; schleife?: [number, number] | null }
/** Spitzen eines Takes für das Raster der Vocals-Spur. */
export interface TakeBild { sekunden: number; spitzen: number[] }

export interface Rueckrufe {
  // ---- Klangmotor: spielen ----
  spielen?: (spur: number, m: number, oct: number, gleiten?: number, velo?: number) => void;
  loslassen?: (spur: number, m: number, oct: number) => void;
  vorhoeren?: (spur: number, m: number, oct: number, steps: number) => void;
  klangVorhoeren?: (name: string, spur: number) => void;
  /** Gehörter Step der Spur für die Live-Aufnahme; `null` = steht. */
  lage?: (spur: number) => number | null | Promise<number | null>;
  einstimmig?: (spur: number) => boolean;
  spurFx?: (spur: number) => string[];
  welle?: (spur: number) => Welle | null;
  // ---- Klangmotor: Export, Samples, Takes (fehlen im Browser) ----
  exportieren?: (art: 'wav' | 'stems') => void;
  exportZeigen?: (weg: 'dateien' | 'teilen') => void;
  sampleImportieren?: () => Promise<{ info: SampleInfo; abgeschnitten: boolean } | null>;
  resample?: (teil: number, name: string) => Promise<SampleInfo>;
  aufnahmeStarten?: (schwelle: number, nr: number) => Promise<string>;
  aufnahmeSchwelle?: (schwelle: number) => void;
  aufnahmeBeenden?: (behalten: boolean, name: string, nr: number) => Promise<SampleInfo | null>;
  takeAufnahmeStarten?: (projekt: string, teil: number, spur: number, nr: number, korrektur: number[]) => Promise<{ mikro: string; kopfhoerer: boolean; id: string }>;
  takeAufnahmeBeenden?: (nr: number, behalten?: boolean) => void;
  takeSpitzen?: (projekt: string, id: string) => Promise<TakeBild>;
  takeLoeschen?: (projekt: string, id: string) => void;
  // ---- Ablage ----
  speichern?: () => void;
  speichernAls?: (name: string) => void;
  laden?: (p: ProjektZeile) => void;
  projektLoeschen?: (p: ProjektZeile) => void;
  neueId?: () => string;
  /** Zustand nach WERKSEINSTELLUNG. */
  werk?: () => Partial<Stand>;
  sampleSchreiben?: (x: SampleInfo) => void;
  /** In wie vielen gespeicherten Projekten das Sample liegt. */
  sampleNutzung?: (id: string) => number | Promise<number>;
  sampleLoeschen?: (id: string) => void;
  // ---- Bewertung (F5) ----
  /** W2, W3: ein Anlass ist eingetreten und die Ruhezeit ist um; die App prüft Zähler und Version. */
  bewertung?: (anlass: Anlass) => void;
  /** W6: Bewertungsseite im App Store öffnen. */
  bewertungOeffnen?: () => void;
  // ---- Anleitung (F13) ----
  /** SETUP › MANUAL: das Handbuch als PDF in Apples PDF-Ansicht zeigen (Teilen-Knopf: Dateien, AirDrop, KI-Apps). */
  handbuchZeigen?: () => void;
  // ---- Haptik ----
  raste?: () => void;
  motor?: (an: boolean) => void;
  hebel?: (an: boolean) => void;
}
