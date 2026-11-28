// Automation L1–L6 (Willi 2026-10-25, Vorbild Elektron Live- und Grid-Aufnahme): Mit REC schreibt ein Dreh an einem
// lockbaren Regler einen Lock auf den Step der gewählten Spur, der gerade spielt bzw. unter dem Cursor steht — auf die
// Note oder als leeren Step; der Grundwert bleibt. Geprüft bis zu den Befehlen, die beim Klangmotor ankommen.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, glideSek, LOCK_ZIELE, VOCALS, zeitQuadrat, type JsBefehl, type Zustand } from './musik';
import { auszug, einsetzen } from './projekt';

type Z = Record<string, unknown>;
type Note = { lk: Record<string, number> } | null;
type Spur = { notes: Note[]; tl?: Record<number, Record<string, number>>; knobs: Record<string, number>; vol: number; form?: Record<string, number>; chainMenge?: number[]; chain: string[]; len: number };

const z = (m: Maschine) => m.state as unknown as Zustand;
const v = (m: Maschine) => m.renderVals();
const spur = (m: Maschine, i = 8) => (m.state.tracks as Spur[])[i];
const drehen = (m: Maschine, label: string, wert: number) =>
  v(m).encs.find((e: { label: string }) => e.label === label)!.change({ target: { value: String(wert) } });
const wert = (m: Maschine, label: string) => v(m).encs.find((e: { label: string }) => e.label === label)!;
function befehle(m: Maschine, tun: () => void): JsBefehl[] {
  const alt = z(m);
  tun();
  return befehleAus(alt, z(m));
}
const ziel = (k: string) => LOCK_ZIELE.findIndex(([x]) => x === k);

/** Demo-Maschine, Bass (Spur 9) gewählt, REC an im Stand auf `seite` (Seite oder Funktion mit MODUS). */
function grid(seite: string, extra: Z = {}) {
  const m = new Maschine({ vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined });
  const modus = ['formen', 'mix', 'spurfx'].includes(seite);
  m.setState({ sel: 8, rec: true, recSeite: false, view: 'spur', ...(modus ? { padMode: seite, page: 'modus' } : { page: seite }), ...extra });
  return m;
}
const note = (m: Maschine) => spur(m).notes.findIndex(Boolean);
const leer = (m: Maschine) => spur(m).notes.findIndex((n, i) => !n && i < spur(m).len);

