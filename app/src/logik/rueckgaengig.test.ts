// Bedienung · RÜCKGÄNGIG mit SHIFT + SET.
// Jedes Verhalten bis zu den Befehlen, die beim Klangmotor ankommen. Lauf und Befund stehen im Titel des Blocks.
import { describe, expect, it } from 'vitest';
import { Maschine } from './maschine';
import { befehle, drehen, neu, taste, v, kitOeffnen } from './bedien-hilfe';

describe('Lauf 8, T4 · RÜCKGÄNGIG mit SHIFT + SET (B4)', () => {
  /** Eine Berührung: `geste` meldet die App bei jedem pointerdown. */
  const geste = (m: Maschine, tun: () => void) => {
    m.geste();
    tun();
  };
  const zurueck = (m: Maschine) => {
    const s = m.state.shift;
    m.setState({ shift: true });
    geste(m, () => v(m).toggle());
    m.setState({ shift: s });
  };
  const noten = (m: Maschine, s: number) => m.state.tracks[s].notes.map((n: unknown, i: number) => (n ? i : -1)).filter((i: number) => i >= 0);

  it('nimmt die letzte Geste zurück, dann die davor; Eingabe vor dem Rückgängig zählt als eigene Stufe (FEHLER 61)', () => {
    const { m } = neu();
    const vorher = noten(m, 8);
    geste(m, () => { m.setState({ cursor: 4 }); v(m).toggle(); });
    geste(m, () => drehen(m, 'DJ FILTER', 20));
    expect(noten(m, 8)).toEqual([...vorher, 4].sort((a, b) => a - b));
    zurueck(m);
    expect(m.state.tracks[8].knobs.FILTER).toBe(50);
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'DJ FILTER' });
    expect(noten(m, 8)).toContain(4); // die Note davor bleibt
    zurueck(m);
    expect(noten(m, 8)).toEqual(vorher);
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'NOTE SET' });
    zurueck(m);
    expect(m.state.toast).toEqual({ l: 'HISTORY EMPTY', v: 'NOTHING TO UNDO' });
  });

  it('eine Geste = eine Stufe: Regler vom Aufsetzen bis Loslassen, Pad halten + Rad', () => {
    const { m } = neu();
    geste(m, () => { for (const w of [45, 40, 30, 12]) drehen(m, 'DJ FILTER', w); });
    zurueck(m);
    expect(m.state.tracks[8].knobs.FILTER).toBe(50);
    // Pad halten (Note auf den Cursor), mit dem zweiten Finger am Rad die Note verlängern: eine Stufe.
    m.setState({ cursor: 4 });
    geste(m, () => v(m).pads[12].down());
    geste(m, () => v(m).onWheel({ target: { value: '5' } }));
    expect((m.state.tracks[8].notes[4] as unknown as { len: number }).len).toBe(2);
    v(m).pads[12].up();
    zurueck(m);
    expect(m.state.tracks[8].notes[4]).toBeNull();
  });

  it('eine REC-Aufnahme ist eine Stufe', async () => {
    const { m } = neu();
    const vorher = noten(m, 13);
    m.setState({ sel: 13 });
    geste(m, () => v(m).recTaste()); // REC an
    geste(m, () => v(m).togglePlay());
    for (const g of [2, 6, 10]) {
      m.tick(g, Array(16).fill(g));
      geste(m, () => v(m).pads[12].down());
      await Promise.resolve();
      await Promise.resolve();
      v(m).pads[12].up();
    }
    geste(m, () => v(m).recTaste()); // REC aus
    geste(m, () => v(m).togglePlay());
    expect(noten(m, 13)).toEqual([2, 6, 10]);
    zurueck(m);
    expect(noten(m, 13)).toEqual(vorher);
  });

  it('Spurlänge ≠ 16 und Takt-Aktion: Länge und Noten kommen zurück (FEHLER 61)', () => {
    const { m } = neu();
    m.setState({ page: 'spur' });
    geste(m, () => drehen(m, 'LENGTH', 40));
    expect(m.state.tracks[8].len).toBe(40);
    taste(m, 'EDIT');
    m.setState({ sel: 4, cursor: 0 }); // Spur 5 (Hi-Hat offen), Länge 12
    const hat = noten(m, 4);
    geste(m, () => v(m).pads[11].down()); // TAKT VERDOPPELN
    expect(m.state.tracks[4].len).toBe(24);
    zurueck(m);
    expect(m.state.tracks[4].len).toBe(12);
    expect(noten(m, 4)).toEqual(hat);
    m.setState({ sel: 8, page: 'spur' });
    zurueck(m);
    expect(m.state.tracks[8].len).toBe(96);
    expect(m.state.shift).toBe(false); // SHIFT bleibt, wie er war (Hebel, kein Einmal-Schalter)
  });

  it('nicht erfasst: Cursor, Ansicht, Seite, Master, SETUP, Transport', () => {
    const { m } = neu();
    geste(m, () => m.setState({ cursor: 9 }));
    geste(m, () => v(m).onViewSlide({ target: { value: '1' } }));
    geste(m, () => v(m).onPageSlide({ target: { value: '2' } }));
    geste(m, () => v(m).onMaster({ target: { value: '40' } }));
    geste(m, () => m.setState({ setup: m.state.setup.map(() => 0) }));
    geste(m, () => v(m).togglePlay());
    geste(m, () => v(m).togglePlay());
    zurueck(m);
    expect(m.state.toast).toEqual({ l: 'HISTORY EMPTY', v: 'NOTHING TO UNDO' });
  });

  it('Teilwechsel ist Transport: Rückgängig holt die Note in IHREM Teil zurück, der laufende Teil bleibt', () => {
    const { m } = neu();
    geste(m, () => { m.setState({ cursor: 4 }); v(m).toggle(); }); // Teil 1
    taste(m, 'SHIFT'); taste(m, 'EDIT');
    geste(m, () => v(m).pads[1].down()); // Teil 2 im Stand: sofort
    expect(m.state.teil).toBe(1);
    const b = befehle(m, () => zurueck(m));
    expect(m.state.teil).toBe(1);
    expect(m.state.teile[0].pat![8].notes[4]).toBeNull();
    expect(b).toContainEqual({ art: 'stepLoeschen', teil: 0, spur: 8, index: 4 });
    expect(b.some((x) => x.art === 'teilWahl')).toBe(false); // kein Teilbefehl (FEHLER 64)
  });

  it('höchstens 50 Stufen', () => {
    const { m } = neu();
    for (let i = 0; i < 60; i++) geste(m, () => drehen(m, 'DJ FILTER', i));
    for (let i = 0; i < 50; i++) zurueck(m);
    expect(m.state.tracks[8].knobs.FILTER).toBe(9);
    zurueck(m);
    expect(m.state.toast).toEqual({ l: 'HISTORY EMPTY', v: 'NOTHING TO UNDO' });
  });

  it('in einer offenen Liste führt SET mit SHIFT aus (KIT: SAMPLE WÄHLEN lädt), sonst nimmt es zurück', () => {
    const f = neu();
    const { m } = f;
    m.setState({ sel: 2 });
    kitOeffnen(m); // KIT (seit F15 ohne SHIFT)
    m.setState({ shift: true }); // ein eingerasteter SHIFT ändert in den KIT-Listen nichts: SET führt aus
    geste(m, () => v(m).pads[8].down()); // SAMPLE WÄHLEN
    const vorher = m.state.tracks[2].sound;
    geste(m, () => v(m).next());
    geste(m, () => v(m).toggle());
    expect(m.state.tracks[2].sound).not.toBe(vorher);
    m.setState({ overlay: null });
    geste(m, () => v(m).toggle()); // keine Liste mehr offen: ZURÜCK
    expect(m.state.tracks[2].sound).toBe(vorher);
    expect(m.state.toast).toEqual({ l: 'UNDO', v: 'TONE' });
  });

  it('SET trägt die Zweitbeschriftung ZURÜCK; BEARBEITEN hat kein RÜCKGÄNGIG-Pad mehr', () => {
    const { m } = neu();
    taste(m, 'EDIT');
    expect(v(m).pads.map((p: { main: string }) => p.main)).not.toContain('RÜCKGÄNGIG');
  });
});
