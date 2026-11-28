import { expect, test } from '@playwright/test';
import { bereit, stellung } from './hilfe';

// Englisch überall (Willi 2026-10-27): Build 34 zeigte trotz grüner Prüfungen „SPUR“ (Ansichtsname aus der internen
// Kennung) und „TONART“ (fest in Maschine.tsx). Darum hier der sichtbare Text selbst: jede Ansicht, jede Regler-Seite,
// jede Funktion mit und ohne SHIFT.
const DEUTSCH =
  /[äöüÄÖÜß„]|\b(SPUR|SPUREN|ALLE|PROJEKT|TONART|TEIL|TAKT|TAKTE|KLANG|SEITE|ANSICHT|LÄNGE|STUMM|BEARBEITEN|AKKORD|SPIEL|FORMEN|LEER|LÖSCHEN|FERTIG|SPEICHERN|LADEN|KOPIEREN|EINFÜGEN|IMMER|JEDES|MENGE|TIEF|HOCH|FLÄCHEN|BECKEN|MOLL|DUR|GRUNDTON|TIPP|KLINGT|WÄHLEN|AUS|AN|VON|UND|MIT|Glas|offen|geschlossen)\b/;
const TASTEN = ['PLAY', 'CHORD', 'EDIT', 'MUTE', 'KIT', 'FX', 'SOUND', 'MIX'];

test('sichtbarer Text ohne deutsche Wörter in allen Ansichten, Seiten und Funktionen', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await bereit(page);
  const funde = new Set<string>();
  const pruefen = async (wo: string) => {
    const text = await page.evaluate(() => document.body.innerText);
    for (const zeile of text.split('\n')) if (DEUTSCH.test(zeile)) funde.add(`${wo}: ${zeile.trim()}`);
  };
  for (let v = 0; v < 5; v++) {
    await stellung(page, 'VIEW', v, 5);
    await pruefen(`VIEW ${v}`);
  }
  await stellung(page, 'VIEW', 0, 5);
  for (let s = 0; s < 6; s++) {
    await stellung(page, 'PAGE', s, 6);
    await pruefen(`PAGE ${s}`);
  }
  const shift = page.getByRole('button', { name: 'SHIFT', exact: true });
  for (const t of TASTEN) {
    const taste = page.getByRole('button', { name: new RegExp('^' + t + '( \\(|$)') });
    await taste.click();
    await pruefen(t);
    await shift.click();
    await taste.click();
    await pruefen('SHIFT + ' + t);
    // SHIFT rastet ein (H1): ist es nach der Zweitfunktion noch an, wieder aus.
    if (await page.evaluate(() => (globalThis as any).__groovebox.state.shift)) await shift.click();
    expect(await page.evaluate(() => (globalThis as any).__groovebox.state.shift)).toBe(false);
  }
  expect([...funde]).toEqual([]);
});
