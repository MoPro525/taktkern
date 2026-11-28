import { describe, expect, it } from 'vitest';
import { fuehlen, protokoll, RASTE_ABSTAND_MS } from './haptik';

describe('Haptik', () => {
  it('Rasten bei schnellem Drehen höchstens eine je 25 ms, Pads und Tasten immer', () => {
    protokoll.length = 0;
    for (let t = 0; t < 100; t += 5) fuehlen('raste', 1000 + t);
    expect(protokoll.filter((a) => a === 'raste').length).toBe(Math.ceil(100 / RASTE_ABSTAND_MS));
    fuehlen('padAn', 1100);
    fuehlen('padAus', 1101);
    fuehlen('taste', 1102);
    expect(protokoll.slice(-3)).toEqual(['padAn', 'padAus', 'taste']);
  });
});

describe('Bedienereignisse (Lauf 13, B40)', () => {
  it('Rad und Regler drosseln getrennt; Gleiten meldet höchstens alle 30 ms, „steht“ immer; Pad mit Ton = padAn', async () => {
    const { haptik, GLEITEN_ABSTAND_MS, staerken } = await import('./haptik');
    protokoll.length = 0;
    staerken.length = 0;
    fuehlen('raste', 5000);
    fuehlen('rad', 5001);
    expect(protokoll).toEqual(['raste', 'rad']);
    fuehlen('gleiten', 6000, 0.5);
    fuehlen('gleiten', 6010, 0.6);
    fuehlen('gleiten', 6000 + GLEITEN_ABSTAND_MS, 0.7);
    fuehlen('gleiten', 6031, 0);
    expect(protokoll.slice(2)).toEqual(['gleiten', 'gleiten', 'gleiten']);
    expect(staerken.slice(2)).toEqual([0.5, 0.7, 0]);
    haptik.pad(true);
    haptik.pad(false);
    haptik.hebel(true);
    haptik.hebel(false);
    expect(protokoll.slice(-4)).toEqual(['padAn', 'padMenue', 'hebelAn', 'hebelAus']);
  });
});
