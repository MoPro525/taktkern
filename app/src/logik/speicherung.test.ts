// Lauf 4, T2 · Projekte behalten (G6, D8, S2) nach Willis Regeln 1–3 (2026-10-11), über die echte Bedienlogik
// bis in die Ablage und bis zu den Befehlen, die beim Klangmotor ankommen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, fnv1a, type JsBefehl, type Zustand } from './musik';
import { demoDatei } from './demo';
import { auszug, AUTO_SPEICHERN, DEMO_ID, einsetzen, FORMAT, projekteLesen, projektSchreiben, werkseinstellung, type Ablage } from './projekt';
import { SETUP_FORMAT, setupWerk } from './setup';
import { PAUSE_MS, Speicherung } from './speicherung';

type Z = Record<string, unknown>;

class Speicher implements Ablage {
  dateien = new Map<string, string>();
  constructor(von?: Speicher) { if (von) this.dateien = new Map(von.dateien); }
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
  projekt(id: string) {
    return JSON.parse(this.dateien.get(`projekte/${id}`) ?? 'null');
  }
}

/** Ablage eines Geräts, das schon benutzt wurde (F12: der allererste Start öffnet seit 2026-11-28 das leere FIRST BEAT
 * und stellt die Frage „TOUR“; die Tests des Speicherns brauchen ein Projekt mit Inhalt): der Demo-Beat als zuletzt
 * geöffnetes Projekt, die Frage war schon. Der echte Erststart steht unten in „F12 · erster Start“. */
const BENUTZT = new Speicher();
await projektSchreiben(BENUTZT, demoDatei(0), [], false);
await BENUTZT.schreiben('geraet', 'zuletzt', JSON.stringify({ id: DEMO_ID }));
await BENUTZT.schreiben('geraet', 'einstellungen', JSON.stringify({ tourStand: { gefragt: true, merk: 0 } }));

let zaehler = 0;
/** B59: Takes kopieren (am Gerät der Motor); `null` = ohne Motor. */
let takesKopieren: ((von: string, nach: string) => Promise<void>) | null = null;
/** PROJEKT › LÖSCHEN: Takes eines Projekts löschen (am Gerät der Motor); `null` = ohne Motor. */
function geraet(ablage = new Speicher(BENUTZT)) {
  let s: Speicherung | null = null;
  const m = new Maschine({
    vorhoeren: () => undefined, spielen: () => undefined, loslassen: () => undefined,
    speichern: () => void s?.speichern(),
    speichernAls: (name: string) => void s?.speichernAls(name, takesKopieren ?? undefined),
    laden: (p: { id?: string; name: string }) => void s?.laden(p),
    projektLoeschen: (p: { id?: string; name: string }) => void s?.loeschen(p),
    neueId: () => `p-test-${++zaehler}`,
    werk: () => werkseinstellung(new Maschine({}).state as Z),
  });
  m.state = { ...m.state, projects: [] };
  s = new Speicherung(m, ablage, new Maschine({}).state as Z, () => undefined);
  m.beiAenderung = () => s!.beobachten();
  return { m, s, ablage };
}
const v = (m: Maschine) => m.renderVals();
/** Lauf 11 (B27): Namenseingabe mit FERTIG beenden (SET geht eine Stelle weiter). */
const fertig = (m: Maschine) => (v(m) as { pads: { main: string; down: () => void }[] }).pads.find((p) => p.main === 'DONE')!.down();
/** PROJEKT-Liste: Eintrag wählen und SET (Lauf 9: ohne STIL). */
const [INTERPRET, SPEICHERN, SPEICHERN_ALS, LADEN, LOESCHEN, NEU] = [1, 2, 3, 4, 5, 6];
function projekt(m: Maschine, eintrag: number) {
  // Lauf 6: PROJEKT ist eine Stellung des ANSICHT-Schiebers.
  if (m.state.view !== 'projekt') v(m).onViewSlide({ target: { value: '3' } });
  if (m.state.overlay && m.state.overlay !== 'projekt') m.setState({ overlay: null });
  // Rad nur drehen, wenn nötig: Drehen setzt die NEU-Rückfrage zurück (wie am Gerät).
  if (m.state.projSel !== eintrag) v(m).onWheel({ target: { value: String(eintrag) } });
  v(m).toggle();
}
/** Namenseingabe: Text setzen (die Buchstaben am Rad prüft `projekt-und-setup.test.ts`) und FERTIG. */
const eingeben = (m: Maschine, wort: string) => {
  m.setState({ nameEd: { ...m.state.nameEd!, chars: (wort + ' '.repeat(12)).slice(0, 12).split('') } });
  fertig(m);
};
const fluss = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Regel 2 · App-Start', () => {
  it('ein benutztes Gerät öffnet sein zuletzt benutztes Projekt; die Frage TOUR kommt nicht noch einmal', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    expect(m.state.projId).toBe(DEMO_ID);
    expect(ablage.projekt(DEMO_ID).name).toBe('BEAT 01');
    expect(JSON.parse(ablage.dateien.get('geraet/zuletzt')!)).toEqual({ id: DEMO_ID });
    expect(m.state.projects).toEqual([{ id: DEMO_ID, name: 'BEAT 01', bpm: 90 }]);
    expect([m.state.tourFrage, m.state.tour]).toEqual([false, null]);
  });

  // F12 (Willi 2026-11-28): kein Demo-Beat mehr als erstes Projekt — der Rundgang baut den ersten Beat.
  it('F12 · erster Start: leeres FIRST BEAT bei 90 BPM in der Ansicht ALL, der Demo-Beat liegt unter LOAD, die Frage TOUR steht da', async () => {
    const { m, s, ablage } = geraet(new Speicher());
    await s.starten();
    await s.fertig();
    // C-Dur und Spur 6 gewählt: Der Rundgang lässt A-Moll wählen und das Rad zu 01 KICK drehen.
    expect(m.state).toMatchObject({ projName: 'FIRST BEAT', bpm: 90, view: 'alle', sel: 5, root: 0, scale: 1, playing: false, tourFrage: true, tour: null });
    expect(m.state.tracks.every((t) => t.len === 16 && !t.notes.some(Boolean))).toBe(true);
    expect(m.state.projId).not.toBe(DEMO_ID);
    // Beide Projekte liegen in der Ablage; „zuletzt“ ist das leere, der Demo-Beat steht in der Liste (LOAD).
    expect((m.state.projects as { name: string }[]).map((p) => p.name).sort()).toEqual(['BEAT 01', 'FIRST BEAT']);
    expect(ablage.projekt(DEMO_ID).name).toBe('BEAT 01');
    expect(JSON.parse(ablage.dateien.get('geraet/zuletzt')!)).toEqual({ id: m.state.projId });
    // Die Frage ist gemerkt: Nach dem Neustart kommt sie nicht wieder, FIRST BEAT ist offen.
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    await s.fertig();
    const neu = geraet(ablage);
    await neu.s.starten();
    expect(neu.m.state).toMatchObject({ projName: 'FIRST BEAT', tourFrage: false });
  });

  it('F12 · nach dem Update: ein Gerät mit Projekten, aber ohne gemerkte Frage, bekommt sie genau einmal; sein Projekt bleibt offen', async () => {
    const ablage = new Speicher(BENUTZT);
    ablage.dateien.delete('geraet/einstellungen');
    const { m, s } = geraet(ablage);
    await s.starten();
    expect(m.state).toMatchObject({ projName: 'BEAT 01', tourFrage: true });
    // Eine andere Bedienung lässt die Frage stehen (Willi 2026-11-28); DISMISS beendet sie, ein Hinweis nennt den Weg.
    m.setState({ cursor: 3 });
    expect(m.state.tourFrage).toBe(true);
    m.tourAblehnen();
    expect(m.state.tourFrage).toBe(false);
    expect(m.state.toast).toEqual({ l: 'TOUR LATER', v: 'SETUP › TOUR' });
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    await s.fertig();
    const neu = geraet(ablage);
    await neu.s.starten();
    expect(neu.m.state.tourFrage).toBe(false);
  });

  it('öffnet das zuletzt benutzte Projekt mit allen Noten, Längen und Klängen', async () => {
    const a = geraet();
    await a.s.starten();
    a.m.setState({ bpm: 123, projName: 'NACHT' });
    a.m.updTrack(9, (t) => { t.len = 48; });
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await a.s.fertig();

    const b = geraet(a.ablage);
    await b.s.starten();
    expect(b.m.state.bpm).toBe(123);
    expect(b.m.state.projName).toBe('NACHT');
    expect(b.m.state.tracks[9].len).toBe(48);
    expect(b.m.state.tracks).toEqual(a.m.state.tracks);
  });

  it('kaputte Datei: neues Projekt mit eigener Kennung, Meldung, kein Absturz, Datei bleibt liegen', async () => {
    const ablage = new Speicher(BENUTZT);
    ablage.dateien.set('projekte/p-kaputt', '{ das ist kein json');
    ablage.dateien.set('geraet/zuletzt', JSON.stringify({ id: 'p-kaputt' }));
    const { m, s } = geraet(ablage);
    await s.starten();
    expect(m.state.projId).not.toBe(DEMO_ID);
    expect(m.state.projId).not.toBe('p-kaputt');
    expect(m.state.toast).toEqual({ l: 'CAN\'T READ', v: 'NEW PROJECT' });
    expect(ablage.dateien.get('projekte/p-kaputt')).toBe('{ das ist kein json');
  });
});

