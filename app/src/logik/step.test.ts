// XMAS-Update 1.2.0, Phase 1 · Bedienung: neue Tastenbelegung (Regeln 1, 2) und die Funktion STEP (F22, Regeln 3–9;
// Vorbild Step-Tasten von Roland TR, Elektron, Novation Circuit). Willi hat die 16 Regeln am 2026-11-29 bestätigt
// (`wiki/projekte/projekt-029-xmas-update.md`). F28 (Willi 2026-12-01 nach Build 55, Regeln S1–S3 bestätigt) löst
// Regel 7 ab: SET halten + Rad löscht wie in PLAY, das Rad wählt alle 16 Spuren, gehaltener Step + Rad wählt den Ton.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAD } from '../design';
import { neu, taste, v } from './bedien-hilfe';
import { STEP_HALTEN_MS, type Maschine } from './maschine';
import { padTon, tonName, VOCALS } from './musik';
import type { Note } from './musik';

type P = { bg: string; leer: boolean; main: string; led: number; rahmen: number; down: () => void; up: () => void };
const pads = (m: Maschine) => v(m).pads as P[];
/** Steps der gewählten Spur, an denen eine Note beginnt. */
const gesetzt = (m: Maschine, ti = m.state.sel) => m.state.tracks[ti].notes.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
const tippen = (m: Maschine, p: number) => { pads(m)[p].down(); pads(m)[p].up(); };
const inStep = (m: Maschine, sel: number) => { m.setState({ sel, view: 'spur', cursor: 0 }); taste(m, 'STEP'); };
/** SET drücken und liegen lassen (wie App.tsx: jede Berührung meldet erst `geste`). */
const setDruck = (m: Maschine) => { m.geste(); v(m).toggle(); v(m).setHalten(); };
const rad = (m: Maschine, wert: number) => { m.geste(); v(m).onWheel({ target: { value: String(wert) } }); };
/** Step-Pad halten, bis es gewählt ist. */
const halten = (m: Maschine, p: number) => { pads(m)[p].down(); vi.advanceTimersByTime(STEP_HALTEN_MS); };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('Regel 1 · Tastenbelegung', () => {
  it('Reihe 1 PLAY·TRACK, STEP·KIT, EDIT·PART, MUTE·SOLO; Reihe 2 CHORD·KEY, FX·PUNCH-IN, SOUND·SHAPE, MIX·MASTER', () => {
    const { m } = neu();
    const paare = (ks: { label: string; shiftLabel: string }[]) => ks.map((k) => k.label + '·' + k.shiftLabel);
    expect(paare(v(m).fkTop)).toEqual(['PLAY·TRACK', 'STEP·KIT', 'EDIT·PART', 'MUTE·SOLO']);
    expect(paare(v(m).fkBottom)).toEqual(['CHORD·KEY', 'FX·PUNCH-IN', 'SOUND·SHAPE', 'MIX·MASTER']);
    taste(m, 'STEP');
    expect([m.state.padMode, m.state.shift]).toEqual(['step', false]);
    taste(m, 'SHIFT');
    expect(m.state.padMode).toBe('kit');
    taste(m, 'CHORD');
    expect(m.state.padMode).toBe('tonart');
    // SAMPLE ist keine Funktion einer Taste mehr (es liegt wieder in SOUND › SAMPLE).
    for (const k of [...v(m).fkTop, ...v(m).fkBottom]) expect(k.shiftLabel).not.toBe('SAMPLE');
  });

  it('Regel 2: Spurwahl über SHIFT + PLAY kehrt nach STEP zurück, wenn ich aus STEP kam, sonst nach PLAY', () => {
    const { m } = neu();
    inStep(m, 0);
    taste(m, 'SHIFT'); // KIT
    taste(m, 'PLAY'); // TRACK
    expect(m.state.padMode).toBe('spuren');
    tippen(m, 3);
    expect([m.state.padMode, m.state.sel, m.state.shift]).toEqual(['step', 3, false]);
    // Aus PLAY: zurück nach PLAY.
    taste(m, 'PLAY');
    taste(m, 'SHIFT');
    tippen(m, 5);
    expect([m.state.padMode, m.state.sel, m.state.shift]).toEqual(['spiel', 5, false]);
    // Aus einer anderen Funktion (MUTE) ebenfalls nach PLAY.
    taste(m, 'STEP'); taste(m, 'MUTE'); taste(m, 'SHIFT'); taste(m, 'PLAY');
    tippen(m, 1);
    expect(m.state.padMode).toBe('spiel');
  });
});

