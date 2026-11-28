// Gehaltenes endet auf jedem Weg (AGENTS.md, Lehre E2/E3; Analyse 2026-11-17): zwei Finger auf einem Pad, App-Wechsel.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';

type Pad = { ton?: boolean; main?: string; down?: () => void; up?: () => void };
const pads = (m: Maschine) => m.renderVals().pads as Pad[];

function spiel() {
  const an: [number, number][] = [];
  const aus: [number, number][] = [];
  const m = new Maschine({
    spielen: (spur: number, ton: number) => an.push([spur, ton]),
    loslassen: (spur: number, ton: number) => aus.push([spur, ton]),
  });
  m.setState({ padMode: 'spiel', shift: false, playing: false, hold: null, view: 'spur', overlay: null });
  const tonPads = pads(m).flatMap((p, i) => (p.ton && p.down && p.up ? [i] : []));
  expect(tonPads.length).toBeGreaterThan(1);
  return { m, an, aus, a: tonPads[0], b: tonPads[1] };
}

describe('SPIEL: Pad halten', () => {
  it('ein Finger: nach dem Loslassen springt der Cursor weiter', () => {
    const { m, a } = spiel();
    const c = m.state.cursor;
    pads(m)[a].down!();
    expect(m.state.hold).toBe(c);
    pads(m)[a].up!();
    expect(m.state.hold).toBeNull();
    expect(m.state.cursor).toBeGreaterThan(c);
  });

  it('zwei Finger auf demselben Pad: danach hängt nichts — der nächste Tipp setzt eine neue Note und springt weiter', () => {
    const { m, a, b, an, aus } = spiel();
    pads(m)[a].down!();
    pads(m)[a].down!();
    pads(m)[a].up!();
    pads(m)[a].up!();
    expect(m.state.hold).toBeNull();
    expect(m.spielGehalten()).toBe(0);
    expect(aus.length, 'jeder angeschlagene Ton endet').toBe(an.length);
    const c = m.state.cursor;
    pads(m)[b].down!();
    expect(m.state.hold, 'eine neue Note am Cursor, kein Akkordton auf dem alten Step').toBe(c);
    pads(m)[b].up!();
    expect(m.state.hold).toBeNull();
    expect(m.state.cursor).toBeGreaterThan(c);
  });

  it('zwei Pads: erst wenn das letzte losgelassen ist, springt der Cursor', () => {
    const { m, a, b } = spiel();
    const c = m.state.cursor;
    pads(m)[a].down!();
    pads(m)[b].down!();
    pads(m)[a].up!();
    expect(m.state.hold, 'das zweite Pad liegt noch').toBe(c);
    expect(m.state.cursor).toBe(c);
    pads(m)[b].up!();
    expect(m.state.hold).toBeNull();
    expect(m.state.cursor).toBeGreaterThan(c);
  });
});

describe('App-Wechsel: alles Gehaltene endet', () => {
  it('gehaltener Ton verklingt, das SPIEL-Pad ist los, ein spätes Loslassen ändert nichts mehr', () => {
    const { m, a, an, aus } = spiel();
    pads(m)[a].down!();
    expect(an.length).toBe(1);
    expect(aus.length).toBe(0);
    m.allesLoslassen();
    expect(aus).toEqual(an);
    expect(m.state.hold).toBeNull();
    expect(m.spielGehalten()).toBe(0);
    const danach = m.state;
    pads(m)[a].up!();
    expect(m.state).toBe(danach);
    expect(aus.length).toBe(1);
  });

  it('PUNCH-IN: gehaltene Effekte enden, eingerastete bleiben; die gedrückte Funktionstaste kommt hoch', () => {
    const m = new Maschine({});
    m.setState({ held: { 2: true, 5: true }, latch: { 7: true }, pressed: 'fx' });
    m.allesLoslassen();
    expect(m.state.held).toEqual({});
    expect(m.state.latch).toEqual({ 7: true });
    expect(m.state.pressed).toBeNull();
  });

  it('liegt nichts, ändert sich nichts (kein Speichern, kein Neuzeichnen)', () => {
    const m = new Maschine({});
    const vorher = m.state;
    m.allesLoslassen();
    expect(m.state).toBe(vorher);
  });
});
