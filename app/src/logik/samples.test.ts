// Lauf 15 (B33) · Eigene Samples: Datenmodell (T1, Regeln 2, 13, 14). Über die echte Bedienlogik, die Ablage und die
// Befehle, die beim Motor ankommen.
import { describe, expect, it, vi } from 'vitest';
import { zeileVonEigenemKit } from './klanglisten';
import { Maschine } from './maschine';
import { befehleAus, fehlendeSamples, kennung, klangWahl, sampleSound, spurArt, spurName, type Sammlung, type SampleInfo, type Zustand } from './musik';
import { auszug, sampleEinsetzen, type Ablage } from './projekt';
import { Speicherung } from './speicherung';

type Z = Record<string, unknown>;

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

const SCHLAG: SampleInfo = { id: 's-schlag', name: 'REC 01', art: 'schlag', grundton: 60, laenge: 0.4, zeit: 2 };
const MELODIE: SampleInfo = { id: 's-ton', name: 'HUMMING', art: 'melodie', grundton: 55, laenge: 2, zeit: 1 };

function maschine(samples: SampleInfo[] = [SCHLAG, MELODIE]) {
  const m = new Maschine({});
  m.setState({ samples });
  return m;
}
const st = (m: Maschine) => m.state as unknown as Zustand;
/** Spur `i` bekommt den Klang `sound` und eine Note auf Step 0. */
function belegen(m: Maschine, i: number, sound: string) {
  m.updTrack(i, (t) => { t.sound = sound; });
  m.putNote(i, 0, { toene: [57], len: 2 });
}

