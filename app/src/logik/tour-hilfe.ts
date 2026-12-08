// Gemeinsame Helfer der Tour-Tests (`tour.test.ts` Anfänger-Tour, `tour-xmas.test.ts` Weihnachts-Tour): ein Gerät wie
// nach dem allerersten Start und die Bedienung über die echte Oberfläche, so wie der Nutzer sie anfasst.
import { expect, vi } from 'vitest';
import { Maschine } from './maschine';
import { einstimmig, spurFxListe } from './musik';
import { werkseinstellung } from './projekt';
import { tasten, v } from './bedien-hilfe';

export type Z = Record<string, unknown>;
export type Pad = { main: string; tour?: boolean; down: () => void; up: () => void };
type Knopf = { label: string; ziel: boolean; tun: () => void };
export type Tour = { kopf: string; klein: boolean; zeilen: string[]; knoepfe: Knopf[] } | null;
export type Ziel = { teil?: string; stopp?: number; taste?: string };

/** Der SEITE-Schieber ist ein Motorfader: Nach einem Funktions- oder Ansichtswechsel fährt er Raste für Raste. Die
 * Testdatei schaltet dafür `vi.useFakeTimers()` ein. */
const fahren = () => { vi.advanceTimersByTime(900); };

let zaehler = 0;
/** Lage des Beats in Steps, wie der Motor sie beim Einspielen meldet. */
export const lage = { wert: 0 };
export const fluss = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
/** Gerät wie nach dem allerersten Start: leeres FIRST BEAT, die Frage „TOUR“ steht da. */
export function geraet() {
  const m: Maschine = new Maschine({
    vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined,
    spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s, m.state.tracks[s].chain),
    neueId: () => `p-tour-${++zaehler}`,
    lage: () => Promise.resolve(lage.wert),
    einstimmig: (i: number) => einstimmig(m.state.tracks[i].sound, i), // wie in der App: Bass und Lead ab Werk einstimmig
    werk: () => werkseinstellung(new Maschine({}).state as Z),
  });
  m.tourProjekt();
  m.startAnbieten();
  return m;
}
export const anz = (m: Maschine) => v(m) as unknown as { tour: Tour; tourZiele: Ziel[]; tourHell: Ziel[]; rows: { groups: { cells: { tour?: boolean; soll?: boolean }[] }[] }[] };
export const tour = (m: Maschine) => anz(m).tour;
export const knopf = (m: Maschine, label: string) => { m.geste(); tour(m)!.knoepfe.find((k) => k.label === label)!.tun(); fahren(); };
export const ziele = (m: Maschine) => anz(m).tourZiele.map((z) => z.taste ?? z.teil + (z.stopp === undefined ? '' : ':' + z.stopp));
export const pads = (m: Maschine) => v(m).pads as unknown as Pad[];
export const zielPads = (m: Maschine) => pads(m).filter((p) => p.tour).map((p) => p.main);
export const zellen = (m: Maschine, feld: 'tour' | 'soll') => anz(m).rows[0].groups.flatMap((g) => g.cells).map((c, k) => (c[feld] ? k : -1)).filter((k) => k >= 0);
export const pad = (m: Maschine, p: number | string) => { m.geste(); const x = typeof p === 'number' ? pads(m)[p] : pads(m).find((q) => q.main === p)!; x.down(); x.up(); };
export const taste = (m: Maschine, name: string) => { m.geste(); const k = tasten(m).find((x: { label: string }) => x.label === name)!; k.down(); k.up(); fahren(); };
export const set = (m: Maschine) => { m.geste(); v(m).toggle(); };
export const ansicht = (m: Maschine, i: number) => { v(m).onViewSlide({ target: { value: String(i) } }); fahren(); };
export const seite = (m: Maschine, i: number) => v(m).onPageSlide({ target: { value: String(i) } });
export const rad = (m: Maschine, wert: number) => v(m).onWheel({ target: { value: String(wert) } });
export const regler = (m: Maschine, i: number, wert: number) => v(m).encs[i].change({ target: { value: String(wert) } });
export const start = (m: Maschine) => { m.geste(); v(m).togglePlay(); };
export const rec = (m: Maschine) => { m.geste(); v(m).recTaste(); };
export const schritt = (m: Maschine) => m.state.tour!.i;
export const zeile = (m: Maschine) => tour(m)!.zeilen[0];
export const stepsVon = (m: Maschine, i: number) => m.state.tracks[i].notes.map((n, k) => (n ? k : -1)).filter((k) => k >= 0);
export const anhoeren = (m: Maschine) => { expect(ziele(m)).toEqual(['play']); start(m); expect(m.state.playing).toBe(true); start(m); expect(m.state.playing).toBe(false); };
export const spurWaehlen = (m: Maschine, i: number) => { if (m.state.padMode !== 'spiel') taste(m, 'PLAY'); expect(ziele(m)).toEqual(['shift']); taste(m, 'SHIFT'); expect(pads(m)[i].tour).toBe(true); pad(m, i); };
/** Schläge wie geführt: Der Rundgang zeigt erst SET (Cursor steht richtig) bzw. Rad und Step, dann SET. */
export const gefuehrt = (m: Maschine, steps: number[]) => {
  for (const k of steps) {
    if (m.state.cursor !== k) { expect(ziele(m)).toEqual(['rad']); expect(zellen(m, 'tour')).toEqual([k]); rad(m, k); }
    expect(ziele(m)).toEqual(['set']);
    set(m);
  }
};

