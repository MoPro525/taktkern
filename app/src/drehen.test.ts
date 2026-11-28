import { describe, expect, it } from 'vitest';
import { drehen, GRAD_JE_RASTE, neueDrehung, RASTEN_JE_UMDREHUNG, TOTE_ZONE_PX } from './drehen';

/** Kreisbahn um den Mittelpunkt: von `von` Grad um `grad` Grad (+ = im Uhrzeigersinn), Schritt `je` Grad alle `ms` ms. */
function kreis(werte: number, grad: number, je = 5, ms = 40, r = 30, von = 0) {
  const d = neueDrehung(0);
  let summe = 0;
  let t = 0;
  const n = Math.round(Math.abs(grad) / je);
  for (let k = 0; k <= n; k++) {
    const w = ((von + (Math.sign(grad) * je * k)) * Math.PI) / 180;
    summe += drehen(d, r * Math.cos(w), r * Math.sin(w), t, werte);
    t += ms;
  }
  return summe;
}

describe('Drehregler im Kreis (Lauf 8, B3)', () => {
  it('eine langsame Umdrehung im Uhrzeigersinn = 24 Werte, gegen den Uhrzeigersinn = −24', () => {
    expect(RASTEN_JE_UMDREHUNG).toBe(24);
    expect(kreis(128, 360)).toBe(24);
    expect(kreis(128, -360)).toBe(-24);
  });

  it('mehrere Umdrehungen am Stück, Start an beliebiger Stelle (über die ±180°-Naht)', () => {
    expect(kreis(128, 3 * 360, 5, 40, 30, 170)).toBe(72);
    expect(kreis(128, -2 * 360, 5, 40, 30, -170)).toBe(-48);
  });

  it('langsam ist jeder Wert einzeln erreichbar: 15° = eine Raste, 10° = keine', () => {
    expect(kreis(128, 15)).toBe(1);
    expect(kreis(128, 10)).toBe(0);
  });

  it('der Finger darf neben dem Regler kreisen: Abstand ändert nichts', () => {
    expect(kreis(128, 360, 5, 40, 120)).toBe(24);
    expect(kreis(128, 360, 5, 40, TOTE_ZONE_PX + 1)).toBe(24);
  });

  it('schnell gedreht beschleunigt — nur bei Bereichen über 24 Werte', () => {
    const schnell = kreis(128, 360, 30, 16); // über 1,7 Umdrehungen je Sekunde
    expect(schnell).toBeGreaterThan(48);
    expect(kreis(3, 360, 30, 16)).toBe(24); // Tempo ½×/1×/2×: eine Raste je Wert, keine Sprünge
  });

  it('in der toten Zone zählt keine Bewegung, danach geht es ohne Sprung weiter', () => {
    const d = neueDrehung(0);
    let s = 0;
    for (let k = 0; k <= 72; k++) {
      const w = (k * 5 * Math.PI) / 180;
      s += drehen(d, 3 * Math.cos(w), 3 * Math.sin(w), k * 40, 128);
    }
    expect(s).toBe(0);
    // Finger verlässt die Zone auf der anderen Seite: erster Punkt setzt nur den Anfang.
    expect(drehen(d, -30, 0, 4000, 128)).toBe(0);
    expect(drehen(d, -30, -1, 4040, 128)).toBe(0);
  });
});

/** Wie `kreis`, zählt aber die Rasten des Fingers (Bilddrehung) statt der Werte. */
function kreisRasten(werte: number, grad: number, je = 5, ms = 40) {
  const d = neueDrehung(0);
  let werteSumme = 0;
  let rasten = 0;
  const n = Math.round(Math.abs(grad) / je);
  for (let k = 0; k <= n; k++) {
    const w = (Math.sign(grad) * je * k * Math.PI) / 180;
    werteSumme += drehen(d, 30 * Math.cos(w), 30 * Math.sin(w), k * ms, werte);
    rasten += d.rasten;
  }
  return { werteSumme, rasten };
}

describe('Bild dreht mit dem Finger (Lauf 13, Regel C13)', () => {
  it('eine Raste = 15°, eine Umdrehung = 24 Rasten', () => {
    expect(GRAD_JE_RASTE).toBe(15);
    expect(kreisRasten(128, 360)).toEqual({ werteSumme: 24, rasten: 24 });
    expect(kreisRasten(128, -360).rasten).toBe(-24);
  });

  it('auch wenn der Wert beim schnellen Drehen springt: Rasten bleiben 24 je Umdrehung', () => {
    const r = kreisRasten(128, 2 * 360, 30, 16);
    expect(r.werteSumme).toBeGreaterThan(2 * 48); // beschleunigt
    expect(r.rasten).toBe(48); // das Bild dreht genau zwei Umdrehungen
  });

  it('angefangene Rasten zählen erst, wenn sie voll sind; in der toten Zone dreht nichts', () => {
    expect(kreisRasten(128, 10).rasten).toBe(0);
    const d = neueDrehung(0);
    drehen(d, 30, 0, 0, 128);
    drehen(d, 2, 2, 40, 128);
    expect(d.rasten).toBe(0);
  });
});
