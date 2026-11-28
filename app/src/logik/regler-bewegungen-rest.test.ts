// B3, Rest (Willi 2026-11-27: „erst: Die drei Regler der Pedale, die Stimm-Effekte und Vocals-Spuren nehmen noch keine
// Reglerbewegung auf“): Die drei Regler jedes Pedals nehmen auf — auf der Spur als Locks ihrer Steps, auf allen Drums
// zusammen (samt MIX) und in MASTER auf der Summen-Bahn. Ebenso SPEED, TONE und DRY der Stimm-Effekte, und eine
// Vocals-Spur nimmt ihre Regler auf wie jede andere Spur. Geprüft bis zu den Befehlen, die beim Klangmotor ankommen.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, PEDALE, SUMMEN_BAHN, spurFxListe, summeEinsetzen, VOCALS, type JsBefehl, type Zustand } from './musik';
import { auszug, einsetzen } from './projekt';
import { taste, v } from './bedien-hilfe';

type Z = Record<string, unknown>;
type Lk = Record<string, number | undefined>;
type Pad = { main: string; down: () => void };
type Spur = { notes: ({ lk: Lk } | null)[]; tl?: Record<number, Lk>; pedale?: Record<string, number[]>; stimmFx?: Record<string, number>; knobs: Record<string, number>; len: number; chain: string[]; chainMenge?: number[] };

const z = (m: Maschine) => m.state as unknown as Zustand;
const pad = (m: Maschine, name: string) => (v(m).pads as Pad[]).find((p) => p.main === name)!;
const regler = (m: Maschine, label: string) => v(m).encs.find((e: { label: string }) => e.label === label)!;
const drehen = (m: Maschine, label: string, wert: number) => regler(m, label).change({ target: { value: String(wert) } });
const spur = (m: Maschine, i = 8) => (m.state.tracks as unknown as Spur[])[i];
const bahn = (m: Maschine) => (m.state.teile[m.state.teil].summe ?? {}) as Record<number, Lk>;
const locks = (m: Maschine, k: number, i = 8): Lk => ({ ...(spur(m, i).tl ?? {})[k], ...(spur(m, i).notes[k]?.lk ?? {}) });
/** Der Beat steht an der Stelle `g` des Stücks (der Teil der Demo ist 128 Sechzehntel lang). */
const lauf = (m: Maschine, g: number) => m.tick(g, Array(16).fill(g % 128));
function befehle(m: Maschine, tun: () => void): JsBefehl[] {
  const alt = z(m);
  tun();
  return befehleAus(alt, z(m));
}
const steps = (b: JsBefehl[], bahnNr: number) => b.filter((x): x is Extract<JsBefehl, { art: 'step' }> => x.art === 'step' && x.spur === bahnNr);
const FUZZ = PEDALE[0], RING = PEDALE[1];
const AUFNAHME = { rec: true, recSeite: false, playing: true, recStart: 0, recLen: 5, g: 0, tStart: 0 };

/** Demo, Funktion FX auf Spur `sel` mit offener Pad-Seite der Pedale; SEITE auf MODE. */
function geraet(sel: number) {
  const m: Maschine = new Maschine({ spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s, m.state.tracks[s].chain), vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined });
  m.setState({ sel });
  taste(m, 'FX');
  m.setState({ page: 'modus' });
  m.geste();
  pad(m, 'PEDALS ▸').down();
  return m;
}
/** Demo, Spur 9 als Vocals-Spur mit TUNE und VOCODER, die Regler des VOCODERS offen. */
function vocals(extra: Z = {}) {
  const m: Maschine = new Maschine({ spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s, m.state.tracks[s].chain), vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined });
  m.updTrack(8, (t) => { t.sound = VOCALS; t.chain = ['Tune', 'Vocoder']; t.chainMenge = [100, 80]; });
  m.setState({ sel: 8, view: 'spur', padMode: 'spurfx', page: 'modus', fxSeite: { spur: 8, name: 'Vocoder' }, ...extra });
  m.geste();
  return m;
}