// ---- Der Tour von Hand folgen (Weihnachts-Tour ohne Band): immer das bedienen, was der Schritt gerade verlangt, über
// die echte Oberfläche, wie ein Nutzer, der den umrandeten Zielen folgt. Ein Pad mit `halten` bleibt liegen, bis der
// Schritt es nicht mehr hält oder `los` sagt; Regler und Rad drehen auf den Wert, den das Ziel nennt; in Listen dreht
// das Rad, bis das Ziel wechselt. ----
import { STEP_HALTEN_MS } from './maschine';
import { istZeigen, zieleVon } from './tour';
import type { Ziel as TourZiel } from './tour';

/** Die Pads, die gerade liegen (je Gerät). */
const liegend = new WeakMap<Maschine, number[]>();
const padNr = (m: Maschine, z: TourZiel) => (typeof z.pad === 'number' ? z.pad : pads(m).findIndex((p) => p.main === z.pad));
/** Eine Handlung: das nächste Ziel des laufenden Schritts bedienen. `false`, wenn es nichts zu bedienen gab. */
export function handgriff(m: Maschine): boolean {
  const def = m.tourDef(), t = m.state.tour;
  if (!def || !t) return false;
  const s = def.schritte[t.i], liegt = liegend.get(m) || [];
  liegend.set(m, liegt);
  const los = (p: number) => { pads(m)[p].up(); liegt.splice(liegt.indexOf(p), 1); };
  if (istZeigen(s) || (s.vonHand && t.ok)) { for (const p of liegt.slice()) los(p); knopf(m, 'NEXT'); return true; }
  const z = zieleVon(s, m.state);
  // Loslassen, was der Schritt nicht mehr hält.
  for (const p of liegt.slice()) { const x = z.find((y) => y.pad !== undefined && padNr(m, y) === p); if (!x || x.los || !x.halten) { los(p); return true; } }
  const offenesPad = z.find((y) => y.pad !== undefined && !y.los && liegt.indexOf(padNr(m, y)) < 0);
  if (offenesPad) {
    const p = padNr(m, offenesPad);
    if (p < 0) throw new Error('Pad ' + String(offenesPad.pad) + ' gibt es hier nicht: ' + s.zeilen.join(' | '));
    m.geste();
    if (offenesPad.halten) { pads(m)[p].down(); liegt.push(p); if (m.state.padMode === 'step') vi.advanceTimersByTime(STEP_HALTEN_MS); return true; }
    pads(m)[p].down(); pads(m)[p].up();
    return true;
  }
  const x = z.find((y) => y.teil !== undefined || y.taste !== undefined);
  if (!x) return false;
  if (x.taste) { taste(m, x.taste); return true; }
  const teil = x.teil as string;
  if (teil === 'ansicht') ansicht(m, x.stopp as number);
  else if (teil === 'seite') seite(m, x.stopp as number);
  else if (teil === 'shift') taste(m, 'SHIFT');
  else if (teil === 'set') set(m);
  else if (teil === 'play') start(m);
  else if (teil === 'rec') rec(m);
  else if (teil === 'vor') { m.geste(); v(m).next(); }
  else if (teil === 'zurueck') { m.geste(); v(m).prev(); }
  else if (teil.indexOf('regler') === 0) {
    if (x.wert === undefined) throw new Error('Regler ohne Zielwert: ' + s.zeilen.join(' | '));
    regler(m, Number(teil.slice(6)), x.wert);
  } else if (teil === 'rad') {
    if (x.wert !== undefined) rad(m, x.wert);
    else {
      // Eine Liste: drehen, bis das Rad nicht mehr dran ist (oder der Schritt weitergeht).
      const max = (v(m) as unknown as { wheelMax: number }).wheelMax, i0 = t.i, dran = () => { const jetzt = m.state.tour; return !!jetzt && jetzt.i === i0 && !jetzt.ok && zieleVon(s, m.state).some((y) => y.teil === 'rad'); };
      for (let w = 0; w <= max && dran(); w++) rad(m, w);
      if (dran()) throw new Error('Das Rad findet sein Ziel nicht: ' + s.zeilen.join(' | '));
    }
  }
  return true;
}
/** Der Tour von Hand folgen, solange `weiter` gilt. Meldet, wenn eine Handlung nichts bewegt. */
export function folgen(m: Maschine, weiter: (m: Maschine) => boolean, grenze = 6000) {
  let steht = 0;
  for (let n = 0; n < grenze && m.state.tour && weiter(m); n++) {
    const vor = m.state, def = m.tourDef()!, s = def.schritte[m.state.tour.i];
    if (!handgriff(m)) throw new Error('Nichts zu bedienen bei: ' + s.zeilen.join(' | '));
    vi.advanceTimersByTime(900);
    steht = m.state === vor ? steht + 1 : 0;
    if (steht > 3) throw new Error('Die Bedienung bewegt nichts bei: ' + s.zeilen.join(' | ') + ' · Ziele ' + JSON.stringify(zieleVon(s, m.state)));
  }
}
