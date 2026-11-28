// Lauf 17 · Stimme bearbeiten (B46, Regeln 1–16 der Funktionskarte „Planung nach Build 20: Lauf 17“, Willi 2026-10-21).
// T1: Lauf 18 (R2, B51) — KORRIGIEREN/HARMONIE/VOCODER: erst wählen, dann schalten (ersetzt die Halte-Geste, Regeln 15, 16).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, harmonieQuelle, spurFxListe, stimmFxEinsetzen, VOCALS, vocoderKandidaten, vocoderQuelle, type JsBefehl, type Zustand } from './musik';
import { einsetzen, FORMAT } from './projekt';
import { alteTakes, songBefehle, songKlaenge } from './testdaten/song-sicht';

type V = ReturnType<Maschine['renderVals']>;
type Pad = { tag: string; main: string; rahmen: number; down: () => void; up: (e?: { type: string }) => void };
const z = (m: Maschine) => m.state as unknown as Zustand;
const v = (m: Maschine): V => m.renderVals();
const ohneTrenn = (x: string) => x.replace(/\u00AD/g, '');
const pad = (m: Maschine, name: string) => v(m).pads.find((p: Pad) => ohneTrenn(p.main) === name) as Pad;
const seitenName = (m: Maschine) => ohneTrenn(v(m).pageName);
const werte = (m: Maschine) => v(m).encs.map((e: { label: string; val: string }) => e.label + ' ' + e.val);
const regler = (m: Maschine, label: string) => v(m).encs.find((e: { label: string }) => e.label === label)!;
const drehen = (m: Maschine, label: string, wert: number) => regler(m, label).change({ target: { value: String(wert) } });
const kette = (m: Maschine) => m.state.tracks[5].chain as string[];
const menge = (m: Maschine) => m.state.tracks[5].chainMenge as number[];

/** Vocals-Spur 6 in SPUR-FX, wie in App.tsx mit den passenden Presets auf den Pads. */
function vocalsFx() {
  const m: Maschine = new Maschine({ spurFx: (spur: number) => spurFxListe(m.state.tracks[spur].sound, spur, m.state.tracks[spur].chain ?? []) });
  m.updTrack(5, (t: { sound: string }) => { t.sound = VOCALS; });
  m.setState({ sel: 5, padMode: 'spurfx', view: 'spur', page: 'modus' });
  return m;
}
/** Ein Tipp auf ein Pad (die Pads schalten beim Drücken). */
const tippen = (m: Maschine, name: string) => { pad(m, name).down(); };