describe('Samples · Datenmodell (T1)', () => {
  it('Spur und Kennung verweisen auf die ID; Umbenennen ändert weder Kennung noch einen Motor-Befehl (Regel 14)', () => {
    const m = maschine();
    belegen(m, 13, sampleSound('s-schlag'));
    belegen(m, 14, sampleSound('s-ton'));
    expect(m.state.tracks[13].sound).toBe('sample:s-schlag');
    expect([kennung(m.state.tracks[13].sound, 13), kennung(m.state.tracks[14].sound, 14)]).toEqual(['sample/s-schlag', 'sample:s-ton:55']);
    expect([spurArt(m.state.tracks[13].sound, 13), spurArt(m.state.tracks[14].sound, 14)]).toEqual(['schlag', 'melodie']);
    expect(spurName(m.state.tracks[14].sound, 14)).toBe('HUMMING');
    const vorher = st(m);
    m.setState({ samples: [{ ...SCHLAG, name: 'NEUER NAME' }, { ...MELODIE, name: 'ANDERS' }] });
    expect(spurName(m.state.tracks[14].sound, 14)).toBe('ANDERS');
    expect(klangWahl(vorher, st(m))).toEqual([]);
    expect(befehleAus(vorher, st(m))).toEqual([]);
    // Gespeichert wird die ID, nicht der Name.
    const datei = JSON.stringify(auszug(m.state));
    expect(datei).toContain('"sample:s-ton"');
    expect(datei).not.toContain('ANDERS');
  });

  it('ART oder GRUNDTON geändert: die Spur lädt neu und ihre Steps klingen in der neuen Lage (Regel 12)', () => {
    const m = maschine();
    belegen(m, 14, sampleSound('s-ton'));
    const vorher = st(m);
    m.setState({ samples: [SCHLAG, { ...MELODIE, art: 'schlag' }] });
    expect(klangWahl(vorher, st(m))).toEqual([{ teil: 0, spur: 14, kennung: 'sample/s-ton' }]);
    const steps = befehleAus(vorher, st(m)).filter((b) => b.art === 'step' && b.spur === 14);
    // Ein Schlag klingt in Originalhöhe (60) und voll aus (Länge 0), wie jedes Kit-Teil.
    expect(steps).toMatchObject([{ toene: [60], laenge: 0 }]);
    const v2 = st(m);
    m.setState({ samples: [SCHLAG, { ...MELODIE, grundton: 48 }] });
    expect(klangWahl(v2, st(m))).toEqual([{ teil: 0, spur: 14, kennung: 'sample:s-ton:48' }]);
  });

  it('Fehlt ein Sample, ist die Spur still und heißt so — kein Absturz, kein alter Klang', () => {
    const m = maschine([MELODIE]);
    belegen(m, 13, sampleSound('s-schlag'));
    expect(kennung(m.state.tracks[13].sound, 13)).toBeNull();
    expect(spurArt(m.state.tracks[13].sound, 13)).toBe('leer');
    expect(spurName(m.state.tracks[13].sound, 13)).toBe('SAMPLE MISSING');
    expect(fehlendeSamples(m.state.tracks)).toBe(1);
    expect(klangWahl(null, st(m)).find((k) => k.spur === 13)).toEqual({ teil: 0, spur: 13, kennung: null });
    // Löschen während die Spur es spielt: der Motor bekommt `null` statt des alten Klangs.
    const m2 = maschine();
    belegen(m2, 13, sampleSound('s-schlag'));
    const vorher = st(m2);
    m2.setState({ samples: [MELODIE] });
    expect(klangWahl(vorher, st(m2))).toEqual([{ teil: 0, spur: 13, kennung: null }]);
    expect(() => m2.renderVals()).not.toThrow();
  });

  it('Start: Samples kommen vor dem Projekt aus der Ablage; ein fehlendes meldet „SAMPLE MISSING“', async () => {
    const ablage = new Speicher();
    ablage.dateien.set('samples/s-ton', JSON.stringify(MELODIE));
    ablage.dateien.set('samples/kaputt', '{nicht json');
    ablage.dateien.set('samples/s-fremd', JSON.stringify({ ...SCHLAG, id: 's-anders' })); // ID passt nicht zur Datei
    const quelle = maschine();
    belegen(quelle, 13, sampleSound('s-schlag'));
    belegen(quelle, 14, sampleSound('s-ton'));
    ablage.dateien.set('projekte/p-1', JSON.stringify({ ...auszug({ ...quelle.state, projId: 'p-1', projName: 'MIT SAMPLE' }) }));
    ablage.dateien.set('geraet/zuletzt', JSON.stringify({ id: 'p-1' }));
    const m = new Maschine({});
    m.state = { ...m.state, projects: [] };
    const gesehen: Z[] = [];
    m.beiAenderung = () => gesehen.push(m.state);
    const s = new Speicherung(m, ablage, new Maschine({}).state as Z, () => undefined);
    await s.starten();
    expect(m.state.samples).toEqual([MELODIE]);
    // Der erste Stand mit dem Projekt kennt die Samples schon.
    const erst = gesehen.find((x) => x.projName === 'MIT SAMPLE')!;
    expect((erst.samples as SampleInfo[]).map((x) => x.id)).toEqual(['s-ton']);
    expect(klangWahl(null, m.state as unknown as Zustand).filter((k) => k.teil === 0 && k.spur >= 13 && k.spur <= 14)).toEqual([
      { teil: 0, spur: 13, kennung: null }, { teil: 0, spur: 14, kennung: 'sample:s-ton:55' },
    ]);
    expect(m.state.toast).toEqual({ l: 'SAMPLE MISSING', v: '1 TRACK STILL' });
  });

  it('Kits verweisen ebenso auf die ID (KIT SPEICHERN → umbenennen → KIT LADEN klingt gleich)', () => {
    const m = maschine();
    belegen(m, 0, sampleSound('s-schlag'));
    const kit = { name: 'MEIN KIT', slots: m.state.tracks.slice(0, 8).map((t) => ({ sound: t.sound, pan: 0, vol: 80, decay: 100, filter: 50, form: {} })) };
    m.setState({ kits: [kit], samples: [{ ...SCHLAG, name: 'RENAMED' }, MELODIE] });
    m.updTrack(0, (t) => { t.sound = ''; });
    m.setState({ overlay: 'kits', kitSel: zeileVonEigenemKit(m.state, 0) });
    m.renderVals().toggle();
    expect(m.state.tracks[0].sound).toBe('sample:s-schlag');
    expect(kennung(m.state.tracks[0].sound, 0)).toBe('sample/s-schlag');
  });

  it('Beschreibungen aus der Ablage werden geprüft', () => {
    expect(sampleEinsetzen(MELODIE)).toEqual(MELODIE);
    expect(sampleEinsetzen({ ...MELODIE, grundton: 300, laenge: -1 })).toMatchObject({ grundton: 127, laenge: 0 });
    for (const boes of [null, 'x', { ...MELODIE, id: '../x' }, { ...MELODIE, art: 'bass' }, { ...MELODIE, name: 5 }]) {
      expect(sampleEinsetzen(boes)).toBeNull();
    }
  });
});

