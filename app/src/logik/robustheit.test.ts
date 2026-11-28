// Paket „Robustheit und Akku“ (aus der Analyse 2026-11-17, Abschnitte 2 und 3): gezeichnet wird nur bei einer Änderung,
// die Ablage läuft der Reihe nach neben dem Hauptfaden, verlorene Befehle führen zum Vollabgleich, eine Ausnahme beim
// Zeichnen baut die App neu auf.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { tauriAblage } from './projekt';
import { ABFRAGE_MS, abfrageFaellig, MotorVerbindung } from '../motor';
import { FRIST_MS, nachAusnahme } from '../Auffang';

type Z = Record<string, unknown>;

/** Zählt, wie oft die Logik eine Änderung meldet (jede zeichnet die ganze Maschine neu). */
function zaehler(m: Maschine) {
  let n = 0;
  m.beiAenderung = () => { n++; };
  return () => n;
}

describe('Neuzeichnen nur bei Änderung', () => {
  it('tick: derselbe Step über viele Bilder meldet nichts, der nächste Step genau einmal', () => {
    const m = new Maschine({});
    m.setState({ playing: true });
    m.tick(4, Array(16).fill(4), 0, 0);
    const n = zaehler(m);
    // 60 Bilder je Sekunde, ein Step dauert bei 120 BPM 7,5 Bilder: Der Motor liefert jedes Bild ein neues Feld mit
    // denselben Lagen.
    for (let bild = 0; bild < 7; bild++) m.tick(4, Array(16).fill(4), 0, 0);
    expect(n()).toBe(0);
    m.tick(5, Array(16).fill(5), 0, 0);
    expect(n()).toBe(1);
    expect([m.state.g, ((m.state as Z).steps as number[])[0]]).toEqual([5, 5]);
  });

  it('tick: rückt nur eine Spur vor (doppeltes Spur-Tempo), wird gezeichnet', () => {
    const m = new Maschine({});
    m.setState({ playing: true });
    m.tick(4, Array(16).fill(4), 0, 0);
    const n = zaehler(m);
    const steps = Array(16).fill(4);
    steps[3] = 9;
    m.tick(4, steps, 0, 0);
    expect(n()).toBe(1);
    expect(((m.state as Z).steps as number[])[3]).toBe(9);
  });

  it('tick ohne Motor (Browser, Tests): gleiche Position meldet nichts, eine neue schon', () => {
    const m = new Maschine({});
    m.setState({ playing: true });
    m.tick(3);
    const n = zaehler(m);
    m.tick(3);
    expect(n()).toBe(0);
    m.tick(4);
    expect(n()).toBe(1);
  });

  it('Pegel in MIX: Stille meldet nichts, ein Schlag schon, danach fällt die Anzeige bis zum Boden und ruht wieder', () => {
    const m = new Maschine({});
    const still = Array(16).fill(0);
    m.pegelSetzen(still, [0, 0], 0, 1000);
    const n = zaehler(m);
    for (let t = 1016; t < 1500; t += 16) m.pegelSetzen(still, [0, 0], 0, t);
    expect(n()).toBe(0);
    const laut = still.slice();
    laut[0] = 0.5;
    m.pegelSetzen(laut, [0.5, 0.5], 0, 1500);
    expect(n()).toBe(1);
    // Danach Stille: Die Anzeige fällt (das muss man sehen), bis alles am Boden steht; dann ist Ruhe.
    let t = 1516;
    for (; t < 20000; t += 16) m.pegelSetzen(still, [0, 0], 0, t);
    const nachFall = n();
    expect(nachFall).toBeGreaterThan(2);
    for (; t < 21000; t += 16) m.pegelSetzen(still, [0, 0], 0, t);
    expect(n()).toBe(nachFall);
  });

  it('AUFNEHMEN: ein Stand ohne Neuigkeit meldet nichts', () => {
    const m = new Maschine({});
    m.setState({ aufnahme: { phase: 'bereit', mikro: 'IPHONE', pegel: -40, sek: 0, nr: 1 } });
    const n = zaehler(m);
    const s = { phase: 'bereit', pegel_db: -40, sekunden: 0, mikro: 'IPHONE', fehler: null };
    m.aufnahmeStand(s);
    m.aufnahmeStand({ ...s });
    expect(n()).toBe(0);
    m.aufnahmeStand({ ...s, pegel_db: -12 });
    expect(n()).toBe(1);
    expect(((m.state as Z).aufnahme as Z).pegel).toBe(-12);
  });
});

