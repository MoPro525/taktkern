// Hotfix nach Build 18 (B42–B44, Regeln H2–H5 der Funktionskarte „Hotfix nach Build 18“, Willi 2026-10-20).
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, formEinsetzen, spurArt, spurTon, type JsBefehl, type Zustand } from './musik';
import { songBefehle } from './testdaten/song-sicht';

type V = ReturnType<Maschine['renderVals']>;
const neu = () => new Maschine({ vorhoeren: () => {}, spielen: () => {}, loslassen: () => {} });
const z = (m: Maschine) => m.state as unknown as Zustand;
const v = (m: Maschine): V => m.renderVals();
const regler = (m: Maschine, label: string) => v(m).encs.find((e: { label: string }) => e.label === label)!;
const drehen = (m: Maschine, label: string, wert: number) => regler(m, label).change({ target: { value: String(wert) } });
function befehle(m: Maschine, tun: () => void): JsBefehl[] {
  const alt = z(m);
  tun();
  return befehleAus(alt, z(m));
}

describe('H2 · STIMMUNG ±24 für jede Spur', () => {
  it('FORMEN › SAMPLE › STIMMUNG reicht −24 … +24 auf Drum- und Melodie-Spuren, der Motor bekommt den Ton', () => {
    const m = neu();
    for (const sel of [0, 3, 8, 11]) {
      m.setState({ padMode: 'formen', shift: true, page: 'modus', formAb: 0, sel, overlay: null });
      const r = regler(m, 'TUNE');
      expect([r.min, r.max], `Spur ${sel + 1}`).toEqual([-24, 24]);
      for (const w of [-24, 24]) {
        const b = befehle(m, () => drehen(m, 'TUNE', w));
        expect(m.state.tracks[sel].form!.tune).toBe(w);
        expect(regler(m, 'TUNE').val).toBe((w > 0 ? '+' : '') + w);
        // Neue Stimmung = neue Töne aller Steps der Spur (Ton = Spurton ohne Stimmung + w).
        const t = m.state.tracks[sel], idx = t.notes.findIndex((n: unknown) => n);
        const step = b.find((x) => x.art === 'step' && x.spur === sel && x.index === idx) as Extract<JsBefehl, { art: 'step' }>;
        const ohne = spurTon({ ...t, form: { ...t.form, tune: 0 } }, sel, (t.notes[idx] as unknown as { toene: number[] }).toene[0], 0);
        expect(step.toene[0], `Spur ${sel + 1} STIMMUNG ${w}`).toBe(Math.max(0, Math.min(127, ohne + w)));
      }
    }
    expect(spurArt(m.state.tracks[0].sound, 0)).toBe('schlag');
    expect(spurArt(m.state.tracks[8].sound, 8)).toBe('melodie');
  });

  it('Kick klingt bei STIMMUNG ±24 auf Ton 36 und 84; Datei und Kit begrenzen auf ±24', () => {
    const m = neu();
    const kick = m.state.tracks[0];
    expect(spurTon({ ...kick, form: { tune: -24 } }, 0, 57, 0)).toBe(36);
    expect(spurTon({ ...kick, form: { tune: 24 } }, 0, 57, 0)).toBe(84);
    expect(spurTon({ ...kick, form: { tune: 40 } }, 0, 57, 0)).toBe(84);
    expect([formEinsetzen({ tune: -30 }).tune, formEinsetzen({ tune: 24 }).tune, formEinsetzen({ tune: 23.6 }).tune]).toEqual([-24, 24, 24]);
  });
});

// ---------- H3–H5 · TONHÖHE und OKTAVE ----------
type N = { toene: number[]; oct: number; lk: Record<string, number>; akk?: unknown } | null;
const note = (m: Maschine, ti: number, i: number) => m.state.tracks[ti].notes[i] as N;
const seite = (m: Maschine, s: 'NOTE' | 'LOCK') => v(m).onPageSlide({ target: { value: s === 'NOTE' ? '1' : '3' } });
/** Zelle des Rasters für Step `i` (4/4: 16 Steps je Zeile, vier Gruppen zu vier). */
const zelle = (m: Maschine, i: number) => v(m).rows[Math.floor(i / 16)].groups[Math.floor((i % 16) / 4)].cells[i % 4];
/** Melodie-Spur 10 (Reed E-Piano) mit einer Note `toene` auf Step 0, Cursor darauf. */
function melodie(toene: number[], m = neu()) {
  m.setState({ sel: 9, cursor: 0, view: 'spur' });
  m.putNote(9, 0, { toene, len: 1, oct: 0, lk: {}, akk: null });
  return m;
}

