// Ausnahme beim Zeichnen (Auffang.tsx): Vorher blieb der Bildschirm schwarz, bis man die App beendete. Jetzt baut sich
// die App einmal neu auf und lädt den letzten gespeicherten Stand; kommt gleich die nächste Ausnahme, steht eine Meldung
// im Gehäuse, ein Tipp lädt neu. Die Entscheidung selbst prüft `src/logik/robustheit.test.ts`.
import { test, expect, type Page } from '@playwright/test';
import { bereit } from './hilfe';

const zustand = (p: Page) => p.evaluate(() => (globalThis as any).__groovebox.state);

/** Lässt das nächste Zeichnen scheitern (wie ein Fehler in der Bedienlogik) und ändert dabei den Zustand. */
const zeichnenScheitert = (p: Page, aenderung: Record<string, unknown>) =>
  p.evaluate((a) => {
    const m = (globalThis as any).__groovebox;
    m.__alt = true;
    m.renderVals = () => {
      throw new Error('Test: Zeichnen scheitert');
    };
    m.setState(a);
  }, aenderung);

/** Die App steht wieder, mit einer neuen Bedienlogik (die alte trägt die Marke). */
const neuAufgebaut = (p: Page) =>
  p.waitForFunction(() => {
    const m = (globalThis as any).__groovebox;
    return !!m && !m.__alt && document.querySelectorAll('[data-zone="pad"]').length === 16;
  });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await bereit(page);
  // Erster Start (F12): das leere FIRST BEAT ist offen, der Demo-Beat liegt daneben in der Liste.
  await expect.poll(async () => (await zustand(page)).projects.length).toBe(2);
});

test('eine Ausnahme beim Zeichnen: die App baut sich neu auf, der letzte gespeicherte Stand ist da, der kaputte nicht', async ({ page }) => {
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ bpm: 117 }));
  await page.waitForTimeout(600); // Speicherpause
  await zeichnenScheitert(page, { bpm: 133 });
  await neuAufgebaut(page);
  await expect.poll(async () => (await zustand(page)).bpm).toBe(117);
  await expect(page.getByText('TAP TO RESTART')).toHaveCount(0);
  // Auch nach der Speicherpause steht in der Ablage der Stand, der sich noch zeichnen ließ.
  await page.waitForTimeout(600);
  const id = (await zustand(page)).projId as string;
  const datei = await page.evaluate((k) => JSON.parse(localStorage.getItem(`groovebox/projekte/${k}`)!), id);
  expect(datei.bpm).toBe(117);
});

test('zwei Ausnahmen kurz nacheinander: Meldung im Gehäuse, ein Tipp startet neu', async ({ page }) => {
  await zeichnenScheitert(page, { bpm: 101 });
  await neuAufgebaut(page);
  await zeichnenScheitert(page, { bpm: 102 });
  const meldung = page.getByRole('button', { name: 'Restart' });
  await expect(meldung).toBeVisible();
  await expect(meldung).toContainText('TAP TO RESTART');
  await expect(page.locator('[data-zone="pad"]')).toHaveCount(0);
  await meldung.dispatchEvent('pointerdown');
  await bereit(page);
  await expect(page.locator('[data-zone="pad"]')).toHaveCount(16);
  await expect(page.getByText('TAP TO RESTART')).toHaveCount(0);
});