describe('T1 · Stimm-Effekte: erst wählen, dann schalten (Lauf 18, R2, B51)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('Die drei Stimm-Effekte stehen hinter den Vocals-Presets aus Lauf 16 auf den SPUR-FX-Pads', () => {
    expect(spurFxListe(VOCALS, 5)).toEqual(['Presence', 'De-Ess', 'Phone', 'Radio', 'Double', 'Echo Throw', 'Reverb', 'Tune', 'Harmony', 'Vocoder']);
    const m = vocalsFx();
    expect(['TUNE', 'HARMONY', 'VOCODER'].map((n) => pad(m, n).tag)).toEqual(['VOICE', 'VOICE', 'VOICE']);
  });

  it('Ausgeschaltet tippen: an, und die Regler zeigen sofort seine Einstellungen', () => {
    const m = vocalsFx();
    tippen(m, 'TUNE');
    expect([kette(m), pad(m, 'TUNE').tag, seitenName(m)]).toEqual([['Tune'], 'ON', 'TUNE']);
    expect(werte(m)).toEqual(['SPEED 90%', 'AMOUNT 100%', '— ', '— ']); // K2: Grundwert 90 % (vorher 50 %)
    expect([v(m).ctxLeft, v(m).ctxRight]).toEqual(['TO A MINOR', 'ON']); // Demo: A Moll
    expect(pad(m, 'TUNE').rahmen).toBe(3);
    tippen(m, 'HARMONY');
    expect([kette(m), seitenName(m), werte(m)]).toEqual([['Tune', 'Harmony'], 'HARMONY', ['INTERVAL 3RD', 'AMOUNT 100%', 'SOURCE KEY', '— ']]);
    expect([pad(m, 'TUNE').rahmen, pad(m, 'HARMONY').rahmen]).toEqual([0, 3]);
    tippen(m, 'VOCODER');
    expect(seitenName(m)).toBe('VOCODER');
    expect(werte(m).map((x: string) => x.split(' ')[0])).toEqual(['SOURCE', 'TONE', 'DRY', 'AMOUNT']);
  });

  it('Eingeschaltet tippen, während seine Regler nicht zu sehen sind: seine Regler erscheinen, er bleibt an', () => {
    const m = vocalsFx();
    tippen(m, 'TUNE');
    tippen(m, 'HARMONY'); // jetzt sind die Regler von HARMONIE zu sehen
    tippen(m, 'TUNE');
    expect([kette(m), seitenName(m)]).toEqual([['Tune', 'Harmony'], 'TUNE']);
    // Nach einem Funktionswechsel ist die Seite zu; ein Tipp holt sie zurück, ohne auszuschalten.
    m.setState({ padMode: 'spiel' });
    m.setState({ padMode: 'spurfx', page: 'modus' });
    expect(seitenName(m)).toBe('MODE · TRACK FX');
    tippen(m, 'HARMONY');
    expect([kette(m), seitenName(m)]).toEqual([['Tune', 'Harmony'], 'HARMONY']);
  });

  it('Eingeschaltet tippen, während seine Regler zu sehen sind: aus, die Regler zeigen wieder MODUS', () => {
    const m = vocalsFx();
    tippen(m, 'VOCODER');
    tippen(m, 'VOCODER');
    expect([kette(m), m.state.fxSeite, seitenName(m), pad(m, 'VOCODER').rahmen]).toEqual([[], null, 'MODE · TRACK FX', 0]);
  });

  it('Grenze 3: ein vierter Effekt geht nicht an und zeigt keine Regler', () => {
    const m = vocalsFx();
    tippen(m, 'TUNE');
    tippen(m, 'HARMONY');
    tippen(m, 'PRESENCE'); // anderes Pad: an, die Seite von HARMONIE endet
    tippen(m, 'VOCODER');
    expect([kette(m), m.state.fxSeite, seitenName(m)]).toEqual([['Tune', 'Harmony', 'Presence'], null, 'MODE · TRACK FX']);
  });

  it('Halten tut nichts anderes als Tippen: nach 2 s und dem Loslassen ist alles wie nach dem Drücken', () => {
    const m = vocalsFx();
    const p = pad(m, 'HARMONY');
    p.down();
    const nachDruck = [kette(m), seitenName(m)];
    vi.advanceTimersByTime(2000);
    p.up({ type: 'pointerup' });
    expect([kette(m), seitenName(m)]).toEqual(nachDruck);
    expect(nachDruck).toEqual([['Harmony'], 'HARMONY']);
  });

  it('Die Menge ist in beiden Ansichten ein Wert (eine Quelle)', () => {
    const m = vocalsFx();
    tippen(m, 'PRESENCE');
    tippen(m, 'HARMONY');
    drehen(m, 'AMOUNT', 35);
    expect(menge(m)).toEqual([100, 35]);
    tippen(m, 'PRESENCE'); // anderes Pad: die Seite endet (und VORNE geht aus)
    expect([seitenName(m), werte(m)[0]]).toEqual(['MODE · TRACK FX', 'FX 1 35%']);
    drehen(m, 'FX 1', 70);
    tippen(m, 'HARMONY');
    expect([kette(m), werte(m)[1]]).toEqual([['Harmony'], 'AMOUNT 70%']);
  });

  it('Die Seite endet mit einem anderen Pad, einer anderen Funktion, Spur, Ansicht oder SEITE — der Effekt bleibt an', () => {
    const wege: [string, (m: Maschine) => void][] = [
      ['anderes Pad', (m) => tippen(m, 'REVERB')],
      ['Funktion', (m) => m.setState({ padMode: 'spiel' })],
      ['Spur', (m) => m.setState({ sel: 4 })],
      ['Ansicht', (m) => m.setState({ view: 'alle' })],
      ['SEITE von Hand', (m) => v(m).onPageSlide({ target: { value: '0' } })],
    ];
    for (const [name, weg] of wege) {
      const m = vocalsFx();
      tippen(m, 'HARMONY');
      weg(m);
      if (m.state.padMode !== 'spurfx' || m.state.sel !== 5 || m.state.view !== 'spur') m.setState({ padMode: 'spurfx', sel: 5, view: 'spur', page: 'modus' });
      expect([m.state.fxSeite, seitenName(m), kette(m)[0]], name).toEqual([null, name === 'SEITE von Hand' ? 'TONE' : 'MODE · TRACK FX', 'Harmony']);
    }
    // Ein anderer Stimm-Effekt zeigt seine eigene Seite.
    const m = vocalsFx();
    tippen(m, 'HARMONY');
    tippen(m, 'VOCODER');
    expect([m.state.fxSeite, kette(m)]).toEqual([{ spur: 5, name: 'Vocoder' }, ['Harmony', 'Vocoder']]);
  });

  it('Alle übrigen Effekte bleiben einfaches An/Aus (HALL: ein Tipp an, ein Tipp aus); auf einer normalen Spur gibt es keine Stimm-Effekte', () => {
    const m = vocalsFx();
    tippen(m, 'REVERB');
    expect([kette(m), seitenName(m)]).toEqual([['Reverb'], 'MODE · TRACK FX']);
    tippen(m, 'REVERB');
    expect([kette(m), seitenName(m)]).toEqual([[], 'MODE · TRACK FX']);
    pad(m, 'DE-ESS').down();
    expect(kette(m)).toEqual(['De-Ess']);
    const n: Maschine = new Maschine({ spurFx: (spur: number) => spurFxListe(n.state.tracks[spur].sound, spur, n.state.tracks[spur].chain ?? []) });
    n.setState({ sel: 9, padMode: 'spurfx' });
    expect(v(n).pads.map((p: Pad) => ohneTrenn(p.main))).not.toContain('TUNE');
  });

  it('Einstellungen: INTERVALL, TEMPO, KLANG, MISCHUNG und NOTES FROM (erste Melodie-Spur mit Noten, sonst „—“)', () => {
    const m = vocalsFx();
    tippen(m, 'HARMONY');
    drehen(m, 'INTERVAL', 3);
    expect([werte(m)[0], v(m).ctxLeft, v(m).ctxRight]).toEqual(['INTERVAL OCT. ↓', 'OCTAVE DOWN', 'ON']);
    tippen(m, 'TUNE');
    drehen(m, 'SPEED', 90);
    tippen(m, 'VOCODER');
    // Die Demo hat Noten auf Spur 9 (BASS) — die erste Melodie-Spur mit Noten.
    const q = vocoderQuelle(z(m), 5);
    expect(q).not.toBeNull();
    const nn = String(q! + 1).padStart(2, '0');
    expect([werte(m)[0], v(m).ctxLeft]).toEqual(['SOURCE TRACK ' + nn, 'NOTES FROM ' + nn + ' ' + m.spurName(q!)]);
    drehen(m, 'TONE', 20);
    drehen(m, 'DRY', 60);
    expect((m.state.tracks[5] as { stimmFx?: object }).stimmFx).toEqual({ intervall: 3, tempo: 90, klang: 20, mischung: 60 });
    // Ohne Melodie-Spur: „—“.
    const leer = vocalsFx();
    leer.setState({ tracks: leer.state.tracks.map((t, i) => (i === 5 ? t : { ...t, sound: '' })) });
    tippen(leer, 'VOCODER');
    expect([werte(leer)[0], v(leer).ctxLeft]).toEqual(['SOURCE —', 'NO MELODIC TRACK']);
    expect(vocoderQuelle(z(leer), 5)).toBeNull();
  });

  it('Speichern und Laden: nur bekannte Felder im Bereich; ohne Einstellungen gilt die Grundstellung', () => {
    expect(stimmFxEinsetzen({ tempo: 120, intervall: 2.6, von: -3, klang: 'x', mischung: 40, fremd: 1 })).toEqual({ tempo: 100, intervall: 3, von: 0, mischung: 40 });
    expect(stimmFxEinsetzen(null)).toBeUndefined();
    expect(stimmFxEinsetzen([1])).toBeUndefined();
    const vorlage = new Maschine({}).state as Record<string, unknown>;
    const spuren = (vorlage.tracks as object[]).map((t, i) => (i === 5 ? { ...t, sound: VOCALS, stimmFx: { tempo: 80, fremd: 2 } } : t));
    const t = einsetzen(vorlage, JSON.stringify({ format: FORMAT, id: 'p-1', projekt: { ...vorlage, tracks: spuren } })).tracks as { stimmFx?: object }[];
    expect([t[5].stimmFx, 'stimmFx' in t[4]]).toEqual([{ tempo: 80 }, false]);
  });

  it('Bedienung allein schickt keinen Befehl: die Regler eines eingeschalteten Effekts zeigen ändert nichts am Motor', () => {
    const m = vocalsFx();
    tippen(m, 'TUNE');
    m.setState({ padMode: 'spiel' });
    m.setState({ padMode: 'spurfx' });
    const a = z(m);
    tippen(m, 'TUNE');
    expect(seitenName(m)).toBe('TUNE');
    expect(befehleAus(a, z(m))).toEqual([] as JsBefehl[]);
  });
});

