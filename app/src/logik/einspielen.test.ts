// Bedienung · REC live und Capture.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { taste, v } from './bedien-hilfe';

describe('Lauf 7, T9 · REC live (E1, E2)', () => {
  const note = (m: Maschine, s: number, i: number) => m.state.tracks[s].notes[i] as unknown as { toene: number[]; g: number };
  /** Maschine, deren Motor die Lage in Steps meldet, die der Test vorgibt. */
  function mitLage() {
    const f = { m: null as unknown as Maschine, lage: 0 as number | null, gespielt: [] as unknown[][] };
    f.m = new Maschine({
      lage: () => Promise.resolve(f.lage),
      einstimmig: (s: number) => s === 8,
      spielen: (...a: unknown[]) => f.gespielt.push(a),
    });
    f.m.setState({ sel: 8, playing: true, g: 0, recStart: 0 });
    return f;
  }
  const warten = () => new Promise((r) => setTimeout(r, 0));
  const padA3 = (m: Maschine) => v(m).pads.find((p: { main: string; sub: string }) => p.main === 'A' && p.sub === '3')!;

  for (const [korr, frueh, spaet] of [[100, 0, 0], [50, -15, 10], [0, -30, 20]] as const) {
    it(`KORREKTUR ${korr} %: früh (−0,3 Step) und spät (+0,2) landen auf dem nächsten Step, Versatz ${frueh}/${spaet} im Mikro-Timing`, async () => {
      const f = mitLage();
      f.m.setState({ korr, rec: true, recMode: 0, tracks: f.m.state.tracks.map((t, i) => (i === 8 ? { ...t, notes: Array(128).fill(null) } : t)) });
      f.lage = 4.7; // 0,3 vor Step 5
      padA3(f.m).down();
      padA3(f.m).up();
      f.lage = 9.2; // 0,2 nach Step 9
      padA3(f.m).down();
      padA3(f.m).up();
      await warten();
      const n = f.m.state.tracks[8].notes;
      expect(n[5]).toMatchObject({ toene: [57], v: 100, mik: frueh, len: 1 });
      expect(n[9]).toMatchObject({ toene: [57], v: 100, mik: spaet, len: 1 });
      expect(n.filter((x: unknown) => x).length).toBe(2);
    });
  }

  it('Länge = wie lange gehalten; Spur ≠ 16 und Lage hinter der Spurlänge wickeln um; DAZU behält, ERSETZEN überschreibt', async () => {
    const f = mitLage();
    f.m.updTrack(8, (t: { len: number; notes: unknown[] }) => { t.len = 12; t.notes = Array(128).fill(null); });
    f.m.setState({ korr: 100, rec: true, recMode: 0 });
    f.lage = 13.9; // Step 14 → in einer 12er-Spur Step 2
    padA3(f.m).down();
    await warten();
    f.lage = 17.1; // drei Steps gehalten
    padA3(f.m).up();
    await warten();
    expect(f.m.state.tracks[8].notes[2]).toMatchObject({ toene: [57], len: 3 });
    // DAZU: vorhandene Note auf Step 2 bleibt.
    f.lage = 2;
    v(f.m).pads.find((p: { main: string; sub: string }) => p.main === 'C' && p.sub === '4')!.down();
    await warten();
    expect(note(f.m, 8, 2).toene).toEqual([57]);
    // ERSETZEN: dieselbe Stelle wird überschrieben.
    f.m.setState({ recMode: 1 });
    f.lage = 2;
    v(f.m).pads.find((p: { main: string; sub: string }) => p.main === 'C' && p.sub === '4')!.down();
    await warten();
    expect(note(f.m, 8, 2).toene).toEqual([60]);
    // Eingabe nach der Aufnahme (Hand-Edit) bleibt unberührt.
    f.m.setState({ rec: false, playing: false, cursor: 6 });
    v(f.m).toggle();
    expect(f.m.state.tracks[8].notes[6]).toBeTruthy();
    expect(note(f.m, 8, 2).toene).toEqual([60]);
  });

  it('ERSETZEN löscht, was die Abspielposition überfährt (außer dem gerade Aufgenommenen); im Vorzähler nichts', async () => {
    const f = mitLage();
    f.m.setState({ korr: 100, rec: true, recMode: 1, recStart: 0 });
    const vorher = f.m.state.tracks[8].notes.map((x: unknown) => !!x);
    expect(vorher[0] && vorher[3] && vorher[6]).toBe(true);
    f.m.tick(0, Array(16).fill(0));
    f.lage = 3;
    padA3(f.m).down();
    await warten();
    f.m.tick(8, Array(16).fill(8));
    const n = f.m.state.tracks[8].notes;
    expect(n[3]).toMatchObject({ toene: [57] }); // gerade aufgenommen
    expect(n[6]).toBe(null); // überfahren → gelöscht
    expect(n[8]).toBe(null);
    expect(n[11]).toBeTruthy(); // noch nicht überfahren
    // Vorzähler: der Motor meldet keine Lage → nichts wird geschrieben.
    f.lage = null;
    padA3(f.m).down();
    await warten();
    expect(f.m.state.tracks[8].notes.filter((x: unknown) => x).length).toBe(n.filter((x: unknown) => x).length);
  });

  it('REC LENGTH: REC schaltet sich nach 1 Takt bzw. am Ende des Teils selbst aus; LOOP läuft weiter (A3)', () => {
    const f = mitLage();
    f.m.setState({ rec: true, recLen: 0, recStart: 32 });
    f.m.tick(47, Array(16).fill(15));
    expect(f.m.state.rec).toBe(true);
    f.m.tick(48, Array(16).fill(16));
    expect(f.m.state.rec).toBe(false);
    // PART: bis der Teil von vorn beginnt, auch wenn die Aufnahme mittendrin angefangen hat.
    const teil = f.m.teilLaenge(f.m.state.teil);
    f.m.setState({ rec: true, recLen: 4, recStart: 40, g: 40, tStart: 0 });
    f.m.tick(teil - 1, Array(16).fill(teil - 1));
    expect(f.m.state.rec).toBe(true);
    f.m.tick(teil, Array(16).fill(0));
    expect(f.m.state.rec).toBe(false);
    expect(f.m.state.playing).toBe(true);
    // LOOP: endet nicht von selbst.
    f.m.setState({ rec: true, recLen: 5, recStart: teil, g: teil });
    f.m.tick(3 * teil + 5, Array(16).fill(5));
    expect(f.m.state.rec).toBe(true);
  });

  it('Glide: zweites Pad auf einer einstimmigen Spur gleitet (hörbar und als Glide-Note aufgenommen)', async () => {
    const f = mitLage();
    f.m.setState({ korr: 100, rec: true, recMode: 1 });
    f.lage = 20;
    padA3(f.m).down();
    f.lage = 21;
    v(f.m).pads.find((p: { main: string; sub: string }) => p.main === 'C' && p.sub === '4')!.down();
    await warten();
    expect(f.gespielt.map((a) => a[3])).toEqual([0, 0.06]);
    expect(note(f.m, 8, 20).g).toBe(0);
    expect(note(f.m, 8, 21).g).toBe(5);
  });
});