describe('H3 · TONHÖHE auf Melodie-Spuren rückt die Note selbst', () => {
  it('C3 + 2 Rasten = D3: gespeichert, Regler, Raster und Display oben rechts wie eine gelegte D3, kein Lock-Punkt', () => {
    const m = melodie([48]);
    seite(m, 'LOCK');
    expect(regler(m, 'PITCH')).toMatchObject({ val: 'C3', v: 48 });
    const b = befehle(m, () => drehen(m, 'PITCH', 50));
    expect(note(m, 9, 0)).toMatchObject({ toene: [50], oct: 0, lk: {} });
    expect(regler(m, 'PITCH').val).toBe('D3');
    expect(v(m).ctxRight).toBe('D3');
    expect(zelle(m, 0).lockD).toBe('none');
    const gelegt = melodie([50]);
    gelegt.setState({ cursor: 0 });
    expect(zelle(m, 0).tickTop).toBe(zelle(gelegt, 0).tickTop);
    // Der Motor bekommt genau, was eine gelegte D3 schickt.
    expect(b.filter((x) => x.art === 'step')).toEqual(befehleAus(null, z(gelegt)).filter((x) => x.art === 'step' && x.spur === 9 && x.index === 0 && x.teil === 0));
  });

  it('Akkord: alle Töne rücken, der Step ist danach ein gewöhnlicher Step (UMKEHRUNG rechnet ihn nicht zurück)', () => {
    const m = melodie([48, 52, 55]);
    m.putNote(9, 0, { akk: { c: 0 } });
    seite(m, 'LOCK');
    drehen(m, 'PITCH', 49);
    expect(note(m, 9, 0)).toMatchObject({ toene: [49, 53, 56], akk: null });
    seite(m, 'NOTE');
    expect(regler(m, 'OCTAVE')).toMatchObject({ val: 'C#3', v: 3 });
    drehen(m, 'OCTAVE', 4);
    expect(note(m, 9, 0)!.toene).toEqual([61, 65, 68]);
  });

  it('An den Grenzen bleibt die Note stehen (C1 … C8, Bass eine Oktave höher)', () => {
    const m = melodie([107]);
    seite(m, 'LOCK');
    expect([regler(m, 'PITCH').min, regler(m, 'PITCH').max]).toEqual([24, 108]);
    drehen(m, 'PITCH', 109);
    expect(note(m, 9, 0)!.toene).toEqual([107]);
    drehen(m, 'PITCH', 108);
    expect(note(m, 9, 0)!.toene).toEqual([108]);
    seite(m, 'NOTE');
    expect([regler(m, 'OCTAVE').min, regler(m, 'OCTAVE').v, regler(m, 'OCTAVE').max]).toEqual([1, 8, 8]);
    drehen(m, 'OCTAVE', 9);
    expect(note(m, 9, 0)!.toene).toEqual([108]);
    // Akkord oben: der höchste Ton begrenzt.
    melodie([100, 104], m);
    seite(m, 'LOCK');
    expect(regler(m, 'PITCH').max).toBe(104);
    // Bass-Spur 9: ihr Klang spielt eine Oktave tiefer, der tiefste Ton ist 36 (klingt C1).
    m.setState({ sel: 8, cursor: 0 });
    m.putNote(8, 0, { toene: [37], len: 1 });
    expect(regler(m, 'PITCH').min).toBe(36);
    drehen(m, 'PITCH', 35);
    expect(note(m, 8, 0)!.toene).toEqual([37]);
    drehen(m, 'PITCH', 36);
    expect(note(m, 8, 0)!.toene).toEqual([36]);
  });

  it('Rückgängig (SHIFT + SET) nimmt eine Drehung zurück — nur die Note, sonst nichts', () => {
    const m = melodie([48]);
    seite(m, 'LOCK');
    m.geste(); drehen(m, 'PITCH', 49); drehen(m, 'PITCH', 50); // eine Berührung, zwei Rasten
    m.geste(); drehen(m, 'PITCH', 52);
    const sonst = JSON.stringify({ ...m.state.tracks[9], notes: null });
    m.zurueck();
    expect(note(m, 9, 0)!.toene).toEqual([50]);
    expect(JSON.stringify({ ...m.state.tracks[9], notes: null })).toBe(sonst);
    m.zurueck();
    expect(note(m, 9, 0)!.toene).toEqual([48]);
  });

  it('auch während der Wiedergabe: dieselbe Note rückt, der Motor bekommt den neuen Ton', () => {
    const m = melodie([48]);
    m.setState({ playing: true });
    seite(m, 'LOCK');
    const b = befehle(m, () => drehen(m, 'PITCH', 47));
    expect(note(m, 9, 0)!.toene).toEqual([47]);
    expect(b.find((x) => x.art === 'step' && x.spur === 9 && x.index === 0)).toBeTruthy();
  });
});