describe('Regel 1 · Auto-Speichern', () => {
  it('ab Werk AN: eine Änderung landet nach der Pause in der Datei, nicht vorher', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    expect(m.state.setup[AUTO_SPEICHERN]).toBe(1);
    m.setState({ bpm: 140 });
    await vi.advanceTimersByTimeAsync(PAUSE_MS - 100);
    expect(ablage.projekt(DEMO_ID).bpm).toBe(90);
    await vi.advanceTimersByTimeAsync(100);
    await s.fertig();
    expect(ablage.projekt(DEMO_ID).bpm).toBe(140);
  });

  it('beim Drehen wird laufend gespeichert, nicht erst nach einer Ruhepause (iOS friert im Hintergrund ein)', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    for (let i = 0; i < 20; i++) {
      m.setState({ bpm: 100 + i });
      await vi.advanceTimersByTimeAsync(50);
    }
    // 20 Änderungen über 1 s: spätestens PAUSE_MS nach der ersten ist geschrieben, nicht erst nach der letzten.
    await s.fertig();
    expect(ablage.projekt(DEMO_ID).bpm).toBeGreaterThanOrEqual(115);
    expect(PAUSE_MS).toBeLessThanOrEqual(250);
  });

  it('Hintergrund: jetzt() schreibt sofort, ohne die Pause abzuwarten', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ bpm: 77 });
    await s.jetzt();
    expect(ablage.projekt(DEMO_ID).bpm).toBe(77);
  });

  it('AUTO-SPEICHERN AUS: Änderungen bleiben ungespeichert, die Einstellung selbst wird gemerkt', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    const setup = (m.state.setup as number[]).slice();
    setup[AUTO_SPEICHERN] = 0;
    m.setState({ setup });
    m.setState({ bpm: 150 });
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    await s.fertig();
    expect(ablage.projekt(DEMO_ID).bpm).toBe(90);
    expect(JSON.parse(ablage.dateien.get('geraet/einstellungen')!).setup[AUTO_SPEICHERN]).toBe(0);
  });

  it('Geräte-Datei mit anderem setupFormat: SETUP in Werkseinstellung, übrige Geräte-Felder bleiben; neu geschrieben mit setupFormat', async () => {
    const ablage = new Speicher(BENUTZT);
    ablage.dateien.set('geraet/einstellungen', JSON.stringify({ setup: [2, 1, 2, 3, 1, 1, 0, 0], master: 80 }));
    const { m, s } = geraet(ablage);
    await s.starten();
    expect(m.state.setup).toEqual(setupWerk());
    expect(m.state.master).toBe(80);
    m.setState({ master: 70 });
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    await s.fertig();
    expect(JSON.parse(ablage.dateien.get('geraet/einstellungen')!).setupFormat).toBe(SETUP_FORMAT);
  });

  it('Abspielen allein (Position, Cursor) schreibt nichts', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    const vorher = ablage.dateien.get(`projekte/${DEMO_ID}`);
    m.setState({ playing: true, g: 37, cursor: 5 });
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    await s.fertig();
    expect(ablage.dateien.get(`projekte/${DEMO_ID}`)).toBe(vorher);
  });
});

