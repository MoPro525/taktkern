// Bedienung · Akkorde der Tonart, KEY, CHORD als echte Noten, ARP, Lichtsprache der Pads.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { AKKORD_STUFEN, akkordName, akkordToene, befehleAus, weiterAkkorde, AKKORD_GRUND } from './musik';
import { FELDER } from './projekt';
import { PAD } from '../design';
import { befehle, drehen, neu, taste, v, z } from './bedien-hilfe';

describe('Lauf 9, T7 · Akkorde der Tonart', () => {
  const W = { ...AKKORD_GRUND };
  it('Akkordtöne: Umkehrung, Lage, STIMMEN Dreiklang/7er/9er (A6), Akkorde außerhalb der Tonart (A3); keine doppelten Töne', () => {
    expect(akkordToene(0, W, 9, 0)).toEqual([57, 60, 64]); // Am mittel
    expect(akkordToene(0, { ...W, inv: 1 }, 9, 0)).toEqual([60, 64, 69]); // 1. Umkehrung
    expect(akkordToene(0, { ...W, lage: 0 }, 9, 0)).toEqual([45, 48, 52]); // tief
    expect(akkordToene(0, { ...W, st: 4 }, 9, 0)).toEqual([57, 60, 64, 67]); // Am7
    expect(akkordToene(0, { ...W, st: 5 }, 9, 0)).toEqual([57, 60, 64, 67, 71]); // Am9
    expect(akkordToene(2, { ...W, st: 4 }, 9, 0)).toEqual([60, 64, 67, 71]); // Cmaj7 (Töne der Tonart)
    expect(akkordToene(5, { ...W, lage: 0 }, 9, 0)).toEqual([53, 57, 60]); // F tief
    expect(akkordToene(0, { ...W, inv: 1, st: 4 }, 9, 0)).toEqual([60, 64, 67, 69]);
    // A3: E-Dur (V) mit kleiner Septime, B♭ (♭II) mit großer; in C-Dur Fm (iv) und D7 (II).
    expect(akkordToene(7, { ...W, st: 4 }, 9, 0)).toEqual([64, 68, 71, 74]);
    expect(akkordToene(9, W, 9, 0)).toEqual([46, 50, 53].map((x) => x + 12));
    expect(akkordToene(7, W, 0, 1)).toEqual([65, 68, 72]);
    expect(akkordToene(10, { ...W, st: 4 }, 0, 1)).toEqual([62, 66, 69, 72]);
    for (let skala = 0; skala < 4; skala++) for (let c = 0; c < AKKORD_STUFEN; c++) for (let st = 3; st <= 5; st++) for (let inv = 0; inv <= 2; inv++) for (let lage = 0; lage <= 2; lage++) {
      const t = akkordToene(c, { ...W, inv, lage, st }, 2, skala);
      expect(new Set(t).size, `s${skala} c${c} st${st} inv${inv} lage${lage}: ${t}`).toBe(st);
    }
    expect(akkordToene(0, W, 0, 1)).toEqual([60, 64, 67]); // C-Dur
  });

  it('Namen der 7 Akkorde je Tonart; PENTA nimmt die Moll-Akkorde', () => {
    const namen = (g: number, s: number) => [0, 1, 2, 3, 4, 5, 6].map((c) => akkordName(c, g, s)).join(' ');
    expect(namen(9, 0)).toBe('Am B° C Dm Em F G');
    expect(namen(0, 1)).toBe('C Dm Em F G Am B°');
    expect(namen(2, 2)).toBe('Dm Em F G Am B° C');
    expect(namen(4, 3)).toBe(namen(4, 0));
    // A3: die vier außerhalb der Tonart (Schreibweise mit Kreuz wie die Grundtöne: A# = B♭, G# = A♭).
    const aussen = (g: number, s: number) => [7, 8, 9, 10].map((c) => akkordName(c, g, s)).join(' ');
    expect(aussen(9, 0)).toBe('E D A# A');
    expect(aussen(0, 1)).toBe('Fm A# G# D');
    expect(aussen(2, 2)).toBe('A A# D# D');
    expect(aussen(4, 3)).toBe(aussen(4, 0));
  });

  it('A4: was nach einem Akkord üblicherweise kommt — am Anfang der Grundakkord, in Dur und Moll eigene Wege', () => {
    expect(weiterAkkorde(null, 0)).toEqual({ oft: [0], moeglich: [5, 3] });
    expect(weiterAkkorde(4, 1).oft).toEqual([0, 5]); // V → I, vi
    expect(weiterAkkorde(5, 0).oft).toEqual([6, 2]); // VI → VII, III (F → G, C in A-Moll)
    expect(weiterAkkorde(7, 0).oft).toEqual([0]); // E-Dur → Am
    for (let skala = 0; skala < 4; skala++) for (let c = 0; c < AKKORD_STUFEN; c++) {
      const w = weiterAkkorde(c, skala);
      expect([...w.oft, ...w.moeglich].every((x) => x >= 0 && x < AKKORD_STUFEN && x !== c), `${skala} ${c}`).toBe(true);
    }
  });

  it('Lauf 9: Kopfzeile Tempo · PART n/N · Tonart, ohne Akkord', () => {
    const { m } = neu();
    expect(v(m)).toMatchObject({ bpm: 90, teilLabel: '1/2', keyLabel: 'A MINOR' });
    expect('chordLabel' in v(m)).toBe(false);
    m.setState({ playing: true, queued: 1 });
    expect(v(m).teilLabel).toBe('1 → 2');
    m.setState({ root: 1, scale: 2 });
    expect(v(m).keyLabel).toBe('C# DORIAN');
  });
});

