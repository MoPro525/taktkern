// Lauf 16 · VOCALS (B34, Regeln 1–16 der Funktionskarte „Planung nach Build 18: Lauf 16“, Willi 2026-10-19).
// T2: Datenmodell der Takes — je Teil und Spur höchstens 8, aktiver Take, nur Verweise im Projekt, KOPIE DAHINTER,
// Laden/Speichern; was der Motor von einer Vocals-Spur sieht.
import { describe, expect, it } from 'vitest';
import { F, PAD } from '../design';
import { Maschine } from './maschine';
import { befehleAus, MAX_TAKES, rolle, spurFxListe, takesEinsetzen, takeVerweise, takeWahl, VOCALS, type JsBefehl, type TakeListe, type Zustand } from './musik';
import { type Ablage } from './projekt';
import { Speicherung } from './speicherung';

const neu = () => new Maschine({ vorhoeren: () => {}, spielen: () => {}, loslassen: () => {} });
const z = (m: Maschine) => m.state as unknown as Zustand;
type Step = Extract<JsBefehl, { art: 'step' }>;

class Speicher implements Ablage {
  dateien = new Map<string, string>();
  async liste(b: string) {
    return [...this.dateien.keys()].filter((k) => k.startsWith(b + '/')).map((k) => k.slice(b.length + 1)).sort();
  }
  async lesen(b: string, n: string) {
    return this.dateien.get(`${b}/${n}`) ?? null;
  }
  async schreiben(b: string, n: string, inhalt: string) {
    this.dateien.set(`${b}/${n}`, inhalt);
  }
  async loeschen(b: string, n: string) {
    this.dateien.delete(`${b}/${n}`);
  }
}
async function gestartet(ablage: Speicher) {
  const m = new Maschine({});
  m.state = { ...m.state, projects: [] };
  const s = new Speicherung(m, ablage, new Maschine({}).state as Record<string, unknown>, (e) => { throw e; });
  await s.starten();
  return { m, s };
}
const teileVon = (m: Maschine) => m.state.teile;
const liste = (ids: (string | null)[], aktiv: number | null): TakeListe => ({ ids: [...ids, ...Array(MAX_TAKES - ids.length).fill(null)], aktiv });
/** Spur 6 wird Vocals-Spur mit Takes in Teil 1 (und auf Wunsch in einem zweiten Teil). */
function mitVocals(m = neu()) {
  m.updTrack(5, (t: { sound: string }) => { t.sound = VOCALS; });
  const teile = teileVon(m).slice();
  teile[0] = { ...teile[0], takes: { 5: liste(['t-a', 't-b'], 1) } };
  m.setState({ teile });
  return m;
}

describe('T2 · Takes je Teil und Spur', () => {
  it('Datei: nur gültige IDs auf Plätzen 1–8, aktiv auf einem belegten Platz; leere Spuren fallen weg', () => {
    expect(takesEinsetzen({ 5: { ids: ['t-a', '../x', 't-c', 7, 't-e', null, null, null, 't-zu-viel'], aktiv: 1 } })).toEqual({
      5: { ids: ['t-a', null, 't-c', null, 't-e', null, null, null], aktiv: 0 },
    });
    expect(takesEinsetzen({ 2: { ids: ['t-a'], aktiv: 0 }, 99: { ids: ['t-b'], aktiv: 0 }, x: 1, 3: { ids: [null], aktiv: 0 } })).toEqual({
      2: { ids: ['t-a', null, null, null, null, null, null, null], aktiv: 0 },
    });
    expect(takesEinsetzen(null)).toEqual({});
    expect(takesEinsetzen([1, 2])).toEqual({});
  });

  it('Speichern und Laden: Takes in zwei Teilen bleiben, mit aktivem Take; im Projekt nur die IDs (kein Audio)', async () => {
    const ablage = new Speicher();
    const { m, s } = await gestartet(ablage);
    mitVocals(m);
    m.teilAktion('COPY PART'); m.teilAktion('NEW PART'); m.teilAktion('PASTE PART');
    const teile = teileVon(m).slice();
    teile[1] = { ...teile[1], takes: { 5: liste(['t-a', 't-b', 't-c'], 2) } };
    m.setState({ teile });
    await s.speichern();
    const datei = [...ablage.dateien.entries()].find(([k]) => k === 'projekte/' + m.state.projId)![1];
    expect(datei.length).toBeLessThan(200_000);
    // Das erste Projekt (F12: das leere FIRST BEAT) hat einen Teil; NEUER TEIL legt Teil 2 dahinter, EINFÜGEN füllt ihn
    // mit der Kopie von Teil 1.
    expect(JSON.parse(datei).projekt.teile.map((x: { takes?: unknown }) => x.takes)).toEqual([
      { 5: liste(['t-a', 't-b'], 1) },
      { 5: liste(['t-a', 't-b', 't-c'], 2) },
    ]);
    const g = await gestartet(ablage);
    expect(g.m.state.tracks[5].sound).toBe(VOCALS);
    expect(teileVon(g.m).map((x) => x.takes)).toEqual([{ 5: liste(['t-a', 't-b'], 1) }, { 5: liste(['t-a', 't-b', 't-c'], 2) }]);
    expect(takeWahl(null, z(g.m)).filter((x) => x.kennung)).toEqual([
      { teil: 0, spur: 5, kennung: `take:${g.m.state.projId}:t-b`, take: true },
      { teil: 1, spur: 5, kennung: `take:${g.m.state.projId}:t-c`, take: true },
    ]);
  });

  it('PART KOPIEREN + EINFÜGEN nimmt die Takes mit (Verweis auf dieselben Dateien); NEUER PART nicht', () => {
    const m = mitVocals();
    m.teilAktion('COPY PART'); m.teilAktion('NEW PART'); m.teilAktion('PASTE PART');
    expect(teileVon(m)[1].takes).toEqual({ 5: liste(['t-a', 't-b'], 1) });
    m.teilAktion('NEW PART');
    expect(teileVon(m)[2].takes).toBeUndefined();
    expect([...takeVerweise(z(m))].sort()).toEqual(['t-a', 't-b']);
  });

  it('Der Motor bekommt nur den aktiven Take je Teil (Regel 2); eine normale Spur bekommt keinen, die Takes bleiben (Regel 1)', () => {
    const m = mitVocals();
    m.teilAktion('COPY PART'); m.teilAktion('NEW PART'); m.teilAktion('PASTE PART');
    const alt = z(m);
    expect(takeWahl(null, alt).filter((x) => x.kennung)).toEqual([
      { teil: 0, spur: 5, kennung: `take:${m.state.projId}:t-b`, take: true },
      { teil: 1, spur: 5, kennung: `take:${m.state.projId}:t-b`, take: true },
    ]);
    // Anderer aktiver Take in Teil 2: nur dieser Eintrag geht hin.
    const teile = teileVon(m).slice();
    teile[1] = { ...teile[1], takes: { 5: { ...teile[1].takes![5], aktiv: 0 } } };
    m.setState({ teile });
    expect(takeWahl(alt, z(m))).toEqual([{ teil: 1, spur: 5, kennung: `take:${m.state.projId}:t-a`, take: true }]);
    // Wieder normale Spur (T1: im laufenden Teil 2): dort kein Take mehr im Motor, im Projekt bleiben sie; Teil 1 spielt
    // seinen weiter.
    const vorher = z(m);
    m.updTrack(5, (t: { sound: string }) => { t.sound = m.state.tracks[4].sound; });
    expect(takeWahl(vorher, z(m))).toEqual([{ teil: 1, spur: 5, kennung: null, take: true }]);
    expect(teileVon(m)[0].takes![5].ids.filter(Boolean)).toEqual(['t-a', 't-b']);
    // TEIL LÖSCHEN (Teil 2): der Motor gibt den Take des weggefallenen Teils frei.
    m.updTrack(5, (t: { sound: string }) => { t.sound = VOCALS; });
    const zwei = z(m);
    expect(m.state.teile.length).toBe(3); // Demo: zwei Teile, dazu die Kopie
    m.setState({ teil: 1 });
    m.teilAktion('DELETE PART'); m.teilAktion('DELETE PART');
    expect(m.state.teile.length).toBe(2);
    expect(takeWahl(zwei, z(m))).toEqual([{ teil: 1, spur: 5, kennung: null, take: true }]);
  });

  it('Motor-Sicht einer Vocals-Spur: ein Anschlag am Anfang (Take voll, Ton 60, Velo 127), Noten still, FORMEN und DECAY neutral', () => {
    const m = neu();
    m.updTrack(5, (t) => { t.form = { ...t.form, freq: 30, att: 40 }; t.knobs = { ...t.knobs, DECAY: 20 }; });
    const vorher = z(m);
    const noten = (vorher.tracks[5].notes as unknown[]).map((n, k) => (n ? k : -1)).filter((k) => k >= 0);
    expect(noten.length).toBeGreaterThan(1);
    m.updTrack(5, (t: { sound: string }) => { t.sound = VOCALS; });
    const b = befehleAus(vorher, z(m));
    const steps = b.filter((x) => (x.art === 'step' || x.art === 'stepLoeschen') && x.spur === 5 && x.teil === 0);
    expect(steps.filter((x) => x.art === 'step')).toEqual([
      { art: 'step', teil: 0, spur: 5, index: 0, toene: [60], laenge: 0, velo: 127, chance: 100, gleiten: 0, ratchet: 1, mikro: 0, bedingung: 0 },
    ]);
    expect(steps.filter((x) => x.art === 'stepLoeschen').map((x) => x.index).sort((a, c) => a - c)).toEqual(noten.filter((k) => k !== 0));
    expect(b.find((x) => x.art === 'klangformung' && x.spur === 5)).toMatchObject({ decay: 100 });
    const form = b.find((x) => x.art === 'form' && x.spur === 5)!, grund = befehleAus(null, z(neu())).find((x) => x.art === 'form' && x.spur === 4)!;
    expect({ ...form, spur: 0 }).toEqual({ ...grund, spur: 0 });
    // Die Noten und die Form bleiben gespeichert; zurück zur normalen Spur klingen sie wieder.
    expect(m.state.tracks[5].notes.filter(Boolean).length).toBe(noten.length);
    const voc = z(m);
    m.updTrack(5, (t: { sound: string }) => { t.sound = vorher.tracks[5].sound; });
    const zurueck = befehleAus(voc, z(m));
    expect(zurueck.filter((x) => x.art === 'step' && x.spur === 5 && x.teil === 0).map((x) => (x as Step).index)).toEqual(noten);
    expect(zurueck.find((x) => x.art === 'klangformung' && x.spur === 5)).toMatchObject({ decay: 20 });
    expect(zurueck.find((x) => x.art === 'form' && x.spur === 5)).toEqual(befehleAus(null, vorher).find((x) => x.art === 'form' && x.spur === 5));
  });

  it('Gleicher Stand → keine Befehle (die Motor-Sicht ist stabil, nichts wird doppelt geschickt)', () => {
    const m = mitVocals();
    const a = z(m);
    m.setState({ toast: { l: 'x', v: 'y' } });
    expect(befehleAus(a, z(m))).toEqual([]);
    expect(takeWahl(a, z(m))).toEqual([]);
  });
});

