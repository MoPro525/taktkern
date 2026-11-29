// Typen der Anzeige (`renderVals`): was die Oberfläche von der Bedienlogik bekommt, um Display, Pads, Regler und
// Listen zu zeichnen.
import type { Eintrag } from './musik';

/** Was eine Liste zu einer ihrer Zeilen beiträgt: Marke links, anderer Name, Wert rechts, Zwischenzeile. */
export interface Zeilenzusatz { mark?: string; name?: string; tag?: string; kopf?: string }
/** Eine Liste über dem Display: Zeilen, Markierung (`key` = ihr Zustandsfeld), Kopfzeile, was SET tut. `eintraege` nennt
 * Zwischenzeilen, die das Rad überspringt; mit `setVal` stellt das Rad einen Wert statt der Markierung (NEU · TEMPO). */
export interface Liste {
  items: string[]; sel: number; left: string | undefined; set: () => void;
  key: 'sel2' | 'smpSel' | 'setupSel' | 'helpIdx' | 'infoSel' | 'ossSel' | 'ossZeile' | 'kitSel' | 'exportSel' | 'plSel' | 'projSel' | null;
  eintraege?: Eintrag[]; mk?: (n: string, i: number) => Zeilenzusatz;
  val?: number; max?: number; setVal?: (v: number) => void;
}
/** Ein Pad, wie die Oberfläche es zeichnet: Farbe (`PAD` in design.ts), Rahmen in px, `leer` = nicht belegt (Schrift
 * blass), Leuchtpunkt 0/1/2, Kennzeile `tag`, große Schrift `main` (+ `sub`), Schriftgröße; `ton` = das Pad spielt einen
 * Ton (dann klickt es nicht). */
export interface Pad {
  bg: string; rahmen: number; leer: boolean; led: number; gedrueckt: boolean; ton: boolean;
  tag: string; main: string; sub: string; size: number;
  down: () => void; up: () => void;
  /** F12: das Pad, das der Rundgang gerade verlangt (blinkt); `hell` = es wirkt in diesem Schritt und bleibt im
   * Schatten hell (freies Einspielen). */
  tour?: boolean; hell?: boolean;
}
/** Was ein Schieber oder Regler der Oberfläche meldet (wie das `change` eines Eingabefelds). */
export interface Wertereignis { target: { value: string | number } }
/** Ein Regler der offenen Seite: Name, Anzeige, Wert, kleinster und größter Wert, was ein neuer Wert tut; zuletzt der
 * volle Name für Screenreader, wo die Beschriftung gekürzt ist. */
export type ReglerDef = [name: string, anzeige: string, wert: number, min: number, max: number, setzen: (v: number) => void, aria?: string];
export type Punkt = [number, number];
/** Bild eines FORMEN-Abschnitts im Display (Koordinaten 0–100 × 0–40): Kurve, Balken der Wellenform, Marken. */
export interface Formbild {
  bild: string; huelle: string; balken: { x: string; b: string; h: number; an: boolean }[];
  start?: string; ende?: string; linien?: { p: string; schwach?: boolean }[]; punkte?: { x: number; y: number }[];
  /** HALL: Höhe des Nachhalls je Punkt (für die Fläche unter der Kurve). */
  hoehen?: number[];
}
/** Eine Zelle des Rasters (Ansicht SPUR): Strich der Note, Wellenform eines Takes, Lock-Punkt, Gleit-Schräge. Maße sind
 * Zahlen oder fertige CSS-Werte. */
export interface Zelle {
  /** F12: der Step, den der Rundgang gerade verlangt (blinkt), bzw. ein Step, auf den noch ein Schlag soll (leuchtet). */
  tour?: boolean; soll?: boolean;
  label: string; bg: string; shadow: string; pick: () => void;
  tickDisplay: string; tickTop: number | string; tl: number; tr: number; tb: string; tickColor: string; tickBg: string;
  wd: string; wa: number | string; wb: number | string; waH: number | string; wbH: number | string;
  mx: number | string; lockD: string; condT: string; gDisplay: string; gTop: number | string; gAng: number | string;
}