describe('Lauf 9, T6 · KEY wirksam: eine für das Projekt, vorhandene Noten bleiben', () => {
  const namen = (m: Maschine) => {
    // Pads in Spielreihenfolge (unten links = Pad 0): Reihen von unten nach oben.
    const p = v(m).pads.map((x: { main: string; sub: string }) => x.main + x.sub);
    return [...p.slice(12, 16), ...p.slice(8, 12), ...p.slice(4, 8), ...p.slice(0, 4)];
  };
  // „Akkorde neu“ (A1): PROJEKT › TONART (letzte Zeile der Liste), SET zeigt die TONART auf den Pads.
  const tonart = (m: Maschine, grund: string, skala: string) => {
    taste(m, 'SHIFT'); taste(m, 'CHORD'); // F15 (Willi 2026-11-27): KEY liegt auf SHIFT + CHORD
    expect(m.state.padMode).toBe('tonart');
    v(m).pads.find((p: { main: string; tag: string }) => p.tag === 'ROOT' && p.main === grund)!.down();
    v(m).pads.find((p: { main: string; tag: string }) => p.tag === 'SCALE' && p.main === skala)!.down();
    taste(m, 'SHIFT'); taste(m, 'PLAY');
  };

  it('A-Moll wie seit Lauf 1: A2 … G4 (seit Lauf 11 oben rechts die Oktav-Pads), Grundton links unten', () => {
    const { m } = neu();
    expect(namen(m)).toEqual(['A2', 'B2', 'C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4', 'D4', 'E4', 'F4', 'G4', 'OCT ↓', 'OCT ↑']);
  });

  it('C-Dur, D-Dorisch, E-Penta: Pads gehen in der Skala aufwärts ab dem Grundton (E2 … D#3); Meldung nennt die Tonart', () => {
    const { m } = neu();
    tonart(m, 'C', 'MAJOR');
    expect(namen(m).slice(0, 9)).toEqual(['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4', 'D4']);
    expect(v(m).keyLabel).toBe('C MAJOR');
    tonart(m, 'D', 'DORIAN');
    expect(m.state.toast).toEqual({ l: 'KEY', v: 'D DORIAN' });
    expect(namen(m).slice(0, 8)).toEqual(['D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4', 'D4']);
    tonart(m, 'E', 'PENTA');
    expect(namen(m).slice(0, 7)).toEqual(['E2', 'G2', 'A2', 'B2', 'D3', 'E3', 'G3']);
    tonart(m, 'F#', 'MINOR');
    expect(namen(m)[0]).toBe('F#2');
    expect(v(m).pads.filter((p: { tag: string }) => p.tag === 'ROOT').length).toBe(2); // F#2, F#3 (14 Töne, Lauf 11)
  });

  it('ein Pad schreibt den Ton der Tonart; ein Tonartwechsel ändert vorhandene Noten nicht; die Tonart wird gespeichert', () => {
    const { m } = neu();
    const vorher = befehleAus(null, z(m)).filter((x) => x.art === 'step');
    tonart(m, 'C', 'MAJOR');
    expect(befehleAus(null, z(m)).filter((x) => x.art === 'step')).toEqual(vorher);
    m.setState({ sel: 9, cursor: 10 });
    const b = befehle(m, () => { v(m).pads[12].down(); v(m).pads[12].up(); }); // links unten = C3
    expect(b).toEqual([expect.objectContaining({ art: 'step', spur: 9, index: 10, toene: [48] })]);
    expect(FELDER).toEqual(expect.arrayContaining(['root', 'scale']));
  });
});