// ---------- T3 · VOCALS-Pad und Spurart (Regeln 1, 13) ----------
const v = (m: Maschine) => m.renderVals();
/** SAMPLE (SHIFT + KIT, F15) öffnen und ein Aktions-Pad drücken (wie samples.test.ts). */
function samplePad(m: Maschine, name: string) {
  if (m.state.padMode !== 'sample') {
    const taste = (n: string) => { const k = [v(m).fkShift, ...v(m).fkTop, ...v(m).fkBottom].find((x: { label: string }) => x.label === n)!; k.down(); k.up(); };
    if (!m.state.shift) taste('SHIFT');
    taste('KIT');
  }
  v(m).pads.find((p: { tag: string; main: string }) => p.tag === 'SAMPLE' && p.main === name)!.down();
}
const zelle = (m: Maschine, i: number) => v(m).rows[Math.floor(i / 16)].groups[Math.floor((i % 16) / 4)].cells[i % 4];

describe('T3 · VOCALS-Pad und Spurart', () => {
  it('SOUND › SAMPLE › VOCALS macht die gewählte Spur zur Vocals-Spur, sofort 8 Takte (4/4 und 3/4); Rückgängig nimmt es zurück', () => {
    const m = neu();
    m.setState({ sel: 10 });
    const alt = m.state.tracks[10];
    m.geste();
    samplePad(m, 'VOCALS');
    expect(m.state.tracks[10]).toMatchObject({ sound: VOCALS, len: 128 });
    expect(m.state.toast).toEqual({ l: '11 VOCALS', v: '8 BARS · REC RECORDS' });
    expect([m.spurName(10), m.spurArt(10)]).toEqual(['VOCALS', 'vocals']);
    m.zurueck();
    expect(m.state.tracks[10]).toMatchObject({ sound: alt.sound, len: alt.len });
    const d = neu();
    d.setState({ meter: 1, sel: 3 });
    samplePad(d, 'VOCALS');
    expect(d.state.tracks[3].len).toBe(96);
  });

  it('Ein anderer Klang über SOUND macht sie wieder normal; die Takes bleiben (Regel 1)', () => {
    const m = mitVocals();
    m.setState({ sel: 5, padMode: 'sound', cat: 2, ordner: 0, sel2: 0 });
    v(m).toggle(); // SET lädt den markierten Klang
    expect(m.state.tracks[5].sound).not.toBe(VOCALS);
    expect(m.spurArt(5)).toBe('melodie');
    expect(teileVon(m)[0].takes![5].ids.filter(Boolean)).toEqual(['t-a', 't-b']);
  });

  it('FORMEN auf einer Vocals-Spur: „VOCALS · OHNE FORMEN“, alle Pads dunkel ohne Wirkung, Regler „—“', () => {
    const m = mitVocals();
    m.setState({ sel: 5, padMode: 'formen', shift: true, page: 'modus' });
    const r = v(m);
    expect(r.ctxLeft).toBe('VOCALS · NO SHAPE');
    expect(r.showWelle).toBe(false);
    expect(r.pads.every((p: { leer: boolean; main: string }) => p.leer && p.main === '')).toBe(true);
    expect(r.encs.map((e: { val: string }) => e.val)).toEqual(['—', '—', '—', '—']);
    const form = m.state.tracks[5].form;
    r.pads.forEach((p: { down: () => void }) => p.down());
    expect(m.state.tracks[5].form).toBe(form);
  });

  it('NOTE, LOCK und TIMING: keine Noten (Raster leer, Regler „—“, Vorbild Digitakt ohne Trig); SET legt keine Note', () => {
    const m = mitVocals();
    expect(m.state.tracks[5].notes.some(Boolean)).toBe(true); // gespeicherte Noten der Demo-Spur bleiben
    m.setState({ sel: 5, cursor: 0, view: 'spur', padMode: 'spiel' });
    for (let i = 0; i < 128; i++) expect(zelle(m, i).tickDisplay).toBe('none');
    for (const seite of ['1', '2', '3']) {
      v(m).onPageSlide({ target: { value: seite } });
      // V2 (Willi 2026-11-16): TIMING trägt auf einer Vocals-Spur OFFSET und FINE des aktiven Takes.
      expect(v(m).encs.map((e: { label: string; val: string }) => seite === '2' ? e.label + ' ' + e.val : e.val), `Seite ${seite}`)
        .toEqual(seite === '2' ? ['OFFSET 0', 'FINE 0 MS', '— —', '— —'] : ['—', '—', '—', '—']);
    }
    const noten = m.state.tracks[5].notes;
    m.setState({ cursor: 3 });
    v(m).toggle();
    expect(m.state.tracks[5].notes).toBe(noten);
    expect(m.state.toast).toEqual({ l: 'VOCALS', v: 'NO NOTES · REC RECORDS' });
    expect([v(m).trackLabel, v(m).klangLabel]).toEqual(['06 VOCALS', 'MICRO']);
    // KLANG: DJ-FILTER und HALL wirken, DECAY und SWING nicht (E13: nichts anbieten, was nichts tut).
    v(m).onPageSlide({ target: { value: '0' } });
    expect(v(m).encs.map((e: { label: string; val: string }) => e.label + ' ' + e.val)).toEqual(['DJ FILTER 50', 'DECAY —', 'SWING —', 'REVERB 0']);
  });

  it('Andere Stellen mit Spurarten: ALLE ohne Noten, DRUMS-Pad dunkel, CHORD „—“, kein Coach-Licht und kein Akkord-REC von ihr', () => {
    const m = mitVocals();
    m.updTrack(2, (t: { sound: string }) => { t.sound = VOCALS; }); // Kit-Spur 3 als Vocals-Spur
    m.setState({ view: 'alle' });
    const zeile = v(m).allRows[5];
    expect(zeile.label).toBe('06 VOCALS');
    // Spur 10 hat Noten in Takt 1 (Demo); als Vocals-Spur zeigt ALLE sie nicht, Spur 11 (normal) schon.
    const an = (i: number) => v(m).allRows[i].cells.some((c: { bg: string }) => c.bg === F.alleMelo || c.bg === F.displayHell);
    expect(an(9)).toBe(true);
    m.updTrack(9, (t: { sound: string }) => { t.sound = VOCALS; });
    expect([an(9), an(10)]).toEqual([false, true]);
    m.setState({ view: 'spur', padMode: 'spiel', sel: 0 }); // PLAY auf einer Drum-Spur: die Kit-Pads
    const kit = v(m).pads[2];
    expect([kit.leer, kit.main]).toEqual([true, 'VOCALS']);
    m.setState({ padMode: 'akkord', sel: 5 });
    expect(v(m).pads.slice(0, 7).every((p: { main: string }) => p.main === '—')).toBe(true);
    expect(m.mehrstimmig(5)).toBe(false);
    // Die Vocals-Spur liefert keine Töne fürs Coach-Licht anderer Spuren (sonst leuchteten ihre versteckten Noten).
    m.setState({ padMode: 'spiel', sel: 9 });
    expect(() => v(m)).not.toThrow();
  });

  it('MIX, Stumm und Solo wirken wie bei jeder Spur (Regel 13)', () => {
    const m = mitVocals();
    const alt = z(m);
    m.setState({ teile: teileVon(m).map((t, i) => (i === 0 ? { ...t, mute: { 5: true } } : t)) });
    expect(befehleAus(alt, z(m)).find((x) => x.art === 'hoerbar' && x.teil === 0)).toMatchObject({ maske: 0xffff & ~(1 << 5) });
    const a2 = z(m);
    m.updTrack(5, (t) => { t.vol = 40; t.pan = -20; });
    const b = befehleAus(a2, z(m));
    expect(b.find((x) => x.art === 'lautstaerke' && x.spur === 5)).toBeTruthy();
    expect(b.find((x) => x.art === 'pan' && x.spur === 5)).toMatchObject({ wert: -0.4 });
    m.setState({ padMode: 'mix' });
    expect(v(m).pads[5].main).toBe('VOCALS');
  });
});