describe('B3 · Pedal auf der Spur: die drei Regler nehmen auf', () => {
  it('mit REC im Stand schreibt der Regler einen Lock auf den Cursor-Step; der Grundwert bleibt', () => {
    const m = geraet(8);
    pad(m, FUZZ.summe).down();
    const grund = FUZZ.grund.slice(), k = spur(m).notes.findIndex((n, i) => !n && i < spur(m).len);
    m.setState({ rec: true, recSeite: false, cursor: k });
    expect(v(m).pageName).toBe(`LOCK ${k + 1} · ${FUZZ.summe}`);
    const b = befehle(m, () => drehen(m, FUZZ.regler[0], 77));
    expect(locks(m, k)).toEqual({ 'p:fuzz:0': 77 });
    expect(spur(m).pedale?.fuzz ?? grund).toEqual(grund);
    expect(regler(m, FUZZ.regler[0]).v).toBe(77);
    // Beim Motor: ein leerer Step mit dem Lock auf Regler 1 des ersten Pedals (Nummer 46), kein neuer Grundwert.
    expect(steps(b, 8)).toEqual([expect.objectContaining({ index: k, ohneTon: true, locks: [[46, 0.77]] })]);
    expect(b.some((x) => x.art === 'pedal')).toBe(false);
    // Regler 3 und ein zweites Pedal: Pedal × 3 + Regler.
    const c = befehle(m, () => drehen(m, FUZZ.regler[2]!, 10));
    expect(steps(c, 8)[0].locks).toEqual([[46, 0.77], [48, 0.1]]);
    m.setState({ rec: false });
    pad(m, RING.summe).down();
    m.setState({ rec: true });
    const d = befehle(m, () => drehen(m, RING.regler[1], 35));
    expect(steps(d, 8)[0].locks).toContainEqual([50, 0.35]);
    // MIX ist die Menge des Platzes und nimmt wie sie auf (x-Lock des Platzes).
    drehen(m, 'MIX', 40);
    expect(locks(m, k)['x' + (spur(m).chain.indexOf(RING.preset) + 1)]).toBe(40);
    // Ohne REC stellt derselbe Regler den Grundwert.
    m.setState({ rec: false });
    const e = befehle(m, () => drehen(m, RING.regler[1], 55));
    expect(spur(m).pedale?.ring?.[1]).toBe(55);
    expect(e).toContainEqual(expect.objectContaining({ art: 'pedal', pedal: 'ring', ort: 'spur' }));
    expect(locks(m, k)['p:ring:1']).toBe(35);
  });

  it('mit REC und PLAY bleibt der Regler stehen und schreibt auf jeden Step (B1, B2); ohne REC läuft er mit und fragt (B5, B6)', () => {
    const m = geraet(8);
    pad(m, FUZZ.summe).down();
    m.setState(AUFNAHME);
    lauf(m, 4);
    drehen(m, FUZZ.regler[1], 20);
    lauf(m, 5); lauf(m, 8);
    expect(regler(m, FUZZ.regler[1]).v).toBe(20);
    expect([4, 5, 6, 7, 8].map((k) => locks(m, k)['p:fuzz:1'])).toEqual([20, 20, 20, 20, 20]);
    expect(spur(m).pedale?.fuzz?.[1] ?? FUZZ.grund[1]).toBe(FUZZ.grund[1]);
    // Ohne REC bei laufendem Beat: Der Regler zeigt die Bewegung; ein Dreh fragt, SET löscht nur sie.
    m.setState({ rec: false });
    lauf(m, 6);
    expect(regler(m, FUZZ.regler[1]).v).toBe(20);
    drehen(m, FUZZ.regler[1], 90);
    expect(m.state.moveFrage).toEqual({ spur: 8, keys: ['p:fuzz:1'], name: FUZZ.regler[1] });
    v(m).toggle();
    expect([4, 6, 8].map((k) => locks(m, k)['p:fuzz:1'])).toEqual([undefined, undefined, undefined]);
  });
});

