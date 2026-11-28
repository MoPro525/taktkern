// Lauf 16, T1 · Mini-Noten (B45, Regeln M1–M5 der Funktionskarte „Mini-Noten (B45)“, Willi 2026-10-20; Vorbild Digitone).
// Klang und Zeitpunkte misst `engine/tests/mini_noten.rs`; hier: Regler, Anzeige, Befehl an den Motor und jeder Weg, auf
// dem Noten wandern (D1/D2: Kopieren, Teile, Rückgängig, Speichern, REC, Capture, ARP).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, klangWahl, type JsBefehl, type Zustand } from './musik';
import { type Ablage } from './projekt';
import { Speicherung } from './speicherung';
import { songBefehle, songKlaenge } from './testdaten/song-sicht';

type V = ReturnType<Maschine['renderVals']>;
type N = { toene: number[]; len: number; bruch?: number; gekuerzt?: boolean } | null;
const neu = () => new Maschine({ vorhoeren: () => {}, spielen: () => {}, loslassen: () => {} });
const z = (m: Maschine) => m.state as unknown as Zustand;
const v = (m: Maschine): V => m.renderVals();
const regler = (m: Maschine, label: string) => v(m).encs.find((e: { label: string }) => e.label === label)!;
const drehen = (m: Maschine, label: string, wert: number) => regler(m, label).change({ target: { value: String(wert) } });
const note = (m: Maschine, ti: number, i: number) => m.state.tracks[ti].notes[i] as N;
const zelle = (m: Maschine, i: number) => v(m).rows[Math.floor(i / 16)].groups[Math.floor((i % 16) / 4)].cells[i % 4];
const seite = (m: Maschine, s: 'NOTE' | 'TIMING') => v(m).onPageSlide({ target: { value: s === 'NOTE' ? '1' : '2' } });
type Step = Extract<JsBefehl, { art: 'step' }>;
function befehle(m: Maschine, tun: () => void): JsBefehl[] {
  const alt = z(m);
  tun();
  return befehleAus(alt, z(m));
}
const stepVon = (b: JsBefehl[], spur: number, index: number, teil?: number) =>
  b.find((x) => x.art === 'step' && x.spur === spur && x.index === index && (teil === undefined || x.teil === teil)) as Step | undefined;

