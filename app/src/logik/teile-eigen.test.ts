// Teile-Umbau (Willi 2026-10-25, Funktionskarte „Planung nach Build 23“): T1 jeder Teil hat je Spur eigenen Klang,
// Klang-Regler, FORMEN, Spur-Effekte, Lautstärke, Panorama und Echo; Tempo, Tonart, Taktart, MASTER, Spur-Tempo und
// SWING gelten im ganzen Song. Geprüft bis zu den Befehlen und Klängen, die beim Motor ankommen, und über Speichern und
// Laden — auch für ein Projekt von vor dem Umbau.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, kennung, klangWahl, SOUNDS, type JsBefehl, type Zustand } from './musik';
import { type Ablage, einsetzen } from './projekt';
import { Speicherung } from './speicherung';

type Z = Record<string, unknown>;
type Spur = { sound: string; vol: number; pan: number; chain: string[]; chainMenge: number[]; knobs: Record<string, number>; tf: number; notes: unknown[] };
const z = (m: Maschine) => m.state as unknown as Zustand;
const spur = (m: Maschine, i: number) => m.state.tracks[i] as unknown as Spur;
const neu = () => new Maschine({ vorhoeren: () => {}, spielen: () => {}, loslassen: () => {} });
/** Teil wählen wie mit dem Pad (gestoppt: sofort). */
const teilWahl = (m: Maschine, t: number) => m.setState(m.teilPatch(t));
function befehle(m: Maschine, tun: () => void): JsBefehl[] {
  const alt = z(m);
  tun();
  return befehleAus(alt, z(m));
}

class Speicher implements Ablage {
  dateien = new Map<string, string>();
  async liste(b: string) {
    return [...this.dateien.keys()].filter((k) => k.startsWith(b + '/')).map((k) => k.slice(b.length + 1)).sort();
  }
  async lesen(b: string, n: string) { return this.dateien.get(`${b}/${n}`) ?? null; }
  async schreiben(b: string, n: string, inhalt: string) { this.dateien.set(`${b}/${n}`, inhalt); }
  async loeschen(b: string, n: string) { this.dateien.delete(`${b}/${n}`); }
}

