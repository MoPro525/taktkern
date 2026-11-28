// Bewertungsdialog (Backlog F5, Regeln W1–W6, Willi 2026-11-27): Zähler und Regeln (`bewertung.ts`), die Anlässe und
// die Ruhezeit in der Bedienlogik, der Eintrag SETUP › RATE TAKTKERN.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BEWERTUNG_RUHE, Bewertungen, bewertungEinsetzen, darfFragen, heuteLokal, tagZaehlen, type Anlass, type Bewertung } from './bewertung';
import { Maschine } from './maschine';
import { werkseinstellung, type Ablage } from './projekt';
import { BEWERTEN, SETUP_ITEMS } from './setup';
import { Speicherung } from './speicherung';

type Z = Record<string, unknown>;

class Speicher implements Ablage {
  dateien = new Map<string, string>();
  async liste(b: string) { return [...this.dateien.keys()].filter((k) => k.startsWith(b + '/')).map((k) => k.slice(b.length + 1)).sort(); }
  async lesen(b: string, n: string) { return this.dateien.get(`${b}/${n}`) ?? null; }
  async schreiben(b: string, n: string, inhalt: string) { this.dateien.set(`${b}/${n}`, inhalt); }
  async loeschen(b: string, n: string) { this.dateien.delete(`${b}/${n}`); }
  zaehler(): Bewertung { return JSON.parse(this.dateien.get('geraet/bewertung') ?? 'null'); }
}

/** Die App an einem Tag öffnen (neuer Wächter über derselben Ablage, wie nach einem Neustart). */
async function oeffnen(ablage: Speicher, tag: string, version = '1.0.0') {
  let gefragt = 0;
  const b = new Bewertungen(ablage, version, () => { gefragt += 1; }, () => tag);
  await b.starten();
  return { b, gefragt: () => gefragt };
}