// ---------- T4 · Aufnahme auf den Beat (Regeln 3, 5, 7) ----------
const fluss = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
/** Maschine mit nachgebildeter App: Vocals-Spur 6 gewählt, zwei Takes in Teil 1. */
function mitApp(antwort: () => Promise<{ mikro: string; kopfhoerer: boolean; id: string }> = async () => ({ mikro: 'AIRPODS', kopfhoerer: true, id: 't-neu' })) {
  const f = { starts: [] as unknown[][], beendet: [] as number[], behalten: [] as number[] };
  const m = new Maschine({
    vorhoeren: () => {}, spielen: () => {}, loslassen: () => {},
    takeAufnahmeStarten: (...a: unknown[]) => { f.starts.push(a); return antwort(); },
    takeAufnahmeBeenden: (nr: number, behalten?: boolean) => { (behalten ? f.behalten : f.beendet).push(nr); return Promise.resolve(); },
  });
  mitVocals(m);
  m.setState({ sel: 5, view: 'spur', padMode: 'spiel' });
  return { m, f };
}
const rec = (m: Maschine) => { v(m).recTaste(); };
const ta = (m: Maschine) => m.state.takeAufn as { phase: string; nr: number; sek: number } | null;

describe('T4 · REC auf einer Vocals-Spur nimmt die Stimme auf', () => {
  it('REC: Mikro auf mit Projekt, Teil, Spur, Nummer und LATENCY je Mikro; Display wartet, dann läuft; fertig → Take 3, REC aus, Beat läuft', async () => {
    const { m, f } = mitApp();
    m.setState({ setup: m.state.setup.map((x: number, i: number) => (i === 10 ? 40 : i === 12 ? 20 : x)) });
    rec(m);
    expect([m.state.rec, ta(m)?.phase]).toEqual([true, 'start']);
    expect(v(m).ctxLeft).toBe('VOCALS · MIC …');
    await fluss();
    expect(f.starts).toEqual([[m.state.projId, 0, 5, 1, [50, 0, -50]]]);
    expect(ta(m)?.phase).toBe('wartet');
    expect([v(m).ctxLeft, v(m).ctxRight]).toEqual(['TAKE 3 · WAITING FOR START', 'AIRPODS']);
    // Bediengeräusche sind stumm, solange die Aufnahme wartet oder läuft (Regel 5).
    expect(befehleAus(null, z(m)).find((x) => x.art === 'geraeuschPegel')).toEqual({ art: 'geraeuschPegel', pegel: 0 });
    m.setState({ playing: true });
    m.takeStand({ phase: 'wartet', nr: 1, sekunden: 0, fehler: null, take: null });
    expect(v(m).ctxLeft).toBe('TAKE 3 · WAITING FOR TRACK START');
    m.takeStand({ phase: 'laeuft', nr: 1, sekunden: 3.25, fehler: null, take: null });
    expect(v(m).ctxLeft).toBe('TAKE 3 · RECORDING 3.3 S');
    m.takeStand({ phase: 'fertig', nr: 1, sekunden: 21.3, fehler: null, take: { id: 't-neu', sekunden: 21.3, spitzen: [0.1, 0.5] } });
    expect(teileVon(m)[0].takes![5]).toEqual(liste(['t-a', 't-b', 't-neu'], 2));
    expect([m.state.rec, ta(m), m.state.playing]).toEqual([false, null, true]);
    expect(m.state.toast).toEqual({ l: 'VOCALS · RECORDED', v: 'TAKE 3' });
    expect(befehleAus(null, z(m)).find((x) => x.art === 'geraeuschPegel')!).not.toEqual({ art: 'geraeuschPegel', pegel: 0 });
  });

  it('„OHNE KOPFHÖRER“, wenn keine stecken (Regel 5)', async () => {
    const { m } = mitApp(async () => ({ mikro: 'IPHONE', kopfhoerer: false, id: 't-x' }));
    rec(m);
    await fluss();
    expect(v(m).ctxRight).toBe('NO HEADPHONES');
  });

  it('Sind 8 Takes belegt: „8 TAKES · ERST LÖSCHEN“, REC nimmt nicht auf; ohne App „NUR AM IPHONE“', () => {
    const { m, f } = mitApp();
    const teile = teileVon(m).slice();
    teile[0] = { ...teile[0], takes: { 5: { ids: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((x) => 't-' + x), aktiv: 0 } } };
    m.setState({ teile });
    rec(m);
    expect([m.state.rec, ta(m), f.starts.length]).toEqual([false, null, 0]);
    expect(m.state.toast).toEqual({ l: '8 TAKES', v: 'DELETE FIRST' });
    const ohne = mitVocals();
    ohne.setState({ sel: 5 });
    rec(ohne);
    expect([ohne.state.rec, ohne.state.toast]).toEqual([false, { l: 'VOCALS', v: 'IPHONE ONLY' }]);
  });

  // Abbruchwege (Prompt T4; FEHLER E3: jeder Weg endet sauber, die App beendet genau diese Aufnahme). V1 (Willi
  // 2026-11-16): Stopp, REC aus, Funktions- und Teilwechsel behalten, was schon gesungen ist; App- und Projektwechsel
  // verwerfen.
  const behaltenWege: [string, (m: Maschine) => void][] = [
    ['Stopp', (m) => { m.setState({ playing: true }); m.play(); }],
    ['REC aus', (m) => rec(m)],
    ['Funktionswechsel', (m) => m.setState({ padMode: 'kit' })],
    ['Teilwechsel (gewählt)', (m) => m.setState({ teil: 1 })],
    ['Teilwechsel (vorgemerkt)', (m) => m.setState({ playing: true, queued: 1 })],
  ];
  for (const [name, weg] of behaltenWege) {
    it(`V1: ${name} behält, was schon gesungen ist — REC aus, SAVING, dann Take 3 in Teil 1`, async () => {
      const { m, f } = mitApp();
      rec(m);
      await fluss();
      m.takeStand({ phase: 'laeuft', nr: 1, sekunden: 1, fehler: null, take: null });
      weg(m);
      expect([ta(m)?.phase, m.state.rec]).toEqual(['endet', false]);
      expect(f.behalten).toEqual([1]);
      expect(f.beendet).toEqual([]);
      if (m.state.view === 'spur' && m.state.teil === 0) expect(v(m).ctxLeft).toBe('TAKE 3 · SAVING');
      // Ein weiterer Weg (REC, Stopp, Funktion) ändert nichts mehr; die App meldet noch „läuft“, dann den Take.
      rec(m);
      m.setState({ padMode: 'spiel' });
      m.takeStand({ phase: 'laeuft', nr: 1, sekunden: 1.2, fehler: null, take: null });
      expect([ta(m)?.phase, f.behalten, f.beendet]).toEqual(['endet', [1], []]);
      m.takeStand({ phase: 'fertig', nr: 1, sekunden: 1.3, fehler: null, take: { id: 't-kurz', sekunden: 1.3, spitzen: [0.4] } });
      expect(teileVon(m)[0].takes![5]).toEqual(liste(['t-a', 't-b', 't-kurz'], 2));
      expect([ta(m), m.state.rec]).toEqual([null, false]);
      expect(m.state.toast).toEqual({ l: 'VOCALS · RECORDED', v: 'TAKE 3' });
    });
  }

  it('V1: Stopp im Vorzähler bzw. vor dem Anfang der Spur verwirft (noch nichts gesungen)', async () => {
    const { m, f } = mitApp();
    rec(m);
    await fluss();
    expect(ta(m)?.phase).toBe('wartet');
    m.setState({ playing: true });
    m.play();
    expect([ta(m), m.state.rec, f.beendet, f.behalten]).toEqual([null, false, [1], []]);
    expect(m.state.toast).toEqual({ l: 'TAKE', v: 'DISCARDED' });
  });

  it('V1: Liefert die App nach dem Behalten nichts (zu kurz, Mikro weg): Meldung, kein Take', async () => {
    const { m } = mitApp();
    rec(m);
    await fluss();
    m.takeStand({ phase: 'laeuft', nr: 1, sekunden: 0.1, fehler: null, take: null });
    rec(m);
    m.takeStand({ phase: 'verworfen', nr: 1, sekunden: 0, fehler: null, take: null });
    expect([ta(m), m.state.toast]).toEqual([null, { l: 'TAKE', v: 'NOTHING RECORDED' }]);
    expect(teileVon(m)[0].takes![5].ids.filter(Boolean)).toEqual(['t-a', 't-b']);
  });

  const verwerfWege: [string, (m: Maschine) => void][] = [
    ['anderes Projekt', (m) => m.setState({ projId: 'p-anders' })],
  ];
  for (const [name, weg] of verwerfWege) {
    for (const nachStopp of [false, true]) {
      it(`Abbruch: ${name}${nachStopp ? ' (während SAVING)' : ''} verwirft, REC aus, die App beendet Aufnahme 1`, async () => {
        const { m, f } = mitApp();
        rec(m);
        await fluss();
        m.takeStand({ phase: 'laeuft', nr: 1, sekunden: 1, fehler: null, take: null });
        if (nachStopp) rec(m);
        weg(m);
        expect([ta(m), m.state.rec]).toEqual([null, false]);
        expect(f.beendet).toEqual([1]);
        expect(m.state.toast).toEqual({ l: 'TAKE', v: 'DISCARDED' });
        // Eine späte Meldung der App ändert nichts mehr.
        m.takeStand({ phase: 'fertig', nr: 1, sekunden: 2, fehler: null, take: { id: 't-zu-spaet', sekunden: 2, spitzen: [] } });
        expect(teileVon(m)[0].takes![5].ids).not.toContain('t-zu-spaet');
      });
    }
  }

  it('Tempo (rauf und runter), Ansicht und Spurwahl lassen die Aufnahme laufen; REC im Stand zeigt die REC-Seite', async () => {
    const { m, f } = mitApp();
    rec(m);
    // Lauf 18 (R1): REC im Stand zeigt die REC-Seite und nimmt auf wie getippt (REC halten gibt es nicht mehr); der
    // Ansichtswechsel unten schließt sie, die Aufnahme bleibt.
    expect([m.state.recSeite, v(m).pageName]).toEqual([true, 'REC']);
    await fluss();
    for (const o of [{ bpm: 140 }, { bpm: 70 }, { view: 'alle' }, { sel: 2 }, { view: 'spur' }]) m.setState(o);
    expect([ta(m)?.phase, f.beendet, m.state.recSeite]).toEqual(['wartet', [], false]);
  });

  it('Start kommt erst nach dem Abbruch an (Riegel, Befund 9 Lauf 15): die App beendet sie gleich wieder; abgelehnt → „MIKRO AUS“', async () => {
    type Start = { mikro: string; kopfhoerer: boolean; id: string };
    let freigeben: (x: Start) => void = () => {};
    const { m, f } = mitApp(() => new Promise<Start>((r) => { freigeben = r; }));
    rec(m);
    rec(m); // zweites REC, bevor das Mikro gefragt wurde: verwerfen, nichts startet
    await fluss();
    expect([ta(m), m.state.rec, f.starts.length, f.beendet]).toEqual([null, false, 0, [1]]);
    rec(m);
    await fluss();
    expect(f.starts.length).toBe(1);
    rec(m); // verworfen, während das Mikro startet
    freigeben({ mikro: 'IPHONE', kopfhoerer: true, id: 't-x' });
    await fluss();
    expect(f.beendet).toEqual([1, 3, 3]); // Aufnahme 3 (jedes Ende zählt mit): der späte Start wird gleich wieder beendet
    expect(ta(m)).toBeNull();
    const nein = mitApp(() => Promise.reject(new Error('MIC OFF')));
    rec(nein.m);
    await fluss();
    expect([ta(nein.m), nein.m.state.rec, nein.m.state.toast]).toEqual([null, false, { l: 'MIC OFF', v: 'SETTINGS' }]);
    // Bekannte Gründe stehen im Display (Systemtext hinter „:“ fällt weg), alles andere wird ERROR (Release 1.0).
    for (const [grund, grossText] of [['NO OUTPUT', 'NO OUTPUT'], ['AUDIO SESSION: Error Domain=NSOSStatusErrorDomain', 'AUDIO SESSION'], [new Error('MIC FAILED'), 'MIC FAILED'], ['gesperrt', 'ERROR'], ['kein Audio-Ausgang', 'ERROR'], ['x'.repeat(30), 'ERROR']] as [unknown, string][]) {
      const g = mitApp(() => Promise.reject(grund));
      rec(g.m);
      await fluss();
      expect([g.m.state.rec, g.m.state.toast]).toEqual([false, { l: 'VOCALS', v: grossText }]);
    }
  });

  it('Die App meldet einen Abbruch (Mikro weg, Motor ohne Aufnahme): REC aus mit Meldung', async () => {
    const { m } = mitApp();
    rec(m);
    await fluss();
    m.takeStand({ phase: 'verworfen', nr: 1, sekunden: 0, fehler: 'MIKRO WEG', take: null });
    expect([ta(m), m.state.rec, m.state.toast]).toEqual([null, false, { l: 'TAKE', v: 'MIKRO WEG' }]);
  });
});

