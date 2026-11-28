// BACKGROUND PLAY (B75, Willi 2026-11-17): SETUP-Schalter ab Werk ON, Abgleich an den Motor, PLAY und STOP vom
// Sperrbildschirm.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehleAus, type Zustand } from './musik';
import { HINTERGRUND_SPIEL, hintergrundSpiel, SETUP_FORMAT, SETUP_ITEMS, setupEinsetzen, setupWerk } from './setup';
import { MotorVerbindung } from '../motor';

const stand = (m: Maschine) => m.state as unknown as Zustand;

describe('SETUP › BACKGROUND PLAY', () => {
  it('steht hinter SKIN in der Liste, OFF und ON, ab Werk ON', () => {
    expect(SETUP_ITEMS[HINTERGRUND_SPIEL]).toEqual({ n: 'BACKGROUND PLAY', v: ['OFF', 'ON'], d: 1 });
    expect(HINTERGRUND_SPIEL).toBe(14); // F5: dahinter folgt RATE TAKTKERN
    expect(hintergrundSpiel(setupWerk())).toBe(true);
    expect(hintergrundSpiel(undefined)).toBe(true);
  });

  it('eine ältere Geräte-Datei ohne den Eintrag bekommt ON, ihre übrigen Werte bleiben', () => {
    const alt = setupWerk().slice(0, HINTERGRUND_SPIEL);
    alt[0] = 2;
    const neu = setupEinsetzen(alt, SETUP_FORMAT);
    expect(neu[0]).toBe(2);
    expect(hintergrundSpiel(neu)).toBe(true);
  });

  it('SET in der SETUP-Liste schaltet um', () => {
    const m = new Maschine({});
    m.setState({ view: 'setup', overlay: null, page: 'modus', setupSel: HINTERGRUND_SPIEL });
    const zeile = () => (m.renderVals().listRows as { name: string; tag: string }[]).find((r) => r.name === 'BACKGROUND PLAY');
    expect(zeile()?.tag).toBe('ON');
    m.renderVals().toggle();
    expect(hintergrundSpiel(m.state.setup)).toBe(false);
    expect(zeile()?.tag).toBe('OFF');
    m.renderVals().toggle();
    expect(hintergrundSpiel(m.state.setup)).toBe(true);
  });

  it('der Motor bekommt nur Änderungen', async () => {
    const log: unknown[] = [];
    const motor = new MotorVerbindung(async <T,>(b: string, a?: Record<string, unknown>) => {
      log.push([b, a?.an]);
      return undefined as T;
    });
    for (const an of [true, true, false, false, true]) motor.hintergrundSpiel(an);
    await Promise.resolve();
    expect(log).toEqual([
      ['hintergrund_spiel', true],
      ['hintergrund_spiel', false],
      ['hintergrund_spiel', true],
    ]);
  });
});

describe('PLAY und STOP vom Sperrbildschirm', () => {
  it('STOP: die Anzeige steht, der nächste PLAY am Gerät startet wieder', () => {
    const m = new Maschine({});
    m.setState({ playing: true, g: 12 });
    m.fernbedient(false);
    expect(m.state.playing).toBe(false);
    m.fernbedient(false);
    expect(m.state.playing).toBe(false);
  });

  it('PLAY: die Anzeige läuft, ohne „BACK TO START“ und ohne die Abspielstelle zu versetzen', () => {
    const m = new Maschine({});
    m.setState({ playing: true, g: 12 });
    m.fernbedient(false);
    const vorher = stand(m);
    const meldung = m.state.toast;
    m.fernbedient(true);
    expect(m.state.playing).toBe(true);
    expect(m.state.g).toBe(12);
    expect(m.state.toast).toBe(meldung);
    // Der Motor läuft schon: Was die Oberfläche nachschickt, ist nur `start` (dort ohne Wirkung), kein Sprung.
    expect(befehleAus(vorher, stand(m)).map((b) => b.art)).toEqual(['start']);
  });

  it('stimmt die Anzeige schon, ändert sich nichts', () => {
    const m = new Maschine({});
    const vorher = m.state;
    m.fernbedient(false);
    expect(m.state).toBe(vorher);
  });
});
