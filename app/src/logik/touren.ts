// Die Touren des Geräts: die Anfänger-Tour (`tour.ts`, FIRST BEAT) und die Weihnachts-Tour (`tour-xmas.ts`, nur für
// Geräte, die in der Season freigeschaltet wurden). Der Motor in `maschine.ts` und die Anzeige lesen die laufende Tour
// aus `state.tour.t`.
import { BASICS } from './tour';
import type { TourDef, TourId, TourStand } from './tour';
import { XMAS } from './tour-xmas';

export const TOUREN: Record<TourId, TourDef> = { basics: BASICS, xmas: XMAS };

/** Stand der Touren aus der Geräte-Datei, geprüft: eine Stelle zum Weitermachen nur für eine Tour, die das kennt, und
 * ein Kapitel, das es gibt. */
export function tourStandEinsetzen(x: unknown): TourStand {
  const d = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const aus: TourStand = { gefragt: d.gefragt === true };
  const s = (typeof d.stelle === 'object' && d.stelle !== null ? d.stelle : null) as Record<string, unknown> | null;
  const def = s && typeof s.tour === 'string' && Object.prototype.hasOwnProperty.call(TOUREN, s.tour) ? TOUREN[s.tour as TourId] : null;
  if (s && def && def.weiterAb !== null && Number.isInteger(s.kap) && (s.kap as number) >= 0 && (s.kap as number) < def.kapitel.length) aus.stelle = { tour: def.id, kap: s.kap as number, laeuft: s.laeuft === true };
  return aus;
}