describe('T2 · Einstellungen und KEY an den Motor', () => {
  type S = Extract<JsBefehl, { art: 'stimme' }>;
  const stimmBefehle = (b: JsBefehl[]) => b.filter((x): x is S => x.art === 'stimme');
  const maske = (root: number, stufen: number[]) => stufen.reduce((m, s) => m | (1 << ((root + s) % 12)), 0);

  it('Nur Spuren mit Stimm-Effekt bekommen den Befehl; KEY als Tonklassen (A-Moll, PENTA mit Moll-Leiter für HARMONIE)', () => {
    const m = vocalsFx();
    expect(stimmBefehle(befehleAus(null, z(m)))).toEqual([]);
    const a = z(m);
    m.fxUmschalten('Tune');
    const b = stimmBefehle(befehleAus(a, z(m)));
    const moll = maske(9, [0, 2, 3, 5, 7, 8, 10]);
    expect(b).toEqual([{ art: 'stimme', teil: 0, spur: 5, tempo: 0.9, intervall: 0, klang: 0.5, mischung: 0.2, skala: moll, skala7: moll }]);
    expect(moll).toBe(0b1010_1011_0101); // A-Moll = C-Dur: A H C D E F G
    // TONART wechselt → neuer Befehl sofort (Regel 3), nur für diese Spur.
    const c = z(m);
    m.setState({ root: 2, scale: 3 }); // D PENTA
    expect(stimmBefehle(befehleAus(c, z(m)))).toEqual([expect.objectContaining({ spur: 5, skala: maske(2, [0, 3, 5, 7, 10]), skala7: maske(2, [0, 2, 3, 5, 7, 8, 10]) })]);
    // TEMPO gedreht → neuer Befehl; gleicher Stand → keiner.
    const d = z(m);
    m.updTrack(5, (t: { stimmFx?: object }) => { t.stimmFx = { tempo: 100 }; });
    expect(stimmBefehle(befehleAus(d, z(m)))[0].tempo).toBe(1);
    expect(stimmBefehle(befehleAus(z(m), z(m)))).toEqual([]);
  });

  it('VOCODER nimmt NOTES FROM mit; ohne Melodie-Spur fehlt `von`', () => {
    const m = vocalsFx();
    m.fxUmschalten('Vocoder');
    const q = vocoderQuelle(z(m), 5);
    expect(stimmBefehle(befehleAus(null, z(m)))[0].von).toBe(q);
    m.setState({ tracks: m.state.tracks.map((t, i) => (i === 5 ? t : { ...t, sound: '' })) });
    expect('von' in stimmBefehle(befehleAus(null, z(m)))[0]).toBe(false);
  });
});