// ---------- T5 · Takes wählen, löschen, Wellenform (Regeln 8–10, 14) ----------
function mitTakes(props: Record<string, unknown> = {}) {
  const f = { geloescht: [] as string[][] };
  const m = new Maschine({ vorhoeren: () => {}, spielen: () => {}, loslassen: () => {}, takeLoeschen: (p: string, id: string) => f.geloescht.push([p, id]), ...props });
  m.updTrack(5, (t: { sound: string; len: number }) => { t.sound = VOCALS; t.len = 128; });
  const teile = teileVon(m).slice();
  teile[0] = { ...teile[0], takes: { 5: liste(['t-a', null, 't-c', 't-d'], 2) } };
  m.setState({ teile, sel: 5, view: 'spur', padMode: 'spiel' });
  return { m, f };
}
const loeschPad = (m: Maschine) => v(m).pads[8];

describe('T5 · Takes auf den Pads', () => {
  it('Pads 1–8 = Takes dieses Teils: hell vorhanden, orange spielt, dunkel leer; Reihe 3 TAKE LÖSCHEN', () => {
    const { m } = mitTakes();
    const p = v(m).pads;
    expect(p.slice(0, 8).map((x: { bg: string }) => (x.bg === PAD.orange ? 'O' : x.bg === PAD.hell ? 'H' : 'D')).join('')).toBe('HDOHDDDD');
    expect(p.slice(0, 4).map((x: { main: string }) => x.main)).toEqual(['1', '2', '3', '4']);
    expect(p[2].tag).toBe('PLAYING');
    expect([p[8].main, p[8].bg]).toEqual(['DELETE TAKE', PAD.hell]);
    expect(p.slice(9).every((x: { leer: boolean }) => x.leer)).toBe(true);
  });

  it('Tipp auf einen Take = ab sofort dieser (aktiv, Motor bekommt ihn); Tipp auf leer meldet nur', () => {
    const { m } = mitTakes();
    const alt = z(m);
    v(m).pads[0].down();
    expect(teileVon(m)[0].takes![5].aktiv).toBe(0);
    expect(takeWahl(alt, z(m))).toEqual([{ teil: 0, spur: 5, kennung: `take:${m.state.projId}:t-a`, take: true }]);
    expect(m.state.toast).toEqual({ l: 'TAKE 1', v: 'PLAYING' });
    v(m).pads[1].down();
    expect(teileVon(m)[0].takes![5].aktiv).toBe(0);
    expect(m.state.toast).toEqual({ l: 'TAKE 2', v: 'EMPTY · REC RECORDS' });
  });
});