/** Melodie-Spur 10 (Reed E-Piano), leer bis auf Note C4 auf Step 0, Cursor darauf, Seite NOTE. */
function melodie(m = neu()) {
  m.setState({ sel: 9, cursor: 0, view: 'spur' });
  m.updTrack(9, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
  m.putNote(9, 0, { toene: [60], len: 1, oct: 0, lk: {}, akk: null });
  seite(m, 'NOTE');
  return m;
}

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

describe('M1, M2 · Melodie: LÄNGE unter 1 ST', () => {
  it('1/8, 1/4, 1/2 ST: Anzeige, kurzer Strich im Raster, Befehl mit Länge 1 und Bruchteil; ab 1 ST wieder normal', () => {
    const m = melodie();
    expect(regler(m, 'LENGTH')).toMatchObject({ val: '1 STP', v: 3, min: 0, max: 34 });
    expect(zelle(m, 0).tb).toBe('auto');
    for (const [stufe, b] of [[0, 8], [1, 4], [2, 2]] as const) {
      const s = stepVon(befehle(m, () => drehen(m, 'LENGTH', stufe)), 9, 0)!;
      expect(s).toMatchObject({ laenge: 1, bruchteil: b, toene: [60] });
      expect(regler(m, 'LENGTH')).toMatchObject({ val: `1/${b} STP`, v: stufe });
      expect(note(m, 9, 0)).toMatchObject({ len: 1, bruch: b });
      expect(zelle(m, 0).tb).toBe(`max(1px, calc((100% - 4px) / ${b}))`);
      expect(zelle(m, 1).tickDisplay).toBe('none'); // belegt nur ihren Step
    }
    const s1 = stepVon(befehle(m, () => drehen(m, 'LENGTH', 3)), 9, 0)!;
    expect(s1.laenge).toBe(1);
    expect('bruchteil' in s1).toBe(false);
    expect(note(m, 9, 0)!.bruch).toBeUndefined();
    expect(regler(m, 'LENGTH').val).toBe('1 STP');
    expect(zelle(m, 0).tb).toBe('auto');
    expect(stepVon(befehle(m, () => drehen(m, 'LENGTH', 6)), 9, 0)).toMatchObject({ laenge: 4 });
    expect(regler(m, 'LENGTH').val).toBe('4 STP');
    expect(stepVon(befehle(m, () => drehen(m, 'LENGTH', 34)), 9, 0)).toMatchObject({ laenge: 32 });
  });

  it('Eine Länge ab 1 ST beendet die Mini-Länge (Halten + Rad, AKKORD-LÄNGE und jeder andere Längen-Setzer gehen über putNote)', () => {
    const m = melodie();
    drehen(m, 'LENGTH', 1);
    m.putNote(9, 0, { len: 3 });
    expect(note(m, 9, 0)).toMatchObject({ len: 3 });
    expect(note(m, 9, 0)!.bruch).toBeUndefined();
    // Andere Werte lassen sie stehen.
    drehen(m, 'LENGTH', 1);
    m.putNote(9, 0, { v: 90 });
    expect(note(m, 9, 0)).toMatchObject({ len: 1, bruch: 4, v: 90 });
  });
});

describe('M3 · Drums: dieselben drei Stufen unter 1 ST', () => {
  it('VOLL ganz links, dann 1/8, 1/4, 1/2 ST (gekürzt), dann 1 ST …; zurück auf VOLL ohne Bruchteil', () => {
    const m = neu();
    m.setState({ sel: 0, cursor: 0, view: 'spur' });
    seite(m, 'NOTE');
    expect(regler(m, 'LENGTH')).toMatchObject({ val: 'FULL', v: 0, min: 0, max: 35 });
    for (const [stufe, b] of [[1, 8], [2, 4], [3, 2]] as const) {
      expect(stepVon(befehle(m, () => drehen(m, 'LENGTH', stufe)), 0, 0)).toMatchObject({ laenge: 1, bruchteil: b, toene: [60] });
      expect(regler(m, 'LENGTH').val).toBe(`1/${b} STP`);
      expect(note(m, 0, 0)).toMatchObject({ len: 1, bruch: b, gekuerzt: true });
    }
    const s = stepVon(befehle(m, () => drehen(m, 'LENGTH', 4)), 0, 0)!;
    expect([s.laenge, 'bruchteil' in s, regler(m, 'LENGTH').val]).toEqual([1, false, '1 STP']);
    drehen(m, 'LENGTH', 2);
    const voll = stepVon(befehle(m, () => drehen(m, 'LENGTH', 0)), 0, 0)!;
    expect([voll.laenge, 'bruchteil' in voll, regler(m, 'LENGTH').val]).toEqual([0, false, 'FULL']);
    expect(note(m, 0, 0)!.bruch).toBeUndefined();
  });

  it('Ein Bruchteil auf einem VOLL klingenden Schlag (nur aus einer Datei denkbar) wird nicht geschickt', () => {
    const m = neu();
    m.putNote(0, 0, { len: 1, gekuerzt: false, bruch: 4 });
    const s = stepVon(befehleAus(null, z(m)), 0, 0)!;
    expect([s.laenge, 'bruchteil' in s]).toEqual([0, false]);    // Gegenprüfung B10 (z. B. Melodie-Mini-Note, deren Spur einen Drum-Klang bekommt): Raster und Regler zeigen, was
    // klingt — VOLL, kein kurzer Strich.
    m.setState({ sel: 0, cursor: 0, view: 'spur' });
    seite(m, 'NOTE');
    expect([regler(m, 'LENGTH').val, String(zelle(m, 0).tb ?? '')]).toEqual(['FULL', 'auto']);
  });
});

describe('M4 · MIKRO, RATCHET, GLIDE und ARP mit Mini-Noten', () => {
  it('MIKRO + 1/8 ST und RATCHET 4× + 1/8 ST gehen zusammen an den Motor', () => {
    const m = melodie();
    drehen(m, 'LENGTH', 0);
    seite(m, 'TIMING');
    expect(stepVon(befehle(m, () => drehen(m, 'MICRO', 30)), 9, 0)).toMatchObject({ laenge: 1, bruchteil: 8, mikro: 30 });
    expect(stepVon(befehle(m, () => drehen(m, 'RATCHET', 4)), 9, 0)).toMatchObject({ laenge: 1, bruchteil: 8, mikro: 30, ratchet: 4 });
    expect(note(m, 9, 0)).toMatchObject({ bruch: 8, rat: 4, mik: 30 });
  });

  it('GLIDE auf der Mini-Note geht mit; hinter einer Mini-Note zeigt das Raster keine Gleit-Schräge (es hält keine Stimme mehr)', () => {
    const m = melodie();
    m.putNote(9, 1, { toene: [64], len: 1, g: 6 });
    expect(zelle(m, 1).gDisplay).toBe('block');
    drehen(m, 'LENGTH', 1); // Note auf Step 0 wird 1/4 ST
    expect(zelle(m, 1).gDisplay).toBe('none');
    m.setState({ cursor: 1 });
    drehen(m, 'LENGTH', 2);
    expect(stepVon(befehleAus(null, z(m)), 9, 1)).toMatchObject({ gleiten: 6, bruchteil: 2 });
  });

  it('ARP-Spielart und Mini-Länge auf einem Step: beides im Befehl', () => {
    const m = melodie();
    m.putNote(9, 0, { toene: [60, 64, 67], art: 1, arpT: 2 });
    drehen(m, 'LENGTH', 2);
    expect(stepVon(befehleAus(null, z(m)), 9, 0)).toMatchObject({ toene: [60, 64, 67], spielart: 1, arpTempo: 2, laenge: 1, bruchteil: 2 });
  });
});

describe('M5 · Einspielen bleibt bei mindestens 1 Step', () => {
  const warten = () => new Promise((r) => setTimeout(r, 0));
  it('REC und Capture legen Noten ohne Mini-Länge an — auch dort, wo vorher eine Mini-Note lag (ERSETZEN)', async () => {
    const f = { lage: 0 };
    const m = new Maschine({ lage: () => Promise.resolve(f.lage), einstimmig: () => false, spielen: () => {} });
    m.setState({ sel: 8, playing: true, g: 0, recStart: 0, korr: 100, rec: true, recMode: 1 /* ERSETZEN */ });
    m.updTrack(8, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    m.putNote(8, 4, { toene: [45], len: 1, bruch: 8 });
    const pad = () => v(m).pads.find((p: { main: string; sub: string }) => p.main === 'A' && p.sub === '3')!;
    f.lage = 4;
    pad().down(); pad().up();
    f.lage = 9;
    pad().down(); pad().up();
    await warten();
    for (const i of [4, 9]) {
      expect(note(m, 8, i)).toMatchObject({ len: 1 });
      expect(note(m, 8, i)!.bruch).toBeUndefined();
    }
    // Capture (ohne REC): dieselben Noten-Objekte wie REC.
    const c = new Maschine({ lage: () => Promise.resolve(f.lage) });
    c.setState({ sel: 8, playing: true, rec: false, g: 0, korr: 50, recLen: 0 });
    c.updTrack(8, (t: { notes: unknown[] }) => { t.notes = Array(128).fill(null); });
    const padC = () => v(c).pads.find((p: { main: string; sub: string }) => p.main === 'C' && p.sub === '4')!;
    c.setState({ g: 4 });
    f.lage = 2;
    padC().down(); padC().up();
    await warten();
    c.setState({ g: 10 });
    c.capture();
    expect(note(c, 8, 2)).toMatchObject({ len: 1 });
    expect(note(c, 8, 2)!.bruch).toBeUndefined();
  });
});

describe('Mini-Länge wandert mit der Note (D1)', () => {
  it('TRACK KOPIEREN/PASTE, PART KOPIEREN/PASTE in einen neuen Teil, Rückgängig', () => {
    const m = melodie();
    m.geste(); drehen(m, 'LENGTH', 1);
    m.bearbeiten('COPY TRACK');
    m.setState({ sel: 10 });
    m.bearbeiten('PASTE TRACK');
    expect(note(m, 10, 0)).toMatchObject({ len: 1, bruch: 4 });
    m.bearbeiten('COPY PART'); m.bearbeiten('NEW PART'); m.bearbeiten('PASTE PART'); // T2/T3 (früher KOPIE DAHINTER)
    expect(m.state.teil).toBe(1);
    expect(note(m, 9, 0)).toMatchObject({ len: 1, bruch: 4 });
    expect(stepVon(befehleAus(null, z(m)), 9, 0, 1)).toMatchObject({ teil: 1, bruchteil: 4 });
    // Rückgängig nimmt eine Drehung zurück (eigene Maschine, damit nur diese Stufe zählt).
    const r = melodie();
    r.geste(); drehen(r, 'LENGTH', 2);
    r.geste(); drehen(r, 'LENGTH', 0);
    expect(note(r, 9, 0)).toMatchObject({ bruch: 8 });
    r.zurueck();
    expect(note(r, 9, 0)).toMatchObject({ len: 1, bruch: 2 });
    r.zurueck();
    expect(note(r, 9, 0)).toMatchObject({ len: 1, toene: [60] });
    expect(note(r, 9, 0)!.bruch).toBeUndefined();
  });

  it('Speichern und Laden behalten 1/2, 1/4, 1/8; ein anderer Wert aus einer Datei fällt weg (Note klingt 1 Step)', async () => {
    const ablage = new Speicher();
    const { m, s } = await gestartet(ablage);
    m.putNote(9, 0, { toene: [60], len: 1, bruch: 8 });
    m.putNote(9, 2, { toene: [62], len: 1, bruch: 2 });
    m.putNote(0, 1, { toene: [60], len: 1, bruch: 4, gekuerzt: true });
    await s.speichern();
    // Seit F12 liegt neben dem offenen Projekt der Demo-Beat in der Ablage: die Datei des offenen Projekts.
    const datei = [...ablage.dateien.entries()].find(([k]) => k === 'projekte/' + m.state.projId)!;
    const neuGeladen = await gestartet(ablage);
    expect(note(neuGeladen.m, 9, 0)).toMatchObject({ len: 1, bruch: 8 });
    expect(note(neuGeladen.m, 9, 2)).toMatchObject({ len: 1, bruch: 2 });
    expect(note(neuGeladen.m, 0, 1)).toMatchObject({ len: 1, bruch: 4, gekuerzt: true });
    expect(befehleAus(null, z(neuGeladen.m))).toEqual(befehleAus(null, z(m)));
    const kaputt = JSON.parse(datei[1]);
    kaputt.projekt.tracks[9].notes[0].bruch = 3;
    kaputt.projekt.tracks[9].notes[2].bruch = '4';
    ablage.dateien.set(datei[0], JSON.stringify(kaputt));
    const k = await gestartet(ablage);
    expect(note(k.m, 9, 0)!.bruch).toBeUndefined();
    expect(note(k.m, 9, 2)!.bruch).toBeUndefined();
    expect('bruchteil' in stepVon(befehleAus(null, z(k.m)), 9, 0)!).toBe(false);
  });
});

describe('Risiko-Gate · Projekt aus Build 19', () => {
  it('lädt mit denselben Motor-Befehlen und Klängen wie in Build 19 (Referenz am Tag v0.1.16-deploy geschrieben)', async () => {
    const ablage = new Speicher();
    ablage.dateien.set('projekte/groovebox-projekt-1', readFileSync(new URL('./testdaten/projekt-build19.json', import.meta.url), 'utf8'));
    ablage.dateien.set('geraet/zuletzt', JSON.stringify({ id: 'groovebox-projekt-1' }));
    const { m } = await gestartet(ablage);
    expect(m.state.projName).toBe('BUILD 19');
    const st = z(m);
    // Der WAV-Export dieser Befehle ist in `app/src-tauri/src/lib.rs` `bestand_build19_export_bitgleich` bitgleich geprüft.
    // T1: Einstellungen je Teil, für den Vergleich mit der alten Referenz je Spur gefaltet (jeder Teil gleich, sonst Fehler).
    // Seit 2026-10-25 neu geschrieben: Drum-Noten mit NOTE › OKTAVE klingen um die Oktave versetzt, sonst bitgleich.
    await expect(JSON.stringify({ befehle: songBefehle(befehleAus(null, st)), klaenge: songKlaenge(klangWahl(null, st), st.teile.length) }, null, 1)).toMatchFileSnapshot('./testdaten/build19-stand.json');
  });
});