/** SOUND › SAMPLE öffnen und das Aktions-Pad `name` drücken. */
function aktion(m: Maschine, name: string) {
  if (m.state.padMode !== 'sound') m.setState({ padMode: 'sound', shift: false, overlay: null, ovHide: false });
  if (m.state.cat !== 7) m.renderVals().pads[7].down();
  m.renderVals().pads.find((p: { tag: string; main: string }) => p.tag === 'SAMPLE' && p.main === name)!.down();
}
const fluss = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe('Prüfung nach Build 34 · AUFNEHMEN und Teilwechsel', () => {
  it('P2: Schaltet die Kette während des Rechnens weiter, landet das Sample im Teil, in dem die Aufnahme endete', async () => {
    const r = rekorder();
    aktion(r.m, 'RECORD');
    await fluss();
    r.starten('IPHONE');
    await fluss();
    r.m.aufnahmeStand({ phase: 'laeuft', pegel_db: -12, sekunden: 1.2, mikro: 'IPHONE', fehler: null });
    aktion(r.m, 'RECORD');
    await fluss();
    const klangTeil2 = r.m.state.tracks[13].sound;
    r.m.setState(r.m.teilPatch(1)); // Kettenwechsel am Taktende
    expect(r.m.state.teil).toBe(1);
    r.beenden(AUFN);
    await fluss();
    expect(r.m.state.tracks[13].sound).toBe(klangTeil2);
    expect((r.m.state.teile as { pat: { sound: string }[] }[])[0].pat[13].sound).toBe(sampleSound('s-aufn'));
    r.m.setState(r.m.teilPatch(0));
    expect(r.m.state.tracks[13].sound).toBe(sampleSound('s-aufn'));
  });

  it('P2: In einem anderen Projekt bleibt das Sample nur in der Liste', async () => {
    const r = rekorder();
    aktion(r.m, 'RECORD');
    await fluss();
    r.starten('IPHONE');
    await fluss();
    r.m.aufnahmeStand({ phase: 'laeuft', pegel_db: -12, sekunden: 1.2, mikro: 'IPHONE', fehler: null });
    aktion(r.m, 'RECORD');
    await fluss();
    const vorher = r.m.state.tracks[13].sound;
    r.m.setState({ projId: 'p-anderes' });
    r.beenden(AUFN);
    await fluss();
    expect(r.m.state.tracks[13].sound).toBe(vorher);
    expect((r.m.state.samples as SampleInfo[]).map((x) => x.id)).toContain('s-aufn');
  });
});

describe('IMPORTIEREN (T3, Regel 9)', () => {
  it('neues Sample steht vorn und ist markiert; abgeschnitten sagt das Display; zweiter Tipp öffnet keinen zweiten Dialog', async () => {
    let aufrufe = 0;
    let fertig: (r: Sammlung | null) => void = () => undefined;
    const m = new Maschine({ sampleImportieren: () => { aufrufe++; return new Promise((r) => { fertig = r; }); } });
    m.setState({ samples: [MELODIE] });
    aktion(m, 'IMPORT');
    aktion(m, 'IMPORT');
    await fluss();
    expect(aufrufe).toBe(1);
    expect(m.state.toast).toEqual({ l: 'IMPORT', v: 'FILES …' });
    const neu: SampleInfo = { id: 's-imp', name: 'BREAK', art: 'schlag', grundton: 60, laenge: 30, zeit: 9 };
    fertig({ infos: [neu], abgeschnitten: 1, fehler: 0, zuviel: false });
    await fluss();
    expect((m.state.samples as SampleInfo[]).map((x) => x.id)).toEqual(['s-imp', 's-ton']);
    // F21: Die Gruppe IMPORTS (ältere Samples ohne Gruppe gehören dazu) ist offen, das neue Sample markiert.
    expect(m.renderVals().listRows.slice(0, 2)).toMatchObject([{ name: 'IMPORTS', mark: '−' }, { name: 'BREAK' }]);
    expect(m.state.sel2).toBe(1);
    expect(m.state.toast).toEqual({ l: 'CUT AT 30 S', v: 'BREAK' });
    // Danach geht es wieder.
    aktion(m, 'IMPORT');
    await fluss();
    expect(aufrufe).toBe(2);
  });

  it('Abbruch, Fehler und Browser ohne Motor: Meldung, kein Sample, Riegel wieder offen', async () => {
    const antworten: (() => Promise<null>)[] = [async () => null, async () => { throw new Error('Dekodieren: kaputt'); }];
    const m = new Maschine({ sampleImportieren: () => antworten.shift()!() });
    aktion(m, 'IMPORT');
    await fluss();
    expect(m.state.toast).toEqual({ l: 'IMPORT', v: 'CANCELLED' });
    aktion(m, 'IMPORT');
    await fluss();
    expect(m.state.toast).toEqual({ l: 'IMPORT', v: 'CAN\'T READ' });
    expect(m.state.samples).toEqual([]);
    const ohne = new Maschine({});
    aktion(ohne, 'IMPORT');
    expect(ohne.state.toast).toEqual({ l: 'IMPORT', v: 'IPHONE ONLY' });
  });
});