// ---------- T3 · HARMONIE (Regeln 5, 6) ----------
describe('T3 · HARMONIE', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('INTERVAL auf der Seite von HARMONIE geht als Zahl an den Motor (TERZ 0, QUINTE 1, TERZ + QUINTE 2, OKTAVE TIEFER 3)', () => {
    const m = vocalsFx();
    tippen(m, 'HARMONY');
    for (const [stufe, kurz] of [[1, '5TH'], [2, '3 + 5'], [3, 'OCT. ↓'], [0, '3RD']] as const) {
      const a = z(m);
      drehen(m, 'INTERVAL', stufe);
      const b = befehleAus(a, z(m)).find((x) => x.art === 'stimme') as Extract<JsBefehl, { art: 'stimme' }>;
      expect([b.intervall, werte(m)[0]]).toEqual([stufe, 'INTERVAL ' + kurz]);
    }
  });
});

// ---------- T5 · Risiko-Gate: Projekt aus Build 20 (mit Vocals-Spur, Takes in zwei Teilen, VORNE + HALL) ----------
describe('Risiko-Gate · Projekt aus Build 20', () => {
  it('lädt mit denselben Motor-Befehlen, Klängen und Takes wie in Build 20 (Referenz am Tag v0.1.17-deploy geschrieben)', async () => {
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
    dateien.set('projekte/groovebox-projekt-1', readFileSync(new URL('./testdaten/projekt-build20.json', import.meta.url), 'utf8'));
    dateien.set('geraet/zuletzt', JSON.stringify({ id: 'groovebox-projekt-1' }));
    const m = new Maschine({});
    m.state = { ...m.state, projects: [] };
    await new Speicherung(m, ablage, new Maschine({}).state as Record<string, unknown>, (e) => { throw e; }).starten();
    expect(m.state.projName).toBe('BUILD 20');
    const st = z(m);
    // Der WAV-Export dieser Befehle mit den Takes ist in `app/src-tauri/src/lib.rs` `bestand_build20_vocals_export_bitgleich`
    // bitgleich geprüft.
    // T1: Einstellungen je Teil, für den Vergleich mit der alten Referenz je Spur gefaltet (jeder Teil gleich, sonst Fehler).
    const jetzt = JSON.stringify({ befehle: songBefehle(befehleAus(null, st)), klaenge: songKlaenge(klangWahl(null, st), st.teile.length), takes: alteTakes(takeWahl(null, st)) }, null, 1);
    expect(jetzt).toBe(readFileSync(new URL('./testdaten/build20-stand.json', import.meta.url), 'utf8'));
  });
});