describe('Regel 3 · SPEICHERN, LADEN, NEU, NAME', () => {
  it('SPEICHERN schreibt sofort und meldet GESPEICHERT', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ bpm: 101 });
    projekt(m, SPEICHERN);
    await fluss();
    await s.fertig();
    expect(ablage.projekt(DEMO_ID).bpm).toBe(101);
    expect(m.state.toast).toEqual({ l: 'SAVED', v: 'BEAT 01' });
  });

  it('NEU: leere Spuren, eigene Kennung, eigener Chance-Seed; das alte Projekt bleibt erhalten', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ bpm: 111 }); // wartet noch auf die Pause
    const alt = m.state as unknown as Zustand;
    projekt(m, NEU);
    projekt(m, NEU); // zweimal = wirklich neu
    fertig(m); // Name übernehmen
    v(m).toggle(); // Tempo → fertig
    expect(m.state.projId).toMatch(/^p-test-/);
    expect((m.state.tracks as { notes: unknown[] }[]).every((t) => t.notes.every((n) => n === null))).toBe(true);
    const b = befehleAus(alt, m.state as unknown as Zustand);
    expect(b).toContainEqual({ art: 'seed', seed: fnv1a(String(m.state.projId)) });
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await s.fertig();
    expect(ablage.projekt(DEMO_ID).bpm).toBe(111); // Wartendes vom alten wurde vor dem Wechsel geschrieben
    expect(ablage.projekt(String(m.state.projId)).name).toBe(m.state.projName);
    expect((m.state.projects as unknown[]).length).toBe(2);
  });

  it('Lauf 6, G9: NEU = Werkseinstellung — nichts gemutet, ein Teil, 16 Steps, Regler neutral, keine Effekte/Demo-Reste', async () => {
    const { m, s } = geraet();
    await s.starten();
    m.updTrack(3, (t) => { t.chain = ['Airy Hats']; t.chainMenge = [70]; });
    m.setState({ solo: { 2: true }, latch: { 5: true } });
    projekt(m, NEU);
    projekt(m, NEU);
    fertig(m); // Name
    v(m).onWheel({ target: { value: '70' } }); // Tempo 130
    v(m).toggle(); // Tempo
    const st = m.state as Z;
    const spuren = st.tracks as Z[];
    expect(st.bpm).toBe(130);
    expect(st.projId).toMatch(/^p-test-/);
    expect(spuren.every((t) => t.len === 16 && (t.notes as unknown[]).every((n) => n === null))).toBe(true);
    expect(spuren.every((t) => JSON.stringify(t.knobs) === JSON.stringify({ FILTER: 50, DECAY: 100, SWING: 0, HALL: 0 }))).toBe(true);
    expect(spuren.every((t) => (t.chain as unknown[]).length === 0 && t.tf === 1)).toBe(true);
    expect(st.teile).toEqual([{ mute: {}, pat: null }]);
    expect(st).toMatchObject({ teil: 0, kette: false, akk: { vor: 2, inv: 0, lage: 1, st: 3, art: 0, arpT: 1 }, solo: {}, latch: {}, held: {} });
    // Klänge = Startbelegung
    expect(spuren.map((t) => t.sound)).toEqual(new Maschine({}).state.tracks.map((t) => t.sound));
  });

  it('Lauf 6, Prüfbefund 3: NEU setzt JEDES Projektfeld zurück — Tonart, Taktart, Metronom, Arp, REC, Cursor', async () => {
    const { m, s } = geraet();
    await s.starten();
    const frisch = new Maschine({}).state as Z;
    m.setState({ root: 2, scale: 3, meter: 2, metro: 10, korr: 20, recMode: 1, recLen: 8, cursor: 77, kitName: 'KIT BETON' });
    projekt(m, NEU);
    projekt(m, NEU);
    fertig(m);
    v(m).toggle();
    const st = m.state as Z;
    for (const f of ['root', 'scale', 'meter', 'metro', 'korr', 'recMode', 'recLen', 'kitName']) {
      expect([f, st[f]]).toEqual([f, frisch[f]]);
    }
    expect(st).toMatchObject({ cursor: 0 });
  });

  it('NEU (Willi 2026-10-29): Das Projekt steht, sobald der Name fertig ist — ohne SET im Tempo-Schritt; das Tempo danach gehört nur ihm', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    projekt(m, NEU);
    projekt(m, NEU);
    fertig(m); // Name fertig → Projekt angelegt, Tempo-Schritt im Display
    const neuId = m.state.projId as string;
    expect(neuId).not.toBe(DEMO_ID);
    expect(m.state.overlay).toBe('wizTempo');
    v(m).onViewSlide({ target: { value: '1' } }); // Tempo-Schritt nicht bestätigt, gleich weiter zur Spur
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await s.fertig();
    expect(ablage.projekt(neuId)).toMatchObject({ bpm: 90 });
    expect((m.state.projects as unknown as { id: string }[]).some((p) => p.id === neuId)).toBe(true);
    // Tempo-Schritt mit anderem Tempo: landet im neuen Projekt, das alte behält seins.
    projekt(m, NEU);
    projekt(m, NEU);
    fertig(m);
    const zweitId = m.state.projId as string;
    v(m).onWheel({ target: { value: '70' } });
    expect(m.state.bpm).toBe(130);
    v(m).toggle(); // SET schließt den Schritt
    expect(m.state.overlay).toBe(null);
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await s.fertig();
    expect([ablage.projekt(zweitId), ablage.projekt(neuId)]).toMatchObject([{ bpm: 130 }, { bpm: 90 }]);
  });

  it('NEU abgebrochen in der Namenseingabe (ANSICHT): kein neues Projekt, das alte bleibt', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    projekt(m, NEU);
    projekt(m, NEU); // → Namenseingabe
    v(m).onViewSlide({ target: { value: '1' } }); // ANSICHT-Schieber auf ALLE = Abbruch
    expect(m.state.projId).toBe(DEMO_ID);
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await s.fertig();
    expect(ablage.projekt(DEMO_ID)).toMatchObject({ bpm: 90 });
  });

  it('LADEN: Liste lädt das Projekt mit Noten; das laufende Stück stoppt', async () => {
    const { m, s } = geraet();
    await s.starten();
    const demoNoten = m.state.tracks;
    projekt(m, NEU);
    projekt(m, NEU);
    fertig(m);
    v(m).toggle();
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await s.fertig();
    m.setState({ playing: true, overlay: null });
    // Lauf 6: LADEN über die Liste (Rad + SET), Projekt-Pads gibt es nicht mehr.
    projekt(m, LADEN);
    // Das Rad zählt die feste erste Zeile „‹ BACK“ mit (Rückweg aus Listen, Willi 2026-11-27).
    v(m).onWheel({ target: { value: String((m.state.projects as { name: string }[]).findIndex((p) => p.name === 'BEAT 01') + 1) } });
    v(m).toggle();
    await fluss();
    await s.fertig();
    expect(m.state.projId).toBe(DEMO_ID);
    expect(m.state.tracks).toEqual(demoNoten);
    expect(m.state.playing).toBe(false);
    expect(m.state.toast).toEqual({ l: 'LOADED', v: 'BEAT 01' });
  });

  it('Umbenennen ändert den Chance-Seed nicht (Klang bleibt)', async () => {
    const { m, s } = geraet();
    await s.starten();
    const alt = m.state as unknown as Zustand;
    m.setState({ projName: 'ANDERS' });
    expect(befehleAus(alt, m.state as unknown as Zustand).filter((b: JsBefehl) => b.art === 'seed')).toEqual([]);
  });

  it('SPEICHERN mit gleichem Namen überschreibt erst nach Nachfrage (Lauf 11, B26): dann bleibt eine Datei mit diesem Namen', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ projId: 'p-zweites', projName: 'BEAT 01', bpm: 99 });
    projekt(m, SPEICHERN);
    await fluss();
    await s.fertig();
    // Erstes SET: Nachfrage, das andere „BEAT 01“ bleibt.
    expect(m.state.toast).toEqual({ l: 'REPLACE BEAT 01?', v: 'PRESS SET AGAIN' });
    expect(ablage.projekt(DEMO_ID)).not.toBeNull();
    projekt(m, SPEICHERN);
    await fluss();
    await s.fertig();
    const namen = [...ablage.dateien.entries()]
      .filter(([k]) => k.startsWith('projekte/'))
      .map(([, d]) => JSON.parse(d).name);
    expect(namen).toEqual(['BEAT 01']);
    expect(ablage.projekt('p-zweites').bpm).toBe(99);
    expect(m.state.projects).toEqual([{ id: 'p-zweites', name: 'BEAT 01', bpm: 99 }]);
  });

  it('Prüfbefund 1: Auto-Speichern löscht nie ein anderes Projekt, auch nicht bei gleichem Namen (Umbenennen, NEU)', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ projId: 'p-zweites', projName: 'BEAT 01' }); // z. B. umbenannt oder gleicher NEU-Vorschlag
    await s.jetzt();
    expect(ablage.projekt(DEMO_ID)).not.toBeNull();
    expect(ablage.projekt('p-zweites')).not.toBeNull();
    expect((m.state.projects as unknown[]).length).toBe(2);
  });

  it('Abschluss-Prüfung Lauf 9: LADEN setzt den Cursor an den Anfang (sonst hinter dem Ende einer 3/4-Spur)', async () => {
    const { m, s } = geraet();
    await s.starten();
    m.setState({ cursor: 120 });
    await s.laden({ id: DEMO_ID, name: 'BEAT 01' });
    expect(m.state.cursor).toBe(0);
  });

  it('Lauf 5: LADEN und NEU lösen gehaltene und eingerastete PUNCH-IN-Effekte', async () => {
    const { m, s } = geraet();
    await s.starten();
    m.setState({ held: { 2: true }, latch: { 13: true } });
    await s.laden({ id: DEMO_ID, name: 'BEAT 01' });
    expect(m.state.held).toEqual({});
    expect(m.state.latch).toEqual({});
    m.setState({ latch: { 13: true } });
    projekt(m, NEU);
    projekt(m, NEU);
    fertig(m);
    v(m).toggle();
    expect(m.state.latch).toEqual({});
  });

  it('Lauf 8, B4: LADEN (auch dasselbe Projekt) und NEU beginnen einen leeren Verlauf; der Assistent-Abbruch legt keine Stufe an', async () => {
    const { m, s } = geraet();
    await s.starten();
    const zurueck = () => {
      m.geste();
      m.setState({ shift: true });
      m.zurueck();
      m.setState({ shift: false });
    };
    m.geste();
    m.setState({ cursor: 3 });
    v(m).toggle(); // Note setzen
    await s.jetzt();
    await s.laden({ id: DEMO_ID, name: 'BEAT 01' });
    zurueck();
    expect(m.state.toast).toEqual({ l: 'HISTORY EMPTY', v: 'NOTHING TO UNDO' });
    // NEU-Namenseingabe: Abbruch legt keine Stufe an.
    m.geste();
    projekt(m, NEU);
    projekt(m, NEU); // → Namenseingabe
    m.geste();
    v(m).onWheel({ target: { value: '3' } }); // Buchstabe drehen
    m.geste();
    m.setState({ overlay: null, nameEd: null }); // Abbruch (wie eine Funktionstaste)
    expect(m.state.bpm).toBe(90);
    zurueck();
    expect(m.state.toast).toEqual({ l: 'HISTORY EMPTY', v: 'NOTHING TO UNDO' });
    // NEU bis zum Ende: neues Projekt, leerer Verlauf.
    m.setState({ view: 'spur', overlay: null, newConfirm: false });
    m.geste();
    v(m).toggle(); // SET im Sequencer: Note setzen (eine Stufe im alten Projekt)
    projekt(m, NEU);
    projekt(m, NEU);
    fertig(m);
    v(m).toggle();
    expect(m.state.projId).toMatch(/^p-test-/);
    zurueck();
    expect(m.state.toast).toEqual({ l: 'HISTORY EMPTY', v: 'NOTHING TO UNDO' });
  });
});