describe('F5 · Zähler und Regeln', () => {
  it('zählt jeden Tag einmal; eine zurückgestellte Uhr zählt weder doppelt noch rückwärts', () => {
    let b = tagZaehlen(null, '2026-12-01');
    expect(b).toEqual({ erster: '2026-12-01', zuletzt: '2026-12-01', tage: 1, gefragt: '' });
    expect(tagZaehlen(b, '2026-12-01')).toBe(b);
    b = tagZaehlen(b, '2026-12-03');
    expect(b).toMatchObject({ erster: '2026-12-01', zuletzt: '2026-12-03', tage: 2 });
    expect(tagZaehlen(b, '2026-12-02')).toBe(b);
  });

  it('der Tag ist der Kalendertag in Ortszeit', () => {
    expect(heuteLokal(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(heuteLokal(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
  });

  it('W1: nie in den ersten zwei Tagen, auch nicht nach einem Export', () => {
    const b = { erster: '2026-12-01', zuletzt: '2026-12-02', tage: 2, gefragt: '' };
    expect(darfFragen(b, '2026-12-01', '1.0.0', 'export')).toBe(false);
    expect(darfFragen(b, '2026-12-02', '1.0.0', 'export')).toBe(false);
    expect(darfFragen(b, '2026-12-03', '1.0.0', 'export')).toBe(true);
    expect(darfFragen({ ...b, erster: '2026-12-31' }, '2027-01-02', '1.0.0', 'export')).toBe(true); // über den Jahreswechsel
  });

  it('W3: beim Speichern erst nach fünf verschiedenen Nutzungstagen', () => {
    const b = { erster: '2026-12-01', zuletzt: '2026-12-20', tage: 4, gefragt: '' };
    expect(darfFragen(b, '2026-12-20', '1.0.0', 'speichern')).toBe(false);
    expect(darfFragen({ ...b, tage: 5 }, '2026-12-20', '1.0.0', 'speichern')).toBe(true);
    expect(darfFragen(b, '2026-12-20', '1.0.0', 'export')).toBe(true); // W2: der Export braucht die fünf Tage nicht
  });

  it('W5: höchstens einmal je App-Version', () => {
    const b = { erster: '2026-12-01', zuletzt: '2026-12-20', tage: 9, gefragt: '1.0.0' };
    expect(darfFragen(b, '2026-12-20', '1.0.0', 'export')).toBe(false);
    expect(darfFragen(b, '2026-12-20', '1.0.0', 'speichern')).toBe(false);
    expect(darfFragen(b, '2026-12-20', '1.1.0', 'export')).toBe(true);
  });

  it('eine unlesbare Datei beginnt neu, statt die App aufzuhalten', () => {
    for (const roh of [null, 'x', 7, [], {}, { erster: 'gestern', zuletzt: '2026-12-01' }, { erster: '2026-12-01' }]) expect(bewertungEinsetzen(roh)).toBeNull();
    expect(bewertungEinsetzen({ erster: '2026-12-01', zuletzt: '2026-12-02', tage: -3, gefragt: 5 })).toEqual({ erster: '2026-12-01', zuletzt: '2026-12-02', tage: 1, gefragt: '' });
  });
});

describe('F5 · Zähler in der Ablage', () => {
  it('W1: beim Öffnen wird gezählt, aber nie gefragt', async () => {
    const ablage = new Speicher();
    for (const tag of ['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-09', '2026-12-10', '2026-12-11']) {
      const a = await oeffnen(ablage, tag);
      expect(a.gefragt()).toBe(0);
    }
    expect(ablage.zaehler()).toEqual({ erster: '2026-12-01', zuletzt: '2026-12-11', tage: 6, gefragt: '' });
  });

  it('W2, W5: nach einem Export am dritten Tag fragt die App einmal, in derselben Version nie wieder', async () => {
    const ablage = new Speicher();
    const erster = await oeffnen(ablage, '2026-12-01');
    expect(await erster.b.anlass('export')).toBe(false);
    const dritter = await oeffnen(ablage, '2026-12-03');
    expect(await dritter.b.anlass('export')).toBe(true);
    expect(await dritter.b.anlass('export')).toBe(false);
    expect(dritter.gefragt()).toBe(1);
    expect(ablage.zaehler().gefragt).toBe('1.0.0');
    const spaeter = await oeffnen(ablage, '2026-12-20');
    expect(await spaeter.b.anlass('export')).toBe(false);
    expect(await spaeter.b.anlass('speichern')).toBe(false);
    const neueVersion = await oeffnen(ablage, '2026-12-21', '1.1.0');
    expect(await neueVersion.b.anlass('export')).toBe(true);
  });

  it('W3: wer nie exportiert, wird am fünften Nutzungstag beim Speichern gefragt', async () => {
    const ablage = new Speicher();
    for (const tag of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) {
      const a = await oeffnen(ablage, tag);
      expect(await a.b.anlass('speichern')).toBe(false);
    }
    const fuenfter = await oeffnen(ablage, '2026-12-08');
    expect(await fuenfter.b.anlass('speichern')).toBe(true);
    expect(fuenfter.gefragt()).toBe(1);
  });

  it('bleibt die App über Mitternacht offen, zählt der Anlass den neuen Tag mit', async () => {
    const ablage = new Speicher();
    let tag = '2026-12-01';
    const b = new Bewertungen(ablage, '1.0.0', () => undefined, () => tag);
    await b.starten();
    tag = '2026-12-03';
    expect(await b.anlass('export')).toBe(true);
    expect(ablage.zaehler()).toMatchObject({ zuletzt: '2026-12-03', tage: 2 });
  });

  it('eine kaputte Datei wird neu begonnen und fragt frühestens zwei Tage später', async () => {
    const ablage = new Speicher();
    ablage.dateien.set('geraet/bewertung', '{kaputt');
    const a = await oeffnen(ablage, '2026-12-10');
    expect(await a.b.anlass('export')).toBe(false);
    expect(ablage.zaehler()).toEqual({ erster: '2026-12-10', zuletzt: '2026-12-10', tage: 1, gefragt: '' });
  });
});

describe('F5 · Anlässe und Ruhezeit in der Bedienung', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function geraet() {
    const anlaesse: Anlass[] = [];
    const m = new Maschine({ exportieren: () => undefined, exportZeigen: () => undefined, bewertung: (a: Anlass) => anlaesse.push(a) });
    return { m, anlaesse };
  }
  const v = (m: Maschine) => m.renderVals();
  /** Export fertig, Liste offen, DONE gewählt und mit SET bestätigt. */
  function exportFertig(m: Maschine) {
    v(m).onViewSlide({ target: { value: '3' } });
    m.exportGespeichert('EXPORT WAV', 1);
    m.setState({ exportSel: 3 });
    v(m).toggle();
    expect(m.state.overlay).toBeNull();
  }

  it('W2: nach dem Export fragt die App erst, wenn die Liste zu ist und zwei Sekunden Ruhe war', () => {
    const { m, anlaesse } = geraet();
    v(m).onViewSlide({ target: { value: '3' } });
    m.exportGespeichert('EXPORT WAV', 1);
    v(m).toggle(); // SAVE TO FILES: die Liste bleibt offen
    vi.advanceTimersByTime(BEWERTUNG_RUHE * 3);
    expect(anlaesse).toEqual([]);
    m.setState({ exportSel: 3 }); v(m).toggle(); // DONE
    vi.advanceTimersByTime(BEWERTUNG_RUHE - 1);
    expect(anlaesse).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(anlaesse).toEqual(['export']);
  });

  it('W2: die Liste geht auf jedem Weg zu — auch der ANSICHT-Schieber ist ein Anlass', () => {
    const { m, anlaesse } = geraet();
    v(m).onViewSlide({ target: { value: '3' } });
    m.exportGespeichert('EXPORT STEMS', 9);
    v(m).onViewSlide({ target: { value: '0' } });
    expect(m.state.overlay).not.toBe('export');
    vi.advanceTimersByTime(BEWERTUNG_RUHE);
    expect(anlaesse).toEqual(['export']);
  });

  it('eine Liste ohne fertigen Export ist kein Anlass', () => {
    const { m, anlaesse } = geraet();
    m.setState({ overlay: 'export', exportFertig: null });
    m.setState({ overlay: null });
    vi.advanceTimersByTime(BEWERTUNG_RUHE);
    expect(anlaesse).toEqual([]);
  });

  it('W2: jede Berührung in der Ruhezeit beendet das Warten, ohne Frage', () => {
    const { m, anlaesse } = geraet();
    exportFertig(m);
    vi.advanceTimersByTime(BEWERTUNG_RUHE - 100);
    m.geste();
    vi.advanceTimersByTime(BEWERTUNG_RUHE * 5);
    expect(anlaesse).toEqual([]);
  });

  it('W2: auch eine Berührung während einer laufenden Aufnahme beendet das Warten', () => {
    const { m, anlaesse } = geraet();
    exportFertig(m);
    m.setState({ rec: true, playing: true });
    m.geste();
    m.setState({ rec: false, playing: false });
    vi.advanceTimersByTime(BEWERTUNG_RUHE);
    expect(anlaesse).toEqual([]);
  });

  it('W4: nie während einer Aufnahme, einer offenen Nachfrage oder einer Namenseingabe', () => {
    const stoerungen: Z[] = [
      { rec: true }, { aufnahme: { phase: 'laeuft' } }, { takeAufn: { phase: 'laeuft' } }, { nameEd: { ziel: 'projekt', text: 'A', pos: 0 } },
      { takeLoesch: { teil: 0, spur: 0, platz: 0, id: 'x' } }, { sampleLoesch: { id: 'x' } }, { projLoesch: 'A' }, { moveFrage: { spur: 0, keys: ['cut'], name: 'CUTOFF' } },
      { formFrage: true }, { eigenFrage: 'A' }, { kitLoesch: 'A' }, { kitFrage: 'A' }, { newConfirm: true }, { teilFrage: true }, { projFrage: 'A' }, { resetConfirm: true },
    ];
    for (const stoerung of stoerungen) {
      const { m, anlaesse } = geraet();
      m.bewertungAnlass('export');
      m.state = { ...m.state, ...stoerung } as typeof m.state; // direkt: die Störung kommt ohne Berührung (z. B. Take-Start nach Vorzähler)
      vi.advanceTimersByTime(BEWERTUNG_RUHE);
      expect(anlaesse, JSON.stringify(stoerung)).toEqual([]);
    }
    const { m, anlaesse } = geraet();
    m.bewertungAnlass('export');
    vi.advanceTimersByTime(BEWERTUNG_RUHE);
    expect(anlaesse).toEqual(['export']);
  });

  it('zwei Anlässe kurz nacheinander fragen einmal, zwei Sekunden nach dem zweiten', () => {
    const { m, anlaesse } = geraet();
    m.bewertungAnlass('export');
    vi.advanceTimersByTime(BEWERTUNG_RUHE - 500);
    m.bewertungAnlass('speichern');
    vi.advanceTimersByTime(BEWERTUNG_RUHE - 1);
    expect(anlaesse).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(anlaesse).toEqual(['speichern']);
  });

  it('ohne App (Browser, Tests) gibt es keinen Anlass und keine Uhr', () => {
    const m = new Maschine({});
    m.bewertungAnlass('export');
    expect(m._bewT).toBeUndefined();
  });

  it('W3: PROJECT › SAVE und SAVE AS sind Anlässe, das stille Speichern von selbst nicht', async () => {
    const anlaesse: Anlass[] = [];
    let s: Speicherung | null = null;
    let nr = 0;
    const m = new Maschine({
      speichern: () => void s?.speichern(), speichernAls: (name: string) => void s?.speichernAls(name),
      neueId: () => `p-bew-${++nr}`, werk: () => werkseinstellung(new Maschine({}).state as Z), bewertung: (a: Anlass) => anlaesse.push(a),
    });
    m.state = { ...m.state, projects: [] };
    s = new Speicherung(m, new Speicher(), new Maschine({}).state as Z, () => undefined);
    m.beiAenderung = () => s!.beobachten();
    await s.starten();
    m.tourAblehnen(); // erster Start: Die Frage „TOUR“ steht da; solange sie steht, kommt kein Dialog (F12)
    m.setState({ bpm: 97 });
    await s.jetzt(); // Autosave
    await vi.advanceTimersByTimeAsync(BEWERTUNG_RUHE);
    expect(anlaesse).toEqual([]);
    await s.speichern();
    await vi.advanceTimersByTimeAsync(BEWERTUNG_RUHE);
    expect(anlaesse).toEqual(['speichern']);
    await s.speichernAls('KOPIE');
    await vi.advanceTimersByTimeAsync(BEWERTUNG_RUHE);
    expect(anlaesse).toEqual(['speichern', 'speichern']);
  });
});

describe('F5 · SETUP › RATE TAKTKERN (W6)', () => {
  const v = (m: Maschine) => m.renderVals();

  it('steht ohne Wert in der Liste, nach BACKGROUND PLAY (dahinter seit F12 TOUR, seit F13 MANUAL)', () => {
    expect(BEWERTEN).toBe(15);
    expect(SETUP_ITEMS[BEWERTEN]).toEqual({ n: 'RATE TAKTKERN', v: ['STORE'], d: 0 });
  });

  it('SET öffnet die Bewertungsseite und ändert keinen Wert', () => {
    let geoeffnet = 0;
    const m = new Maschine({ bewertungOeffnen: () => { geoeffnet += 1; } });
    v(m).onViewSlide({ target: { value: '4' } });
    m.setState({ setupSel: BEWERTEN });
    const vorher = m.state.setup.slice();
    v(m).toggle();
    expect(geoeffnet).toBe(1);
    expect(m.state.setup).toEqual(vorher);
    expect(m.state.toast).toEqual({ l: 'RATE TAKTKERN', v: 'APP STORE' });
  });

  it('im Browser ohne App sagt das Display, dass es die Seite nur am iPhone gibt', () => {
    const m = new Maschine({});
    v(m).onViewSlide({ target: { value: '4' } });
    m.setState({ setupSel: BEWERTEN });
    v(m).toggle();
    expect(m.state.toast).toEqual({ l: 'RATE TAKTKERN', v: 'ONLY ON IPHONE' });
  });
});