/** Gerät mit nachgebauter App-Seite der Aufnahme: zeichnet jeden Aufruf auf, Antworten steuert der Test. */
function rekorder(samples: SampleInfo[] = [MELODIE]) {
  const log: unknown[][] = [];
  let starten: (m: string) => void = () => undefined;
  let startFehler: (e: unknown) => void = () => undefined;
  let beenden: (x: SampleInfo | null) => void = () => undefined;
  const m = new Maschine({
    aufnahmeStarten: (s: number) => { log.push(['starten', s]); return new Promise((r, f) => { starten = r; startFehler = f; }); },
    aufnahmeSchwelle: (s: number) => log.push(['schwelle', s]),
    aufnahmeBeenden: (b: boolean, n: string) => { log.push(['beenden', b, n]); return b ? new Promise((r) => { beenden = r; }) : Promise.resolve(null); },
    sampleSchreiben: (x: SampleInfo) => log.push(['schreiben', x.id, x.name]),
  });
  m.setState({ samples, sel: 13 });
  return { m, log, starten: (x: string) => starten(x), startFehler: (e: unknown) => startFehler(e), beenden: (x: SampleInfo | null) => beenden(x) };
}
const AUFN: SampleInfo = { id: 's-aufn', name: 'REC 01', art: 'melodie', grundton: 52, laenge: 1.5, zeit: 99 };