describe('Prüfbefunde 2, 3, 8 · Start und Ablage', () => {
  it('kaputte zuletzt-Datei: das Ersatzprojekt überschreibt den bearbeiteten Demo-Beat nicht', async () => {
    const a = geraet();
    await a.s.starten();
    a.m.setState({ bpm: 133 });
    await a.s.jetzt();
    a.ablage.dateien.set('projekte/p-kaputt', '{ kaputt');
    a.ablage.dateien.set('geraet/zuletzt', JSON.stringify({ id: 'p-kaputt' }));
    const b = geraet(a.ablage);
    await b.s.starten();
    await b.s.fertig();
    expect(b.ablage.projekt(DEMO_ID).bpm).toBe(133);
    expect(b.m.state.projId).not.toBe(DEMO_ID);
  });

  it('unlesbarer zuletzt-Zeiger: das jüngste Projekt wird geöffnet, nichts überschrieben', async () => {
    const a = geraet();
    await a.s.starten();
    a.m.setState({ bpm: 121 });
    await a.s.jetzt();
    a.ablage.dateien.set('geraet/zuletzt', 'kein json');
    const b = geraet(a.ablage);
    await b.s.starten();
    await b.s.fertig();
    expect(b.m.state.projId).toBe(DEMO_ID);
    expect(b.m.state.bpm).toBe(121);
  });

  it('gültiges JSON mit falschen Typen (teile: null): Standardwerte, kein Absturz beim Zeichnen', async () => {
    const ablage = new Speicher(BENUTZT);
    const d = auszug(new Maschine({}).state as Z);
    (d.projekt as Z).teile = null;
    (d.projekt as Z).bpm = 'schnell';
    (d.projekt as Z).teil = 'x';
    ablage.dateien.set(`projekte/${d.id}`, JSON.stringify(d));
    ablage.dateien.set('geraet/zuletzt', JSON.stringify({ id: d.id }));
    const { m, s } = geraet(ablage);
    await s.starten();
    // Das Projekt selbst wird geöffnet (Noten bleiben), nur die unbrauchbaren Felder bekommen Standardwerte.
    expect(m.state.projId).toBe(d.id);
    expect(Array.isArray(m.state.teile)).toBe(true);
    expect(m.state.bpm).toBe(90);
    expect(() => v(m)).not.toThrow();
  });

  it('wirft das Zeichnen nach dem Einsetzen trotzdem: alter Zustand bleibt, Meldung NICHT LESBAR', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    const vorher = m.state.tracks;
    const d = auszug(m.state as Z);
    d.id = 'p-boes';
    ablage.dateien.set('projekte/p-boes', JSON.stringify(d));
    const echt = m.renderVals.bind(m);
    (m as unknown as { renderVals: () => unknown }).renderVals = () => { throw new Error('Probe'); };
    await s.laden({ id: 'p-boes', name: 'BOES' });
    (m as unknown as { renderVals: () => unknown }).renderVals = echt;
    expect(m.state.projId).toBe(DEMO_ID);
    expect(m.state.tracks).toBe(vorher);
    expect(m.state.toast).toEqual({ l: 'CAN\'T READ', v: 'BOES' });
  });

  it('Master-Regler: viele Rasten, wenige Schreibvorgänge', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    let n = 0;
    const schreiben = ablage.schreiben.bind(ablage);
    ablage.schreiben = async (b: string, name: string, inhalt: string) => {
      if (name === 'einstellungen') n++;
      return schreiben(b, name, inhalt);
    };
    for (let i = 0; i < 30; i++) {
      m.setState({ master: 40 + i });
      await vi.advanceTimersByTimeAsync(10);
    }
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await s.fertig();
    expect(n).toBeLessThanOrEqual(3);
    expect(JSON.parse(ablage.dateien.get('geraet/einstellungen')!).master).toBe(69);
  });
});

describe('Risiko-Gate · ein gespeichertes Projekt klingt nach dem Laden gleich', () => {
  it('verändertes Stück: Befehle an den Motor nach Speichern + Laden sind dieselben; Demo-Seed wie seit Lauf 1', () => {
    const m = new Maschine({});
    // Ein verändertes Stück (sonst wäre die Vorlage selbst schon gleich, FEHLER.md Nr. 46).
    m.updTrack(9, (t) => { t.len = 48; t.knobs = { ...(t.knobs as Z), SWING: 30 }; t.vol = 55; t.tf = 2; });
    m.updTrack(12, (t) => { t.sound = m.state.tracks[8].sound; });
    m.putNote(9, 40, { toene: [53], len: 3, g: 4, v: 90, prob: 60, oct: 1 });
    m.setState({ bpm: 133, projId: 'p-anders', kette: true, ...m.teilPatch(1) }); // Lauf 9: Teilwechsel tauscht die Muster
    const vorlage = new Maschine({}).state as Z;
    const geladen = { ...vorlage, ...einsetzen(vorlage, JSON.stringify(auszug(m.state as Z))) };
    const vorher = befehleAus(null, m.state as unknown as Zustand);
    expect(befehleAus(null, geladen as unknown as Zustand)).toEqual(vorher);
    expect(befehleAus(null, vorlage as unknown as Zustand)).not.toEqual(vorher);
    expect(vorher).toContainEqual({ art: 'seed', seed: fnv1a('p-anders') });
    expect(befehleAus(null, vorlage as unknown as Zustand)).toContainEqual({ art: 'seed', seed: fnv1a('groovebox-projekt-1') });
  });

  it('fehlende Felder bekommen Standardwerte, Noten ihre Grundwerte', () => {
    const vorlage = new Maschine({}).state as Z;
    const alt = { format: FORMAT, id: 'p-alt', projekt: { projName: 'ALT', tracks: [{ len: 64, notes: [{ toene: [50], len: 2 }] }] } };
    const teil = einsetzen(vorlage, JSON.stringify(alt));
    const t0 = (teil.tracks as Z[])[0];
    expect(teil.bpm).toBe(vorlage.bpm);
    expect(t0.len).toBe(64);
    expect(t0.sound).toBe((vorlage.tracks as Z[])[0].sound);
    expect((t0.notes as Z[])[0]).toMatchObject({ toene: [50], len: 2, v: 100, prob: 100, rat: 1, cond: 0, lk: {} });
    expect((t0.notes as unknown[]).length).toBe(128);
    // Eine Spur, die in der Datei fehlt, bleibt leer (Klang der Werkseinstellung, keine Noten des Demo-Beats).
    const t5 = (teil.tracks as Z[])[5], v5 = (vorlage.tracks as Z[])[5];
    expect([t5.sound, t5.vol, t5.len]).toEqual([v5.sound, v5.vol, 16]);
    expect((t5.notes as unknown[]).every((n) => n === null)).toBe(true);
    expect((t5.notes as unknown[]).length).toBe(128);
    expect(t5.chain).toEqual([]);
  });

  it('Zahlen aus einer beschädigten Datei: im Bereich der Regler, Unlesbares wird zum Standardwert, nichts wird zur Nicht-Zahl', () => {
    const vorlage = new Maschine({}).state as Z;
    const d = auszug(vorlage);
    const spuren = (d.projekt.tracks as Z[]).map((t) => ({ ...t }));
    spuren[0] = { ...spuren[0], vol: 'laut', tf: -1, knobs: { FILTER: 'x', DECAY: 250, SWING: null, HALL: -5 }, pan: 'links' };
    spuren[1] = { ...spuren[1], vol: 900, tf: 7, sound: 42, notes: [{ toene: [60], len: 'lang', g: 99, v: 0, prob: -3, rat: 9, mik: 'früh', oct: 99 }] };
    spuren[2] = 'kaputt' as unknown as Z;
    const p = { ...d.projekt, tracks: spuren, bpm: 9000, root: 40, scale: -2, gswing: 500, metro: -1, recLen: 9, korr: 101, recMode: 5, drumKleber: 300, kleberMerk: -1 };
    const teil = einsetzen(vorlage, JSON.stringify({ ...d, projekt: p }));
    expect([teil.bpm, teil.root, teil.scale, teil.gswing, teil.metro, teil.recLen, teil.korr, teil.recMode, teil.drumKleber, teil.kleberMerk])
      .toEqual([400, 11, 0, 100, 0, 5, 100, 1, 100, 0]);
    const [t0, t1, t2] = teil.tracks as Z[], v = vorlage.tracks as Z[];
    expect([t0.vol, t0.tf, t0.pan]).toEqual([v[0].vol, 0, 0]);
    expect(t0.knobs).toEqual({ ...(v[0].knobs as Z), FILTER: (v[0].knobs as Z).FILTER, DECAY: 100, SWING: (v[0].knobs as Z).SWING, HALL: 0 });
    expect([t1.vol, t1.tf, t1.sound]).toEqual([100, 2, v[1].sound]);
    expect((t1.notes as Z[])[0]).toMatchObject({ len: 1, g: 10, v: 1, prob: 0, rat: 4, mik: 0, oct: 10 });
    expect((t2.notes as unknown[]).every((n) => n === null)).toBe(true);
    // Was der Motor bekommt, enthält keine Nicht-Zahl (sie würde in JSON zu `null`, und der Motor könnte den Befehl nicht lesen).
    const befehle = befehleAus(null, { ...vorlage, ...teil } as unknown as Zustand);
    const zahlen = (x: unknown): number[] => (typeof x === 'number' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(zahlen) : []);
    expect(befehle.flatMap(zahlen).every(Number.isFinite)).toBe(true);
    expect(JSON.stringify(befehle)).not.toContain('null,"');
  });

  it('gültige Werte bleiben beim Laden unverändert (das Prüfen der Bereiche verschiebt nichts)', () => {
    const m = new Maschine({});
    m.updTrack(3, (t) => { t.vol = 0; t.tf = 0; t.knobs = { FILTER: 0, DECAY: 100, SWING: 100, HALL: 100 }; t.pan = -50; });
    m.putNote(9, 4, { toene: [53], len: 64, g: 10, v: 127, prob: 0, oct: -2, rat: 4, mik: -50 });
    m.putNote(0, 2, { toene: [45], len: 1, g: 0, v: 1, prob: 100, oct: 2, rat: 1, mik: 50 });
    m.setState({ bpm: 299, root: 11, scale: 3, gswing: 60, metro: 100, recLen: 0, korr: 0, recMode: 1, drumKleber: 100, kleberMerk: 37 });
    const vorlage = new Maschine({}).state as Z;
    const geladen = einsetzen(vorlage, JSON.stringify(auszug(m.state as Z)));
    for (const f of ['bpm', 'root', 'scale', 'gswing', 'metro', 'recLen', 'korr', 'recMode', 'drumKleber', 'kleberMerk']) expect([f, geladen[f]]).toEqual([f, (m.state as Z)[f]]);
    expect((geladen.tracks as Z[])[3]).toMatchObject({ vol: 0, tf: 0, knobs: { FILTER: 0, DECAY: 100, SWING: 100, HALL: 100 }, pan: -50 });
    const note = (z: Z, spur: number, step: number) => ((z.tracks as Z[])[spur].notes as Z[])[step];
    expect(note(geladen, 9, 4)).toEqual(note(m.state as Z, 9, 4));
    expect(note(geladen, 0, 2)).toEqual(note(m.state as Z, 0, 2));
    expect(note(geladen, 0, 2)).toMatchObject({ v: 1, oct: 2, mik: 50 });
  });

  it('Lauf 9, T5: Töne eines Steps aus der Datei — ganzzahlig 0–127, aufsteigend, ohne Doppelte, höchstens 8; ohne gültigen Ton A2', () => {
    const vorlage = new Maschine({}).state as Z;
    const noten = [{ toene: [64, 200, 'x', 60, 60, 59.6], len: 1, cond: 7 }, { toene: 'C', len: 1 }, { toene: Array.from({ length: 12 }, (_, i) => 40 + i), len: 1 }];
    const teil = einsetzen(vorlage, JSON.stringify({ format: FORMAT, id: 'p', projekt: { tracks: [{ len: 16, notes: noten }] } }));
    const n = (teil.tracks as Z[])[0].notes as Z[];
    expect(n[0].toene).toEqual([60, 64, 127]);
    expect(n[0].cond).toBe(2); // BEDINGUNG nur 0–2 (Gegenprüfung Lauf 9, Befund 5)
    expect(n[1].toene).toEqual([45]);
    expect(n[2].toene).toEqual([40, 41, 42, 43, 44, 45, 46, 47]);
  });

  it('Lauf 10 (B24): gespeicherte Spurnamen und -arten (bis Build 12) fallen beim Laden weg — Name und Art folgen dem Klang', () => {
    const vorlage = new Maschine({}).state as Z;
    const bass = (vorlage.tracks as Z[])[8].sound;
    const teil = einsetzen(vorlage, JSON.stringify({ format: FORMAT, id: 'p', projekt: { tracks: [{}, {}, {}, {}, {}, { name: 'TOM', type: 'drum', sound: bass, len: 16, notes: [] }] } }));
    const t = (teil.tracks as Z[])[5];
    expect('name' in t || 'type' in t).toBe(false);
    const m = new Maschine({});
    m.setState(teil);
    expect([m.spurName(5), m.spurArt(5)]).toEqual(['SYNTH BASS', 'melodie']);
  });

  it('unbekannte Presets (MEHR RAUM, WÄRMER) fallen beim Laden weg, echte Presets bleiben mit Menge', () => {
    const vorlage = new Maschine({}).state as Z;
    const d = auszug(vorlage);
    const spuren = (d.projekt.tracks as Z[]).map((t) => ({ ...t }));
    spuren[8] = { ...spuren[8], chain: ['MORE SPACE', 'WARMER'], chainMenge: undefined };
    spuren[0] = { ...spuren[0], chain: ['Fatter Kick', 'Quatsch'], chainMenge: [40, 70] };
    d.projekt.tracks = spuren;
    const teil = einsetzen(vorlage, JSON.stringify(d));
    expect((teil.tracks as Z[])[8].chain).toEqual([]);
    expect((teil.tracks as Z[])[0]).toMatchObject({ chain: ['Fatter Kick'], chainMenge: [40] });
  });

  it('keine Projektdatei: einsetzen wirft (der Aufrufer fällt auf ein neues Projekt zurück)', () => {
    const vorlage = new Maschine({}).state as Z;
    expect(() => einsetzen(vorlage, '[]')).toThrow();
    expect(() => einsetzen(vorlage, '{"projekt":{}}')).toThrow();
  });
});