describe('„Akkorde neu“ (A1–A6, Willi 2026-10-27) · CHORD als echte Noten, VORSCHUB, Vorschläge, MODUS-Regler', () => {
  type N = { toene: number[]; len: number; akk?: { c: number } | null; art?: number; arpT?: number } | null;
  type P = { main: string; tag: string; bg: string; rahmen: number; down: () => void; up?: () => void };
  const nt = (m: Maschine, s: number, i: number) => m.state.tracks[s].notes[i] as unknown as N;
  const akkord = (m: Maschine) => { m.setState({ padMode: 'akkord', shift: false }); };
  const pad = (m: Maschine, i: number) => { v(m).pads[i].down(); v(m).pads[i].up?.(); };
  /** Spur 9 leer und `len` Steps lang, Cursor `cursor`, AKKORD. */
  const leer = (len: number, cursor: number) => {
    const f = neu();
    f.m.setState({ sel: 9, cursor });
    f.m.updTrack(9, (t: { notes: unknown[]; len: number }) => { t.notes = Array(128).fill(null); t.len = len; });
    akkord(f.m);
    return f;
  };

  it('Belegung: 7 Akkorde + SPIELART, 4 außerhalb der Tonart, VORSCHUB; SHIFT + CHORD ist KEY (A1–A3, A5, F15)', () => {
    const { m } = neu();
    m.setState({ sel: 9 });
    akkord(m);
    const p = v(m).pads.map((x: P) => x.main);
    expect(p.slice(0, 8)).toEqual(['Am', 'B°', 'C', 'Dm', 'Em', 'F', 'G', 'ARP OFF']);
    expect(p.slice(8, 12)).toEqual(['E', 'D', 'A#', 'A']);
    expect(v(m).pads.slice(8, 12).map((x: P) => x.tag)).not.toContain('CHORD');
    expect(p.slice(12)).toEqual(['¼ BAR', '½ BAR', '1 BAR', '2 BARS']);
    expect(v(m).pads[14].bg).toBe(PAD.orange); // Grundstellung 1 TAKT
    m.setState({ root: 0, scale: 1 });
    expect(v(m).pads.slice(0, 12).map((x: P) => x.main).join(' ')).toBe('C Dm Em F G Am B° ARP OFF Fm A# G# D');
    // F15 (Willi 2026-11-27): SHIFT + CHORD zeigt die KEY-Pads; auf MODE stehen dort die Projekt-Regler mit TEMPO.
    taste(m, 'SHIFT'); taste(m, 'CHORD');
    expect(m.state.padMode).toBe('tonart');
    expect(v(m).pads.map((x: P) => x.tag).join(' ')).toBe('ROOT ROOT ROOT ROOT ROOT ROOT ROOT ROOT ROOT ROOT ROOT ROOT SCALE SCALE SCALE SCALE');
    m.setState({ page: 'modus' });
    expect(v(m).encs.map((e: { label: string }) => e.label)).toEqual(['TEMPO', 'SWING', 'METRONOME', 'TIME SIG']);
  });

  // Willi 2026-11-28: Der letzte Akkord (nach dem keiner mehr kommt) liegt nicht mehr über dem Rest der Spur.
  it('gestoppt: ein Akkord ohne Nachfolger ist so lang wie der VORSCHUB (1 Takt), der Cursor springt um den VORSCHUB; Rückgängig = eine Stufe (A5)', () => {
    const f = leer(128, 64);
    const { m } = f;
    m.geste();
    const b = befehle(m, () => pad(m, 5)); // F
    expect(nt(m, 9, 64)).toMatchObject({ toene: [65, 69, 72], len: 16, akk: { c: 5 }, art: 0, arpT: 1 });
    expect(b).toEqual([expect.objectContaining({ art: 'step', spur: 9, index: 64, toene: [65, 69, 72], laenge: 16 })]);
    expect(m.state.cursor).toBe(80);
    expect(f.gespielt.map((x) => x[1])).toEqual([65, 69, 72]);
    m.geste(); m.setState({ shift: true }); v(m).toggle();
    expect(nt(m, 9, 64)).toBe(null);
  });

  it('Willis Beispiel: F 4 Schläge, G 1, Dm 3, C 8 in einem Takt — jeder neue Akkord kürzt den vorigen (A5)', () => {
    const { m } = leer(16, 0);
    pad(m, 12); // VORSCHUB ¼ TAKT = 4 Steps
    expect(m.state.akk.vor).toBe(0);
    pad(m, 5); // F auf 1
    expect([nt(m, 9, 0)?.len, m.state.cursor]).toEqual([16, 4]);
    pad(m, 6); // G auf 5
    m.setState({ cursor: 5 });
    pad(m, 3); // Dm auf 6
    m.setState({ cursor: 8 });
    pad(m, 2); // C auf 9
    expect([0, 4, 5, 8].map((i) => [nt(m, 9, i)?.akk?.c, nt(m, 9, i)?.len])).toEqual([[5, 4], [6, 1], [3, 3], [2, 8]]);
    expect(m.state.tracks[9].len).toBe(16);
  });

  it('ein Akkord davor, der vorher aufhört, reicht bis zum neuen; ein Akkord hinter dem Spurende verlängert die Spur um den VORSCHUB (A5)', () => {
    const { m } = leer(16, 0);
    m.putNote(9, 0, { toene: [57, 60, 64], len: 2, akk: { c: 0 } });
    m.setState({ cursor: 8 });
    pad(m, 3); // Dm
    expect([nt(m, 9, 0)?.len, nt(m, 9, 8)?.len]).toEqual([8, 8]);
    m.setState({ cursor: 16 });
    pad(m, 15); // 2 TAKTE
    pad(m, 4); // Em
    expect([m.state.tracks[9].len, nt(m, 9, 16)?.len, m.state.cursor]).toEqual([48, 32, 48]);
    // Eine einfache Note davor (kein Akkord) wird nicht verlängert.
    const n = leer(16, 0).m;
    n.putNote(9, 0, { toene: [45], len: 2, akk: null });
    n.setState({ cursor: 8 });
    pad(n, 0);
    expect(nt(n, 9, 0)?.len).toBe(2);
  });

  it('Vorschläge: am Anfang BEST auf dem Grundakkord, nach F BEST G und C, ALSO mit Rahmen (A4; Lichtsprache 2026-10-31)', () => {
    const { m } = leer(64, 0);
    const tags = () => v(m).pads.slice(0, 12).map((x: P) => (x.tag === 'BEST' ? 'B' : x.tag === 'ALSO' ? 'A' : '.')).join('');
    expect(tags()).toBe('B..A.A......');
    expect(v(m).pads[0].bg).toBe(PAD.hellorange);
    expect(v(m).pads[3].rahmen).toBe(3);
    expect(v(m).ctxLeft).toBe('BAR 1 · STEP 1 · FIRST CHORD');
    pad(m, 5); // F, Cursor 16
    expect(tags()).toBe('..BA..B.A...'); // VI → VII, III; möglich iv, V-Dur
    expect(v(m).pads[8].rahmen).toBe(3);
    expect(v(m).ctxLeft).toBe('BAR 2 · STEP 1 · AFTER F');
    // Hell = in der Tonart, dunkel = außerhalb (ohne Vorschlag). Das eben gedrückte F blinkt noch (Pad 6); seit
    // 2026-11-28 liegt der Akkord nicht mehr unter dem Cursor in Takt 2, darum heißt es dort nicht mehr ON STEP.
    expect(v(m).pads.slice(0, 7).filter((x: P, i: number) => x.tag === 'CHORD' && i !== 5).every((x: P) => x.bg === PAD.hell)).toBe(true);
    expect(v(m).pads[5].tag).toBe('CHORD');
    expect(v(m).pads.slice(9, 12).map((x: P) => [x.bg, x.tag])).toEqual([[PAD.dunkel, 'BORROWED'], [PAD.dunkel, 'BORROWED'], [PAD.dunkel, 'BORROWED']]);
    // Auf dem Akkord selbst ist er orange (ON STEP), die Vorschläge kommen vom Akkord davor (Anfang).
    m.setState({ cursor: 0 });
    expect([v(m).pads[5].bg, v(m).pads[5].tag]).toEqual([PAD.orange, 'ON STEP']);
    expect(tags()[0]).toBe('B');
  });

  it('einstimmige Spur: ein Akkord schreibt nur den Grundton, auch außerhalb der Tonart', () => {
    const f = { m: null as unknown as Maschine };
    f.m = new Maschine({ einstimmig: (s: number) => s === 8 });
    const { m } = f;
    m.setState({ sel: 8, cursor: 0 });
    m.updTrack(8, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    akkord(m);
    pad(m, 5);
    // Willi 2026-11-28: Auf einem Bass-Instrument (Spur 9) liegt der Ton eine Oktave tiefer als auf anderen Spuren.
    expect(nt(m, 8, 0)?.toene).toEqual([53]);
    pad(m, 8); // E-Dur
    expect(nt(m, 8, 16)?.toene).toEqual([52]);
  });

  it('laufend spielt ein Akkord nur; mit REC wird er als ein Step aufgenommen', async () => {
    const f = { m: null as unknown as Maschine, lage: 0, gespielt: [] as number[] };
    f.m = new Maschine({ lage: () => Promise.resolve(f.lage), spielen: (_s: number, t: number) => f.gespielt.push(t) });
    const { m } = f;
    m.setState({ sel: 9, playing: true, g: 0, korr: 100 });
    m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    akkord(m);
    const vorher = m.state.tracks[9].notes;
    v(m).pads[0].down();
    v(m).pads[0].up();
    expect(m.state.tracks[9].notes).toBe(vorher);
    expect(f.gespielt).toEqual([57, 60, 64]);
    m.setState({ rec: true, recStart: 0, recMode: 0 });
    f.lage = 4;
    v(m).pads[2].down(); // C
    await new Promise((r) => setTimeout(r, 0));
    f.lage = 6;
    v(m).pads[2].up();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(nt(m, 9, 4)).toMatchObject({ toene: [60, 64, 67], len: 2 });
  });

  it('MODUS-Regler STIMMEN · UMKEHRUNG · LAGE · ARP RATE und das Pad SPIELART wirken auf den Akkord unter dem Cursor und die nächsten (A2, A6)', () => {
    const { m } = leer(128, 64);
    pad(m, 0); // Am auf 64
    m.setState({ cursor: 64, page: 'modus' });
    expect(v(m).encs.map((e: { label: string; val: string }) => e.label + ' ' + e.val)).toEqual(['TYPE TRIAD', 'INVERSION ROOT', 'RANGE MID', 'ARP RATE 1/16']);
    drehen(m, 'INVERSION', 1);
    expect(nt(m, 9, 64)?.toene).toEqual([60, 64, 69]);
    drehen(m, 'TYPE', 4);
    expect([nt(m, 9, 64)?.toene, v(m).encs[0].val]).toEqual([[60, 64, 67, 69], '7TH']);
    drehen(m, 'RANGE', 0);
    expect(nt(m, 9, 64)?.toene).toEqual([48, 52, 55, 57]);
    drehen(m, 'ARP RATE', 0);
    expect(nt(m, 9, 64)?.arpT).toBe(0);
    pad(m, 7); // SPIELART → ARP ↑
    expect([nt(m, 9, 64)?.art, v(m).pads[7].main]).toEqual([1, 'ARP ↑']);
    expect(nt(m, 9, 64)?.len).toBe(16); // die Länge bleibt
    // Der nächste Akkord nimmt alles mit.
    m.setState({ cursor: 112 });
    pad(m, 4); // Em
    expect(nt(m, 9, 112)).toMatchObject({ toene: [55, 59, 62, 64], art: 1, arpT: 0, len: 16 }); // Em7, 1. Umkehrung, tief
    // Ein Ton aus SPIEL macht den Step wieder zu einer einfachen Note.
    m.setState({ padMode: 'spiel', cursor: 112 });
    v(m).pads[12].down(); v(m).pads[12].up();
    expect(nt(m, 9, 112)).toMatchObject({ toene: [45], akk: null });
  });

  it('Willi 2026-10-29: Ein Ton aus SPIEL mitten in einer langen Note teilt sie (neuer Anschlag bis zum alten Ende); auf ihrem Anfang ersetzt er, leere Stellen und kurze Noten bleiben', () => {
    const { m } = neu();
    const s = [...Array(16).keys()].find((i) => m.spurArt(i) === 'melodie')!;
    m.updTrack(s, (t: { notes: unknown[]; len: number }) => { t.notes = Array(128).fill(null); t.len = 32; });
    m.putNote(s, 0, { toene: [45], len: 8 });
    m.putNote(s, 10, { toene: [45], len: 2 });
    m.setState({ sel: s, padMode: 'spiel', playing: false });
    const ton = (cursor: number, i: number) => { m.setState({ cursor }); v(m).pads[i].down(); v(m).pads[i].up(); };
    const n = (i: number) => m.state.tracks[s].notes[i] as unknown as { toene: number[]; len: number } | null;
    ton(5, 1); // mitten in der langen Note
    expect([n(0)?.len, n(5)?.len, n(5)?.toene.length]).toEqual([5, 3, 1]);
    expect(n(5)?.toene).not.toEqual(n(0)?.toene);
    const vorher = n(0)?.toene;
    ton(0, 4); // auf dem Anfang: Ton ersetzt, Länge bleibt (Pads 2/3 sind OKT ↓/↑)
    expect([n(0)?.len, n(0)?.toene.length]).toEqual([5, 1]);
    expect(n(0)?.toene).not.toEqual(vorher);
    ton(14, 5); // leere Stelle hinter einer kurzen Note: 1 Step, die kurze bleibt kurz
    expect([n(10)?.len, n(14)?.len]).toEqual([2, 1]);
  });

  it('Willi 2026-10-29: In SPIEL leuchtet ROOT auf dem Grundton des Akkords an der Cursorstelle (Bass-Vorschlag), ohne Akkord auf dem der Tonart', () => {
    const { m } = leer(128, 0);
    pad(m, 5); // F auf 0, 1 TAKT
    m.setState({ cursor: 16 });
    pad(m, 0); // Am auf 16
    m.setState({ teile: m.state.teile.map((x, i) => (i === m.state.teil ? { ...x, mute: {} } : x)) }); // alle hörbar
    const melodie = [...Array(16).keys()].find((i) => i !== 9 && m.spurArt(i) === 'melodie')!;
    const roots = () => [...new Set(v(m).pads.filter((p: P) => p.tag === 'ROOT').map((p: P) => p.main))];
    m.setState({ sel: melodie, padMode: 'spiel', cursor: 4 });
    expect(roots()).toEqual(['F']); // über F-Dur nicht A
    m.setState({ cursor: 20 });
    expect(roots()).toEqual(['A']);
    // Ohne Akkord an der Stelle: Grundton der Tonart (A-Moll → A), auch wenn die Tonart wechselt.
    m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    m.setState({ root: 0, scale: 1 }); // C-Dur
    expect(roots()).toEqual(['C']);
  });

  it('Willi 2026-10-29: Über einem Akkord zeigen TYPE/INVERSION/RANGE seine Werte, nicht die für den nächsten; Drehen ändert nur den gedrehten Wert', () => {
    const { m } = leer(128, 64);
    m.setState({ page: 'modus' });
    drehen(m, 'RANGE', 2); // HIGH für die nächsten
    drehen(m, 'TYPE', 4);
    pad(m, 0); // Am7 HIGH auf 64
    const am = nt(m, 9, 64)?.toene;
    m.setState({ cursor: 32 }); // leere Stelle
    drehen(m, 'RANGE', 0); // LOW für den nächsten Akkord
    drehen(m, 'TYPE', 3);
    expect(v(m).encs.slice(0, 3).map((e: { val: string }) => e.val)).toEqual(['TRIAD', 'ROOT', 'LOW']);
    m.setState({ cursor: 64 }); // über dem Akkord
    expect(v(m).encs.slice(0, 3).map((e: { val: string }) => e.val)).toEqual(['7TH', 'ROOT', 'HIGH']);
    expect(nt(m, 9, 64)?.toene).toEqual(am); // Anschauen ändert nichts
    drehen(m, 'RANGE', 1); // eine Raste: HIGH → MID, der Akkord bleibt 7TH
    expect([v(m).encs[0].val, v(m).encs[2].val, nt(m, 9, 64)?.toene]).toEqual(['7TH', 'MID', [57, 60, 64, 67]]);
    // Speichern und Laden behalten die Werte des Akkords.
    expect(nt(m, 9, 64)?.akk).toEqual({ c: 0, st: 4, inv: 0, lage: 1 });
  });

  it('Speichern/Laden: AKKORD-Einstellung und Notenfelder bleiben, kaputte und alte Werte werden begrenzt', async () => {
    const { einsetzen, FORMAT } = await import('./projekt');
    const { m } = neu();
    m.setState({ akk: { vor: 0, inv: 2, lage: 0, st: 5, art: 3, arpT: 2 } });
    m.putNote(9, 8, { toene: [57, 60, 64], akk: { c: 9 }, art: 2, arpT: 0 });
    const datei = JSON.stringify({ format: FORMAT, id: 'p', projekt: { akk: m.state.akk, tracks: m.state.tracks } });
    const neuSt = einsetzen(m.state, datei) as { akk: object; tracks: { notes: N[] }[] };
    expect(neuSt.akk).toEqual({ vor: 0, inv: 2, lage: 0, st: 5, art: 3, arpT: 2 });
    expect(neuSt.tracks[9].notes[8]).toMatchObject({ akk: { c: 9 }, art: 2, arpT: 0 });
    // Akkord mit eigener Einstellung (seit 2026-10-29); Ungültiges fällt weg.
    const mitW = JSON.stringify({ format: FORMAT, id: 'p', projekt: { tracks: [{ len: 16, notes: [{ toene: [60], akk: { c: 2, st: 5, inv: 1, lage: 9 } }] }] } });
    expect((einsetzen(m.state, mitW) as { tracks: { notes: N[] }[] }).tracks[0].notes[0]?.akk).toEqual({ c: 2, st: 5, inv: 1 });
    // Ein Stand vor „Akkorde neu“ (LÄNGE in Takten) lädt mit VORSCHUB 1 TAKT.
    const kaputt = JSON.stringify({ format: FORMAT, id: 'p', projekt: { akk: { len: 4, inv: 'x' }, tracks: [{ len: 16, notes: [{ toene: [60], akk: { c: 11 }, art: 7, arpT: -3 }] }] } });
    const k = einsetzen(m.state, kaputt) as { akk: object; tracks: { notes: N[] }[] };
    expect(k.akk).toEqual({ vor: 2, inv: 0, lage: 1, st: 3, art: 0, arpT: 1 });
    expect(k.tracks[0].notes[0]).toMatchObject({ akk: null, art: 3, arpT: 0 });
  });
});

describe('Lauf 9, T8 · ARP als Spielart eines Steps', () => {
  type N = { toene: number[]; art?: number; arpT?: number; akk?: { c: number } | null } | null;
  const nt = (m: Maschine, s: number, i: number) => m.state.tracks[s].notes[i] as unknown as N;

  it('Spielart und ARP RATE gehen mit dem Step an den Motor; ARP OFF schickt nichts extra; kaputte Werte werden begrenzt', () => {
    const { m } = neu();
    m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    m.putNote(9, 0, { toene: [57, 60, 64], art: 2, arpT: 0 });
    m.putNote(9, 16, { toene: [57, 60, 64] });
    m.putNote(9, 32, { toene: [57, 60, 64], art: 9, arpT: -4 });
    const steps = befehleAus(null, z(m)).filter((x) => x.art === 'step' && x.spur === 9);
    expect(steps[0]).toMatchObject({ index: 0, spielart: 2, arpTempo: 0 });
    expect(steps[1]).not.toHaveProperty('spielart');
    expect(steps[2]).toMatchObject({ spielart: 3, arpTempo: 0 });
  });

  it('CHORD mit ARP ↑ 1/32: der geschriebene Step trägt Spielart und Tempo; mit REC aufgenommen ebenso', async () => {
    const f = { m: null as unknown as Maschine, lage: 0 };
    f.m = new Maschine({ lage: () => Promise.resolve(f.lage) });
    const { m } = f;
    m.setState({ sel: 9, cursor: 0, padMode: 'akkord' });
    m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    v(m).pads[7].down(); // SPIELART ZUSAMMEN → ARP ↑
    m.setState({ page: 'modus' });
    drehen(m, 'ARP RATE', 2); // 1/16 → 1/32
    v(m).pads[0].down(); v(m).pads[0].up(); // Am
    expect(nt(m, 9, 0)).toMatchObject({ toene: [57, 60, 64], art: 1, arpT: 2, akk: { c: 0 } });
    expect(befehleAus(null, z(m)).find((x) => x.art === 'step' && x.spur === 9)).toMatchObject({ spielart: 1, arpTempo: 2 });
    m.setState({ playing: true, g: 0, rec: true, recStart: 0, recMode: 0, korr: 100 });
    f.lage = 32;
    v(m).pads[3].down(); // Dm
    await new Promise((r) => setTimeout(r, 0));
    v(m).pads[3].up();
    await new Promise((r) => setTimeout(r, 0));
    expect(nt(m, 9, 32)).toMatchObject({ toene: [62, 65, 69], art: 1, arpT: 2, akk: { c: 3 } });
  });
});

describe('Lichtsprache in SPIEL (Willi 2026-10-31): orange = liegt auf dem Step, BEST = Töne des laufenden Akkords', () => {
  const rolle = (m: Maschine, tag: string) => [...new Set(v(m).pads.filter((p: { tag: string }) => p.tag === tag).map((p: { main: string }) => p.main))].sort();
  /** Melodie-Spuren leer, Spur 11 Dm (Stufe 3) auf Step 16 (16 lang), gewählt die leere Spur 10, SPIEL. */
  function aufbau() {
    const { m } = neu();
    for (let s = 8; s < 16; s++) m.updTrack(s, (t: { notes: unknown[]; len: number }) => { t.notes = Array(128).fill(null); t.len = 64; });
    m.putNote(10, 16, { toene: [62, 65, 69], len: 16, akk: { c: 3 } });
    m.setState({ sel: 9, cursor: 0, padMode: 'spiel', teile: m.state.teile.map((x: object) => ({ ...x, mute: {} })) });
    return m;
  }

  it('ohne Akkord: Dreiklang der Tonart; über einem Akkord einer anderen Spur dessen Töne, ROOT = sein Grundton; das Display nennt ihn', () => {
    const m = aufbau();
    expect([rolle(m, 'ROOT'), rolle(m, 'BEST')]).toEqual([['A'], ['C', 'E']]);
    expect(v(m).ctxLeft).toBe('BAR 1 · STEP 1 · FITS Am');
    m.setState({ cursor: 20 });
    expect([rolle(m, 'ROOT'), rolle(m, 'BEST')]).toEqual([['D'], ['A', 'F']]);
    expect(v(m).ctxLeft).toBe('BAR 2 · STEP 5 · FITS Dm');
    expect(v(m).pads.filter((p: { tag: string }) => p.tag === 'BEST').every((p: { bg: string; rahmen: number }) => p.bg === PAD.hellorange && !p.rahmen)).toBe(true);
    // Einzelne Töne anderer Spuren und Akkorde im nächsten Takt zählen nicht.
    m.putNote(11, 20, { toene: [59], len: 4 });
    m.setState({ cursor: 4 });
    expect(rolle(m, 'BEST')).toEqual(['C', 'E']);
  });

  it('der Ton auf dem Step am Cursor ist orange (ON STEP), genau in seiner Oktave', () => {
    const m = aufbau();
    m.putNote(9, 0, { toene: [60], len: 2 });
    const hier = v(m).pads.filter((p: { tag: string }) => p.tag === 'ON STEP');
    expect(hier.map((p: { main: string; sub: string; bg: string }) => p.main + p.sub + p.bg)).toEqual(['C4' + PAD.orange]);
    expect(rolle(m, 'BEST')).toEqual(['C', 'E']); // C3 bleibt BEST
  });

  it('stumme Spuren zählen nicht; laufend gilt die Abspielstelle je Spur; Spur-Tempo zählt mit', () => {
    const m = aufbau();
    m.setState({ cursor: 20, teile: m.state.teile.map((x, i) => (i === m.state.teil ? { ...x, mute: { 10: true } } : x)) });
    expect(rolle(m, 'ROOT')).toEqual(['A']);
    m.setState({ teile: m.state.teile.map((x, i) => (i === m.state.teil ? { ...x, mute: {} } : x)) });
    m.setState({ playing: true, g: 20, tStart: 0, steps: Array(16).fill(20), cursor: 0 });
    expect(rolle(m, 'ROOT')).toEqual(['D']);
    m.setState({ playing: false, cursor: 10 });
    expect(rolle(m, 'ROOT')).toEqual(['A']);
    m.updTrack(10, (t: { tf: number }) => { t.tf = 2; }); // Sechzehntel 10 = Step 20 der 2×-Spur
    expect(rolle(m, 'ROOT')).toEqual(['D']);
  });
});