describe('L4 · Grid-Aufnahme: REC im Stand schreibt auf den Cursor-Step', () => {
  it('DJ FILTER auf einer Note: Lock statt Grundwert, der Regler zeigt den Wert des Steps', () => {
    const m = grid('klang');
    const k = note(m);
    m.setState({ cursor: k });
    expect(v(m).pageName).toBe(`LOCK ${k + 1} · TONE`);
    const b = befehle(m, () => drehen(m, 'DJ FILTER', 20));
    expect(spur(m).notes[k]!.lk.f).toBe(20);
    expect(spur(m).knobs.FILTER).toBe(50);
    expect(wert(m, 'DJ FILTER').v).toBe(20);
    expect(b).toContainEqual(expect.objectContaining({ art: 'step', spur: 8, index: k, lockFilter: 20 }));
    expect(b.some((x) => x.art === 'klangformung')).toBe(false);
    // Ohne REC stellt derselbe Regler wieder den Grundwert und zeigt ihn.
    m.setState({ rec: false });
    expect(wert(m, 'DJ FILTER').v).toBe(50);
    drehen(m, 'DJ FILTER', 70);
    expect(spur(m).knobs.FILTER).toBe(70);
    expect(spur(m).notes[k]!.lk.f).toBe(20);
  });

  it('auf einem leeren Step entsteht ein Step ohne Ton mit dem Lock (L3)', () => {
    const m = grid('klang');
    const k = leer(m);
    m.setState({ cursor: k });
    const b = befehle(m, () => drehen(m, 'REVERB', 60));
    expect(spur(m).notes[k]).toBe(null);
    expect(spur(m).tl![k]).toEqual({ h: 60 });
    expect(b).toEqual([expect.objectContaining({ art: 'step', spur: 8, index: k, ohneTon: true, lockHall: 60 })]);
    // L6: Raster zeigt den Lock-Punkt ohne Note.
    const zelle = v(m).rows[Math.floor(k / 16)].groups[Math.floor((k % 16) / 4)].cells[k % 4];
    expect(zelle.lockD).toBe('block');
  });

  it('FORMEN, LEVEL und Effekt-Mengen werden Locks in Motor-Einheiten; Auswahl-Regler stellen den Grundwert', () => {
    const m = grid('formen', { formAb: 1 });
    const k = note(m);
    m.setState({ cursor: k });
    let b = befehle(m, () => drehen(m, 'ATTACK', 40));
    expect(spur(m).notes[k]!.lk.att).toBe(40);
    expect(spur(m).form?.att ?? 0).toBe(0);
    expect(b).toContainEqual(expect.objectContaining({ index: k, locks: [[ziel('att'), zeitQuadrat(40)]] }));
    // DECAY auf HÜLLKURVE ist der KLANG-DECAY: Lock „d“.
    drehen(m, 'DECAY', 30);
    expect(spur(m).notes[k]!.lk.d).toBe(30);
    m.setState({ formAb: 5 });
    if (wert(m, 'GLIDE')?.max === 100) {
      drehen(m, 'GLIDE', 50);
      expect(spur(m).notes[k]!.lk.glide).toBe(50);
      expect(befehleAus(null, z(m))).toContainEqual(expect.objectContaining({ spur: 8, index: k, locks: expect.arrayContaining([[ziel('glide'), glideSek(50)]]) }));
    }
    // FILTER-TYP ist eine Auswahl: Grundwert, kein Lock.
    m.setState({ formAb: 2 });
    drehen(m, 'TYPE', 1);
    expect(spur(m).form!.typ).toBe(1);
    expect(spur(m).notes[k]!.lk.typ).toBeUndefined();
    // MIX · LAUTST. und SPUR-FX · Menge.
    m.setState({ padMode: 'mix' });
    b = befehle(m, () => drehen(m, 'LEVEL', 30));
    expect(spur(m).notes[k]!.lk.v).toBe(30);
    expect(b.some((x) => x.art === 'lautstaerke')).toBe(false);
    m.updTrack(8, (t) => { t.chain = ['Dirtier']; t.chainMenge = [100]; });
    m.setState({ padMode: 'spurfx' });
    b = befehle(m, () => drehen(m, 'FX 1', 25));
    expect(spur(m).notes[k]!.lk.x1).toBe(25);
    expect(spur(m).chainMenge).toEqual([100]);
    expect(b).toContainEqual(expect.objectContaining({ index: k, locks: expect.arrayContaining([[ziel('x1'), 0.25]]) }));
    expect(b.some((x) => x.art === 'kette')).toBe(false);
  });

  it('höchstens 12 weitere Locks je Step; LOCK zeigt, wie viele es sind', () => {
    const m = grid('formen');
    const k = note(m);
    m.setState({ cursor: k });
    const felder: [number, string][] = [[0, 'START'], [0, 'LENGTH'], [1, 'ATTACK'], [1, 'SUSTAIN'], [1, 'RELEASE'], [2, 'CUTOFF'], [2, 'RESONANCE'], [2, 'ENV AMT'], [4, 'DRIVE'], [4, 'BITCRUSH'], [6, 'POSITION'], [6, 'SPREAD'], [7, 'CURVE']];
    for (const [ab, label] of felder) {
      m.setState({ formAb: ab });
      drehen(m, label, 33);
    }
    const lk = spur(m).notes[k]!.lk;
    expect(Object.keys(lk).length).toBe(12);
    expect(lk.pkurve).toBeUndefined();
    expect(m.state.toast).toEqual({ l: `LOCKS · STEP ${k + 1}`, v: 'MAX 12' });
    m.setState({ padMode: 'spiel', page: 'lock' });
    expect(v(m).ctxRight).toBe('+12 LOCKS');
  });
});

describe('B3 · PAN und ECHO lassen sich aufnehmen (Willi 2026-11-27)', () => {
  it('MIX · PAN und ECHO werden Locks in den Einheiten ihrer Befehle; die Grundwerte der Spur bleiben', () => {
    const m = grid('mix');
    const k = note(m);
    m.setState({ cursor: k });
    const grund = { pan: (m.state.tracks[8] as { pan?: number }).pan ?? 0, echo: (m.state.tracks[8] as { echo?: number }).echo ?? 0 };
    let b = befehle(m, () => drehen(m, 'PAN', -30));
    expect(spur(m).notes[k]!.lk.pan).toBe(-30);
    expect(b).toContainEqual(expect.objectContaining({ index: k, locks: expect.arrayContaining([[ziel('pan'), -0.6]]) }));
    expect(b.some((x) => x.art === 'pan')).toBe(false);
    b = befehle(m, () => drehen(m, 'ECHO', 50));
    expect(spur(m).notes[k]!.lk.echo).toBe(50);
    expect(b).toContainEqual(expect.objectContaining({ index: k, locks: expect.arrayContaining([[ziel('echo'), 0.25]]) }));
    expect(b.some((x) => x.art === 'echo')).toBe(false);
    expect([(m.state.tracks[8] as { pan?: number }).pan ?? 0, (m.state.tracks[8] as { echo?: number }).echo ?? 0]).toEqual([grund.pan, grund.echo]);
    // Der Regler zeigt den Wert des Steps; auf einem Step ohne Lock wieder den Grundwert.
    expect([wert(m, 'PAN').v, wert(m, 'ECHO').v]).toEqual([-30, 50]);
    m.setState({ cursor: leer(m) });
    expect([wert(m, 'PAN').v, wert(m, 'ECHO').v]).toEqual([grund.pan, grund.echo]);
    // PAN zurück in die Mitte ist ein eigener Wert, kein fehlender Lock.
    m.setState({ cursor: k });
    drehen(m, 'PAN', 0);
    expect(spur(m).notes[k]!.lk.pan).toBe(0);
    // Die Nummern im Motor: PAN 30, ECHO 31 (hinten angehängt, `LockZiel` in formung.rs).
    expect([ziel('pan'), ziel('echo'), LOCK_ZIELE.length]).toEqual([30, 31, 32]);
  });
});