describe('AUFNEHMEN (T4, Regeln 3–8)', () => {
  it('BEREIT zeigt Mikro, Pegel, Schwelle; Regler 1 stellt die Schwelle; erneut AUFNEHMEN beendet; Sample auf der Spur, Name, SHIFT + SET nimmt zurück', async () => {
    const r = rekorder();
    const vorher = r.m.state.tracks[13].sound;
    aktion(r.m, 'RECORD');
    expect(r.log).toEqual([]); // erst nach dem Mikrotask
    await fluss();
    expect(r.log).toEqual([['starten', -40]]);
    expect(r.m.renderVals().ctxLeft).toBe('RECORD · MIC …');
    r.starten('IPHONE');
    await fluss();
    r.m.aufnahmeStand({ phase: 'bereit', pegel_db: -52, sekunden: 0, mikro: 'IPHONE', fehler: null });
    const v = r.m.renderVals();
    expect([v.ctxLeft, v.ctxRight]).toEqual(['RECORD · READY', 'IPHONE']);
    expect(v.listRows.map((z: { name: string; tag: string }) => [z.name, z.tag])).toEqual([
      ['■■■····|············', '-52 DB'], ['THRESHOLD', '-40 DB · KNOB 1'], ['TIME', '0,0 / 30 S'],
      ['WAITING FOR SOUND', ''], ['END: RECORD OR SET', ''],
    ]);
    // Regler 1 = SCHWELLE, auf jeder Seite.
    expect(v.encs[0]).toMatchObject({ label: 'THRESHOLD', val: '-40 DB', min: -60, max: -6 });
    v.encs[0].change({ target: { value: '-30' } });
    expect(r.log.at(-1)).toEqual(['schwelle', -30]);
    expect(r.m.state.schwelle).toBe(-30);
    r.m.aufnahmeStand({ phase: 'laeuft', pegel_db: -12, sekunden: 1.2, mikro: 'IPHONE', fehler: null });
    expect(r.m.renderVals().ctxLeft).toBe('RECORD · RECORDING');
    // Bediengeräusche stumm, solange aufgenommen wird (Regel 7).
    expect(befehleAus(null, st(r.m)).find((b) => b.art === 'geraeuschPegel')).toEqual({ art: 'geraeuschPegel', pegel: 0 });
    aktion(r.m, 'RECORD');
    await fluss();
    expect(r.log.at(-1)).toEqual(['beenden', true, 'REC 01']);
    expect(r.m.renderVals().ctxLeft).toBe('RECORD · RENDERING …');
    r.beenden(AUFN);
    await fluss();
    expect(r.m.state.aufnahme).toBeNull();
    expect(r.m.state.tracks[13].sound).toBe('sample:s-aufn');
    expect((r.m.state.samples as SampleInfo[])[0].id).toBe('s-aufn');
    // Namenseingabe mit dem Vorschlag; FERTIG benennt das Sample (ID bleibt) und schreibt es sofort.
    expect(r.m.renderVals().ctxLeft).toBe('SAMPLE · NAME');
    expect((r.m.state.nameEd as unknown as { chars: string[] }).chars.join('').trim()).toBe('REC 01');
    r.m.renderVals().onWheel({ target: { value: String(' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'.indexOf('S')) } });
    r.m.renderVals().pads.find((p: { main: string }) => p.main === 'DONE')!.down();
    expect(r.log.at(-1)).toEqual(['schreiben', 's-aufn', 'SEC 01']);
    expect(r.m.state.tracks[13].sound).toBe('sample:s-aufn');
    // SHIFT + SET: das Laden auf die Spur wird zurückgenommen, das Sample bleibt in SAMPLE.
    r.m.geste();
    r.m.setState({ shift: true });
    r.m.renderVals().toggle();
    expect(r.m.state.tracks[13].sound).toBe(vorher);
    expect((r.m.state.samples as SampleInfo[]).map((x) => x.id)).toContain('s-aufn');
    // Der nächste Vorschlag zählt weiter.
    r.m.setState({ samples: [...(r.m.state.samples as SampleInfo[]), { ...AUFN, id: 's-x', name: 'REC 07' }] });
    expect(r.m.nameVorschlag('REC')).toBe('REC 08');
  });

  it('SET beendet; nach 30 s endet sie von selbst; ohne Ton über der Schwelle bleibt nichts', async () => {
    for (const ende of ['set', 'zeit', 'leer'] as const) {
      const r = rekorder();
      aktion(r.m, 'RECORD');
      await fluss();
      r.starten('AIRPODS');
      await fluss();
      if (ende === 'set') r.m.renderVals().toggle();
      else r.m.aufnahmeStand({ phase: 'fertig', pegel_db: -9, sekunden: 30, mikro: 'AIRPODS', fehler: null });
      await fluss();
      expect(r.log.at(-1)).toEqual(['beenden', true, 'REC 01']);
      r.beenden(ende === 'leer' ? null : AUFN);
      await fluss();
      expect(r.m.state.aufnahme).toBeNull();
      if (ende === 'leer') expect(r.m.state.toast).toEqual({ l: 'RECORD', v: 'NOTHING RECORDED' });
      else expect(r.m.state.tracks[13].sound).toBe('sample:s-aufn');
    }
  });

  it('Ende kommt nie (E3): Funktions-, Ansichts-, Kategoriewechsel verwerfen — auch während iOS noch nach dem Mikro fragt', async () => {
    const wege: [string, (m: Maschine) => void][] = [
      ['Funktion', (m) => m.renderVals().fkTop[0].up()],
      ['SHIFT (SOUND → FORMEN)', (m) => m.renderVals().fkShift.up()],
      ['Ansicht', (m) => m.renderVals().onViewSlide({ target: { value: '2' } })],
      ['Kategorie', (m) => m.renderVals().pads[0].down()],
    ];
    for (const [name, weg] of wege) {
      const r = rekorder();
      aktion(r.m, 'RECORD');
      await fluss();
      r.starten('IPHONE');
      await fluss();
      weg(r.m);
      await fluss();
      expect([name, r.m.state.aufnahme]).toEqual([name, null]);
      expect([name, r.log.at(-1)]).toEqual([name, ['beenden', false, '']]);
      expect(r.m.state.tracks[13].sound).not.toContain('sample:');
      // Eine späte Meldung „fertig“ der verworfenen Aufnahme tut nichts mehr.
      r.m.aufnahmeStand({ phase: 'fertig', pegel_db: 0, sekunden: 30, mikro: 'IPHONE', fehler: null });
      expect(r.log.filter((x) => x[0] === 'beenden')).toHaveLength(1);
    }
    // Wechsel, während der Start noch läuft (iOS fragt): die gestartete wird gleich wieder beendet.
    const r = rekorder();
    aktion(r.m, 'RECORD');
    await fluss();
    r.m.renderVals().fkTop[0].up();
    await fluss();
    expect(r.m.state.aufnahme).toBeNull();
    r.starten('IPHONE');
    await fluss();
    expect(r.m.state.aufnahme).toBeNull();
    expect(r.log.filter((x) => x[0] === 'beenden')).toEqual([['beenden', false, ''], ['beenden', false, '']]);
  });

  it('Mikro abgelehnt → „MIKRO AUS · EINSTELLUNGEN“; Mikro weg mittendrin → verworfen mit Meldung; Riegel gegen Doppeltipp', async () => {
    const r = rekorder();
    aktion(r.m, 'RECORD');
    aktion(r.m, 'RECORD');
    await fluss();
    expect(r.log.filter((x) => x[0] === 'starten')).toHaveLength(1);
    r.startFehler(new Error('MIC OFF'));
    await fluss();
    expect(r.m.state.aufnahme).toBeNull();
    expect(r.m.state.toast).toEqual({ l: 'MIC OFF', v: 'SETTINGS' });
    const r2 = rekorder();
    aktion(r2.m, 'RECORD');
    await fluss();
    r2.starten('WIRED');
    await fluss();
    r2.m.aufnahmeStand({ phase: 'fertig', pegel_db: -90, sekunden: 3, mikro: 'WIRED', fehler: 'MIKRO WEG' });
    await fluss();
    expect(r2.m.state.aufnahme).toBeNull();
    expect(r2.log.at(-1)).toEqual(['beenden', false, '']);
    expect(r2.m.state.toast).toEqual({ l: 'RECORD', v: 'MIKRO WEG' });
    // Andere Aktionen während der Aufnahme: ohne Wirkung.
    const r3 = rekorder();
    aktion(r3.m, 'RECORD');
    await fluss();
    r3.starten('IPHONE');
    await fluss();
    aktion(r3.m, 'IMPORT');
    expect(r3.m.state.toast).toEqual({ l: 'RECORD', v: 'STOP FIRST' });
    expect(r3.m.state.aufnahme).toMatchObject({ phase: 'bereit' });
  });
});