describe('F22 · STEP', () => {
  it('Regel 3: die 16 Pads sind die Steps des Takts, Reihe für Reihe von oben links; gesetzte leuchten', () => {
    const { m } = neu();
    inStep(m, 0); // Kick auf 1, 5, 9, 13
    expect(pads(m).map((p, i) => (p.bg === PAD.orange ? i : -1)).filter((i) => i >= 0)).toEqual([0, 4, 8, 12]);
    expect(pads(m)[1]).toMatchObject({ bg: PAD.dunkel, leer: true, main: '2' });
    expect(v(m).ctxLeft).toBe('BAR 1/1 · STEP 1');
  });

  it('Regel 4: ein Tipp setzt den Schlag und lässt ihn einmal erklingen, ein zweiter löscht ihn; nichts spielt live', () => {
    const f = neu(), { m } = f;
    inStep(m, 0);
    tippen(m, 2);
    expect(gesetzt(m)).toEqual([0, 2, 4, 8, 12]);
    expect(f.vorgehoert.at(-1)).toEqual([0, 57, 0, 0]);
    expect(f.gespielt).toEqual([]);
    expect(pads(m)[2].bg).toBe(PAD.orange);
    tippen(m, 2);
    expect(gesetzt(m)).toEqual([0, 4, 8, 12]);
    tippen(m, 0); // ein Schlag aus dem Demo-Beat
    expect(gesetzt(m)).toEqual([4, 8, 12]);
  });

  it('Regel 5: Halten setzt nichts, sondern wählt den Step (Cursor für TIMING, LOCK, NOTE)', () => {
    const { m } = neu();
    inStep(m, 0);
    pads(m)[6].down();
    vi.advanceTimersByTime(STEP_HALTEN_MS - 1);
    expect(m.state.cursor).toBe(0);
    vi.advanceTimersByTime(1);
    expect(m.state.cursor).toBe(6);
    pads(m)[6].up();
    expect(gesetzt(m)).toEqual([0, 4, 8, 12]);
    expect(pads(m)[6].rahmen).toBe(3);
    // Die Regler der Seite NOTE wirken auf diesen Step (ein gesetzter Schlag: gehalten, dann LENGTH).
    pads(m)[4].down(); vi.advanceTimersByTime(STEP_HALTEN_MS); pads(m)[4].up();
    m.setState({ page: 'note' });
    expect(v(m).ctxLeft).toBe('BAR 1/1 · STEP 5');
    const velo = v(m).encs.find((e: { label: string }) => e.label === 'VELO')!;
    velo.change({ target: { value: '40' } });
    expect((m.state.tracks[0].notes[4] as Note).v).toBe(40);
  });

  it('Ende kommt nie (E2/E3): ein liegendes Step-Pad endet mit dem Funktionswechsel und mit einem zweiten Pad', () => {
    const { m } = neu();
    inStep(m, 0);
    pads(m)[6].down();
    taste(m, 'MUTE');
    vi.advanceTimersByTime(STEP_HALTEN_MS * 2);
    expect(m.state.cursor).toBe(0);
    taste(m, 'STEP');
    pads(m)[6].up(); // das Loslassen kommt nach dem Wechsel: nichts passiert
    expect(gesetzt(m)).toEqual([0, 4, 8, 12]);
    pads(m)[6].down();
    pads(m)[7].down(); // zweiter Finger löst den ersten ab
    pads(m)[6].up();
    expect(gesetzt(m)).toEqual([0, 4, 8, 12]);
    pads(m)[7].up();
    expect(gesetzt(m)).toEqual([0, 4, 7, 8, 12]);
  });

  it('Regel 6: ◀ ▶ blättern Takte, das Display zeigt den Takt; am Rand bleiben sie stehen; ein kurzer letzter Takt lässt Pads dunkel', () => {
    const { m } = neu();
    inStep(m, 2); // zwei Takte, Schläge auf 13, 29, 31
    expect(pads(m).filter((p) => p.bg === PAD.orange).length).toBe(1);
    v(m).next();
    expect(v(m).ctxLeft).toBe('BAR 2/2 · STEP 1');
    expect(pads(m).map((p, i) => (p.bg === PAD.orange ? i : -1)).filter((i) => i >= 0)).toEqual([12, 14]);
    tippen(m, 1);
    expect(gesetzt(m)).toEqual([12, 17, 28, 30]);
    v(m).next();
    expect([m.state.cursor, m.state.toast]).toMatchObject([16, { l: 'LAST BAR', v: 'BAR 2/2' }]);
    v(m).prev(); v(m).prev();
    expect([m.state.cursor, m.state.toast]).toMatchObject([0, { l: 'FIRST BAR' }]);
    // Spur 5 ist 12 Steps lang: die Pads 13–16 bleiben dunkel und tun nichts.
    m.setState({ sel: 4 });
    expect(pads(m).slice(12).every((p) => p.leer && p.bg === PAD.dunkel)).toBe(true);
    tippen(m, 13);
    expect(gesetzt(m, 4)).toEqual([2, 8]);
    // In 3/4 (12 Steps je Takt) bleibt die letzte Reihe dunkel.
    m.setState({ sel: 0, meter: 1 });
    expect(pads(m).slice(12).every((p) => p.leer)).toBe(true);
  });

  it('Regel 8: beim Abspielen wandert ein Licht über die Pads; Setzen geht weiter', () => {
    const { m } = neu();
    inStep(m, 0);
    m.setState({ playing: true, steps: Array(16).fill(5) });
    expect(pads(m)[5]).toMatchObject({ bg: PAD.hell, led: 1 });
    expect(pads(m)[4].bg).toBe(PAD.orange);
    tippen(m, 5);
    expect(gesetzt(m)).toEqual([0, 4, 5, 8, 12]);
  });

  it('Regel 9: in der Ansicht TRACK ohne STEP bleiben Rad und SET wie bisher; STEP in ALL lässt das Rad die Spur wählen', () => {
    const { m } = neu();
    m.setState({ sel: 0, view: 'spur', cursor: 0 });
    taste(m, 'PLAY');
    v(m).onWheel({ target: { value: '2' } });
    expect(m.state.cursor).toBe(2);
    v(m).toggle();
    expect(gesetzt(m)).toEqual([0, 2, 4, 8, 12]);
    taste(m, 'STEP');
    v(m).toggle(); // SET löscht in STEP weiter den Step am Cursor
    expect(gesetzt(m)).toEqual([0, 4, 8, 12]);
    m.setState({ view: 'alle' });
    v(m).onWheel({ target: { value: '9' } });
    expect(m.state.sel).toBe(9);
  });

  it('eine Vocals-Spur hat in STEP keine Steps; alle Pads dunkel, das Display sagt es', () => {
    const { m } = neu();
    m.updTrack(5, (t) => { t.sound = VOCALS; });
    inStep(m, 5);
    expect(pads(m).every((p) => p.leer)).toBe(true);
    expect(v(m).ctxLeft).toBe('VOCALS · NO STEPS');
  });
});

