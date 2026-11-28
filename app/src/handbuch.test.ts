// F13: Das PDF in SETUP › MANUAL entsteht aus dem Handbuch (in app/: npm run handbuch). Dieser Test schlägt an, sobald
// Handbuch oder Werkzeug sich geändert haben, ohne dass das PDF neu erzeugt wurde.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const ordner = join(repo, 'docs/handbuch');

describe('Handbuch als PDF (F13)', () => {
  it('das PDF ist so neu wie Handbuch und Werkzeug — sonst in app/: npm run handbuch', () => {
    const stand = JSON.parse(readFileSync(join(ordner, 'TAKTKERN-Manual.pdf.json'), 'utf8')) as { quellen: string[]; sha256: string };
    expect(stand.quellen).toContain('docs/handbuch/TAKTKERN-Manual.md');
    const hash = createHash('sha256');
    for (const q of stand.quellen) hash.update(readFileSync(join(repo, q)));
    expect(hash.digest('hex'), 'PDF veraltet: in app/ npm run handbuch ausführen').toBe(stand.sha256);
  });

  it('das PDF liegt bei und wird mit der App ausgeliefert', () => {
    const pdf = readFileSync(join(ordner, 'TAKTKERN-Manual.pdf'));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const conf = JSON.parse(readFileSync(join(repo, 'app/src-tauri/tauri.conf.json'), 'utf8')) as { bundle: { resources: Record<string, string> } };
    expect(conf.bundle.resources['../../docs/handbuch/TAKTKERN-Manual.pdf']).toBe('TAKTKERN-Manual.pdf');
  });
});