describe('RESAMPLE (T5, Regel 10)', () => {
  it('rechnet den laufenden Teil, legt „RESAMPLE nn“ in SAMPLE ab (nicht auf eine Spur), Riegel, Meldungen', async () => {
    const aufrufe: unknown[][] = [];
    let fertig: (x: SampleInfo) => void = () => undefined;
    let fehler: (e: unknown) => void = () => undefined;
    const m = new Maschine({ resample: (teil: number, name: string) => { aufrufe.push([teil, name]); return new Promise((r, f) => { fertig = r; fehler = f; }); } });
    m.setState({ samples: [{ ...SCHLAG, name: 'RESAMPLE 03' }] });
    m.setState(m.teilPatch(1));
    const spuren = m.state.tracks.map((t) => t.sound);
    aktion(m, 'RESAMPLE');
    aktion(m, 'RESAMPLE');
    await fluss();
    expect(aufrufe).toEqual([[1, 'RESAMPLE 04']]);
    expect(m.state.toast).toEqual({ l: 'RESAMPLE', v: 'RENDERING …' });
    fertig({ ...SCHLAG, id: 's-rs', name: 'RESAMPLE 04', laenge: 4.3, zeit: 50 });
    await fluss();
    expect((m.state.samples as SampleInfo[])[0].id).toBe('s-rs');
    expect(m.state.toast).toEqual({ l: 'PART 2 · RESAMPLE', v: 'RESAMPLE 04' });
    expect(m.state.tracks.map((t) => t.sound)).toEqual(spuren);
    aktion(m, 'RESAMPLE');
    await fluss();
    fehler(new Error('SILENT'));
    await fluss();
    expect(m.state.toast).toEqual({ l: 'RESAMPLE', v: 'NOTHING TO HEAR' });
    expect(aufrufe).toHaveLength(2);
  });
});

/** Maschine mit Speicherung und Ablage wie in der App (App.tsx): Samples und Projekte liegen in `ablage`. */
async function mitAblage(samples: SampleInfo[]) {
  const ablage = new Speicher();
  for (const x of samples) ablage.dateien.set(`samples/${x.id}`, JSON.stringify(x));
  let s: Speicherung | null = null;
  const m = new Maschine({
    sampleSchreiben: (x: SampleInfo) => void s!.sampleSchreiben(x),
    sampleNutzung: (id: string) => s!.sampleNutzung(id),
    sampleLoeschen: (id: string) => void s!.sampleLoeschen(id),
  });
  m.state = { ...m.state, projects: [] };
  s = new Speicherung(m, ablage, new Maschine({}).state as Z, () => undefined);
  m.beiAenderung = () => s!.beobachten();
  await s.starten();
  return { m, s, ablage };
}
const datei = (a: Speicher, id: string) => JSON.parse(a.dateien.get(`samples/${id}`) ?? 'null');