describe('T5 · TAKE LÖSCHEN mit Nachfrage (Regel 9)', () => {
  it('Frage „NOCHMAL SET · TAKE LÖSCHEN?“, SET löscht den aktiven Take, danach spielt der darunter; die Datei geht weg', () => {
    const { m, f } = mitTakes();
    loeschPad(m).down();
    expect([v(m).ctxLeft, v(m).ctxRight]).toEqual(['PRESS SET AGAIN · DELETE TAKE?', 'TAKE 3']);
    expect(loeschPad(m).bg).toBe(PAD.orange);
    expect(f.geloescht).toEqual([]);
    v(m).toggle();
    expect(teileVon(m)[0].takes![5]).toEqual(liste(['t-a', null, null, 't-d'], 0));
    expect(f.geloescht).toEqual([[m.state.projId, 't-c']]);
    expect(m.state.toast).toEqual({ l: 'TAKE 3', v: 'DELETED' });
    // Der letzte Take: danach keine Takes mehr auf dieser Spur.
    v(m).pads[0].down(); loeschPad(m).down(); v(m).toggle();
    v(m).pads[3].down(); loeschPad(m).down(); v(m).toggle();
    expect(teileVon(m)[0].takes![5]).toBeUndefined();
    expect(loeschPad(m).leer).toBe(true);
    loeschPad(m).down();
    expect(m.state.toast).toEqual({ l: 'DELETE TAKE', v: 'NO TAKE' });
  });

  it('Löschsicher: Zeigt ein anderer Teil (KOPIE DAHINTER) noch auf den Take, bleibt die Datei; Rückgängig bringt einen gelöschten nicht zurück', () => {
    const { m, f } = mitTakes();
    m.teilAktion('COPY PART'); m.teilAktion('NEW PART'); m.teilAktion('PASTE PART'); // Teil 2 teilt t-a, t-c, t-d
    loeschPad(m).down(); v(m).toggle(); // in Teil 2
    expect(f.geloescht).toEqual([]);
    m.setState(m.teilPatch(0));
    m.geste();
    loeschPad(m).down(); v(m).toggle(); // jetzt zeigt niemand mehr auf t-c
    expect(f.geloescht).toEqual([[m.state.projId, 't-c']]);
    m.zurueck();
    expect([...takeVerweise(z(m))]).not.toContain('t-c');
  });

  const wege: [string, (m: Maschine) => void][] = [
    ['Ansichtswechsel', (m) => m.setState({ view: 'alle' })],
    ['Spurwechsel', (m) => m.setState({ sel: 4 })],
    ['Teilwechsel', (m) => m.setState(m.teilPatch(1))],
    ['Funktionswechsel', (m) => m.setState({ padMode: 'kit' })],
    ['anderer Take getippt', (m) => v(m).pads[0].down()],
    ['TAKE LÖSCHEN noch einmal', (m) => loeschPad(m).down()],
    ['SHIFT', (m) => m.setState({ shift: true })],
  ];
  for (const [name, weg] of wege) {
    it(`Die Frage endet bei ${name} (E3) — ein späteres SET löscht nichts`, () => {
      const { m, f } = mitTakes();
      loeschPad(m).down();
      weg(m);
      expect(m.state.takeLoesch).toBeNull();
      m.setState({ ...m.teilPatch(0), view: 'spur', sel: 5, padMode: 'spiel', shift: false });
      v(m).toggle();
      expect(f.geloescht).toEqual([]);
      expect(teileVon(m)[0].takes![5].ids.filter(Boolean)).toContain('t-c');
    });
  }
});