describe('T1 · Jeder Teil hat eigene Klänge, Regler, Effekte und Mix', () => {
  it('Instrument in Teil 2 wechseln: Teil 1 bleibt; der Motor bekommt den Klang nur für Teil 2', () => {
    const m = neu();
    const bass = spur(m, 8).sound, synth = SOUNDS.SYNTH[0];
    teilWahl(m, 1);
    const alt = z(m);
    m.updTrack(8, (t) => { t.sound = synth; });
    expect(klangWahl(alt, z(m))).toEqual([{ teil: 1, spur: 8, kennung: kennung(synth, 8) }]);
    // Die Steps von Teil 2 klingen in der Lage des neuen Klangs, Teil 1 bekommt nichts.
    expect(befehleAus(alt, z(m)).filter((b) => b.art === 'step').every((b) => b.art === 'step' && b.teil === 1)).toBe(true);
    teilWahl(m, 0);
    expect(spur(m, 8).sound).toBe(bass);
    teilWahl(m, 1);
    expect(spur(m, 8).sound).toBe(synth);
  });

  it('Lautstärke, Panorama, Effekte, FILTER je Teil; der Teilwechsel schickt dem Motor nichts (er kennt alle Teile)', () => {
    const m = neu();
    teilWahl(m, 1);
    const b = befehle(m, () => m.updTrack(8, (t) => { t.vol = 30; t.pan = 25; t.chain = ['Softer']; t.chainMenge = [60]; t.knobs = { ...t.knobs, FILTER: 20 }; }));
    expect(b.filter((x) => ['lautstaerke', 'pan', 'kette', 'klangformung'].includes(x.art)).map((x) => [x.art, (x as { teil: number }).teil])).toEqual([
      ['lautstaerke', 1], ['klangformung', 1], ['pan', 1], ['kette', 1],
    ]);
    const w = befehle(m, () => teilWahl(m, 0));
    expect(w.filter((x) => ['lautstaerke', 'pan', 'kette', 'klangformung', 'form', 'echo'].includes(x.art))).toEqual([]);
    expect([spur(m, 8).vol, spur(m, 8).pan, spur(m, 8).chain, spur(m, 8).knobs.FILTER]).toEqual([80, 0, [], 50]);
  });

  it('SWING und Spur-Tempo gelten je Teil (Willi 2026-10-26): in Teil 2 gedreht, Teil 1 bleibt', () => {
    const m = neu();
    const vorher = [spur(m, 8).knobs.SWING, spur(m, 8).tf];
    teilWahl(m, 1);
    const b = befehle(m, () => m.updTrack(8, (t) => { t.knobs = { ...t.knobs, SWING: 40 }; t.tf = 2; }));
    expect(b.filter((x) => x.art === 'swing' || x.art === 'spurTempo')).toEqual([
      { art: 'swing', teil: 1, spur: 8, anteil: 0.4 }, { art: 'spurTempo', teil: 1, spur: 8, stufe: 2 },
    ]);
    const w = befehle(m, () => teilWahl(m, 0));
    expect(w.filter((x) => x.art === 'swing' || x.art === 'spurTempo')).toEqual([]);
    expect([spur(m, 8).knobs.SWING, spur(m, 8).tf]).toEqual(vorher);
    teilWahl(m, 1);
    expect([spur(m, 8).knobs.SWING, spur(m, 8).tf]).toEqual([40, 2]);
  });

  it('ein neuer Teil ist einen Takt lang, in der Taktart des Projekts (4/4: 16 Steps, 3/4 und 6/8: 12)', () => {
    // Vorher bekam er immer 16 Steps; in 6/8 liefen seine Spuren dann über 1⅓ Takte und gegen die anderen Teile.
    for (const [meter, steps] of [[0, 16], [1, 12], [2, 12]]) {
      const m = neu();
      m.taktartSetzen(meter);
      m.teilAktion('NEW PART');
      expect([m.state.teil, [...new Set(m.state.tracks.map((t) => t.len))]], 'Taktart ' + meter).toEqual([m.state.teile.length > 1 ? m.state.teil : -1, [steps]]);
      expect(m.state.tracks.every((t) => !t.notes.some(Boolean))).toBe(true);
    }
  });

  it('Taktart wechseln: eine leere Spur von einem Takt bleibt einen Takt lang; Spuren mit Noten behalten ihre Länge', () => {
    // Vorher blieb ein neues Projekt nach dem Wechsel auf 6/8 bei 16 Steps je Spur (1⅓ Takte).
    const m = neu();
    m.teilAktion('NEW PART'); // Teil 2: leer, jede Spur 16 Steps
    teilWahl(m, 1);
    m.putNote(0, 4, { toene: [57], len: 1 });
    m.updTrack(2, (t) => { t.len = 32; });
    m.taktartSetzen(2);
    expect([m.state.tracks[0].len, m.state.tracks[1].len, m.state.tracks[2].len, m.state.tracks[0].notes[4] !== null]).toEqual([16, 12, 32, true]);
    // Zurück auf 4/4: Die leere Spur ist wieder 16 Steps lang, die anderen bleiben.
    m.taktartSetzen(0);
    expect([m.state.tracks[0].len, m.state.tracks[1].len, m.state.tracks[2].len]).toEqual([16, 16, 32]);
    // Das Höchstmaß gilt weiter: acht Takte von zwölf Steps sind 96.
    m.updTrack(3, (t) => { t.len = 128; });
    m.taktartSetzen(1);
    expect(m.state.tracks[3].len).toBe(96);
  });

  it('Speichern und Laden behalten die Einstellungen je Teil', async () => {
    const ablage = new Speicher();
    const m = neu();
    m.state = { ...m.state, projects: [] };
    const s = new Speicherung(m, ablage, neu().state as Z, (e) => { throw e; });
    await s.starten();
    m.teilAktion('NEW PART'); // das erste Projekt (F12: FIRST BEAT) hat einen Teil
    teilWahl(m, 1);
    m.updTrack(8, (t) => { t.sound = SOUNDS.SYNTH[0]; t.vol = 30; t.tf = 2; t.knobs = { ...t.knobs, SWING: 40 }; });
    teilWahl(m, 0);
    await s.speichern();
    const g = neu();
    g.state = { ...g.state, projects: [] };
    await new Speicherung(g, ablage, neu().state as Z, (e) => { throw e; }).starten();
    expect([g.state.teil, spur(g, 8).sound]).toEqual([0, spur(m, 8).sound]);
    teilWahl(g, 1);
    expect([spur(g, 8).sound, spur(g, 8).vol, spur(g, 8).tf, spur(g, 8).knobs.SWING]).toEqual([SOUNDS.SYNTH[0], 30, 2, 40]);
    teilWahl(g, 0);
    expect([spur(g, 8).tf, spur(g, 8).knobs.SWING]).toEqual([spur(m, 8).tf, spur(m, 8).knobs.SWING]);
  });

  it('Ein Projekt von vor dem Umbau (Build 21) hat in jedem Teil die Einstellungen, die es im ganzen Song hatte', () => {
    const datei = readFileSync(new URL('./testdaten/projekt-build21.json', import.meta.url), 'utf8');
    const p = einsetzen(neu().state as Z, datei) as { tracks: Spur[]; teile: { pat: Spur[] | null }[] };
    const andere = p.teile.filter((x) => x.pat);
    expect(andere.length).toBeGreaterThan(0);
    for (const x of andere) {
      x.pat!.forEach((t, i) => {
        const s = p.tracks[i];
        expect([t.sound, t.vol, t.pan, t.chain, t.knobs]).toEqual([s.sound, s.vol, s.pan, s.chain, s.knobs]);
      });
    }
  });
});