describe('B3 · Pedal auf allen Drums zusammen: Regler und MIX gehören zum Teil', () => {
  const offen = () => {
    const m = geraet(0);
    pad(m, FUZZ.drums).down();
    return m;
  };

  it('im Stand stellen die Regler den Grundwert, auch mit REC', () => {
    const m = offen();
    m.setState({ rec: true, recSeite: false });
    const b = befehle(m, () => drehen(m, FUZZ.regler[0], 66));
    expect(m.state.pedaleDrums.fuzz?.[0]).toBe(66);
    expect(bahn(m)).toEqual({});
    expect(b).toContainEqual(expect.objectContaining({ art: 'pedal', pedal: 'fuzz', ort: 'drums' }));
  });

  it('mit REC und PLAY stehen Regler und MIX auf der Summen-Bahn; der Motor bekommt nur die Steps, an denen sich etwas ändert', () => {
    const m = offen();
    const vorher = m.state.tracks, grund = (m.state.pedaleDrums.fuzz ?? FUZZ.grund).slice(), mix = m.state.drumPedal.fuzz;
    m.setState(AUFNAHME);
    lauf(m, 4);
    const alt = z(m);
    drehen(m, FUZZ.regler[0], 70);
    drehen(m, 'MIX', 35);
    lauf(m, 5); lauf(m, 9);
    drehen(m, 'MIX', 60);
    lauf(m, 11);
    expect(regler(m, FUZZ.regler[0]).v).toBe(70);
    expect(regler(m, 'MIX').v).toBe(60);
    expect([4, 6, 9, 11].map((k) => bahn(m)[k])).toEqual([
      { 'pd:fuzz:0': 70, 'dm:fuzz': 35 }, { 'pd:fuzz:0': 70, 'dm:fuzz': 35 }, { 'pd:fuzz:0': 70, 'dm:fuzz': 60 }, { 'pd:fuzz:0': 70, 'dm:fuzz': 60 },
    ]);
    // Grundwerte und Spuren bleiben.
    expect(m.state.tracks).toBe(vorher);
    expect(m.state.pedaleDrums.fuzz ?? FUZZ.grund).toEqual(grund);
    expect(m.state.drumPedal.fuzz).toBe(mix);
    // Motor: Regler 1 des ersten Drum-Pedals = 61, sein MIX = 91. Was steht, wird nicht wiederholt.
    const b = steps(befehleAus(alt, z(m)), SUMMEN_BAHN);
    expect(b.map((x) => [x.index, x.locks])).toEqual([[4, [[61, 0.7], [91, 0.35]]], [9, [[91, 0.6]]]]);
    // Ohne REC fragt der Regler; SET löscht nur seine Bewegung.
    m.setState({ rec: false });
    lauf(m, 6);
    expect(regler(m, 'MIX').v).toBe(35);
    drehen(m, 'MIX', 10);
    expect(m.state.moveFrage).toEqual({ spur: -1, keys: ['dm:fuzz'], name: 'MIX' });
    v(m).toggle();
    expect(bahn(m)[6]).toEqual({ 'pd:fuzz:0': 70 });
  });
});