// ---------- Gegenprüfung Lauf 17 (Befunde V2, V4, V5; V8 entfiel mit dem Halten in Lauf 18; V6 abgelöst durch F2 in stimm-effekte-spurwechsel.test.ts) ----------
describe('Gegenprüfung · Bedienung', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('V2: zwei Finger — zwei Tipps kurz nacheinander schalten beide an, die Regler zeigen den zuletzt getippten', () => {
    const m = vocalsFx();
    const k = pad(m, 'TUNE'), h = pad(m, 'HARMONY');
    k.down();
    h.down();
    expect([kette(m), seitenName(m)]).toEqual([['Tune', 'Harmony'], 'HARMONY']);
  });

  it('V4: ein leeres Pad beendet die Regler-Seite', () => {
    const m = vocalsFx();
    tippen(m, 'TUNE');
    (v(m).pads.find((p: Pad & { leer: boolean }) => p.leer) as Pad).down();
    expect([m.state.fxSeite, seitenName(m)]).toEqual([null, 'MODE · TRACK FX']);
  });

  it('V5: NOTES FROM ohne Spur mit Noten — eigene Stufe „—“, die erste Raste wählt die erste Melodie-Spur', () => {
    const m = vocalsFx();
    m.setState({
      teile: m.state.teile.map((t) => ({ ...t, pat: t.pat ? t.pat.map((x) => ({ ...x, notes: Array(128).fill(null) })) : t.pat })),
      tracks: m.state.tracks.map((t) => ({ ...t, notes: Array(128).fill(null) })),
    });
    const kand = vocoderKandidaten(z(m), 5);
    tippen(m, 'VOCODER');
    expect([vocoderQuelle(z(m), 5), werte(m)[0], v(m).ctxLeft, regler(m, 'SOURCE').v, regler(m, 'SOURCE').min]).toEqual([null, 'SOURCE —', 'NOTES FROM — · NO NOTES', -1, -1]);
    drehen(m, 'SOURCE', 0);
    expect((m.state.tracks[5] as { stimmFx?: { von?: number } }).stimmFx?.von).toBe(kand[0]);
  });
});

