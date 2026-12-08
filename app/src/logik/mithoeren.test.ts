// XMAS-Update 1.2.0, Phase 1 · Bedienung: Sampling zurück in SOUND › SAMPLE mit Gruppen (F21, Regeln 10–12), lange
// Namen (F18, Regel 13), Mithören im laufenden Beat (F17, Regel 14) und der Link in die App (F19, Regel 16). Willi hat
// die Regeln am 2026-11-29 bestätigt (`wiki/projekte/projekt-029-xmas-update.md`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { taste, v, z } from './bedien-hilfe';
import { VORHOER_MS } from './konstanten';
import { Maschine } from './maschine';
import { klangWahl, mitMithoeren, SOUNDS, type SampleInfo } from './musik';

const SAMPLES: SampleInfo[] = [
  { id: 's-k2', name: 'KICK HARD', datei: 'KICK HARD FROM THE BASEMENT 03', art: 'schlag', grundton: 60, laenge: 0.5, zeit: 5, gruppe: 'MY KICKS' },
  { id: 's-k1', name: 'KICK SOFT', art: 'schlag', grundton: 60, laenge: 0.5, zeit: 4, gruppe: 'MY KICKS' },
  { id: 's-r', name: 'REC 01', art: 'melodie', grundton: 57, laenge: 2, zeit: 3 },
  { id: 's-i', name: 'LOOP', art: 'schlag', grundton: 60, laenge: 3, zeit: 2 },
];
const zeilen = (m: Maschine) => (v(m).listRows as { name: string; mark: string }[]).map((r) => (r.mark === '+' || r.mark === '−' ? r.mark + ' ' : '') + r.name);
const sampleListe = (m: Maschine) => { taste(m, 'SOUND'); v(m).pads[7].down(); };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('Regeln 10–13 · SOUND › SAMPLE', () => {
  it('Regel 10: unten RECORD · IMPORT · RESAMPLE · TYPE · NAME · DELETE · VOCALS · PREVIEW; KIT › PICK SAMPLE bleibt', () => {
    const m = new Maschine({});
    sampleListe(m);
    expect(v(m).pads.slice(8).map((p: { main: string }) => p.main)).toEqual(['RECORD', 'IMPORT', 'RESAMPLE', 'TYPE', 'NAME', 'DELETE', 'VOCALS', 'PREVIEW']);
    taste(m, 'STEP'); taste(m, 'SHIFT');
    expect(v(m).pads.map((p: { main: string }) => p.main)).toContain('PICK SAMPLE');
  });

  it('Regel 12: Gruppen klappen auf und zu wie die Drum-Genres, nur die zuletzt benutzte ist offen; ältere Samples ohne Gruppe ordnen sich ein', () => {
    const m = new Maschine({});
    m.setState({ samples: SAMPLES });
    sampleListe(m);
    // Offen ist die Gruppe des neuesten Samples; die Markierung steht auf dessen erstem Sample.
    expect(zeilen(m)).toEqual(['− MY KICKS', 'KICK HARD FROM THE BASEMENT 03', 'KICK SOFT', '+ RECORDINGS', '+ IMPORTS']);
    expect(m.state.sel2).toBe(1);
    // Zur Gruppe IMPORTS, SET klappt sie auf (MY KICKS zu), SET auf LOOP lädt — IMPORTS bleibt die offene.
    v(m).onWheel({ target: { value: '4' } });
    v(m).toggle();
    expect(zeilen(m)).toEqual(['+ MY KICKS', '+ RECORDINGS', '− IMPORTS', 'LOOP']);
    v(m).next();
    v(m).toggle();
    expect(m.state.tracks[m.state.sel].sound).toBe('sample:s-i');
    expect(m.state.sampleGruppe).toBe('IMPORTS');
    // Dieselben Gruppen in KIT › PICK SAMPLE, mit der offenen Gruppe von eben.
    taste(m, 'STEP'); taste(m, 'SHIFT');
    v(m).pads.find((p: { main: string }) => p.main === 'PICK SAMPLE')!.down();
    v(m).onWheel({ target: { value: String(v(m).wheelMax) } }); // ans Ende der Liste
    expect(zeilen(m).slice(-4)).toEqual(['+ MY KICKS', '+ RECORDINGS', '− IMPORTS', 'LOOP']);
  });

  it('Regel 11: IMPORT mit vielen Dateien meldet, wie viele angekommen sind; die neue Gruppe ist offen und ihr erstes Sample markiert', async () => {
    const neue: SampleInfo[] = [
      { id: 's-n1', name: 'SNARE A', art: 'schlag', grundton: 60, laenge: 0.3, zeit: 9, gruppe: 'DRUM PACK' },
      { id: 's-n2', name: 'SNARE B', art: 'schlag', grundton: 60, laenge: 0.3, zeit: 9, gruppe: 'DRUM PACK' },
      { id: 's-n3', name: 'ONE', art: 'schlag', grundton: 60, laenge: 0.3, zeit: 9, gruppe: 'IMPORTS' },
    ];
    const m = new Maschine({ sampleImportieren: async () => ({ infos: neue, abgeschnitten: 1, fehler: 2, zuviel: false }) });
    m.setState({ samples: SAMPLES });
    sampleListe(m);
    v(m).pads.find((p: { main: string }) => p.main === 'IMPORT')!.down();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(m.state.toast).toEqual({ l: 'IMPORTED · 1 CUT AT 30 S · 2 UNREADABLE', v: '3 SAMPLES' });
    expect(zeilen(m).slice(0, 3)).toEqual(['− DRUM PACK', 'SNARE A', 'SNARE B']);
    expect(m.state.sel2).toBe(1);
    // Nichts Lesbares dabei: eine Meldung, keine neuen Samples.
    const leer = new Maschine({ sampleImportieren: async () => ({ infos: [], abgeschnitten: 0, fehler: 0, zuviel: false }) });
    sampleListe(leer);
    leer.renderVals().pads.find((p: { main: string }) => p.main === 'IMPORT')!.down();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(leer.state.toast).toEqual({ l: 'IMPORT', v: 'NO AUDIO FILES' });
  });

  it('Regel 13: die Liste zeigt den langen Namen aus dem Dateinamen; nur die markierte Zeile ist zum Durchlaufen markiert', () => {
    const m = new Maschine({});
    m.setState({ samples: SAMPLES });
    sampleListe(m);
    const rows = v(m).listRows as { name: string; bg: string }[];
    expect(rows[1].name).toBe('KICK HARD FROM THE BASEMENT 03');
    expect(rows.filter((r) => r.bg !== 'transparent').map((r) => r.name)).toEqual(['KICK HARD FROM THE BASEMENT 03']);
    // Pads, Spurname und Meldungen bleiben beim kurzen Namen (zwölf Stellen).
    v(m).toggle();
    expect(v(m).trackName).toBe('KICK HARD');
  });
});