describe('Lauf 9, T2 · Teile im Speicherformat (FORMAT 3)', () => {
  it('Projekt mit anderem Format (z. B. Szenen aus Build 11): einsetzen wirft, die Projektliste bietet es nicht an, die Datei bleibt liegen', async () => {
    const vorlage = new Maschine({}).state as Z;
    const alt = { ...auszug(vorlage), id: 'p-alt', name: 'ALT', format: FORMAT - 1 };
    expect(FORMAT).toBe(3);
    expect(() => einsetzen(vorlage, JSON.stringify(alt))).toThrow();
    const ablage = new Speicher();
    ablage.dateien.set('projekte/p-alt', JSON.stringify(alt));
    ablage.dateien.set('projekte/p-neu', JSON.stringify({ ...alt, id: 'p-neu', name: 'NEW', format: FORMAT }));
    expect((await projekteLesen(ablage)).map((k) => k.id)).toEqual(['p-neu']);
    expect(ablage.dateien.has('projekte/p-alt')).toBe(true);
  });

  it('Teile mit eigenen Mustern und Stummschaltung überstehen Speichern + Laden; Befehle an den Motor gleich', () => {
    const m = new Maschine({});
    m.setState(m.teilPatch(1));
    m.putNote(8, 3, { toene: [52], len: 5 });
    m.updTrack(8, (t) => { t.len = 20; });
    m.setState({ ...m.teilPatch(0), kette: true });
    const vorlage = new Maschine({}).state as Z;
    const text = JSON.stringify(auszug(m.state as Z));
    expect(JSON.parse(text).format).toBe(3);
    const geladen = { ...vorlage, ...einsetzen(vorlage, text) };
    expect(befehleAus(null, geladen as unknown as Zustand)).toEqual(befehleAus(null, m.state as unknown as Zustand));
    const teile = geladen.teile as Z[];
    expect(teile.length).toBe(2);
    expect(((teile[1].pat as Z[])[8] as Z).len).toBe(20);
    expect(teile[1].mute).toEqual(m.state.teile[1].mute);
    expect(geladen.kette).toBe(true);
  });

  it('kaputtes Teil-Muster fällt auf das Spurmuster zurück, kein Absturz; mehr als 16 Teile = Standard', () => {
    const vorlage = new Maschine({}).state as Z;
    const d = auszug(vorlage);
    (d.projekt.teile as Z[])[1] = { mute: 'x', pat: [{ notes: 'x' }] };
    const teil = einsetzen(vorlage, JSON.stringify(d));
    const tl = teil.teile as Z[];
    expect((tl[1].pat as Z[]).length).toBe(16);
    // Eine kaputte Stumm-Maske macht die Teile-Liste ungültig: es gelten die Teile der Vorlage.
    expect(tl[1].mute).toEqual((vorlage.teile as Z[])[1].mute);
    const m = new Maschine({});
    m.state = { ...m.state, ...teil };
    expect(() => m.renderVals()).not.toThrow();
    (d.projekt as Z).teile = Array(17).fill({ mute: {} });
    expect((einsetzen(vorlage, JSON.stringify(d)).teile as Z[]).length).toBe(2); // Demo-Vorlage
  });

  it('Prüfbefund 7 (Lauf 7): Kommazahlen aus Dateien werden ganzzahlig; Befehle nur mit ganzen Zahlen', () => {
    const vorlage = new Maschine({}).state as Z;
    const d = auszug(vorlage);
    (d.projekt.teile as Z[])[1] = { mute: {}, pat: Array(16).fill({ notes: [{ toene: [48], len: 2.5, v: 99.7 }], len: 2.5 }) };
    (d.projekt as Z).teil = 0.7;
    const teil = { ...vorlage, ...einsetzen(vorlage, JSON.stringify(d)) };
    expect(teil.teil).toBe(1);
    const b = befehleAus(null, teil as unknown as Zustand);
    for (const x of b) for (const [k, w] of Object.entries(x)) if (typeof w === 'number' && k !== 'bpm' && k !== 'anteil' && k !== 'wert' && k !== 'menge' && k !== 'seed' && k !== 'pegel' && !(x.art === 'form' && ['kornGroesse', 'tonZeit', 'tonKurve'].includes(k)) /* Lauf 13: aus ganzen FORMEN-Werten umgerechnete Zeiten/Anteile */) expect(Number.isInteger(w), `${x.art}.${k} = ${w}`).toBe(true);
  });
});