describe('B3 · Pedal in MASTER: die drei Regler nehmen auf', () => {
  it('mit REC und PLAY auf der Summen-Bahn, je Pedal eigene Nummern', () => {
    const m = new Maschine({ vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined, spurFx: () => [] });
    m.setState({ padMode: 'master', view: 'spur', page: 'modus', shift: true });
    m.geste();
    pad(m, 'PEDALS ▸').down();
    pad(m, RING.summe).down();
    const grund = (m.state.pedaleMaster.ring ?? RING.grund).slice();
    m.setState(AUFNAHME);
    lauf(m, 2);
    const b = steps(befehle(m, () => { drehen(m, RING.regler[0], 25); drehen(m, RING.regler[1], 80); }), SUMMEN_BAHN);
    expect(bahn(m)[2]).toEqual({ 'pm:ring:0': 25, 'pm:ring:1': 80 });
    expect(m.state.pedaleMaster.ring ?? RING.grund).toEqual(grund);
    expect(b.at(-1)!.locks).toEqual([[79, 0.25], [80, 0.8]]); // 76 + Pedal 2 × 3 + Regler
    lauf(m, 4);
    expect(regler(m, RING.regler[0]).v).toBe(25);
    expect(bahn(m)[4]).toEqual({ 'pm:ring:0': 25, 'pm:ring:1': 80 });
  });
});

describe('B3 · Stimm-Effekte und Vocals-Spur', () => {
  it('TONE, DRY und AMOUNT des VOCODERS und SPEED von TUNE werden Locks der Vocals-Spur', () => {
    const m = vocals({ rec: true, recSeite: false, cursor: 6 });
    expect(v(m).pageName).toBe('LOCK 7 · VOCODER');
    const b = befehle(m, () => { drehen(m, 'TONE', 90); drehen(m, 'DRY', 5); drehen(m, 'AMOUNT', 30); });
    expect(locks(m, 6)).toEqual({ 's:klang': 90, 's:mischung': 5, x2: 30 });
    expect(spur(m).stimmFx).toBeUndefined();
    expect(regler(m, 'TONE').v).toBe(90);
    // Motor: ein leerer Step der Vocals-Spur — Menge von Platz 2, KLANG = 44, MISCHUNG = 45.
    expect(steps(b, 8).at(-1)).toEqual(expect.objectContaining({ index: 6, ohneTon: true, locks: [[2, 0.3], [44, 0.9], [45, 0.05]] }));
    expect(b.some((x) => x.art === 'stimme')).toBe(false);
    m.setState({ fxSeite: { spur: 8, name: 'Tune' } });
    const c = befehle(m, () => drehen(m, 'SPEED', 15));
    expect(steps(c, 8).at(-1)!.locks).toContainEqual([43, 0.15]);
    // Ohne REC stellt der Regler die Spur.
    m.setState({ rec: false });
    const d = befehle(m, () => drehen(m, 'SPEED', 40));
    expect(spur(m).stimmFx).toEqual({ tempo: 40 });
    expect(d).toContainEqual(expect.objectContaining({ art: 'stimme', spur: 8, tempo: 0.4 }));
  });

  it('eine Vocals-Spur nimmt auch DJ FILTER, REVERB, LEVEL, PAN und ECHO auf; FORMEN-Locks von früher gehen nicht an den Take', () => {
    const m = vocals({ rec: true, recSeite: false, cursor: 3, fxSeite: null, padMode: 'spiel', page: 'klang' });
    expect(v(m).pageName).toBe('LOCK 4 · TONE');
    const b = befehle(m, () => { drehen(m, 'DJ FILTER', 20); drehen(m, 'REVERB', 60); });
    expect(steps(b, 8).at(-1)).toEqual(expect.objectContaining({ index: 3, ohneTon: true, lockFilter: 20, lockHall: 60 }));
    m.updTrack(8, (t) => { t.tl = { ...t.tl, 9: { att: 50 }, 10: { att: 50, pan: -20 } }; });
    const alles = steps(befehleAus(null, z(m)), 8);
    expect(alles.find((x) => x.index === 9)).toBeUndefined();
    expect(alles.find((x) => x.index === 10)!.locks).toEqual([[30, -0.4]]);
  });

  it('mit REC und PLAY schreibt der Regler der Vocals-Spur auf jeden Step; ohne REC läuft er mit', () => {
    const m = vocals(AUFNAHME);
    lauf(m, 2);
    drehen(m, 'TONE', 10);
    lauf(m, 3); lauf(m, 5);
    expect([2, 3, 4, 5].map((k) => locks(m, k)['s:klang'])).toEqual([10, 10, 10, 10]);
    m.setState({ rec: false });
    lauf(m, 4);
    expect(regler(m, 'TONE').v).toBe(10);
    lauf(m, 20);
    expect(regler(m, 'TONE').v).toBe(50);
  });

  it('REC auf der Vocals-Spur: in FX, MIX und MASTER schaltet es die Regleraufnahme, sonst nimmt es die Stimme auf', () => {
    let gestartet = 0;
    const m: Maschine = new Maschine({ spurFx: () => [], takeAufnahmeStarten: () => { gestartet++; return new Promise(() => undefined); } });
    m.updTrack(8, (t) => { t.sound = VOCALS; });
    m.setState({ sel: 8, view: 'spur' });
    for (const padMode of ['spurfx', 'mix', 'master']) {
      m.setState({ padMode, rec: false });
      m.recSchalten();
      expect([padMode, m.state.rec, m.state.takeAufn, gestartet]).toEqual([padMode, true, null, 0]);
      m.recSchalten(); // noch einmal: aus
      expect([padMode, m.state.rec, m.state.takeAufn]).toEqual([padMode, false, null]);
    }
    // In FX mit REC und PLAY heißt die Seite LOCK … und der Regler nimmt auf (kein Umweg über eine andere Spur).
    m.updTrack(8, (t) => { t.chain = ['Vocoder']; t.chainMenge = [100]; });
    m.setState({ padMode: 'spurfx', page: 'modus', fxSeite: { spur: 8, name: 'Vocoder' }, cursor: 2 });
    m.recSchalten();
    m.setState({ recSeite: false });
    expect(v(m).pageName).toBe('LOCK 3 · VOCODER');
    // Schon scharf (in FX eingeschaltet) und dann in PLAY gedrückt: aus, keine Stimmaufnahme.
    m.setState({ padMode: 'spiel', fxSeite: null });
    m.recSchalten();
    expect([m.state.rec, m.state.takeAufn, gestartet]).toEqual([false, null, 0]);
    // Sonst (PLAY und jede andere Funktion) nimmt REC auf der Vocals-Spur die Stimme auf.
    for (const padMode of ['spiel', 'bearbeiten', 'stumm']) {
      m.setState({ padMode, rec: false, takeAufn: null });
      m.recSchalten();
      expect(m.state.takeAufn, padMode).not.toBeNull();
    }
  });
});