describe('ART, GRUNDTON, NAME, LÖSCHEN (T6, Regeln 11–13)', () => {
  it('ART wechselt SCHLAG ⇄ MELODIE, Regler 1 stellt den Grundton, NAME benennt um — jeweils sofort in der Ablage', async () => {
    const { m, s, ablage } = await mitAblage([SCHLAG]);
    aktion(m, 'TYPE');
    expect(m.state.toast).toEqual({ l: 'REC 01', v: 'MELODIC · C4' });
    await s.fertig();
    expect(datei(ablage, 's-schlag')).toMatchObject({ art: 'melodie', grundton: 60 });
    expect(m.renderVals().listRows.find((r: { name: string }) => r.name === 'REC 01')).toMatchObject({ tag: 'C4' });
    const r1 = m.renderVals().encs[0];
    expect(r1).toMatchObject({ label: 'ROOT', val: 'C4', min: 21, max: 108 }); // A0–C8 wie die Erkennung (Befund 13)
    r1.change({ target: { value: '55' } });
    await s.fertig();
    expect(datei(ablage, 's-schlag')).toMatchObject({ art: 'melodie', grundton: 55 });
    expect(kennung(sampleSound('s-schlag'), 0)).toBe('sample:s-schlag:55');
    aktion(m, 'TYPE');
    expect(m.renderVals().encs[0]).toMatchObject({ label: 'ROOT', val: 'ONE-SHOT' });
    await s.fertig();
    expect(datei(ablage, 's-schlag')).toMatchObject({ art: 'schlag', grundton: 55 });
    // NAME: Namenseingabe mit dem Namen, FERTIG; die ID bleibt.
    aktion(m, 'NAME');
    expect(m.renderVals().ctxLeft).toBe('SAMPLE · NAME');
    m.renderVals().pads.find((p: { main: string }) => p.main === 'SPACE')!.down();
    m.renderVals().pads.find((p: { main: string }) => p.main === 'DONE')!.down();
    await s.fertig();
    expect(datei(ablage, 's-schlag')).toMatchObject({ id: 's-schlag', name: 'REC 01' });
    expect(m.state.overlay).toBeNull();
  });

  it('LÖSCHEN fragt mit der Zahl der Projekte und Kits; nur SET danach löscht; Rad oder andere Aktion bricht ab', async () => {
    const { m, s, ablage } = await mitAblage([SCHLAG, MELODIE]);
    // Zwei gespeicherte Projekte und ein Kit nutzen s-schlag, das laufende auch.
    const fremd = (id: string) => JSON.stringify({ format: 3, id, name: id, bpm: 90, zeit: 1, projekt: { tracks: [{ sound: sampleSound('s-schlag') }] } });
    ablage.dateien.set('projekte/p-a', fremd('p-a'));
    ablage.dateien.set('projekte/p-b', fremd('p-b'));
    ablage.dateien.set('projekte/p-c', JSON.stringify({ format: 3, id: 'p-c', projekt: { tracks: [{ sound: 'Kick · TR-808' }] } }));
    m.updTrack(13, (t) => { t.sound = sampleSound('s-schlag'); });
    const slot = { sound: sampleSound('s-schlag'), pan: 0, vol: 80, decay: 100, filter: 50, form: {} };
    m.setState({ kits: [{ name: 'K', slots: Array.from({ length: 8 }, () => slot) }] });
    aktion(m, 'DELETE');
    await fluss();
    expect(m.state.toast).toEqual({ l: 'REC 01 · 3 PROJECTS · 1 KIT', v: 'PRESS SET AGAIN · DELETE?' });
    // Rad bricht ab: SET lädt danach wie immer.
    m.renderVals().next();
    expect(m.state.sampleLoesch).toBeNull();
    m.renderVals().prev();
    m.renderVals().toggle();
    expect(datei(ablage, 's-schlag')).not.toBeNull();
    // Andere Aktion bricht ab.
    aktion(m, 'DELETE');
    await fluss();
    aktion(m, 'TYPE');
    expect(m.state.sampleLoesch).toBeNull();
    aktion(m, 'TYPE');
    // Jetzt: LÖSCHEN, SET.
    aktion(m, 'DELETE');
    await fluss();
    m.renderVals().toggle();
    await s.fertig();
    expect(m.state.toast).toEqual({ l: 'DELETED', v: 'REC 01' });
    expect(ablage.dateien.has('samples/s-schlag')).toBe(false);
    expect((m.state.samples as SampleInfo[]).map((x) => x.id)).toEqual(['s-ton']);
    expect(spurName(m.state.tracks[13].sound, 13)).toBe('SAMPLE MISSING');
    // Nicht benutzt: die Frage sagt es.
    aktion(m, 'DELETE');
    await fluss();
    expect(m.state.toast).toEqual({ l: 'HUMMING · NOT USED', v: 'PRESS SET AGAIN · DELETE?' });
  });

  it('E5: Auto-Speichern löscht nie ein Sample — nur LÖSCHEN + SET', async () => {
    const { m, s, ablage } = await mitAblage([SCHLAG, MELODIE]);
    m.setState({ samples: [MELODIE] }); // still aus dem Zustand genommen
    m.updTrack(0, (t) => { t.vol = 50; });
    await new Promise((r) => setTimeout(r, 300));
    await s.jetzt();
    await s.fertig();
    expect(ablage.dateien.has('samples/s-schlag')).toBe(true);
  });
});