describe('Lauf 10, T8 · Bedienzustand nach dem Neustart (B18)', () => {
  it('Spur, Pad-Funktion samt SHIFT, Ansicht, Seite, Cursor, Teil und die Seiten je Funktion sind nach dem Neustart wieder da', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ sel: 11, padMode: 'formen', shift: true, view: 'alle', page: 'lock', cursor: 50, seiten: { spiel: 'timing' } });
    // Teil 2 wählen (gehört zum Projekt).
    m.setState(m.teilPatch(1));
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    await s.fertig();
    const neu = geraet(ablage);
    await neu.s.starten();
    expect(neu.m.state).toMatchObject({ sel: 11, padMode: 'formen', shift: true, view: 'alle', page: 'lock', cursor: 50, teil: 1, seiten: { spiel: 'timing' } });
  });

  it('nach dem Start sind Listen, Nachfragen und die Namenseingabe zu — auch wenn sie beim Beenden offen waren', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ padMode: 'sound', overlay: 'samples', nameEd: { chars: 'AB'.split(''), pos: 1, mode: 'kit' }, teilFrage: true, formFrage: true, newConfirm: true });
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2);
    await s.fertig();
    const neu = geraet(ablage);
    await neu.s.starten();
    expect(neu.m.state).toMatchObject({ padMode: 'sound', overlay: null, nameEd: null, teilFrage: false, formFrage: false, newConfirm: false });
    expect(neu.m.renderVals().showList).toBe(false); // die SOUND-Liste öffnet erst die Taste
  });

  it('ungültige Werte werden begrenzt: Cursor hinter dem Spurende, fehlender Teil, unbekannte Funktion, Ansicht, Seite', async () => {
    const ablage = new Speicher(BENUTZT);
    const { s: s0, m: m0 } = geraet(ablage);
    await s0.starten();
    await s0.fertig();
    // Bedien-Datei von Hand verbiegen: Spur 1 hat 16 Steps, Cursor 120; Teil 9 gibt es nicht (Demo: 2 Teile).
    ablage.dateien.set('geraet/bedienung', JSON.stringify({ sel: 0, padMode: 'gibtsnicht', shift: true, view: 'wo', page: 'x', cursor: 120, seiten: { spiel: 'nix', kaputt: 'note', stumm: 'note' } }));
    const p = ablage.projekt(m0.state.projId as string);
    p.projekt.teil = 9;
    ablage.dateien.set(`projekte/${m0.state.projId}`, JSON.stringify(p));
    const neu = geraet(ablage);
    await neu.s.starten();
    // Demo-Beat (demo.ts): Spur 1 hat 32 Steps, das Projekt vier Teile.
    expect(neu.m.state).toMatchObject({ sel: 0, padMode: 'spiel', shift: false, view: 'spur', page: 'klang', cursor: 31, teil: 3, seiten: { stumm: 'note' } });
    expect(() => neu.m.renderVals()).not.toThrow();
    // Unlesbarer Bedienzustand: Grundstellung, kein Absturz.
    ablage.dateien.set('geraet/bedienung', 'kaputt{');
    const n2 = geraet(ablage);
    await n2.s.starten();
    expect(n2.m.state).toMatchObject({ padMode: 'spiel', view: 'spur' });
  });
});

describe('Lauf 10 · Abschluss-Prüfung (Befunde 5, 11)', () => {
  it('Befund 5: Cursor-Schritte schreiben nur die kleine Bedien-Datei, nicht die Geräte-Datei mit Kits und Klängen', async () => {
    const ablage = new Speicher(BENUTZT);
    let einstellungen = 0, bedienung = 0;
    const schreiben = ablage.schreiben.bind(ablage);
    ablage.schreiben = async (b: string, n: string, inhalt: string) => { if (n === 'einstellungen') einstellungen++; if (n === 'bedienung') bedienung++; return schreiben(b, n, inhalt); };
    const { m, s } = geraet(ablage);
    await s.starten();
    const [e0, b0] = [einstellungen, bedienung];
    for (let i = 0; i < 5; i++) { m.setState({ cursor: 10 + i }); await vi.advanceTimersByTimeAsync(PAUSE_MS * 2); }
    await s.fertig();
    expect([einstellungen - e0, bedienung - b0]).toEqual([0, 5]);
    expect(JSON.parse(ablage.dateien.get('geraet/bedienung')!)).not.toHaveProperty('shift');
  });

  it('Befund 11: wirft das Zeichnen mit dem eingesetzten Bedienzustand, startet die App mit der Grundstellung der Bedienung', async () => {
    const ablage = new Speicher(BENUTZT);
    ablage.dateien.set('geraet/bedienung', JSON.stringify({ padMode: 'formen' }));
    const { m, s } = geraet(ablage);
    const echt = m.renderVals.bind(m);
    let wurf = true;
    m.renderVals = () => { if (wurf && m.state.padMode === 'formen') { wurf = false; throw new Error('Probe'); } return echt(); };
    await s.starten();
    expect(m.state.padMode).toBe('spiel');
  });
});

describe('Lauf 11, T2 · Projekte ersetzen nur nach Nachfrage (B26)', () => {
  it('die Nachfrage endet mit Rad, Ansicht und Funktionswechsel; danach löscht ein einzelnes SPEICHERN nichts (FEHLER 83)', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ projId: 'p-zweites', projName: 'BEAT 01', bpm: 99 });
    await vi.advanceTimersByTimeAsync(PAUSE_MS * 2); await s.fertig(); await fluss();
    const abbrechen: ((mm: Maschine) => void)[] = [
      (mm) => v(mm).onWheel({ target: { value: '0' } }),
      (mm) => v(mm).onViewSlide({ target: { value: '0' } }),
      (mm) => mm.renderVals().fkBottom[0].up(),
    ];
    for (const weg of abbrechen) {
      projekt(m, SPEICHERN);
      expect(m.state.projFrage).toBe('BEAT 01');
      weg(m);
      expect(m.state.projFrage).toBe(null);
      projekt(m, SPEICHERN);
      await fluss(); await s.fertig();
      expect(ablage.projekt(DEMO_ID)).not.toBeNull(); // nur wieder gefragt
      m.setState({ projFrage: null });
    }
  });

  it('ohne gleichnamiges Projekt speichert SPEICHERN sofort; Auto-Speichern fragt nie und löscht nie', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ projId: 'p-zweites', projName: 'ANDERS', bpm: 99 });
    projekt(m, SPEICHERN);
    await fluss(); await s.fertig();
    expect(m.state.toast).toEqual({ l: 'SAVED', v: 'ANDERS' });
    expect((await ablage.liste('projekte')).length).toBe(2);
  });
});

describe('Lauf 11 · Gegenprüfung (Befunde 3, 4, 5)', () => {
  it('Befund 3: mehrere gleichnamige Projekte — die Nachfrage nennt ihre Zahl; Befund 4: LADEN markiert nach Kennung', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    for (const id of ['p-a', 'p-b']) {
      await ablage.schreiben('projekte', id, JSON.stringify({ ...auszug(m.state as Z), id, name: 'BEAT 01', projekt: { ...auszug(m.state as Z).projekt, projId: id } }));
    }
    const neuS = geraet(ablage);
    await neuS.s.starten();
    neuS.m.setState({ projId: 'p-c', projName: 'BEAT 01' });
    projekt(neuS.m, SPEICHERN);
    expect(neuS.m.state.toast).toEqual({ l: 'REPLACE 3× BEAT 01?', v: 'PRESS SET AGAIN' });
    // LADEN: genau ein Eintrag mit ●, obwohl drei „BEAT 01“ heißen.
    neuS.m.setState({ projFrage: null, overlay: 'projekte', plSel: 0, projId: 'p-b' });
    const zeilen = (v(neuS.m) as { listRows: { mark: string }[] }).listRows;
    expect(zeilen.filter((r) => r.mark === '●').length).toBe(1);
  });

  it('Befund 5: NEU und LADEN beginnen ohne Oktaven-Verschiebung', async () => {
    const { m, s } = geraet();
    await s.starten();
    m.setState({ okt: { 8: 2 } });
    projekt(m, NEU); projekt(m, NEU);
    fertig(m); v(m).toggle();
    expect(m.state.okt).toEqual({});
    m.setState({ okt: { 8: -1 } });
    await s.laden({ id: DEMO_ID, name: 'BEAT 01' });
    expect(m.state.okt).toEqual({});
  });
});