describe('B3 · Speichern und Laden', () => {
  it('Locks der Spur und der Summen-Bahn bleiben; Unbekanntes fällt weg, Werte bleiben im Bereich des Reglers', () => {
    const m = geraet(8);
    pad(m, FUZZ.summe).down();
    m.setState({ rec: true, recSeite: false, cursor: 5 });
    drehen(m, FUZZ.regler[0], 77);
    const teile = m.state.teile.slice();
    teile[m.state.teil] = { ...teile[m.state.teil], summe: { 3: { 'pd:ring:2': 40, 'pm:schwell:0': 9, 'dm:hart': 100 } } };
    m.setState({ teile });
    const geladen = einsetzen(new Maschine({}).state as Z, JSON.stringify(auszug(m.state as Z))) as unknown as { tracks: Spur[]; teile: { summe?: Record<number, Lk> }[]; teil: number };
    expect(locks({ state: geladen } as unknown as Maschine, 5)).toEqual({ 'p:fuzz:0': 77 });
    expect(geladen.teile[geladen.teil].summe).toEqual({ 3: { 'pd:ring:2': 40, 'pm:schwell:0': 9, 'dm:hart': 100 } });
    expect(summeEinsetzen({ 1: { 'pd:nix:0': 5, 'dm:fuzz': 250, 'pm:fuzz:3': 5, 'pm:fuzz:2': -4 } })).toEqual({ 1: { 'dm:fuzz': 100, 'pm:fuzz:2': 0 } });
  });
});
