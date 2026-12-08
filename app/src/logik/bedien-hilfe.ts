// Gemeinsame Helfer der Bedien-Tests (bis 2026-11-19 der Kopf von `bedienung.test.ts`): eine Maschine mit Mitschrift,
// Zustand, Anzeige, Tasten, Regler und die Befehle, die eine Handlung beim Motor auslöst.
import { Maschine } from './maschine';
import { befehleAus, type JsBefehl, type Zustand } from './musik';


export type V = ReturnType<Maschine['renderVals']>;
export interface Fall {
  m: Maschine;
  vorgehoert: [number, number, number, number][];
  gespielt: [number, number, number][];
  losgelassen: [number, number, number][];
}

export function neu(): Fall {
  const f: Fall = { m: null as unknown as Maschine, vorgehoert: [], gespielt: [], losgelassen: [] };
  f.m = new Maschine({
    vorhoeren: (s: number, p: number, o: number, n: number) => f.vorgehoert.push([s, p, o, n]),
    spielen: (s: number, p: number, o: number) => f.gespielt.push([s, p, o]),
    loslassen: (s: number, p: number, o: number) => f.losgelassen.push([s, p, o]),
  });
  return f;
}
export const z = (m: Maschine) => m.state as unknown as Zustand;
export const v = (m: Maschine): V => m.renderVals();
/** Lauf 11 (B27): Namenseingabe beenden — mit dem Pad FERTIG (SET geht nur eine Stelle weiter). */
export const fertig = (m: Maschine) => v(m).pads.find((p: { main: string }) => p.main === 'DONE')!.down();
/** Alle Tasten des Tastenfelds, SHIFT eingeschlossen (Lauf 9: SHIFT ist eine eigene Taste). */
export const tasten = (m: Maschine) => [v(m).fkShift, ...v(m).fkTop, ...v(m).fkBottom];
export function taste(m: Maschine, name: string) {
  tasten(m).find((k: { label: string }) => k.label === name)!.down();
  tasten(m).find((k: { label: string }) => k.label === name)!.up();
}
/** KIT öffnen: seit 1.2.0 die zweite Funktion von STEP (SHIFT + STEP); SHIFT bleibt danach an. */
export function kitOeffnen(m: Maschine) {
  if (!m.state.shift) { taste(m, 'STEP'); taste(m, 'SHIFT'); } else taste(m, 'STEP');
}
export const drehen = (m: Maschine, label: string, wert: number) =>
  v(m).encs.find((e: { label: string }) => e.label === label)!.change({ target: { value: String(wert) } });
/** Befehle, die eine Bedienhandlung beim Motor auslöst. */
export function befehle(m: Maschine, tun: () => void): JsBefehl[] {
  const alt = z(m);
  tun();
  return befehleAus(alt, z(m));
}