describe('B59/B60 · SPEICHERN ALS, Interpret (Regeln P1, P2, Willi 2026-10-25)', () => {
  afterEach(() => { takesKopieren = null; });

  it('Kopie unter neuem Namen: danach geht es in der Kopie weiter, das Original bleibt beim Stand von vorher', async () => {
    const kopiert: string[][] = [];
    takesKopieren = async (von, nach) => { kopiert.push([von, nach]); };
    const { m, s, ablage } = geraet();
    await s.starten();
    m.setState({ bpm: 101 }); // wartet noch auf die Pause: kommt ins Original
    const alt = m.state as unknown as Zustand;
    projekt(m, SPEICHERN_ALS);
    expect(m.state.nameEd).toMatchObject({ mode: 'als', pos: 7 }); // „BEAT 01“ steht schon da
    expect(v(m).ctxLeft).toBe('SAVE AS · NAME');
    eingeben(m, 'BEAT 01 B');
    await fluss(); await s.fertig();
    const neu = String(m.state.projId);
    expect(neu).toMatch(/^p-/);
    expect(neu).not.toBe(DEMO_ID);
    expect(kopiert).toEqual([[DEMO_ID, neu]]);
    expect(m.state.projName).toBe('BEAT 01 B');
    expect(m.state.toast).toEqual({ l: 'SAVED AS', v: 'BEAT 01 B' });
    expect(m.state.overlay).toBe('projekt');
    expect(m._verlauf ?? []).toEqual([]); // RÜCKGÄNGIG führt nicht ins Original zurück
    expect(ablage.projekt(DEMO_ID)).toMatchObject({ name: 'BEAT 01', bpm: 101 });
    expect(ablage.projekt(neu)).toMatchObject({ name: 'BEAT 01 B', bpm: 101 });
    expect(JSON.parse(ablage.dateien.get('geraet/zuletzt')!)).toEqual({ id: neu });
    // Gleicher Klang: CHANCE zieht wie im Original (eigene Kennung, Seed des Originals).
    expect(befehleAus(alt, m.state as unknown as Zustand)).toContainEqual({ art: 'seed', seed: fnv1a(DEMO_ID) });
    // Weiterarbeiten ändert nur die Kopie.
    m.setState({ bpm: 77 });
    await vi.advanceTimersByTimeAsync(PAUSE_MS); await s.fertig();
    expect(ablage.projekt(neu).bpm).toBe(77);
    expect(ablage.projekt(DEMO_ID).bpm).toBe(101);
    // Kopie der Kopie behält den Seed des ersten Originals; NEU zieht wieder eigenen.
    projekt(m, SPEICHERN_ALS);
    eingeben(m, 'BEAT 01 C');
    await fluss(); await s.fertig();
    expect(m.state.seedVon).toBe(DEMO_ID);
    expect(ablage.projekt(String(m.state.projId)).projekt.seedVon).toBe(DEMO_ID);
    projekt(m, NEU); projekt(m, NEU); fertig(m); v(m).toggle();
    expect(m.state.seedVon).toBe('');
  });

  it('eigener Name geht nicht, ein anderer vorhandener erst nach dem zweiten FERTIG; Takes-Fehler lässt alles beim Original', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    projekt(m, SPEICHERN_ALS);
    fertig(m); // unverändert „BEAT 01“
    expect(m.state.toast).toEqual({ l: 'SAVE AS', v: 'OTHER NAME' });
    expect(m.state.overlay).toBe('name');
    m.setState({ overlay: null, nameEd: null });
    // Ein zweites Projekt „ALT“ anlegen, dann zurück ins Demo.
    m.setState({ projId: 'p-alt', projName: 'ALT' });
    await vi.advanceTimersByTimeAsync(PAUSE_MS); await s.fertig();
    await s.laden({ id: DEMO_ID, name: 'BEAT 01' });
    projekt(m, SPEICHERN_ALS);
    eingeben(m, 'ALT');
    expect(m.state.toast).toEqual({ l: 'REPLACE ALT?', v: 'PRESS DONE AGAIN' });
    expect(m.state.projId).toBe(DEMO_ID);
    fertig(m);
    await fluss(); await s.fertig();
    expect(ablage.projekt('p-alt')).toBeNull(); // ersetzt
    expect(ablage.projekt(String(m.state.projId)).name).toBe('ALT');
    expect(ablage.projekt(DEMO_ID)).not.toBeNull();
    // Kopieren der Takes scheitert: keine Kopie, die Oberfläche bleibt im Projekt.
    takesKopieren = async () => { throw new Error('voll'); };
    const vorher = m.state.projId;
    projekt(m, SPEICHERN_ALS);
    eingeben(m, 'DRITTES');
    await fluss(); await s.fertig(); await fluss();
    expect(m.state.projId).toBe(vorher);
    expect(m.state.toast).toEqual({ l: 'ERROR', v: 'DRITTES' });
    expect((await ablage.liste('projekte')).length).toBe(2);
  });

  it('Prüfung nach Build 34 (P2): Ein anderes Projekt während des Kopierens → keine Kopie, nichts vermischt', async () => {
    let weiter = () => {};
    takesKopieren = () => new Promise<void>((ok) => { weiter = ok; });
    const { m, s, ablage } = geraet();
    await s.starten();
    projekt(m, SPEICHERN_ALS);
    eingeben(m, 'KOPIE');
    await fluss();
    m.setState({ projId: 'p-anderes', projName: 'ANDERES', bpm: 66 }); // NEU, während die Takes noch kopiert werden
    weiter();
    await fluss(); await s.fertig(); await fluss();
    expect(m.state.projId).toBe('p-anderes');
    expect(m.state.projName).toBe('ANDERES');
    expect(m.state.toast).toEqual({ l: 'ERROR', v: 'KOPIE' });
    expect([...ablage.dateien.values()].some((d) => d.includes('"KOPIE"'))).toBe(false);
  });

  it('INTERPRET je Projekt: gespeichert, geladen, NEU übernimmt ihn, leer = kein Interpret', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    projekt(m, INTERPRET);
    expect(m.state.nameEd).toMatchObject({ mode: 'interpret', pos: 0 });
    expect(v(m).ctxLeft).toBe('ARTIST');
    eingeben(m, 'MÖCKER');
    expect(m.state.interpret).toBe('MÖCKER');
    expect(v(m).listRows[1].name).toBe('ARTIST: MÖCKER');
    await vi.advanceTimersByTimeAsync(PAUSE_MS); await s.fertig();
    expect(ablage.projekt(DEMO_ID).projekt.interpret).toBe('MÖCKER');
    projekt(m, NEU); projekt(m, NEU); fertig(m); v(m).toggle();
    expect(m.state.interpret).toBe('MÖCKER');
    m.setState({ interpret: '' });
    await s.laden({ id: DEMO_ID, name: 'BEAT 01' });
    expect(m.state.interpret).toBe('MÖCKER');
    projekt(m, INTERPRET);
    eingeben(m, '');
    expect(m.state.interpret).toBe('');
    expect(v(m).listRows[1].name).toBe('ARTIST: —');
    // Datei mit zu langem oder falschem Interpreten: begrenzt bzw. leer.
    const d = auszug({ ...m.state, interpret: 'SEHR LANGER NAME' });
    expect(einsetzen(new Maschine({}).state as Z, JSON.stringify(d)).interpret).toBe('SEHR LANGER ');
    expect(einsetzen(new Maschine({}).state as Z, JSON.stringify({ ...d, projekt: { ...d.projekt, interpret: 5 } })).interpret).toBe('');
  });
});