describe('T5 · Wellenform im Raster (Regel 10) und Länge (Regel 14)', () => {
  it('Balken nur, solange der Take dauert — bei anderem Tempo ohne Dehnen; ohne Daten keine', async () => {
    // Take 4 s, Signal überall 0,5. 90 BPM: ein Step = 1/6 s → 24 Steps Wellenform, danach still.
    const geholt: string[][] = [];
    const { m } = mitTakes({ takeSpitzen: async (p: string, id: string) => { geholt.push([p, id]); return { sekunden: 4, spitzen: Array(256).fill(0.5) }; } });
    m.setState({ bpm: 90 });
    expect(zelle(m, 0).wd).toBe('none'); // noch nicht geladen
    await fluss();
    expect(geholt).toEqual([[m.state.projId, 't-c']]);
    expect([zelle(m, 0).wd, zelle(m, 23).wd, zelle(m, 24).wd]).toEqual(['block', 'block', 'none']);
    expect(Number(zelle(m, 5).wa)).toBeCloseTo(7.5, 1);
    // 180 BPM: dieselben 4 s reichen über 48 Steps — der Take ist nicht gedehnt.
    m.setState({ bpm: 180 });
    expect([zelle(m, 47).wd, zelle(m, 48).wd]).toEqual(['block', 'none']);
    // Eine 32-Step-Spur schneidet ab: hinter dem Spurende keine Balken.
    m.updTrack(5, (t: { len: number }) => { t.len = 32; });
    expect([zelle(m, 31).wd, zelle(m, 32).wd]).toEqual(['block', 'none']);
    // Nur einmal geholt.
    v(m);
    await fluss();
    expect(geholt.length).toBe(1);
  });
});

// ---------- V2 (Willi 2026-11-16): OFFSET und FINE verschieben den aktiven Take ----------
describe('V2 · OFFSET und FINE auf der Seite TIMING', () => {
  const timing = (m: Maschine) => { v(m).onPageSlide({ target: { value: '2' } }); return v(m).encs; };
  const drehen = (m: Maschine, k: number, wert: number) => timing(m)[k].change({ target: { value: String(wert) } });
  const versatzBefehle = (b: JsBefehl[]) => b.filter((x) => x.art === 'takeVersatz');

  it('OFFSET in Sechzehnteln (±Spurlänge), FINE in ms (±100); nur der aktive Take; Befehl an den Motor; 0/0 fällt weg', () => {
    const { m } = mitTakes();
    m.updTrack(5, (t: { len: number }) => { t.len = 32; });
    expect(timing(m).map((e: { label: string; val: string; min: number; max: number }) => [e.label, e.val, e.min, e.max])).toEqual([
      ['OFFSET', '0', -32, 32], ['FINE', '0 MS', -100, 100], ['—', '—', 0, 1], ['—', '—', 0, 1],
    ]);
    const a = z(m);
    drehen(m, 0, -2);
    drehen(m, 1, 15);
    expect(teileVon(m)[0].takes![5].ver).toEqual({ 't-c': [-2, 15] });
    expect(timing(m).slice(0, 2).map((e: { val: string }) => e.val)).toEqual(['-2/16', '+15 MS']);
    expect(versatzBefehle(befehleAus(a, z(m)))).toEqual([{ art: 'takeVersatz', teil: 0, spur: 5, sechzehntel: -2, ms: 15 }]);
    // Anderer Take: eigener Versatz (0), der Motor bekommt ihn; zurück zu Take 3 wieder −2/16 +15 ms.
    const b = z(m);
    v(m).pads[0].down();
    expect(timing(m).slice(0, 2).map((e: { val: string }) => e.val)).toEqual(['0', '0 MS']);
    expect(versatzBefehle(befehleAus(b, z(m)))).toEqual([{ art: 'takeVersatz', teil: 0, spur: 5, sechzehntel: 0, ms: 0 }]);
    v(m).pads[2].down();
    expect(timing(m)[0].val).toBe('-2/16');
    // Zurück auf 0/0: der Eintrag fällt weg.
    drehen(m, 0, 0);
    drehen(m, 1, 0);
    expect(teileVon(m)[0].takes![5].ver).toBeUndefined();
  });

  it('Ganzer Stand: nur Versätze ungleich 0 (alte Projekte laden mit denselben Befehlen); andere Spuren nie', () => {
    const { m } = mitTakes();
    expect(versatzBefehle(befehleAus(null, z(m)))).toEqual([]);
    drehen(m, 0, 3);
    expect(versatzBefehle(befehleAus(null, z(m)))).toEqual([{ art: 'takeVersatz', teil: 0, spur: 5, sechzehntel: 3, ms: 0 }]);
    // Wird die Spur wieder normal, schickt nur der Rückweg zu VOCALS den Versatz neu.
    const a = z(m);
    m.updTrack(5, (t: { sound: string }) => { t.sound = 'bd-808'; });
    expect(versatzBefehle(befehleAus(a, z(m)))).toEqual([]);
    const b = z(m);
    m.updTrack(5, (t: { sound: string }) => { t.sound = VOCALS; });
    expect(versatzBefehle(befehleAus(b, z(m)))).toEqual([{ art: 'takeVersatz', teil: 0, spur: 5, sechzehntel: 3, ms: 0 }]);
  });

  it('Neuer Take ohne Versatz, die anderen behalten ihn; TAKE LÖSCHEN nimmt ihn mit; Rückgängig bringt ihn zurück', () => {
    const { m } = mitTakes({ takeAufnahmeStarten: async () => ({ mikro: 'AIRPODS', kopfhoerer: true, id: 't-n' }), takeAufnahmeBeenden: () => Promise.resolve() });
    drehen(m, 0, 4);
    m.takeNeu({ teil: 0, spur: 5 }, { id: 't-n', sekunden: 1, spitzen: [] });
    expect(teileVon(m)[0].takes![5]).toMatchObject({ aktiv: 1, ver: { 't-c': [4, 0] } });
    expect(timing(m)[0].val).toBe('0');
    v(m).pads[2].down();
    m.geste();
    drehen(m, 0, 6);
    m.zurueck();
    expect(timing(m)[0].val).toBe('+4/16');
    m.takeLoeschFrage();
    m.takeLoeschen();
    expect(teileVon(m)[0].takes![5].ver).toBeUndefined();
  });

  it('Datei: Versatz nur für Takes der Liste, ganzzahlig, im Reglerbereich, ohne Nullen', () => {
    expect(takesEinsetzen({ 5: { ids: ['t-a', 't-b'], aktiv: 0, ver: { 't-a': [2, -30], 't-b': [0, 0], 't-x': [1, 1], 't-c': 'x' } } })).toEqual({
      5: { ids: ['t-a', 't-b', null, null, null, null, null, null], aktiv: 0, ver: { 't-a': [2, -30] } },
    });
    expect(takesEinsetzen({ 5: { ids: ['t-a'], aktiv: 0, ver: { 't-a': [999, 1.5] } } })[5].ver).toBeUndefined();
    expect(takesEinsetzen({ 5: { ids: ['t-a'], aktiv: 0, ver: { 't-a': [999, -500] } } })[5].ver).toEqual({ 't-a': [128, -100] });
  });

  it('Die Wellenform steht dort, wo der Take mit Versatz klingt', async () => {
    // 120 BPM: ein Step = 0,125 s. Take 1 s → 8 Steps Balken; +2/16 → Steps 2–9.
    const { m } = mitTakes({ takeSpitzen: async () => ({ sekunden: 1, spitzen: Array(256).fill(0.5) }) });
    m.setState({ bpm: 120 });
    v(m);
    await fluss();
    expect([zelle(m, 0).wd, zelle(m, 7).wd, zelle(m, 8).wd]).toEqual(['block', 'block', 'none']);
    drehen(m, 0, 2);
    v(m).onPageSlide({ target: { value: '0' } });
    expect([zelle(m, 1).wd, zelle(m, 2).wd, zelle(m, 9).wd, zelle(m, 10).wd]).toEqual(['none', 'block', 'block', 'none']);
    drehen(m, 0, -3);
    expect([zelle(m, 0).wd, zelle(m, 4).wd, zelle(m, 5).wd]).toEqual(['block', 'block', 'none']);
  });
});

