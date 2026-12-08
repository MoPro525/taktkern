// F23 (Willi 2026-11-30, aus einem Reddit-Kommentar; Vorbild MPC ERASE): In der Ansicht TRACK löscht das große Rad bei
// gehaltenem SET jede Note, über die der Cursor fährt. Regeln von Willi am 2026-11-30 bestätigt („Ja, so bauen“).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { neu, taste, v } from './bedien-hilfe';
import type { Maschine } from './maschine';
import { VOCALS } from './musik';

/** Steps der gewählten Spur, an denen eine Note beginnt. */
const gesetzt = (m: Maschine, ti = m.state.sel) => m.state.tracks[ti].notes.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
/** SET drücken (wie App.tsx: jede Berührung meldet erst `geste`). */
const setDruck = (m: Maschine) => { m.geste(); v(m).toggle(); v(m).setHalten(); };
const rad = (m: Maschine, wert: number) => { m.geste(); v(m).onWheel({ target: { value: String(wert) } }); };
const inTrack = (m: Maschine, sel: number, cursor: number) => { m.setState({ sel, view: 'spur', cursor }); };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('F23 · SET halten und Rad drehen löscht Steps', () => {
  it('Regel 1–2: löscht jede überfahrene Note der gewählten Spur, auch die unter dem Startstep', () => {
    const { m } = neu();
    inTrack(m, 0, 0); // KICK des Demo-Beats: 0, 4, 8, 12
    expect(gesetzt(m).slice(0, 4)).toEqual([0, 4, 8, 12]);
    const andere = gesetzt(m, 1);
    setDruck(m); // SET auf der Kick bei 0 löscht sie schon (wie bisher)
    rad(m, 9);
    expect(gesetzt(m).filter((i) => i < 16)).toEqual([12]);
    expect(m.state.cursor).toBe(9);
    expect(gesetzt(m, 1)).toEqual(andere); // nur die gewählte Spur
    v(m).setLos();
    expect(m.state.setZug).toBeNull();
    expect(m.state.toast?.v).toBe('CLEARED 3');
  });

  it('Regel 2: auf leerem Step setzt SET erst wie bisher; drehe ich danach, ist auch diese Note wieder weg', () => {
    const { m } = neu();
    inTrack(m, 0, 1);
    setDruck(m);
    expect(gesetzt(m)).toContain(1);
    rad(m, 3);
    expect(gesetzt(m).filter((i) => i < 4)).toEqual([0]);
  });

  it('Regel 1: eine lange Note verschwindet ganz, wenn nur ihre Mitte überfahren wird, mit allen Tönen', () => {
    const { m } = neu();
    inTrack(m, 9, 0);
    m.putNote(9, 2, { toene: [48, 52, 55], len: 6 });
    m.setState({ cursor: 5 });
    setDruck(m); // SET mitten in der Note löscht sie (wie bisher)
    m.putNote(9, 2, { toene: [48, 52, 55], len: 6 }); // wieder da, Zug läuft
    rad(m, 6);
    expect(m.state.tracks[9].notes[2]).toBeNull();
  });

  it('Regel 3: beide Richtungen; zurückdrehen holt nichts wieder', () => {
    const { m } = neu();
    inTrack(m, 0, 12);
    setDruck(m);
    rad(m, 3);
    expect(gesetzt(m).filter((i) => i < 16)).toEqual([0]);
    rad(m, 15);
    expect(gesetzt(m).filter((i) => i < 16)).toEqual([0]);
  });

  it('Regel 4: der ganze Zug ist ein Schritt ZURÜCK', () => {
    const { m } = neu();
    inTrack(m, 0, 0);
    const vorher = gesetzt(m);
    setDruck(m);
    rad(m, 5);
    rad(m, 13);
    v(m).setLos();
    m.geste(); m.zurueck();
    expect(gesetzt(m)).toEqual(vorher);
  });

  it('Regel 5: geht auch bei laufendem Beat; das Display sagt, was das Rad jetzt tut', () => {
    const { m } = neu();
    inTrack(m, 0, 0);
    m.setState({ playing: true });
    setDruck(m);
    expect(v(m).ctxLeft).toBe('HOLD SET · WHEEL CLEARS');
    rad(m, 4);
    expect(v(m).ctxRight).toBe('CLEARED 2');
  });

  it('ohne gehaltenes SET bewegt das Rad nur den Cursor (wie bisher); losgelassen ohne Löschen meldet nichts', () => {
    const { m } = neu();
    inTrack(m, 0, 0);
    setDruck(m); v(m).setLos();
    const vorher = gesetzt(m);
    m.setState({ toast: null });
    rad(m, 8);
    expect(gesetzt(m)).toEqual(vorher);
    setDruck(m); v(m).setLos(); // löscht 8 per Tipp, das ist kein Zug
    expect(m.state.toast?.v ?? '').not.toMatch(/CLEARED/);
  });

  it('Regel 6 · Ende kommt nie: Moduswechsel, Ansicht, Spur, SHIFT und App-Wechsel beenden den Zug', () => {
    const wege: [string, (m: Maschine) => void][] = [
      ['Funktion', (m) => taste(m, 'MIX')],
      ['Ansicht', (m) => m.setState({ view: 'alle' })],
      ['Spur', (m) => m.setState({ sel: 3 })],
      ['SHIFT', (m) => taste(m, 'SHIFT')],
      ['App-Wechsel', (m) => m.allesLoslassen()],
    ];
    for (const [, weg] of wege) {
      const { m } = neu();
      inTrack(m, 0, 1);
      setDruck(m);
      expect(m.state.setZug).toBe(0);
      weg(m);
      expect(m.state.setZug ?? null).toBeNull();
    }
  });

  it('Regel 6: kommt das Loslassen nie an, beginnt der nächste SET-Druck einen eigenen Zug (eigener Schritt ZURÜCK)', () => {
    const { m } = neu();
    inTrack(m, 0, 0);
    setDruck(m); rad(m, 5); // Kicks 0 und 4 weg, Loslassen fehlt
    const nachErstem = gesetzt(m);
    m.setState({ cursor: 8 });
    setDruck(m); // löscht 8, neuer Zug
    m.geste(); m.zurueck();
    expect(gesetzt(m)).toEqual(nachErstem);
  });

  it('Regel 7: auf Vocals-Spuren gibt es keinen Löschzug (in STEP gibt es ihn seit F28, `step.test.ts`)', () => {
    const { m: m2 } = neu();
    m2.updTrack(10, (t) => { t.sound = VOCALS; });
    inTrack(m2, 10, 0);
    setDruck(m2);
    expect(m2.state.setZug ?? null).toBeNull();
  });
});
