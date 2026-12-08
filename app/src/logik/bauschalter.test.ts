// Prüfbuild SEASON TEST (bauschalter.ts): Ein normaler Bau kennt weder den Zusatz noch das vorgezogene Season-Ende; nur
// `VITE_SEASON_TEST=1` beim Bau schaltet beides ein. (Dass der Zusatz auch im gebauten Paket fehlt, prüft
// `scripts/testflight.sh` nach jedem Bau.)
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function laden() {
  vi.resetModules();
  return { schalter: await import('./bauschalter'), season: await import('./season'), setup: await import('./setup') };
}

describe('Bauschalter SEASON TEST', () => {
  it.skip('normaler Bau: aus, Season endet mit dem 31.12.2026, SETUP › INFO zeigt nur die Version', async () => {
    const { schalter, season, setup } = await laden();
    expect(schalter.SEASON_TEST).toBe(false);
    expect(season.SEASON_ENDE).toBe(new Date(2027, 0, 1).getTime());
    expect(setup.INFO_KOPF).toBe('TAKTKERN virtual groovebox ' + setup.VERSION);
    expect(setup.INFO_KOPF).not.toContain('SEASON TEST');
  });

  it('nur der Wert 1 schaltet ein', async () => {
    for (const w of ['true', 'ja', '0', '']) {
      vi.stubEnv('VITE_SEASON_TEST', w);
      expect((await laden()).schalter.SEASON_TEST).toBe(false);
    }
  });

  it('Prüfbuild: Season schon vorbei (ein Start im Dezember 2026 schaltet nicht frei), INFO nennt SEASON TEST', async () => {
    vi.stubEnv('VITE_SEASON_TEST', '1');
    const { schalter, season, setup } = await laden();
    expect(schalter.SEASON_TEST).toBe(true);
    expect(setup.INFO_KOPF).toBe('TAKTKERN ' + setup.VERSION + ' SEASON TEST');
    const dezember = new Date(2026, 11, 3, 18, 0).getTime();
    expect(season.seasonStart(season.SEASON_LEER, 0, dezember)).toMatchObject({ fenster: false, season: { xmas2026: false } });
    // Der Merker aus dem iCloud-Konto schaltet dort frei, ohne Fenster (der Weg, den Willi am Gerät prüft).
    expect(season.seasonAusIcloud(season.SEASON_LEER, true, dezember)).toEqual({ xmas2026: true, fenster: true });
  });
});
