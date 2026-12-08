// F27 (XMAS-Update 1.2.0, Willi 2026-11-30): Vibrato und Unison gerichtet. DEPTH wirkt quadratisch und zeigt auf die
// Tonhöhe Cent; Stände von vorher (FORMEN ohne `lv`) klingen nach dem Laden gleich tief, auch ihre DEPTH-Locks. Die
// Einblende des Vibratos (0,35 s) und UNISON ±8 Cent liegen im Motor (`formen.rs`), die Bedienung schickt nichts dafür.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, crushMenge, crushNeu, formEinsetzen, lfoTiefe, ltiefeNeu, type JsBefehl, type Spur } from './musik';
import { auszug, einsetzen } from './projekt';
import { neu, v } from './bedien-hilfe';
import { LFO_TEMPI_N } from './konstanten';

type Z = Record<string, unknown>;

describe('F27 · Vibrato-DEPTH fein und alte Stände gleich tief', () => {
  it('DEPTH quadratisch: 10 = ±12 Cent, 13 ≈ ±20 Cent, 100 = ±1 Oktave auf die Tonhöhe', () => {
    expect(Math.round(1200 * lfoTiefe(10))).toBe(12);
    expect(Math.round(1200 * lfoTiefe(13))).toBe(20);
    expect(lfoTiefe(100)).toBe(1);
    expect(lfoTiefe(0)).toBe(0);
  });

  it('FORMEN ohne Kennung `lv` (vor F27) rechnen DEPTH so um, dass die Tiefe gleich bleibt; mit Kennung bleibt der Wert', () => {
    for (const alt of [1, 2, 8, 15, 50, 100]) {
      const f = formEinsetzen({ lziel: 0, ltiefe: alt });
      expect(f.lv).toBe(1);
      expect(Math.abs(lfoTiefe(f.ltiefe) - alt / 100)).toBeLessThan(0.006); // Rundung auf ganze Stufen
    }
    expect(formEinsetzen({ ltiefe: 28, lv: 1 }).ltiefe).toBe(28);
    expect(formEinsetzen(formEinsetzen({ ltiefe: 8 })).ltiefe).toBe(ltiefeNeu(8)); // zweimal einsetzen rechnet nicht doppelt um
  });

  it('Befehl an den Motor und Anzeige: DEPTH 13 auf PITCH = Tiefe 0,0169 Oktaven, Display „±20 CT“', () => {
    const { m } = neu();
    m.updTrack(9, (t: Spur) => { t.form = formEinsetzen({ lziel: 0, ltiefe: 13, lv: 1 }); });
    const alt = new Maschine({}).state;
    const form = (befehleAus(alt as never, m.state as never) as JsBefehl[]).find((b) => b.art === 'form' && b.spur === 9) as { lfoTiefe: number };
    expect(form.lfoTiefe).toBeCloseTo(0.0169, 6);
    m.setState({ sel: 9, padMode: 'formen', page: 'modus', formAb: 3 });
    const depth = v(m).encs.find((e: { label: string }) => e.label === 'DEPTH');
    expect(depth?.val).toBe('±20 CT');
    m.updTrack(9, (t: Spur) => { t.form = formEinsetzen({ lziel: 1, ltiefe: 39, lv: 1 }); });
    expect(v(m).encs.find((e: { label: string }) => e.label === 'DEPTH')?.val).toBe('15%');
  });

  it('ein gespeichertes Projekt von vorher: FORMEN und DEPTH-Locks (Note und leerer Step) werden gleich tief umgerechnet', () => {
    const m = new Maschine({});
    const d = auszug(m.state as Z) as unknown as { projekt: { tracks: Z[] } };
    for (const t of d.projekt.tracks) delete (t.form as Z).lv; // Stand vor F27
    const t9 = d.projekt.tracks[9];
    (t9.form as Z).ltiefe = 8;
    const n = (t9.notes as (Z | null)[]).findIndex((x) => x);
    const notes = t9.notes as Z[];
    notes[n] = { ...notes[n], lk: { ltiefe: 8 } };
    t9.tl = { 3: { ltiefe: 50 } };
    const geladen = einsetzen(new Maschine({}).state as Z, JSON.stringify(d)) as { tracks: Spur[] };
    const s = geladen.tracks[9] as unknown as { form: Z; notes: { lk: Z }[]; tl: Record<number, Z> };
    expect([s.form.ltiefe, s.form.lv, s.notes[n].lk.ltiefe, s.tl[3].ltiefe]).toEqual([ltiefeNeu(8), 1, ltiefeNeu(8), ltiefeNeu(50)]);
    // ein Projekt nach F27 bleibt, wie es ist
    const d2 = auszug(geladen as unknown as Z);
    const nochmal = einsetzen(new Maschine({}).state as Z, JSON.stringify(d2)) as { tracks: Spur[] };
    expect((nochmal.tracks[9] as unknown as { form: Z }).form.ltiefe).toBe(ltiefeNeu(8));
  });
});

describe('F27 · RATE für Vibrato', () => {
  it('hinten angehängt: 1/8T und fest 6 HZ; gespeicherte Werte 0–6 bedeuten dasselbe wie vorher', () => {
    expect(LFO_TEMPI_N).toEqual(['4 BARS', '2 BARS', '1 BAR', '1/2', '1/4', '1/8', '1/16', '1/8T', '6 HZ']);
    expect(formEinsetzen({ ltempo: 8, lv: 1 }).ltempo).toBe(8);
    expect(formEinsetzen({ ltempo: 12, lv: 1 }).ltempo).toBe(8);
    const { m } = neu();
    m.updTrack(9, (t: Spur) => { t.form = formEinsetzen({ lziel: 0, ltiefe: 13, ltempo: 8, lv: 1 }); });
    m.setState({ sel: 9, padMode: 'formen', page: 'modus', formAb: 3 });
    expect(v(m).encs.find((e: { label: string }) => e.label === 'RATE')?.val).toBe('6 HZ');
  });
});

describe('Effekt-Prüfung B9, B12 · ZUFALL PITCH und BITCRUSH mit neuer Kurve, alte Stände gleich', () => {
  it('ZUFALL PITCH quadratisch wie DEPTH; alte Werte umgerechnet', () => {
    const f = formEinsetzen({ zton: 25 });
    expect(Math.abs(lfoTiefe(f.zton) - 0.25)).toBeLessThan(0.006);
    expect(formEinsetzen({ zton: 50, lv: 1 }).zton).toBe(50);
  });
  it('BITCRUSH: Regler 1 = alte Menge 20,8, 100 = 100; alte Werte klingen gleich', () => {
    expect(crushMenge(0)).toBe(0);
    expect(crushMenge(1)).toBeCloseTo(0.208, 6);
    expect(crushMenge(100)).toBe(1);
    for (const alt of [25, 50, 75, 100]) expect(Math.abs(crushMenge(crushNeu(alt)) - alt / 100)).toBeLessThan(0.005);
    expect([crushNeu(0), crushNeu(5), crushNeu(19), crushNeu(20)]).toEqual([0, 1, 1, 1]);
    expect(formEinsetzen({ crush: 50 }).crush).toBe(crushNeu(50));
  });
});

