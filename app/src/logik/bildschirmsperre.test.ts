// Bildschirmsperre (Analyse 2026-11-17): Solange der Beat läuft oder aufgenommen wird, sperrt das iPhone nicht von
// selbst. Im Stand gilt die Einstellung des iPhones.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { wachBleiben, type Zustand } from './musik';
import { MotorVerbindung } from '../motor';

const stand = (m: Maschine) => m.state as unknown as Zustand;

describe('Bildschirmsperre', () => {
  it('im Stand darf das iPhone sperren, bei laufendem Beat nicht', () => {
    const m = new Maschine({});
    expect(wachBleiben(stand(m))).toBe(false);
    m.setState({ playing: true });
    expect(wachBleiben(stand(m))).toBe(true);
    m.setState({ playing: false });
    expect(wachBleiben(stand(m))).toBe(false);
  });

  it('während AUFNEHMEN und während einer Take-Aufnahme bleibt es wach, auch im Stand und in jeder Phase', () => {
    const m = new Maschine({});
    for (const phase of ['start', 'bereit', 'laeuft', 'rechnet']) {
      m.setState({ aufnahme: { phase, mikro: '', pegel: -90, sek: 0, nr: 1 } });
      expect(wachBleiben(stand(m)), phase).toBe(true);
    }
    m.setState({ aufnahme: null });
    expect(wachBleiben(stand(m))).toBe(false);
    for (const phase of ['start', 'wartet', 'laeuft', 'endet']) {
      expect(wachBleiben({ ...stand(m), takeAufn: { phase } }), phase).toBe(true);
    }
  });

  it('der Motor bekommt nur Änderungen, nicht jeden Abgleich', async () => {
    const log: unknown[] = [];
    const motor = new MotorVerbindung(async <T,>(b: string, a?: Record<string, unknown>) => {
      log.push([b, a?.an]);
      return undefined as T;
    });
    for (const an of [false, false, true, true, true, false, true]) motor.wachBleiben(an);
    await Promise.resolve();
    expect(log).toEqual([
      ['wach_bleiben', false],
      ['wach_bleiben', true],
      ['wach_bleiben', false],
      ['wach_bleiben', true],
    ]);
  });

  it('ohne Motor (Browser) geschieht nichts', () => {
    expect(() => new MotorVerbindung().wachBleiben(true)).not.toThrow();
  });
});