describe('H4 · OKTAVE auf Melodie-Spuren ändert die Note selbst', () => {
  it('C4 → C5, angezeigt und gespeichert; ohne Zuschlag', () => {
    const m = melodie([60]);
    seite(m, 'NOTE');
    expect(regler(m, 'OCTAVE')).toMatchObject({ val: 'C4', v: 4 });
    drehen(m, 'OCTAVE', 5);
    expect(note(m, 9, 0)).toMatchObject({ toene: [72], oct: 0 });
    expect([regler(m, 'OCTAVE').val, v(m).ctxRight]).toEqual(['C5', 'C5']);
  });
});

describe('H5 · Drum-Spuren bleiben bei Lock und Oktave wie bisher', () => {
  it('Kick: TONHÖHE ist ein Lock nur für diesen Step (±12, oranger Punkt), OKTAVE wie bisher', () => {
    const m = neu();
    m.setState({ sel: 0, cursor: 0, view: 'spur' });
    seite(m, 'LOCK');
    expect(regler(m, 'PITCH')).toMatchObject({ val: '—', min: -13, max: 12 });
    const b = befehle(m, () => drehen(m, 'PITCH', -3));
    expect(note(m, 0, 0)).toMatchObject({ toene: [57], lk: { t: -3 } });
    expect(b[0]).toMatchObject({ spur: 0, index: 0, toene: [57] });
    expect(zelle(m, 0).lockD).toBe('block');
    seite(m, 'NOTE');
    expect(regler(m, 'OCTAVE')).toMatchObject({ val: '0', min: -2, max: 2 });
    drehen(m, 'OCTAVE', 1);
    expect(note(m, 0, 0)).toMatchObject({ toene: [57], oct: 1, lk: { t: -3 } });
    expect(regler(m, 'OCTAVE').val).toBe('+1');
  });

  it('Eine Quelle für die Spurart: Melodie-Klang auf Spur 1 rückt, FX-Teil auf Spur 13 lockt', async () => {
    const { SOUNDS } = await import('./musik');
    const m = neu();
    m.updTrack(0, (t: { sound: string }) => { t.sound = SOUNDS.BASS[0]; });
    m.setState({ sel: 0, cursor: 0 });
    seite(m, 'LOCK');
    expect(regler(m, 'PITCH').val).toBe(m.state.tracks[0].notes[0] ? 'A3' : '—');
    m.updTrack(12, (t: { sound: string }) => { t.sound = SOUNDS.FX[0]; });
    m.setState({ sel: 12, cursor: 0 });
    expect(spurArt(m.state.tracks[12].sound, 12)).toBe('schlag');
    expect(regler(m, 'PITCH').min).toBe(-13);
  });
});