describe('Regel 14 · F17: den markierten Klang im laufenden Beat mithören', () => {
  const laufend = () => {
    const gehoert: string[] = [];
    const m = new Maschine({ klangVorhoeren: (n: string) => gehoert.push(n) });
    taste(m, 'SOUND'); // Bass-Spur 9, Liste BASS
    m.setState({ playing: true });
    return { m, gehoert, alt: m.state.tracks[8].sound };
  };

  it('bleibt das Rad stehen, spielt die Spur schon mit dem Klang; SET übernimmt ihn', () => {
    const { m, gehoert, alt } = laufend();
    const vorher = z(m);
    v(m).next();
    expect(m.state.mithoer).toBeFalsy();
    vi.advanceTimersByTime(VORHOER_MS);
    expect(m.state.mithoer).toEqual({ spur: 8, sound: SOUNDS.BASS[1] });
    expect(gehoert).toEqual([]); // kein Einzelton über dem Beat
    // Nur der Motor sieht den Klang; das Projekt nicht.
    expect(m.state.tracks[8].sound).toBe(alt);
    expect(mitMithoeren(m.state).tracks[8].sound).toBe(SOUNDS.BASS[1]);
    expect(klangWahl(vorher, mitMithoeren(z(m)))).toEqual([{ teil: m.state.teil, spur: 8, kennung: expect.any(String) }]);
    v(m).toggle();
    expect([m.state.tracks[8].sound, m.state.mithoer]).toEqual([SOUNDS.BASS[1], null]);
  });

  it('weiterdrehen, hinausgehen, anhalten: es gilt wieder der alte Klang (Ende kommt nie, E2/E3)', () => {
    for (const [was, tun] of [
      ['Rad', (m: Maschine) => v(m).next()],
      ['Funktion', (m: Maschine) => taste(m, 'PLAY')],
      ['Ansicht', (m: Maschine) => v(m).onViewSlide({ target: { value: '1' } })],
      ['Kategorie', (m: Maschine) => v(m).pads[0].down()],
      ['Stopp', (m: Maschine) => v(m).togglePlay()],
      ['Spur', (m: Maschine) => m.setState({ sel: 9 })],
    ] as [string, (m: Maschine) => void][]) {
      const { m, alt } = laufend();
      v(m).next();
      vi.advanceTimersByTime(VORHOER_MS);
      expect(m.state.mithoer, was).toBeTruthy();
      tun(m);
      expect(m.state.mithoer ?? null, was).toBeNull();
      expect(mitMithoeren(m.state).tracks[8].sound, was).toBe(alt);
    }
  });

  it('im Stand wird wie bisher kurz angespielt; auch KIT › PICK SAMPLE hört im Beat mit', () => {
    const gehoert: string[] = [];
    const m = new Maschine({ klangVorhoeren: (n: string) => gehoert.push(n) });
    taste(m, 'SOUND');
    v(m).next();
    vi.advanceTimersByTime(VORHOER_MS);
    expect([gehoert, m.state.mithoer ?? null]).toEqual([[SOUNDS.BASS[1]], null]);
    taste(m, 'STEP'); taste(m, 'SHIFT');
    m.setState({ sel: 1, playing: true });
    v(m).pads.find((p: { main: string }) => p.main === 'PICK SAMPLE')!.down();
    v(m).next();
    vi.advanceTimersByTime(VORHOER_MS);
    expect(m.state.mithoer).toMatchObject({ spur: 1 });
  });
});

describe('Regel 16 · F19: ein Link von außen bietet die Tour an', () => {
  it('taktkern://tour zeigt die Frage TOUR (auch nach einem früheren DISMISS); andere Links tun nichts; läuft die Tour, bleibt sie', () => {
    const m = new Maschine({});
    m.setState({ tourStand: { gefragt: true } });
    m.linkOeffnen('https://taktkern.app');
    expect(m.state.tourFrage).toBe(false);
    m.linkOeffnen('taktkern://tour');
    expect(m.state.tourFrage).toBe(true);
    expect(v(m).tour).toMatchObject({ kopf: 'TOUR', knoepfe: [{ label: 'START' }, { label: 'DISMISS' }] });
    m.tourAnnehmen();
    expect(m.state.tour).toBeTruthy();
    const schritt = m.state.tour!.i;
    m.linkOeffnen('taktkern://tour');
    expect([m.state.tour!.i, m.state.tourFrage, m.state.toast]).toEqual([schritt, false, { l: 'TOUR', v: 'ALREADY RUNNING' }]);
  });
});