describe('Lauf 7, T10 · Capture (E3)', () => {
  function mitLage() {
    const f = { m: null as unknown as Maschine, lage: 0 as number | null };
    f.m = new Maschine({ lage: () => Promise.resolve(f.lage) });
    f.m.setState({ sel: 8, playing: true, rec: false, g: 0, korr: 50 });
    f.m.updTrack(8, (t: { len: number; notes: unknown[] }) => { t.len = 24; t.notes = Array(128).fill(null); });
    return f;
  }
  const warten = () => new Promise((r) => setTimeout(r, 0));
  const pad = (m: Maschine, main: string, sub: string) => v(m).pads.find((p: { main: string; sub: string }) => p.main === main && p.sub === sub)!;
  const capture = (m: Maschine) => { taste(m, 'SHIFT'); v(m).recTaste(); taste(m, 'SHIFT'); };

  it('SHIFT + REC holt die letzten AUFN.-LÄNGE-Takte mit derselben Korrektur als DAZU; ältere Töne nicht', async () => {
    const f = mitLage();
    f.m.setState({ recLen: 0 }); // 1 Takt
    f.m.setState({ g: 2 });
    f.lage = 2.4; // zu alt, wenn bei g = 30 eingefangen wird
    pad(f.m, 'A', '3').down(); pad(f.m, 'A', '3').up();
    f.m.setState({ g: 20 });
    f.lage = 25.8; // 24er-Spur: Step 26 → 2; 0,2 früh, Korrektur 50 % → −10
    pad(f.m, 'C', '4').down();
    await warten();
    f.lage = 27.9;
    pad(f.m, 'C', '4').up();
    f.m.setState({ g: 25 });
    f.lage = 6; // Step 6 ist schon belegt → bleibt (DAZU)
    f.m.updTrack(8, (t: { notes: unknown[] }) => { const n = t.notes.slice(); n[6] = { toene: [47], len: 1, g: 0, v: 90, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: {} }; t.notes = n; });
    pad(f.m, 'E', '4').down(); pad(f.m, 'E', '4').up();
    await warten();
    f.m.setState({ g: 30 });
    capture(f.m);
    const n = f.m.state.tracks[8].notes;
    expect(n[2]).toMatchObject({ toene: [60], mik: -10, len: 2, v: 100 });
    expect(n[6]).toMatchObject({ toene: [47], v: 90 });
    expect(n.filter((x: unknown) => x).length).toBe(2);
    expect(f.m.state.toast).toEqual({ l: 'CAPTURE', v: '1 NOTE' });
    // Eingabe danach bleibt, zweites Capture holt nichts mehr.
    capture(f.m);
    expect(f.m.state.toast).toEqual({ l: 'CAPTURE', v: '0 NOTES' });
  });

  it('Töne aus einem anderen Teil werden nicht eingefangen', async () => {
    const f = mitLage();
    f.m.setState({ g: 4 });
    f.lage = 4;
    pad(f.m, 'A', '3').down(); pad(f.m, 'A', '3').up();
    await warten();
    f.m.setState(f.m.teilPatch(1));
    capture(f.m);
    expect(f.m.state.toast).toEqual({ l: 'CAPTURE', v: '0 NOTES' });
  });
});