describe('Zuschläge auf Melodie-Spuren werden auf jedem Weg zur Note', () => {
  it('Befund 3: Klangwechsel rechnet nichts ein — Kick-Lock übersteht SOUND Bass und zurück; auf der Melodie zeigt und klingt er, eine Drehung rechnet ein', async () => {
    const { SOUNDS } = await import('./musik');
    const m = neu();
    m.setState({ sel: 0, cursor: 0, view: 'spur' });
    m.putNote(0, 0, { lk: { t: 5 }, oct: 1 });
    const kick = m.state.tracks[0].sound;
    m.updTrack(0, (t: { sound: string }) => { t.sound = SOUNDS.BASS[0]; });
    expect(note(m, 0, 0)).toMatchObject({ toene: [57], oct: 1, lk: { t: 5 } });
    const step = () => befehleAus(null, z(m)).find((x) => x.art === 'step' && x.spur === 0 && x.index === 0 && x.teil === 0) as Extract<JsBefehl, { art: 'step' }>;
    const klingt = step().toene[0];
    seite(m, 'LOCK');
    // Regler und Display zeigen den Ton, der klingt (57 + 12 + 5 = 74 = D5; Bass spielt eine Oktave tiefer).
    expect(regler(m, 'PITCH').val).toBe('D5');
    expect(v(m).ctxRight).toBe('D5');
    m.updTrack(0, (t: { sound: string }) => { t.sound = kick; });
    expect(note(m, 0, 0)).toMatchObject({ toene: [57], oct: 1, lk: { t: 5 } });
    m.updTrack(0, (t: { sound: string }) => { t.sound = SOUNDS.BASS[0]; });
    drehen(m, 'PITCH', 75);
    expect(note(m, 0, 0)).toMatchObject({ toene: [75], oct: 0, lk: {} });
    expect(step().toene[0]).toBe(klingt + 1);
  });

  it('Befund 1: geladener AKKORD-Step mit Lock bleibt beim UMKEHREN so hoch, wie er klang', () => {
    const m = neu();
    m.setState({ sel: 9, cursor: 0, view: 'spur' });
    m.updTrack(9, (t: { notes: unknown[] }) => { const n = t.notes.slice(); n[0] = { toene: [57, 60, 64], len: 4, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: { t: 3 }, akk: { c: 0 } }; t.notes = n; });
    expect(note(m, 9, 0)).toMatchObject({ toene: [60, 63, 67], akk: null });
    expect(v(m).ctxRight).not.toMatch(/^A/);
    m.akkordWahl({ inv: 1 });
    expect(note(m, 9, 0)!.toene).toEqual([60, 63, 67]);
  });

  it('Befund 2: Zuschlag, der eingerechnet anders klänge (Bass A2 − 10 = unter C1), bleibt stehen und klingt wie in Build 18', () => {
    const m = neu();
    m.updTrack(8, (t: { notes: unknown[] }) => { const n = t.notes.slice(); n[1] = { toene: [45], len: 1, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: { t: -10 } }; t.notes = n; });
    // Reed E-Piano C8+: 100 + Oktave = 112 kappte bisher auf 108, dann −12 = 96.
    m.updTrack(9, (t: { notes: unknown[] }) => { const n = t.notes.slice(); n[1] = { toene: [100], len: 1, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 1, lk: { t: -12 } }; t.notes = n; });
    expect(note(m, 8, 1)).toMatchObject({ toene: [45], lk: { t: -10 } });
    expect(note(m, 9, 1)).toMatchObject({ toene: [100], oct: 1, lk: { t: -12 } });
    const b = befehleAus(null, z(m)).filter((x) => x.art === 'step' && x.index === 1 && x.teil === 0) as Extract<JsBefehl, { art: 'step' }>[];
    expect(b.find((x) => x.spur === 8)!.toene).toEqual([23]);
    expect(b.find((x) => x.spur === 9)!.toene).toEqual([96]);
  });

  it('Befund 4: leere Spur wie Drum — TONHÖHE bleibt dort ein Lock, nichts wird eingerechnet', () => {
    const m = neu();
    m.updTrack(13, (t: { notes: unknown[] }) => { const n = t.notes.slice(); n[0] = { toene: [57], len: 1, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 0, lk: { t: 5 } }; t.notes = n; });
    m.setState({ sel: 13, cursor: 0, view: 'spur' });
    expect(spurArt(m.state.tracks[13].sound, 13)).toBe('leer');
    seite(m, 'LOCK');
    expect(regler(m, 'PITCH')).toMatchObject({ val: '+5', min: -13, max: 12 });
    expect(note(m, 13, 0)).toMatchObject({ toene: [57], lk: { t: 5 } });
  });

  it('Eingefügte Noten mit Zuschlag (Takt aus einer Drum-Spur) werden auf der Melodie-Spur zur Note', () => {
    const m = neu();
    m.updTrack(9, (t: { notes: unknown[] }) => { const n = t.notes.slice(); n[3] = { toene: [57], len: 1, g: 0, v: 100, prob: 100, rat: 1, mik: 0, cond: 0, oct: 1, lk: { t: 2, f: 30 } }; t.notes = n; });
    expect(note(m, 9, 3)).toMatchObject({ toene: [71], oct: 0, lk: { f: 30 } });
  });
});

