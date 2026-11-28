// F13 (Willi 2026-11-28): SETUP › MANUAL zeigt die Anleitung als PDF (Apples PDF-Ansicht mit Teilen-Knopf).
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { HANDBUCH, SETUP_ITEMS, setupEinsetzen, setupWerk } from './setup';

const v = (m: Maschine) => m.renderVals();
const inSetup = (m: Maschine) => { v(m).onViewSlide({ target: { value: '4' } }); m.setState({ setupSel: HANDBUCH }); };

describe('F13 · SETUP › MANUAL', () => {
  it('steht als letzter Eintrag ohne Wert in der Liste; ältere Geräte-Dateien behalten ihre Stellen', () => {
    expect(HANDBUCH).toBe(SETUP_ITEMS.length - 1);
    expect(SETUP_ITEMS[HANDBUCH]).toEqual({ n: 'MANUAL', v: ['PDF'], d: 0 });
    const alt = setupWerk().slice(0, HANDBUCH);
    alt[2] = 4;
    expect(setupEinsetzen(alt, 3)).toEqual([...alt, 0]);
  });

  it('SET zeigt das PDF, ändert keinen Wert und sagt es im Display', () => {
    let gezeigt = 0;
    const m = new Maschine({ handbuchZeigen: () => { gezeigt += 1; } });
    inSetup(m);
    const vorher = m.state.setup.slice();
    v(m).toggle();
    expect(gezeigt).toBe(1);
    expect(m.state.setup).toEqual(vorher);
    expect(m.state.toast).toEqual({ l: 'MANUAL', v: 'PDF' });
  });

  it('im Browser ohne App sagt das Display, dass es das PDF nur am iPhone gibt', () => {
    const m = new Maschine({});
    inSetup(m);
    v(m).toggle();
    expect(m.state.toast).toEqual({ l: 'MANUAL', v: 'ONLY ON IPHONE' });
  });
});
