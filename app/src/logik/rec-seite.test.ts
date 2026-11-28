// Lauf 18 · Versteckte Gesten sichtbar (Funktionskarte „Versteckte Gesten sichtbar machen“, Willi 2026-10-21).
// R1 (B50): REC im Stand an → die Regler zeigen die REC-Seite; PLAY, SEITE oder REC aus führen zurück. REC halten entfällt.
// R2 (B51) steht in `stimm-effekte.test.ts` (T1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';
import { VOCALS } from './musik';

const v = (m: Maschine) => m.renderVals();
const ohneTrenn = (x: string) => x.replace(/­/g, '');
const seite = (m: Maschine) => ohneTrenn(v(m).pageName);
const regler = (m: Maschine) => v(m).encs.map((e: { label: string }) => e.label);
const REC_REGLER = ['QUANTIZE', 'MODE', 'COUNT-IN', 'REC LENGTH'];

/** Melodie-Spur 9 in SPIEL, Seite NOTE. */
function normal() {
  const m = new Maschine({ vorhoeren: () => {}, spielen: () => {}, loslassen: () => {} });
  m.setState({ sel: 8, padMode: 'spiel', view: 'spur', page: 'note' });
  return m;
}
/** Vocals-Spur 6 mit einer App, die die Take-Aufnahme annimmt. */
function vocals() {
  const m = new Maschine({
    vorhoeren: () => {}, spielen: () => {}, loslassen: () => {},
    takeAufnahmeStarten: async () => ({ mikro: 'AIRPODS', kopfhoerer: true, id: 't-neu' }),
    takeAufnahmeBeenden: () => Promise.resolve(),
  });
  m.updTrack(5, (t: { sound: string }) => { t.sound = VOCALS; });
  m.setState({ sel: 5, padMode: 'spiel', view: 'spur', page: 'klang' });
  return m;
}
const rec = (m: Maschine) => v(m).recTaste();

describe('R1 · REC-Seite beim Scharfschalten', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  for (const [name, bau] of [['normale Spur', normal], ['Vocals-Spur', vocals]] as const) {
    it(`${name}: REC im Stand an → REC-Seite; PLAY → die vorige Seite`, () => {
      const m = bau();
      const vorher = seite(m);
      rec(m);
      expect([m.state.rec, seite(m), regler(m)]).toEqual([true, 'REC', REC_REGLER]);
      v(m).togglePlay();
      expect([m.state.rec, m.state.playing, seite(m)]).toEqual([true, true, vorher]);
    });

    it(`${name}: REC im Stand an → SEITE bewegen → die gewählte Seite`, () => {
      const m = bau();
      rec(m);
      v(m).onPageSlide({ target: { value: '2' } });
      expect([m.state.rec, seite(m)]).toEqual([true, 'TIMING']);
      // Auch eine SEITE-Taste auf die Stellung, auf der der Schieber schon steht, führt zurück.
      rec(m); // aus
      rec(m); // wieder an: REC-Seite
      expect(seite(m)).toBe('REC');
      v(m).onPageSlide({ target: { value: '2' } });
      expect(seite(m)).toBe('TIMING');
    });

    it(`${name}: REC im Stand an → REC aus → die vorige Seite`, () => {
      const m = bau();
      const vorher = seite(m);
      rec(m);
      rec(m);
      expect([m.state.rec, m.state.recSeite, seite(m)]).toEqual([false, false, vorher]);
    });
  }

  it('Läuft die Wiedergabe, schaltet REC an, ohne die Seite zu wechseln', () => {
    const m = normal();
    v(m).togglePlay();
    rec(m);
    expect([m.state.rec, seite(m)]).toEqual([true, 'NOTE']);
  });

  it('Ein Take, der von selbst endet, schließt die REC-Seite (REC geht aus)', async () => {
    const m = vocals();
    rec(m);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect((m.state.takeAufn as { phase: string } | null)?.phase).toBe('wartet');
    m.takeStand(null);
    expect([m.state.rec, seite(m)]).toEqual([false, 'TONE']);
  });

  it('Funktion, Ansicht oder eine Stimm-Effekt-Seite lösen die REC-Seite ab; Spurwahl und Regler nicht', () => {
    const wege: [string, (m: Maschine) => void, boolean][] = [
      ['Funktion', (m) => m.setState({ padMode: 'kit' }), false],
      ['Ansicht', (m) => m.setState({ view: 'alle' }), false],
      ['Stimm-Effekt-Seite', (m) => m.setState({ fxSeite: { spur: 8, name: 'Harmony' } }), false],
      ['Spurwahl', (m) => m.setState({ sel: 9 }), true],
      ['Regler', (m) => v(m).encs[0].change({ target: { value: '40' } }), true],
    ];
    for (const [name, weg, bleibt] of wege) {
      const m = normal();
      rec(m);
      weg(m);
      expect(m.state.recSeite, name).toBe(bleibt);
    }
  });

  it('REC halten tut nichts anderes als Tippen: die Taste hat nur „drücken“, nach 2 s bleibt alles, wie es war', () => {
    const m = normal();
    const t = v(m);
    expect(['recDown', 'recUp', 'recLeave'].filter((k) => k in t)).toEqual([]);
    rec(m);
    const nachDruck = [m.state.rec, seite(m)];
    vi.advanceTimersByTime(2000);
    expect([m.state.rec, seite(m)]).toEqual(nachDruck);
    // Vocals: kein „nur die Seite zeigen“ mehr — REC nimmt auf.
    const n = vocals();
    rec(n);
    vi.advanceTimersByTime(2000);
    expect([n.state.rec, (n.state.takeAufn as { phase: string } | null)?.phase, seite(n)]).toEqual([true, 'start', 'REC']);
  });

  it('SHIFT + REC bleibt Capture und öffnet keine Seite', () => {
    const m = normal();
    m.setState({ shift: true });
    rec(m);
    expect([m.state.rec, m.state.recSeite]).toEqual([false, false]);
  });
});