// ---------- T4 · Alte Projekte ----------
describe('T4 · Projekt aus Build 18 mit Zuschlägen klingt nach dem Laden gleich', () => {
  it('Befehle an den Motor (= Export) bitgleich mit Build 18; Melodie-Noten ohne Zuschlag, Drums behalten ihn', async () => {
    const { readFileSync } = await import('node:fs');
    const { Speicherung } = await import('./speicherung');
    const datei = readFileSync(new URL('./testdaten/projekt-build18-zuschlaege.json', import.meta.url), 'utf8');
    const ablage = {
      dateien: new Map<string, string>([['projekte/groovebox-projekt-1', datei], ['geraet/zuletzt', JSON.stringify({ id: 'groovebox-projekt-1' })]]),
      async liste(b: string) { return [...this.dateien.keys()].filter((k) => k.startsWith(b + '/')).map((k) => k.slice(b.length + 1)).sort(); },
      async lesen(b: string, n: string) { return this.dateien.get(`${b}/${n}`) ?? null; },
      async schreiben(b: string, n: string, inhalt: string) { this.dateien.set(`${b}/${n}`, inhalt); },
      async loeschen(b: string, n: string) { this.dateien.delete(`${b}/${n}`); },
    };
    const m = new Maschine({});
    m.state = { ...m.state, projects: [] };
    const s = new Speicherung(m, ablage, new Maschine({}).state as Record<string, unknown>, (e) => { throw e; });
    await s.starten();
    // Referenz: am Stand `sicherung-vor-hotfix-b42` (Build 18) mit derselben Datei geschrieben; seit 2026-10-25 klingen
    // Drum-Noten mit NOTE › OKTAVE wirklich um die Oktave versetzt (vorher übergangen), sonst bitgleich.
    // T1: Einstellungen je Teil, für den Vergleich mit der alten Referenz je Spur gefaltet (jeder Teil gleich, sonst Fehler).
    await expect(JSON.stringify(songBefehle(befehleAus(null, z(m))), null, 1)).toMatchFileSnapshot('./testdaten/build18-zuschlaege-befehle.json');
    const muster = [m.state.tracks, ...m.state.teile.map((x) => x.pat).filter(Boolean)] as { notes: N[] }[][];
    let drumLocks = 0;
    for (const pat of muster) pat.forEach((t, i) => t.notes.forEach((n) => {
      if (!n) return;
      if (spurArt(m.state.tracks[i].sound, i) === 'melodie') expect([n.oct, 't' in n.lk], `Spur ${i + 1}`).toEqual([0, false]);
      else if ('t' in n.lk) drumLocks++;
    }));
    expect(drumLocks).toBeGreaterThan(4);
    // Die Zuschläge der Datei wirken wirklich (sonst bewiese der Vergleich nichts): ohne sie andere Befehle.
    const ohne = JSON.parse(datei);
    const weg = (ts: { notes: ({ oct?: number; lk?: Record<string, number> } | null)[] }[]) => ts.forEach((t, i) => i > 7 && t.notes.forEach((n) => { if (n) { n.oct = 0; delete n.lk?.t; } }));
    weg(ohne.projekt.tracks); ohne.projekt.teile.forEach((x: { pat: never }) => x.pat && weg(x.pat));
    ablage.dateien.set('projekte/groovebox-projekt-1', JSON.stringify(ohne));
    const m2 = new Maschine({});
    m2.state = { ...m2.state, projects: [] };
    await new Speicherung(m2, ablage, new Maschine({}).state as Record<string, unknown>, (e) => { throw e; }).starten();
    expect(befehleAus(null, z(m2))).not.toEqual(befehleAus(null, z(m)));
  });
});