describe('PROJEKT › LÖSCHEN wie LADEN (Willi 2026-10-25)', () => {
  /** Zweites Projekt „ALT“ anlegen und zurück ins Demo. */
  async function mitAlt() {
    const g = geraet();
    await g.s.starten();
    g.m.setState({ projId: 'p-alt', projName: 'ALT' });
    await vi.advanceTimersByTimeAsync(PAUSE_MS); await g.s.fertig();
    await g.s.laden({ id: DEMO_ID, name: 'BEAT 01' });
    return g;
  }
  const stelle = (m: Maschine, id: string) => (m.state.projects as unknown as { id: string }[]).findIndex((p) => p.id === id);
  const waehlen = (m: Maschine, id: string) => { if (m.state.plSel !== stelle(m, id)) v(m).onWheel({ target: { value: String(stelle(m, id) + 1) } }); }; // + 1: Zeile „‹ BACK“

  it('öffnet die Projektliste; das erste SET fragt, das zweite löscht das Projekt', async () => {
    const { m, s, ablage } = await mitAlt();
    projekt(m, LOESCHEN);
    expect(m.state.overlay).toBe('projLoeschen');
    expect(v(m).ctxLeft).toBe('DELETE PROJECT');
    waehlen(m, 'p-alt');
    v(m).toggle();
    expect(m.state.toast).toEqual({ l: 'DELETE ALT?', v: 'PRESS SET AGAIN' });
    expect(ablage.projekt('p-alt')).not.toBeNull();
    v(m).toggle();
    await fluss(); await s.fertig();
    expect(ablage.projekt('p-alt')).toBeNull();
    expect(m.state.toast).toEqual({ l: 'DELETED', v: 'ALT' });
    expect((m.state.projects as unknown as { id: string }[]).map((p) => p.id)).toEqual([DEMO_ID]);
    expect(m.state.plSel).toBe(0);
    expect(m.state.overlay).toBe('projLoeschen');
    expect(m.state.projId).toBe(DEMO_ID); // das geladene Projekt läuft weiter
    expect(ablage.projekt(DEMO_ID)).not.toBeNull();
  });

  it('das geladene Projekt bleibt; Rad, Ansicht und Overlay beenden die Frage, ohne zu löschen', async () => {
    const { m, s, ablage } = await mitAlt();
    projekt(m, LOESCHEN);
    waehlen(m, DEMO_ID);
    v(m).toggle(); v(m).toggle();
    expect(m.state.toast).toEqual({ l: 'BEAT 01 LOADED', v: 'LOAD ANOTHER FIRST' });
    expect(m.state.projLoesch).toBeNull();
    // Rad: Frage weg, das nächste SET fragt neu.
    waehlen(m, 'p-alt'); v(m).toggle();
    expect(m.state.projLoesch).toBe('p-alt');
    waehlen(m, DEMO_ID);
    expect(m.state.projLoesch).toBeNull();
    waehlen(m, 'p-alt'); v(m).toggle();
    expect(m.state.toast).toEqual({ l: 'DELETE ALT?', v: 'PRESS SET AGAIN' });
    // Ansicht wechseln: Frage weg.
    v(m).onViewSlide({ target: { value: '0' } });
    expect(m.state.projLoesch).toBeNull();
    // Liste verlassen (anderes Overlay): Frage weg.
    projekt(m, LOESCHEN); waehlen(m, 'p-alt'); v(m).toggle();
    m.setState({ overlay: 'projekt' });
    expect(m.state.projLoesch).toBeNull();
    // Nach jedem Abbruch fragt SET wieder, statt zu löschen.
    projekt(m, LOESCHEN); waehlen(m, 'p-alt'); v(m).toggle();
    await fluss(); await s.fertig();
    expect(ablage.projekt('p-alt')).not.toBeNull();
    expect(m.state.toast).toEqual({ l: 'DELETE ALT?', v: 'PRESS SET AGAIN' });
  });

  it('ohne Ablage (Mockup): Liste wie LADEN, geladenes bleibt, ein anderes ist nach dem zweiten SET weg', () => {
    const m = new Maschine({});
    m.setState({ view: 'projekt', projSel: LOESCHEN });
    v(m).toggle();
    expect(m.state.overlay).toBe('projLoeschen');
    v(m).toggle(); // BEAT 01 ist geladen
    expect((m.state.projects as unknown[]).length).toBe(3);
    v(m).onWheel({ target: { value: '2' } }); // 0 = „‹ BACK“, 1 = BEAT 01, 2 = NIGHT BUS
    v(m).toggle(); v(m).toggle();
    expect((m.state.projects as { name: string }[]).map((p) => p.name)).toEqual(['BEAT 01', 'DUSTLIGHT']);
  });
});

describe('Speichern schont Platte und Hauptfaden', () => {
  /** Zählt jedes Schreiben je Datei. */
  class Gezaehlt extends Speicher {
    n = new Map<string, number>();
    async schreiben(b: string, name: string, inhalt: string) {
      this.n.set(`${b}/${name}`, (this.n.get(`${b}/${name}`) ?? 0) + 1);
      return super.schreiben(b, name, inhalt);
    }
  }

  it('der Zeiger „zuletzt“ wird nur geschrieben, wenn das Projekt wechselt, nicht bei jedem Speichern', async () => {
    const { m, s, ablage } = geraet(new Gezaehlt());
    await s.starten();
    const n = (ablage as Gezaehlt).n;
    expect(n.get('geraet/zuletzt')).toBe(1);
    // Reglerdrehen: viele Speicherungen desselben Projekts.
    for (let i = 0; i < 5; i++) {
      m.setState({ bpm: 100 + i });
      vi.advanceTimersByTime(PAUSE_MS);
      await s.fertig();
    }
    expect(n.get(`projekte/${String(m.state.projId)}`)).toBeGreaterThanOrEqual(5);
    expect(n.get('geraet/zuletzt')).toBe(1);
    // NEU: anderes Projekt, der Zeiger zieht um.
    projekt(m, NEU);
    projekt(m, NEU); // zweimal = wirklich neu
    fertig(m); // Name übernehmen
    v(m).toggle(); // Tempo → fertig
    await vi.advanceTimersByTimeAsync(PAUSE_MS);
    await s.fertig();
    expect(m.state.projId).toMatch(/^p-test-/);
    expect(JSON.parse(ablage.dateien.get('geraet/zuletzt')!)).toEqual({ id: m.state.projId });
    expect(n.get('geraet/zuletzt')).toBe(2);
  });

  it('nach einem Neustart steht der Zeiger schon richtig: kein Schreiben', async () => {
    const erste = geraet(new Gezaehlt());
    await erste.s.starten();
    const ablage = erste.ablage as Gezaehlt;
    ablage.n.clear();
    const zweite = geraet(ablage);
    await zweite.s.starten();
    zweite.m.setState({ bpm: 111 });
    vi.advanceTimersByTime(PAUSE_MS);
    await zweite.s.fertig();
    expect(ablage.n.get('geraet/zuletzt')).toBeUndefined();
    expect(ablage.projekt(String(zweite.m.state.projId)).bpm).toBe(111);
  });

  it('verwerfen: ein Zustand, der sich nicht zeichnen ließ, kommt nicht in die Ablage', async () => {
    const { m, s, ablage } = geraet();
    await s.starten();
    const id = String(m.state.projId);
    m.setState({ bpm: 140 });
    vi.advanceTimersByTime(PAUSE_MS);
    await s.fertig();
    expect(ablage.projekt(id).bpm).toBe(140);
    m.setState({ bpm: 171, master: 3 });
    s.verwerfen();
    vi.advanceTimersByTime(10 * PAUSE_MS);
    await s.jetzt();
    await s.fertig();
    expect(ablage.projekt(id).bpm).toBe(140);
    // Auch später schreibt diese Speicherung nichts mehr (die App beginnt neu und legt eine eigene an).
    m.setState({ bpm: 99 });
    vi.advanceTimersByTime(10 * PAUSE_MS);
    await s.fertig();
    expect(ablage.projekt(id).bpm).toBe(140);
  });

  it('MASTER aus einer beschädigten Geräte-Datei: im Bereich, Unlesbares wird zum Werkswert', async () => {
    for (const [roh, soll] of [['laut', new Maschine({}).state.master], [900, 100], [-4, 0], [37.5, 37.5]] as const) {
      const ablage = new Speicher(BENUTZT);
      ablage.dateien.set('geraet/einstellungen', JSON.stringify({ master: roh }));
      const { m, s } = geraet(ablage);
      await s.starten();
      expect([roh, m.state.master]).toEqual([roh, soll]);
    }
  });
});