describe('Gegenprüfung Lauf 15 — Befunde', () => {
  it('Befund 1: Kategorie, VORHÖREN, Regler 1, Liste beenden die LÖSCHEN-Nachfrage — ein späteres SET lädt, statt zu löschen', async () => {
    const wege: [string, (m: Maschine) => void][] = [
      ['Kategorie', (m) => { m.renderVals().pads[0].down(); m.renderVals().pads[7].down(); }],
      ['PREVIEW', (m) => m.renderVals().pads[15].down()],
      ['Regler 1', (m) => m.renderVals().encs[0].change({ target: { value: '50' } })],
      ['NAME', (m) => { aktion(m, 'NAME'); m.setState({ overlay: null, nameEd: null }); }],
    ];
    for (const [name, weg] of wege) {
      const { m, s, ablage } = await mitAblage([{ ...MELODIE }]);
      aktion(m, 'DELETE');
      await fluss();
      expect([name, m.state.sampleLoesch]).toMatchObject([name, { id: 's-ton' }]);
      weg(m);
      expect([name, m.state.sampleLoesch]).toEqual([name, null]);
      m.renderVals().toggle();
      await s.fertig();
      expect([name, ablage.dateien.has('samples/s-ton')]).toEqual([name, true]);
    }
  });

  it('Befund 2: SET löscht erst, wenn die Frage im Display steht — davor ohne Wirkung', async () => {
    let antwort: (n: number) => void = () => undefined;
    const geloescht: string[] = [];
    const m = new Maschine({ sampleNutzung: () => new Promise<number>((r) => { antwort = r; }), sampleLoeschen: (id: string) => geloescht.push(id) });
    m.setState({ samples: [MELODIE] });
    const vorher = m.state.tracks[m.state.sel].sound;
    aktion(m, 'DELETE');
    await fluss();
    m.renderVals().toggle();
    expect(geloescht).toEqual([]);
    expect(m.state.tracks[m.state.sel].sound).toBe(vorher);
    antwort(0);
    await fluss();
    m.renderVals().toggle();
    expect(geloescht).toEqual(['s-ton']);
  });

  it('Befund 8: hängt der Dateien-Dialog, öffnet ein Tipp nach der Frist ihn neu; die Antwort des alten zählt nicht', async () => {
    const jetzt = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(jetzt);
    const offen: ((r: Sammlung | null) => void)[] = [];
    const m = new Maschine({ sampleImportieren: () => new Promise((r) => offen.push(r)) });
    aktion(m, 'IMPORT');
    await fluss();
    aktion(m, 'IMPORT');
    await fluss();
    expect(offen).toHaveLength(1);
    spy.mockReturnValue(jetzt + 11_000);
    aktion(m, 'IMPORT');
    await fluss();
    expect(offen).toHaveLength(2);
    offen[0](null); // der alte meldet „abgebrochen“
    await fluss();
    expect(m.state.toast).toEqual({ l: 'IMPORT', v: 'FILES …' });
    offen[1]({ infos: [{ ...SCHLAG, id: 's-neu', name: 'NEW' }], abgeschnitten: 0, fehler: 0, zuviel: false });
    await fluss();
    expect(m.state.toast).toEqual({ l: 'IMPORTED', v: 'NEW' });
    spy.mockRestore();
  });

  it('Befund 9: Start und Ende tragen die Lauf-Nummer — ein verspäteter Abbruch nennt seine eigene, nicht die neue', async () => {
    const log: unknown[][] = [];
    const starts: ((m: string) => void)[] = [];
    const m = new Maschine({
      aufnahmeStarten: (_s: number, nr: number) => { log.push(['starten', nr]); return new Promise((r) => starts.push(r)); },
      aufnahmeBeenden: (b: boolean, _n: string, nr: number) => { log.push(['beenden', b, nr]); return Promise.resolve(null); },
    });
    aktion(m, 'RECORD');
    await fluss();
    m.renderVals().fkTop[0].up(); // Funktionswechsel verwirft Start 1
    m.setState({ padMode: 'sound', cat: 7 });
    aktion(m, 'RECORD');
    await fluss();
    starts[0]('IPHONE'); // die späte Antwort von Start 1
    starts[1]('IPHONE');
    await fluss();
    const [s1, s2] = log.filter((x) => x[0] === 'starten').map((x) => x[1]);
    expect(s2).toBeGreaterThan(s1 as number);
    expect(log.filter((x) => x[0] === 'beenden').every((x) => x[2] === s1)).toBe(true);
    expect(m.state.aufnahme).toMatchObject({ phase: 'bereit', nr: s2 });
  });

  it('Befund 11, 12: LÖSCHEN zählt eigene Klänge mit; KIT LADEN mit gelöschtem Sample meldet stille Slots', async () => {
    const { m } = await mitAblage([SCHLAG]);
    m.setState({ eigene: [{ name: 'GEFORMT', sound: sampleSound('s-schlag'), form: {}, decay: 100 }] });
    aktion(m, 'DELETE');
    await fluss();
    expect(m.state.toast).toEqual({ l: 'REC 01 · 1 USER', v: 'PRESS SET AGAIN · DELETE?' });
    const slot = { sound: sampleSound('s-weg'), pan: 0, vol: 80, decay: 100, filter: 50, form: {} };
    m.setState({ kits: [{ name: 'K', slots: [slot, slot, ...Array.from({ length: 6 }, () => ({ ...slot, sound: 'Kick · TR-808' }))] }], overlay: 'kits', kitSel: zeileVonEigenemKit(m.state, 0), padMode: 'kit', shift: true });
    m.renderVals().toggle();
    expect(m.state.toast).toEqual({ l: 'SAMPLE MISSING', v: '2 SLOTS SILENT' });
  });
});