describe('L3 · Live-Aufnahme: REC und PLAY schreiben auf den laufenden Step', () => {
  it('jeder Dreh landet auf dem Step, den die Spur gerade spielt; eine Aufnahme ist eine Rückgängig-Stufe (L5)', () => {
    const m = grid('klang');
    const steps = Array.from({ length: 16 }, () => 0);
    const laeuft = (k: number) => { steps[8] = k; m.setState({ playing: true, steps: steps.slice() }); };
    m.geste();
    laeuft(3);
    drehen(m, 'DJ FILTER', 10);
    laeuft(4);
    m.geste(); // neue Berührung während der Aufnahme: keine neue Stufe
    drehen(m, 'DJ FILTER', 30);
    laeuft(5);
    drehen(m, 'DJ FILTER', 40);
    const lk = (k: number) => ({ ...(spur(m).tl?.[k] ?? {}), ...(spur(m).notes[k]?.lk ?? {}) }).f;
    expect([lk(3), lk(4), lk(5)]).toEqual([10, 30, 40]);
    expect(spur(m).knobs.FILTER).toBe(50);
    m.setState({ playing: false, rec: false });
    m.geste();
    m.zurueck();
    expect([lk(3), lk(4), lk(5)]).toEqual([undefined, undefined, undefined]);
  });

  it('ohne REC keine Locks; eine Vocals-Spur nimmt mit REC auf wie jede Spur (B3, Rest)', () => {
    const m = grid('klang', { rec: false });
    expect(v(m).pageName).toBe('TONE');
    m.setState({ rec: true });
    m.updTrack(8, (t) => { t.sound = VOCALS; });
    expect(v(m).pageName).toBe(`LOCK ${m.state.cursor + 1} · TONE`);
  });
});

describe('L3 · leere Steps gehen mit den Noten mit und bleiben im Projekt', () => {
  it('VERSCHIEBEN, TRACK LEEREN und Speichern/Laden', () => {
    const m = grid('klang');
    const k = leer(m);
    m.setState({ cursor: k });
    drehen(m, 'REVERB', 60);
    const d = auszug(m.state as Z);
    const geladen = einsetzen(new Maschine({}).state as Z, JSON.stringify(d)) as { tracks: Spur[] };
    expect(geladen.tracks[8].tl).toEqual({ [k]: { h: 60 } });
    // Unlesbares fällt weg.
    const kaputt = JSON.parse(JSON.stringify(d));
    kaputt.projekt.tracks[8].tl = { 200: { h: 1 }, 3: { h: 'x' }, 4: { h: 5 } };
    expect((einsetzen(new Maschine({}).state as Z, JSON.stringify(kaputt)) as { tracks: Spur[] }).tracks[8].tl).toEqual({ 4: { h: 5 } });
    m.setState({ rec: false });
    m.bearbeiten('NUDGE →');
    expect(spur(m).tl).toEqual({ [(k + 1) % spur(m).len]: { h: 60 } });
    m.bearbeiten('CLEAR TRACK');
    expect(spur(m).tl).toBeUndefined();
  });
});

describe('Fix 2026-10-26 · REC auf FORMEN nimmt auf, auch wenn SHIFT eingerastet ist', () => {
  const taste = (m: Maschine, name: string) => {
    const k = [v(m).fkShift, ...v(m).fkTop, ...v(m).fkBottom].find((x: { label: string }) => x.label === name)!;
    k.down();
    k.up();
  };
  it('SHIFT + SOUND öffnet FORMEN; REC schaltet die Aufnahme statt CAPTURE, der Dreh wird ein Lock', () => {
    const m = new Maschine({ vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined });
    m.setState({ sel: 8 });
    taste(m, 'SHIFT');
    taste(m, 'SOUND');
    expect([m.state.padMode, m.state.shift]).toEqual(['formen', true]);
    v(m).recTaste();
    expect(m.state.rec).toBe(true);
    expect((m.state.toast as { l: string } | null)?.l).not.toBe('CAPTURE');
    m.setState({ recSeite: false, cursor: note(m) });
    m.seiteVonHand('modus'); // Regler-Seite MODUS zeigt die FORMEN-Regler
    expect(v(m).pageName).toMatch(new RegExp(`^LOCK ${note(m) + 1} · SHAPE`));
    drehen(m, 'START', 40);
    expect(spur(m).notes[note(m)]!.lk.start).toBe(40);
  });
  it('anderswo bleibt SHIFT + REC das CAPTURE', () => {
    const m = new Maschine({ vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined });
    taste(m, 'SHIFT');
    expect(m.state.padMode).toBe('spuren');
    v(m).recTaste();
    expect([m.state.rec, (m.state.toast as { l: string } | null)?.l]).toEqual([false, 'CAPTURE']);
  });
});