// ---------- T6 · Vocals-Presets in SPUR-FX (Regel 12) ----------
describe('T6 · SPUR-FX auf einer Vocals-Spur', () => {
  it('Eigene Presets in Willis Reihenfolge, kein Pumpen; die Pads zeigen sie, Tipp legt sie auf die Spur', () => {
    expect(rolle(VOCALS, 5)).toBe('vocals');
    // Lauf 17: dahinter die drei Stimm-Effekte (eigener Test in `stimm-effekte.test.ts`).
    expect(spurFxListe(VOCALS, 5).slice(0, 7)).toEqual(['Presence', 'De-Ess', 'Phone', 'Radio', 'Double', 'Echo Throw', 'Reverb']);
    expect(spurFxListe(VOCALS, 2)).not.toContain('Pump');
    // Wie in App.tsx: die Pads fragen `spurFxListe` mit den aktiven Effekten.
    const m: Maschine = new Maschine({ spurFx: (spur: number) => spurFxListe(m.state.tracks[spur].sound, spur, m.state.tracks[spur].chain ?? []) });
    mitVocals(m);
    m.setState({ sel: 5, padMode: 'spurfx', view: 'spur' });
    const pads = v(m).pads.filter((p: { tag: string }) => p.tag === 'TRACK' || p.tag === 'ON');
    expect(pads.map((p: { main: string }) => p.main)).toEqual(['PRESENCE', 'DE-ESS', 'PHONE', 'RADIO', 'DOUBLE', 'ECHO THROW', 'REVERB']);
    const alt = z(m);
    pads[1].down();
    expect(m.state.tracks[5].chain).toEqual(['De-Ess']);
    const k = befehleAus(alt, z(m)).find((x) => x.art === 'kette' && x.spur === 5) as Extract<JsBefehl, { art: 'kette' }>;
    expect(k.plaetze[0][0]).toBeGreaterThan(25); // hinten angehängt: die alten Nummern bleiben
  });
});

// ---------- T7 · Export (Regel 16) ----------
describe('T7 · Export mit verschobener LATENZ-Einstellung', () => {
  it('Der Ausgleich steckt im Take, nicht in der Wiedergabe: LATENCY ändert keinen Befehl an Motor und Export', () => {
    const m = mitVocals();
    const a = z(m);
    m.setState({ setup: m.state.setup.map((x: number, i: number) => (i >= 10 ? 0 : x)) }); // −150 ms bei jedem Mikro
    expect(befehleAus(a, z(m))).toEqual([]);
    expect(takeWahl(a, z(m))).toEqual([]);
    expect(befehleAus(null, z(m))).toEqual(befehleAus(null, a));
  });
});

// ---------- T8 · HILFE ----------
describe('T8 · HILFE', () => {
  it('SETUP › HILFE beginnt auf einer Vocals-Spur (SPIEL) beim Thema VOCALS', () => {
    const m = mitVocals();
    m.setState({ sel: 5, padMode: 'spiel', view: 'setup', setupSel: 8 });
    v(m).toggle();
    expect([m.state.overlay, v(m).ctxLeft]).toEqual(['hilfe', 'HELP · VOCALS']);
    expect(v(m).listRows.map((r: { name: string }) => r.name)[0]).toBe('REC · one pass · STOP keeps it');
    const n = neu();
    n.setState({ sel: 8, padMode: 'spiel', view: 'setup', setupSel: 8 });
    v(n).toggle();
    expect(v(n).ctxLeft).toBe('HELP · PLAY');
  });
});

// ---------- Gegenprüfung Lauf 16 (Befunde B1, B2, B5–B8): jeder Test war am Stand vor der Korrektur rot ----------
const S16 = Array(16).fill(0);
const fertig = { phase: 'fertig', nr: 1, sekunden: 21.3, fehler: null, take: { id: 't-neu', sekunden: 21.3, spitzen: [0.1] } };
async function laeuft(m: Maschine) {
  rec(m);
  await fluss();
  m.play();
  m.takeStand({ phase: 'laeuft', nr: 1, sekunden: 1, fehler: null, take: null });
}