describe('Abfrage des Motors (Willi 2026-11-18: jedes zweite Bild)', () => {
  /** Zählt die Abfragen über eine Sekunde bei `hz` Bildern je Sekunde, wie die Schleife in App.tsx. */
  const abfragen = (hz: number) => {
    let zuletzt: number | null = null, n = 0;
    for (let bild = 0; bild < hz; bild++) {
      const jetzt = (bild * 1000) / hz;
      if (abfrageFaellig(jetzt, zuletzt)) { zuletzt = jetzt; n++; }
    }
    return n;
  };

  it('bei 60 Bildern je Sekunde jedes zweite, bei 120 jedes dritte; die erste Abfrage sofort', () => {
    expect(abfrageFaellig(123, null)).toBe(true);
    expect(abfragen(60)).toBe(30);
    expect(abfragen(120)).toBe(40);
  });

  it('der Abstand bleibt unter zwei Bildern bei 60 Hz und weit unter der Notbremse der Aufnahme (3 s)', () => {
    expect(ABFRAGE_MS).toBeGreaterThan(1000 / 60);
    expect(ABFRAGE_MS).toBeLessThanOrEqual(2000 / 60);
  });
});

describe('Ablage neben dem Hauptfaden', () => {
  it('jeder Aufruf geht erst hinaus, wenn der vorige fertig ist; ein Lesen sieht das Schreiben davor', async () => {
    const protokoll: string[] = [];
    const offen: (() => void)[] = [];
    const dateien = new Map<string, string>();
    const aufruf = <T,>(befehl: string, args?: Record<string, unknown>): Promise<T> => {
      protokoll.push(`${befehl} beginnt`);
      return new Promise<T>((fertig) => {
        offen.push(() => {
          const k = `${String(args?.bereich)}/${String(args?.name)}`;
          if (befehl === 'ablage_schreiben') dateien.set(k, String(args?.inhalt));
          protokoll.push(`${befehl} fertig`);
          fertig((befehl === 'ablage_lesen' ? dateien.get(k) ?? null : undefined) as T);
        });
      });
    };
    const ablage = tauriAblage(aufruf);
    const fluss = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
    void ablage.schreiben('projekte', 'p1', 'neu');
    const gelesen = ablage.lesen('projekte', 'p1');
    await fluss();
    // Das Schreiben ist unterwegs (in Rust auf einem anderen Faden); das Lesen wartet.
    expect(protokoll).toEqual(['ablage_schreiben beginnt']);
    offen.shift()!();
    await fluss();
    expect(protokoll).toEqual(['ablage_schreiben beginnt', 'ablage_schreiben fertig', 'ablage_lesen beginnt']);
    offen.shift()!();
    expect(await gelesen).toBe('neu');
  });

  it('scheitert ein Aufruf, laufen die nächsten trotzdem', async () => {
    let nr = 0;
    const aufruf = <T,>(befehl: string): Promise<T> => (++nr === 1 ? Promise.reject(new Error('voll')) : Promise.resolve(befehl as T));
    const ablage = tauriAblage(aufruf);
    await expect(ablage.schreiben('projekte', 'p1', 'x')).rejects.toThrow('voll');
    await expect(ablage.liste('projekte')).resolves.toBe('ablage_liste');
  });
});

describe('Befehle an den Motor', () => {
  const fluss = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

  it('kommen sie nicht an, steht die Marke für den Vollabgleich', async () => {
    let voll = true;
    const motor = new MotorVerbindung((async () => {
      if (voll) throw new Error('Befehls-Warteschlange voll');
      return 0;
    }) as never);
    expect(motor.gestoert).toBe(false);
    motor.befehle([{ art: 'start' }]);
    await fluss();
    expect(motor.gestoert).toBe(true);
    // Der nächste Stapel geht wieder hinaus (die Kette bricht nicht ab).
    voll = false;
    motor.gestoert = false;
    motor.befehle([{ art: 'halt' }]);
    await fluss();
    expect(motor.gestoert).toBe(false);
  });

  it('konnte der Motor Befehle nicht lesen, meldet er die Zahl; der Rest gilt als angekommen', async () => {
    const motor = new MotorVerbindung((async () => 2) as never);
    const gemeldet: number[] = [];
    motor.beiAbgelehnt = (n) => gemeldet.push(n);
    motor.befehle([{ art: 'start' }]);
    await fluss();
    expect(gemeldet).toEqual([2]);
    expect(motor.gestoert).toBe(false);
  });
});

describe('Ausnahme beim Zeichnen', () => {
  it('die erste baut die App neu auf, eine weitere kurz danach lässt die Meldung stehen', () => {
    expect(nachAusnahme(50_000, null)).toBe('neu');
    expect(nachAusnahme(50_000 + FRIST_MS - 1, 50_000)).toBe('meldung');
    expect(nachAusnahme(50_000 + FRIST_MS, 50_000)).toBe('neu');
  });
});
