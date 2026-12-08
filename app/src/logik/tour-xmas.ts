// Die Weihnachts-Tour des XMAS-Updates 1.2.0 gehört nicht zum öffentlichen Stand (LICENSING.md). Im öffentlichen Stand
// schaltet die Season nie frei (season.ts), darum steht XMAS unter SETUP › TOUR nie zur Wahl; die Tour bleibt hier leer,
// damit `touren.ts` und die Geräte-Datei dieselbe Form haben wie in der App.
import type { TourDef } from './tour';

export const XMAS: TourDef = { id: 'xmas', kapitel: [], schritte: [], projekt: '', weiterAb: null, stand: () => null };
