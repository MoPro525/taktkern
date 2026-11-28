// Fixes nach Build 21 (Funktionskarte, Willi 2026-10-21) · F2 (B49): Wird eine Vocals-Spur über SOUND wieder eine normale
// Spur, fallen KORRIGIEREN, HARMONIE und VOCODER aus ihren Effekten heraus, ihre Plätze werden frei; andere Effekte bleiben.
// F1 (Takes nie verdrängt) prüft der Motor: `engine/tests/vocals.rs` `takes_bleiben_hoerbar_…`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, spurFxListe, VOCALS, type Zustand } from './musik';
import { alteTakes, songBefehle, songKlaenge } from './testdaten/song-sicht';

type Pad = { main: string; down: () => void; up: (e?: { type: string }) => void };
const z = (m: Maschine) => m.state as unknown as Zustand;
const v = (m: Maschine) => m.renderVals();
const ohneTrenn = (x: string) => x.replace(/­/g, '');
const pad = (m: Maschine, name: string) => v(m).pads.find((p: Pad) => ohneTrenn(p.main) === name) as Pad;
const werte = (m: Maschine) => v(m).encs.map((e: { label: string; val: string }) => e.label + ' ' + e.val);
const drehen = (m: Maschine, label: string, wert: number) => v(m).encs.find((e: { label: string }) => e.label === label)!.change({ target: { value: String(wert) } });
const spur = (m: Maschine) => m.state.tracks[5] as { sound: string; chain: string[]; chainMenge: number[] };
const tippen = (m: Maschine, name: string) => { pad(m, name).down(); };

/** Vocals-Spur 6 in SPUR-FX · MODUS mit den Effekten `fx` (getippt wie am Gerät), Menge je Platz `mengen`. */
function vocalsMit(fx: string[], mengen: number[]) {
  const m: Maschine = new Maschine({ spurFx: (s: number) => spurFxListe(m.state.tracks[s].sound, s, m.state.tracks[s].chain ?? []) });
  m.updTrack(5, (t: { sound: string }) => { t.sound = VOCALS; });
  m.setState({ sel: 5, padMode: 'spurfx', view: 'spur', page: 'modus' });
  fx.forEach((f) => tippen(m, f));
  m.setState({ fxSeite: null }); // ein Stimm-Effekt zeigt nach dem Einschalten seine Regler (Lauf 18, R2); hier MODUS
  mengen.forEach((x, i) => drehen(m, 'FX ' + (i + 1), x));
  return m;
}
/** SOUND: den ersten Klang der Kategorie 3 laden (SET), dann zurück in SPUR-FX · MODUS. */
function normalerKlang(m: Maschine) {
  m.geste();
  m.setState({ padMode: 'sound', cat: 2, ordner: 0, sel2: 0 });
  v(m).toggle();
  m.setState({ padMode: 'spurfx', page: 'modus' });
}