// ---------- Fixes nach Build 30 (B68): H3 · HARMONIE · TÖNE VON ----------
describe('H3 · HARMONIE singt Töne des Akkords einer Melodie-Spur', () => {
  type S = Extract<JsBefehl, { art: 'stimme' }>;
  const stimmBefehle = (b: JsBefehl[]) => b.filter((x): x is S => x.art === 'stimme');

  it('Regler NOTES FROM: Stufe 0 = KEY, dann die Melodie-Spuren; die Kontextzeile sagt, wonach die Töne gewählt werden', () => {
    const m = vocalsFx();
    tippen(m, 'HARMONY');
    const kand = vocoderKandidaten(z(m), 5);
    expect(kand.length).toBeGreaterThan(0);
    expect([regler(m, 'SOURCE').v, regler(m, 'SOURCE').min, regler(m, 'SOURCE').max, v(m).ctxLeft]).toEqual([0, 0, kand.length, '3RD · KEY']);
    drehen(m, 'SOURCE', 1);
    const nn = String(kand[0] + 1).padStart(2, '0');
    expect([harmonieQuelle(z(m), 5), werte(m)[2], v(m).ctxLeft]).toEqual([kand[0], 'SOURCE TRACK ' + nn, '3RD · CHORD ' + nn]);
    drehen(m, 'INTERVAL', 3);
    expect(v(m).ctxLeft).toBe('OCTAVE DOWN'); // eine Oktave tiefer folgt keinem Akkord
    // Zurück auf TONART: das Feld verschwindet, nicht „undefined“ im Projekt.
    drehen(m, 'SOURCE', 0);
    expect([harmonieQuelle(z(m), 5), 'hvon' in ((m.state.tracks[5] as { stimmFx?: object }).stimmFx ?? {})]).toEqual([null, false]);
  });

  it('Der Motor bekommt `hvon` nur mit HARMONIE und gültiger Melodie-Spur; Laden prüft den Bereich', () => {
    const m = vocalsFx();
    m.fxUmschalten('Harmony');
    expect('hvon' in stimmBefehle(befehleAus(null, z(m)))[0]).toBe(false);
    const kand = vocoderKandidaten(z(m), 5);
    m.updTrack(5, (t: { stimmFx?: object }) => { t.stimmFx = { hvon: kand[0] }; });
    expect(stimmBefehle(befehleAus(null, z(m)))[0].hvon).toBe(kand[0]);
    // Wird die gewählte Spur eine Drum-Spur oder ohne Klang, gilt wieder die TONART.
    m.setState({ tracks: m.state.tracks.map((t, i) => (i === kand[0] ? { ...t, sound: '' } : t)) });
    expect('hvon' in stimmBefehle(befehleAus(null, z(m)))[0]).toBe(false);
    // Ohne HARMONIE in der Kette kein `hvon`, auch wenn er gespeichert ist.
    const n = vocalsFx();
    n.fxUmschalten('Tune');
    n.updTrack(5, (t: { stimmFx?: object }) => { t.stimmFx = { hvon: kand[0] }; });
    expect('hvon' in stimmBefehle(befehleAus(null, z(n)))[0]).toBe(false);
    expect(stimmFxEinsetzen({ hvon: 22 })).toEqual({ hvon: 15 });
    expect(stimmFxEinsetzen({ hvon: 'x' })).toEqual({});
  });
});