describe('Gegenprüfung · Take-Aufnahme und Noten-REC', () => {
  it('B1: REC im Stand, PLAY — AUFN.-LÄNGE (TRACK und 1 TAKT) beendet die Take-Aufnahme nicht, nur der Take-Faden', async () => {
    for (const [recLen, g] of [[4, 128], [0, 16]]) {
      const { m, f } = mitApp();
      m.setState({ recLen });
      await laeuft(m);
      m.tick(g, S16, 0, 0);
      expect([ta(m)?.phase, m.state.rec, f.beendet]).toEqual(['laeuft', true, []]);
      m.takeStand(fertig);
      expect(teileVon(m)[0].takes![5].ids).toContain('t-neu');
    }
  });

  it('B2: KETTE — der Motor wechselt in Teil 2, die Aufnahme läuft weiter und der Take landet in Teil 1', async () => {
    const { m, f } = mitApp();
    m.setState({ kette: true });
    await laeuft(m);
    m.tick(128, S16, 1, 128);
    expect([m.state.teil, ta(m)?.phase, f.beendet]).toEqual([1, 'laeuft', []]);
    m.takeStand(fertig);
    expect(teileVon(m)[0].takes![5].ids).toContain('t-neu');
    expect(teileVon(m)[1].takes?.[5]).toBeUndefined();
    // Ein von Hand vorgemerkter Teil beendet die Aufnahme; V1: was schon gesungen ist, bleibt (Take in Teil 1).
    const h = mitApp();
    await laeuft(h.m);
    h.m.setState({ queued: 1 });
    expect([ta(h.m)?.phase, h.f.behalten, h.f.beendet]).toEqual(['endet', [1], []]);
  });

  it('B6: Während der Take-Aufnahme nimmt REC keine Noten auf und ERSETZEN löscht keine (auch nicht die verborgenen der Vocals-Spur)', async () => {
    const { m } = mitApp();
    m.updTrack(5, (t: { notes: unknown[] }) => { t.notes[4] = { toene: [60], len: 1, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: {} }; });
    m.setState({ recMode: 1 });
    await laeuft(m);
    m.setState({ sel: 0 });
    const kick = m.state.tracks[0].notes.filter(Boolean).length;
    for (const g of [1, 4, 8, 12, 15]) m.tick(g, S16.map(() => g), 0, 0);
    expect(m.state.tracks[0].notes.filter(Boolean).length).toBe(kick);
    expect(m.state.tracks[5].notes[4]).toBeTruthy();
    expect(m.playNote(0, 36)).toBe('live');
  });

  it('B8: REC auf der Vocals-Spur im Stand, PLAY → immer ein Vorzähler (Regel 3), mindestens 1 Takt; Noten-REC wie bisher', async () => {
    const { m } = mitApp();
    rec(m);
    await fluss();
    let alt = z(m);
    m.play();
    expect(befehleAus(alt, z(m)).find((b) => b.art === 'startVorzaehler' || b.art === 'start')).toEqual({ art: 'startVorzaehler', takte: 1 });
    const zwei = mitApp().m;
    zwei.setState({ setup: zwei.state.setup.map((x: number, i: number) => (i === 0 ? 2 : x)) });
    rec(zwei);
    await fluss();
    alt = z(zwei);
    zwei.play();
    expect(befehleAus(alt, z(zwei)).find((b) => b.art === 'startVorzaehler')).toEqual({ art: 'startVorzaehler', takte: 2 });
    // Noten-REC nimmt den Wert aus SETUP: ab Werk 1 Takt (A2), mit OFF keiner.
    const noten = neu();
    noten.setState({ rec: true });
    alt = z(noten);
    noten.play();
    expect(befehleAus(alt, z(noten)).find((b) => b.art === 'startVorzaehler' || b.art === 'start')).toEqual({ art: 'startVorzaehler', takte: 1 });
    const ohne = neu();
    ohne.setState({ rec: true, setup: ohne.state.setup.map((x: number, i: number) => (i === 0 ? 0 : x)) });
    alt = z(ohne);
    ohne.play();
    expect(befehleAus(alt, z(ohne)).find((b) => b.art === 'startVorzaehler' || b.art === 'start')).toEqual({ art: 'start' });
  });
});

describe('Gegenprüfung · Rückgängig und Löschfrage', () => {
  it('B5: Rückgängig nach der Aufnahme nimmt nur den Take zurück (Vorbild GarageBand), seine Datei geht weg; was während der Aufnahme gedreht wurde, bleibt', async () => {
    const { m } = mitApp();
    const geloescht: string[][] = [];
    m.props.takeLoeschen = (p: string, id: string) => geloescht.push([p, id]);
    await laeuft(m);
    m.geste();
    m.setState({ bpm: 140 });
    m.takeStand(fertig);
    m.zurueck();
    expect(teileVon(m)[0].takes![5].ids).not.toContain('t-neu');
    expect(m.state.bpm).toBe(140);
    expect(geloescht).toEqual([[m.state.projId, 't-neu']]);
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'TAKE 3' });
    // Eine ältere Stufe bringt ihn nicht wieder.
    m.zurueck();
    expect(teileVon(m)[0].takes![5].ids).not.toContain('t-neu');
  });

  it('B7: Rad (Cursor) und eine startende Aufnahme beenden die Frage „TAKE LÖSCHEN?“', async () => {
    const { m } = mitTakes();
    loeschPad(m).down();
    m.setCursor(3);
    expect(m.state.takeLoesch).toBeNull();
    const a = mitApp();
    loeschPad(a.m).down();
    expect(a.m.state.takeLoesch).not.toBeNull();
    rec(a.m);
    expect(a.m.state.takeLoesch).toBeNull();
    expect(v(a.m).ctxLeft).toBe('VOCALS · MIC …');
  });
});

describe('Prüfung nach Build 34 · Takes über Projektgrenzen', () => {
  const loeschen = (m: Maschine, id: string) => {
    const l = teileVon(m)[0].takes![5];
    m.setState({ takeLoesch: { teil: 0, spur: 5, platz: l.ids.indexOf(id), id } });
    m.takeLoeschen();
  };

  it('P1: Rückgängig im Original löscht keinen Take, der nur in der Kopie gelöscht wurde', () => {
    const geloescht: string[][] = [];
    const m = mitVocals(new Maschine({ vorhoeren: () => {}, spielen: () => {}, loslassen: () => {}, takeLoeschen: (p: string, id: string) => geloescht.push([p, id]) }));
    const original = String(m.state.projId), teile = teileVon(m);
    m.setState({ projId: 'p-kopie' }); // SPEICHERN ALS: dieselben Take-IDs
    loeschen(m, 't-b');
    expect(geloescht).toEqual([['p-kopie', 't-b']]);
    m.setState({ projId: original, teile }); // Original laden
    m.geste(); m.setState({ bpm: 133 });
    m.zurueck();
    expect(m.state.bpm).not.toBe(133);
    expect(geloescht).toEqual([['p-kopie', 't-b']]);
    expect(teileVon(m)[0].takes![5].ids.slice(0, 2)).toEqual(['t-a', 't-b']);
  });

  it('P2: TEIL EINFÜGEN in einem anderen Projekt kommt ohne Takes an; ein seit dem Kopieren gelöschter Take kommt nicht wieder', () => {
    const m = mitVocals();
    m.teilAktion('COPY PART');
    loeschen(m, 't-b');
    m.teilAktion('PASTE PART');
    expect(teileVon(m)[0].takes![5]).toEqual(liste(['t-a', null], 0));
    m.teilAktion('COPY PART');
    m.setState({ projId: 'p-anderes' });
    m.teilAktion('PASTE PART');
    expect(teileVon(m)[0].takes).toBeUndefined();
    expect(takeVerweise(m.state as never).size).toBe(0);
  });
});