// Willi 2026-11-28 (beim Rundgang bemerkt): „REPLACE darf auf keinen Fall, wenn man nichts macht, Noten löschen.“ Ein
// Anschlag kurz vor dem Ende der Runde wird auf Step 1 der nächsten gerundet; bisher galt er dort als erster Anschlag,
// und die nächste Runde löschte alles, was sie überfuhr — auch die eben gespielten Noten.
describe('REPLACE löscht nie, solange ich nichts spiele', () => {
  const warten = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  it('ein Anschlag kurz vor dem Schleifenende löst in der nächsten Runde kein Löschen aus', async () => {
    const f = { lage: 0 };
    const m = new Maschine({ lage: () => Promise.resolve(f.lage), spielen: () => undefined });
    m.setState({ sel: 9, padMode: 'spiel', korr: 100, rec: true, recMode: 1, recLen: 5 /* LOOP */, playing: true, g: 0, recStart: 0, tStart: 0 });
    m.updTrack(9, (t) => { t.len = 16; t.notes = Array(128).fill(null); });
    // Vorher schon da: Noten auf 4 und 8.
    m.putNote(9, 4, { toene: [60], len: 1 }); m.putNote(9, 8, { toene: [62], len: 1 });
    const pad = v(m).pads[0];
    const da = () => m.state.tracks[9].notes.map((n, k) => (n ? k : -1)).filter((k) => k >= 0);
    // Runde 1: ein einziger Anschlag ganz am Ende (Lage 15,7 → Step 1 der nächsten Runde).
    for (let g = 0; g < 16; g++) m.tick(g, Array(16).fill(g));
    f.lage = 15.7; pad.down(); pad.up(); await warten();
    expect(da()).toEqual([0, 4, 8]);
    // Runde 2, ohne einen Anschlag: Alles bleibt stehen.
    for (let g = 16; g < 32; g++) m.tick(g, Array(16).fill(g % 16));
    expect(da()).toEqual([0, 4, 8]);
    // Runde 3 mit einem Anschlag auf Step 3: ab dort ersetzt REPLACE, was der Beat überfährt (A4) — davor nichts.
    m.tick(32, Array(16).fill(0)); m.tick(33, Array(16).fill(1));
    f.lage = 2; pad.down(); pad.up(); await warten(); // der Motor meldet die Lage als Step der Spur
    for (let g = 34; g < 48; g++) m.tick(g, Array(16).fill(g % 16));
    expect(da()).toEqual([0, 2]);
  });
});