describe('F2 · Stimm-Effekte fallen heraus, wenn die Vocals-Spur wieder normal wird (B49)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('KORRIGIEREN, HALL, VOCODER → normaler Klang über SOUND: nur HALL bleibt mit seiner Menge auf FX 1, zwei Plätze frei', () => {
    const m = vocalsMit(['TUNE', 'REVERB', 'VOCODER'], [70, 40, 90]);
    expect([spur(m).chain, spur(m).chainMenge]).toEqual([['Tune', 'Reverb', 'Vocoder'], [70, 40, 90]]);
    normalerKlang(m);
    expect(spur(m).sound).not.toBe(VOCALS);
    expect([spur(m).chain, spur(m).chainMenge]).toEqual([['Reverb'], [40]]);
    expect(werte(m).slice(0, 3)).toEqual(['FX 1 40%', 'FX 2 —', 'FX 3 —']);
    // Der Motor bekommt keine Stimm-Effekte mehr für die Spur; die freien Plätze nehmen neue Effekte.
    expect(befehleAus(null, z(m)).some((b) => b.art === 'stimme' && (b as { spur: number }).spur === 5)).toBe(false);
    const frei = v(m).pads.filter((p: Pad & { tag: string; leer: boolean }) => !p.leer && p.tag !== 'ON').slice(0, 2);
    frei.forEach((p: Pad) => tippen(m, ohneTrenn(p.main)));
    expect(spur(m).chain).toHaveLength(3);
  });

  it('Alle drei Stimm-Effekte → alle drei Plätze frei', () => {
    const m = vocalsMit(['TUNE', 'HARMONY', 'VOCODER'], [70, 40, 90]);
    normalerKlang(m);
    expect([spur(m).chain, spur(m).chainMenge]).toEqual([[], []]);
  });

  it('SHIFT + SET stellt Klang und Effekte mit ihren Mengen wieder her', () => {
    const m = vocalsMit(['TUNE', 'REVERB', 'VOCODER'], [70, 40, 90]);
    normalerKlang(m);
    m.zurueck();
    expect(spur(m)).toMatchObject({ sound: VOCALS, chain: ['Tune', 'Reverb', 'Vocoder'], chainMenge: [70, 40, 90] });
    expect(werte(m).slice(0, 3)).toEqual(['FX 1 70%', 'FX 2 40%', 'FX 3 90%']);
  });

  it('Jeder andere Weg zum normalen Klang (KIT, Einfügen, SLOT LEEREN) räumt genauso; die offene Effekt-Seite endet', () => {
    const m = vocalsMit(['HARMONY', 'REVERB'], [60, 30]);
    tippen(m, 'HARMONY'); // an, Regler nicht zu sehen → sie erscheinen (Lauf 18, R2)
    expect(m.state.fxSeite).toEqual({ spur: 5, name: 'Harmony' });
    m.updTrack(5, (t: { sound: string }) => { t.sound = ''; });
    expect([spur(m).chain, spur(m).chainMenge, m.state.fxSeite]).toEqual([['Reverb'], [30], null]);
    expect(ohneTrenn(v(m).pageName)).toBe('MODE · TRACK FX');
  });

  it('Auf der Vocals-Spur selbst bleibt alles, wie es ist (auch mit einem anderen Vocals-Klangwechsel)', () => {
    const m = vocalsMit(['TUNE', 'REVERB', 'VOCODER'], [70, 40, 90]);
    m.updTrack(5, (t: { len: number }) => { t.len = 64; });
    expect([spur(m).chain, spur(m).chainMenge]).toEqual([['Tune', 'Reverb', 'Vocoder'], [70, 40, 90]]);
  });
});

describe('Risiko-Gate · Projekt aus Build 21', () => {
  it('lädt mit denselben Motor-Befehlen, Klängen und Takes wie in Build 21 (Referenz am Tag v0.1.18-deploy geschrieben)', async () => {
    const { readFileSync } = await import('node:fs');
    const { Speicherung } = await import('./speicherung');
    const { klangWahl, takeWahl } = await import('./musik');
    const dateien = new Map<string, string>();
    const ablage = {
      liste: async (b: string) => [...dateien.keys()].filter((k) => k.startsWith(b + '/')).map((k) => k.slice(b.length + 1)).sort(),
      lesen: async (b: string, n: string) => dateien.get(`${b}/${n}`) ?? null,
      schreiben: async (b: string, n: string, inhalt: string) => { dateien.set(`${b}/${n}`, inhalt); },
      loeschen: async (b: string, n: string) => { dateien.delete(`${b}/${n}`); },
    };
    // Vocals-Spur 6 mit HALL 60 %, KORRIGIEREN 70 %, HARMONIE 50 % (QUINTE), Takes in zwei Teilen.
    dateien.set('projekte/groovebox-projekt-1', readFileSync(new URL('./testdaten/projekt-build21.json', import.meta.url), 'utf8'));
    dateien.set('geraet/zuletzt', JSON.stringify({ id: 'groovebox-projekt-1' }));
    const m = new Maschine({});
    m.state = { ...m.state, projects: [] };
    await new Speicherung(m, ablage, new Maschine({}).state as Record<string, unknown>, (e) => { throw e; }).starten();
    expect([m.state.projName, spur(m).chain]).toEqual(['BUILD 21', ['Reverb', 'Tune', 'Harmony']]);
    // Der WAV-Export dieser Befehle mit den Takes ist in `app/src-tauri/src/lib.rs`
    // `bestand_build21_stimm_fx_export_bitgleich` bitgleich geprüft.
    const st = z(m);
    // T1: Einstellungen je Teil, für den Vergleich mit der alten Referenz je Spur gefaltet (jeder Teil gleich, sonst Fehler).
    const jetzt = JSON.stringify({ befehle: songBefehle(befehleAus(null, st)), klaenge: songKlaenge(klangWahl(null, st), st.teile.length), takes: alteTakes(takeWahl(null, st)) }, null, 1);
    expect(jetzt).toBe(readFileSync(new URL('./testdaten/build21-stand.json', import.meta.url), 'utf8'));
  });
});