describe('STEP · Zählzeiten auf den Pads (Willi 2026-12-01)', () => {
  it('ein Schlag hat die Steps seiner Taktart: 4/4 und 3/4 je vier (BEAT auf Pad 5, 9, 13), 6/8 je drei (BEAT 2, 3, 4 auf Pad 4, 7, 10)', () => {
    const tags = (meter: number) => {
      const { m } = neu();
      m.taktartSetzen(meter);
      inStep(m, 0);
      return (v(m).pads as unknown as { tag: string }[]).map((p, i) => (p.tag ? i + 1 + ':' + p.tag : '')).filter(Boolean);
    };
    expect(tags(0)).toEqual(['1:BAR 1', '5:BEAT 2', '9:BEAT 3', '13:BEAT 4']);
    expect(tags(1)).toEqual(['1:BAR 1', '5:BEAT 2', '9:BEAT 3']);
    expect(tags(2)).toEqual(['1:BAR 1', '4:BEAT 2', '7:BEAT 3', '10:BEAT 4']);
  });
});

describe('F28 · STEP umgebaut', () => {
  it('S1: SET halten und Rad drehen löscht jeden überfahrenen Step wie in PLAY; ein Schritt ZURÜCK; danach wählt das Rad wieder die Spur', () => {
    const { m } = neu();
    inStep(m, 0); // KICK 0, 4, 8, 12
    setDruck(m); // SET am Cursor 0 löscht den Schlag dort (wie bisher)
    expect(m.state.setZug).toBe(1);
    expect(v(m).ctxLeft).toBe('HOLD SET · WHEEL CLEARS');
    expect(v(m).wheelVal).toBe(0); // das Rad fährt jetzt den Cursor
    rad(m, 9);
    expect([gesetzt(m), m.state.cursor, m.state.sel]).toEqual([[12], 9, 0]);
    expect(v(m).ctxRight).toBe('CLEARED 3');
    v(m).setLos();
    expect([m.state.setZug, m.state.toast]).toMatchObject([null, { v: 'CLEARED 3', l: 'TRACK 01' }]);
    m.geste(); m.zurueck();
    expect(gesetzt(m)).toEqual([0, 4, 8, 12]);
    rad(m, 3);
    expect(m.state.sel).toBe(3);
    // Ein kurzer SET-Tipp setzt oder löscht weiter den Step am Cursor.
    m.setState({ cursor: 1 });
    m.geste(); v(m).toggle(); v(m).setLos();
    expect(gesetzt(m, 3)).toEqual([0, 1, 2, 4, 6, 8, 10, 12, 14]);
  });

  it('S1, Ende kommt nie: der Löschzug in STEP endet mit Loslassen, Funktionswechsel, App-Wechsel', () => {
    const { m } = neu();
    inStep(m, 0);
    setDruck(m); taste(m, 'MUTE');
    expect(m.state.setZug ?? null).toBeNull();
    taste(m, 'STEP');
    setDruck(m); m.allesLoslassen();
    expect(m.state.setZug ?? null).toBeNull();
    rad(m, 5);
    expect(m.state.sel).toBe(5); // das Rad wählt wieder die Spur
  });

  it('S2: das Rad geht durch alle 16 Spuren; jede klingt an (leer und Vocals nicht), die Pads zeigen ihre Steps', () => {
    const f = neu(), { m } = f;
    m.updTrack(14, (t) => { t.sound = VOCALS; });
    inStep(m, 0);
    expect(v(m).wheelMax).toBe(15);
    for (let i = 1; i < 16; i++) { rad(m, i); expect([v(m).wheelVal, m.state.sel, m.state.padMode]).toEqual([i, i, 'step']); }
    rad(m, 8);
    expect(f.vorgehoert.at(-1)?.[0]).toBe(8);
    expect(v(m).ctxRight).toMatch(/^SETS [A-G]#?\d$/);
    rad(m, 1);
    expect(f.vorgehoert.at(-1)).toEqual([1, 57, 0, 0]);
    expect(pads(m).map((p, i) => (p.bg === PAD.orange ? i : -1)).filter((i) => i >= 0)).toEqual([4, 12]);
    const vorher = f.vorgehoert.length;
    rad(m, 13); rad(m, 14);
    expect(f.vorgehoert.length).toBe(vorher);
    expect(v(m).ctxLeft).toBe('VOCALS · NO STEPS');
    rad(m, 15);
    expect(m.state.sel).toBe(15);
  });

  it('S3: auf einer melodischen Spur setzt ein Tipp den zuletzt gewählten Ton; gehaltener Step + Rad ändert seinen Ton, klingt an, und der nächste Tipp setzt ihn', () => {
    const f = neu(), { m } = f;
    inStep(m, 8); // BASS: Step 1 = A2 (45), zwei Steps lang
    const ton = (k: number) => padTon(k, m.state.root, m.state.scale);
    expect(v(m).ctxRight).toBe('SETS ' + tonName(ton(0)).join(''));
    halten(m, 0);
    expect(m.state.stepHalt).toBe(0);
    expect([v(m).wheelMax, v(m).wheelVal]).toEqual([13, 0]); // der Ton des Steps als Platz der 14 PLAY-Töne
    rad(m, 4);
    expect((m.state.tracks[8].notes[0] as Note)).toMatchObject({ toene: [ton(4)], len: 2 });
    expect(f.vorgehoert.at(-1)).toEqual([8, ton(4), 0, 2]);
    expect(m.state.sel).toBe(8); // die Spur bleibt
    expect(v(m).ctxRight).toBe('SETS ' + tonName(ton(4)).join(''));
    pads(m)[0].up();
    expect([m.state.stepHalt, gesetzt(m).includes(0)]).toEqual([null, true]); // Loslassen nach dem Halten löscht nichts
    tippen(m, 1);
    expect((m.state.tracks[8].notes[1] as Note).toene).toEqual([ton(4)]);
    // Ein leerer gehaltener Step: das Rad ändert nur den Ton für den nächsten Tipp.
    halten(m, 2);
    rad(m, 6);
    expect(m.state.tracks[8].notes[2]).toBeFalsy();
    expect(f.vorgehoert.at(-1)).toEqual([8, ton(6), 0, 1]);
    pads(m)[2].up();
    tippen(m, 2);
    expect((m.state.tracks[8].notes[2] as Note).toene).toEqual([ton(6)]);
    // SET am Cursor setzt in STEP denselben Ton.
    m.setState({ cursor: 4 }); m.geste(); v(m).toggle(); v(m).setLos();
    expect((m.state.tracks[8].notes[4] as Note).toene).toEqual([ton(6)]);
    // Die Oktave der Spur gilt mit.
    m.setState({ okt: { 8: 1 } });
    tippen(m, 5);
    expect((m.state.tracks[8].notes[5] as Note).toene).toEqual([ton(6) + 12]);
  });

  it('S3: mehrere Töne auf dem Step rücken gemeinsam; auf einer Drum-Spur hält ein gehaltener Step das Rad fest', () => {
    const { m } = neu();
    inStep(m, 8);
    const ton = (k: number) => padTon(k, m.state.root, m.state.scale);
    m.putNote(8, 0, { toene: [ton(0), ton(2)], len: 2, akk: null });
    halten(m, 0); rad(m, 1);
    const d = ton(1) - ton(0);
    expect((m.state.tracks[8].notes[0] as Note).toene).toEqual([ton(1), ton(2) + d]);
    pads(m)[0].up();
    rad(m, 0); // KICK
    halten(m, 4); rad(m, 6);
    expect([m.state.sel, gesetzt(m)]).toEqual([0, [0, 4, 8, 12]]);
    pads(m)[4].up();
  });

  it('S3, Ende kommt nie: der gehaltene Step endet mit Loslassen, zweitem Pad, Funktionswechsel, Ansicht, App-Wechsel', () => {
    const { m } = neu();
    inStep(m, 8);
    const wege: [string, () => void][] = [
      ['Loslassen', () => pads(m)[0].up()],
      ['zweites Pad', () => { pads(m)[1].down(); pads(m)[1].up(); }],
      ['Funktion', () => { taste(m, 'MUTE'); taste(m, 'STEP'); }],
      ['Ansicht', () => { m.setState({ view: 'alle' }); m.setState({ view: 'spur' }); }],
      ['App-Wechsel', () => m.allesLoslassen()],
    ];
    for (const [name, ende] of wege) {
      halten(m, 0);
      expect(m.state.stepHalt, name).toBe(0);
      ende();
      expect(m.state.stepHalt ?? null, name).toBeNull();
      expect(v(m).wheelMax, name).toBe(15); // das Rad wählt wieder die Spur
    }
  });
});
