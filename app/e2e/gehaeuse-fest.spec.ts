// Willis Lauf-2-Punkt 4: Das Gehäuse ist fest. In keinem Modus darf Text eine Zone, ein Pad oder eine Taste
// verschieben oder vergrößern. Geprüft wird jeder Pad-Modus × SHIFT × Ansicht, dazu Listen und Namenseingabe —
// mit den längsten echten Namen aus der Klangbibliothek auf allen 16 Spuren.
import { type Page } from '@playwright/test';
import { expect, test, bereit } from './hilfe';

import { readFileSync } from 'node:fs';

/** Lauf 14: Manifest der Gerätebilder (Kappen `teil`, Pad-Plätze). */
const GERAET_JSON = JSON.parse(readFileSync(new URL('../src/geraet-hoch.json', import.meta.url), 'utf8'));

type Rechteck = { x: number; y: number; w: number; h: number };

/** Die 16 längsten Preset-Namen aus `assets/effekte.json` (eine Quelle mit Motor und App). */
const PRESET_NAMEN = (JSON.parse(readFileSync(new URL('../../assets/effekte.json', import.meta.url), 'utf8')) as {
  presets: { name: string }[];
}).presets.map((p) => p.name).sort((a, b) => b.length - a.length).slice(0, 16);

async function messen(p: Page) {
  // Lauf 16 (FEHLER-Eintrag): React zeichnet nach `setState` erst im nächsten Durchgang; ohne Warten maß jede Runde den
  // vorigen Zustand (der letzte einer Schleife blieb ungemessen). Zwei Animationsbilder = das neue Bild steht.
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return p.evaluate(() => {
    const r = (e: Element) => {
      const b = e.getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
    };
    const zone = (n: string) => r(document.querySelector(`[data-zone="${n}"]`)!);
    const pads = [...document.querySelectorAll('[data-zone="pad"]')].map(r);
    const display = document.querySelector('[data-zone="display"]')!;
    const db = display.getBoundingClientRect();
    // Text, der seitlich aus dem Display ragt
    const raus = [...display.querySelectorAll('span,div')]
      .filter((e) => e.children.length === 0 && e.textContent)
      .filter((e) => {
        // F18: Der Name der markierten Zeile läuft in seinem Rahmen durch und ist dort abgeschnitten; gemessen wird der Rahmen.
        const b = (e.parentElement?.hasAttribute('data-lauf') ? e.parentElement : e).getBoundingClientRect();
        return b.width > 0 && (b.right > db.right + 0.5 || b.left < db.left - 0.5 || b.bottom > db.bottom + 0.5);
      })
      .map((e) => e.textContent);
    // Pad-Inhalt, der aus seinem Pad ragt
    const padRaus = [...document.querySelectorAll('[data-zone="pad"]')].flatMap((pad) => {
      const pb = pad.getBoundingClientRect();
      return [...pad.querySelectorAll('span')]
        .filter((s) => {
          const b = s.getBoundingClientRect();
          return b.width > 0 && (b.right > pb.right + 0.5 || b.bottom > pb.bottom + 0.5);
        })
        .map((s) => s.textContent)
        // Das Etikett oben im Pad steht in einer Zeile (Gegenprüfung Lauf 9, Befund 11: „TEIL 16 · NÄCHSTER“ brach um).
        .concat([pad.children[1]].filter((t) => {
          if (!t?.textContent) return false;
          const rg = document.createRange();
          rg.selectNodeContents(t);
          // Zweite Zeile = ein Stück liegt mehr als eine halbe Zeilenhöhe tiefer (Glyphen wie „·“ verrücken die Oberkante
          // um ein, zwei Pixel).
          const q = [...rg.getClientRects()];
          return q.some((x) => x.top > q[0].top + q[0].height / 2);
        }).map((t) => 'umgebrochen: ' + t!.textContent))
        // Lauf 15 (FEHLER F1): eine feste Beschriftung (Etikett SAMPLE: die Aktionen) bricht nicht mitten im Wort um
        // („IMPORTIERE/N“). Namen aus der Namenseingabe (12 Zeichen) dürfen zweizeilig umbrechen — nur dort eng gefasst.
        .concat([pad.children[2]?.firstChild].filter((t): t is Text => {
          if (pad.children[1]?.textContent !== 'SAMPLE' || !(t instanceof Text) || !t.textContent || /[\s\-/·]/.test(t.textContent)) return false;
          const rg = document.createRange();
          rg.selectNodeContents(t);
          const q = [...rg.getClientRects()];
          return q.some((x) => x.top > q[0].top + q[0].height / 2);
        }).map((t) => 'Wort umgebrochen: ' + t.textContent));
    });
    // Jedes feste Bauteil einzeln (Prüfbefund Lauf 2: die Zone „kopf“ blieb gleich groß, PLAY/REC schrumpften darin).
    const bauteile: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const e of document.querySelectorAll('[data-zone="kopf"] > *, [data-zone="bedien"] button, [data-zone="bedien"] [role="slider"], [data-zone="tasten"] button, [data-zone="ansicht"] [role="slider"]')) {
      // Regler nach Nummer, nicht nach Beschriftung (die wechselt mit der Seite; Lauf 8: KIT-Seiten).
      const name = (e.getAttribute('aria-label') ?? e.tagName).replace(/^(Regler \d+):.*$/, '$1');
      bauteile[name + '#' + [...e.parentElement!.children].indexOf(e)] = r(e);
    }
    // Inhalt des Displays darf nicht in die Reglerzeile ragen
    const rz = document.querySelector('[data-zone="reglerzeile"]')!.getBoundingClientRect();
    const inhalt = document.querySelector('[data-zone="inhalt"]')!;
    const ueberlapp = [...inhalt.querySelectorAll('button, div > span')]
      .filter((e) => { const b = e.getBoundingClientRect(); return b.height > 0 && b.bottom > rz.top + 0.5 && getComputedStyle(e).position !== 'absolute'; })
      .map((e) => (e.textContent ?? '').slice(0, 20));
    // Abgeschnittener Text ohne Auslassungszeichen (Text breiter als sein Kasten)
    const abgeschnitten = [...document.querySelectorAll('[data-zone="display"] span')]
      .filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis')
      .map((e) => e.textContent);
    // Lauf 10 (B23, FEHLER 68): Titelzeile — Ansicht und Spur ganz lesbar, der Klang rechts darf nur mit „…“ gekürzt
    // werden, und die drei Felder überlagern sich nie.
    const titel: string[] = [];
    const [links, mitte, rechts] = [...display.firstElementChild!.firstElementChild!.children] as HTMLElement[];
    const breite = (e: HTMLElement) => { const rg = document.createRange(); rg.selectNodeContents(e); return rg.getBoundingClientRect().width; };
    const [bl, bm, br] = [links, mitte, rechts].map((e) => e.getBoundingClientRect());
    if (bl.right > bm.left + 0.5 || bm.right > br.left + 0.5) titel.push(`Titelzeile überlagert: ${links.textContent} | ${mitte.textContent} | ${rechts.textContent}`);
    for (const e of [links, mitte]) if (breite(e) > e.getBoundingClientRect().width + 0.5 || e.scrollWidth > e.clientWidth + 1) titel.push(`Titelzeile gekürzt: ${e.textContent}`);
    if (rechts.scrollWidth > rechts.clientWidth + 1 && getComputedStyle(rechts).textOverflow !== 'ellipsis') titel.push(`Klang abgeschnitten ohne „…“: ${rechts.textContent}`);
    if (br.right > db.right + 0.5) titel.push(`Klang ragt hinaus: ${rechts.textContent}`);
    // Gegenprüfung Lauf 14, Befund 2: Kontextzeile — links und rechts in der Inhaltsbreite, mindestens 4 px Abstand
    // (SETUP › INFO mit Name und Version lief in „10/44“ und über den Rand).
    const kontext = display.firstElementChild!.children[1] as HTMLElement;
    const [kl, kr] = [...kontext.children].map((e) => { const rg = document.createRange(); rg.selectNodeContents(e); return rg.getBoundingClientRect(); });
    const kb = kontext.getBoundingClientRect();
    if (kl && kr && (kr.width > 0 && kl.right > kr.left - 4)) titel.push(`Kontextzeile: links und rechts berühren sich: ${kontext.textContent}`);
    if (kl && (kl.right > kb.right + 0.5 || (kr && kr.right > kb.right + 0.5))) titel.push(`Kontextzeile ragt hinaus: ${kontext.textContent}`);
    return {
      bauteile, ueberlapp, abgeschnitten, titel,
      gehaeuse: zone('gehaeuse'), kopf: zone('kopf'), ansicht: zone('ansicht'), display: zone('display'),
      bedien: zone('bedien'), tasten: zone('tasten'), pads: zone('pads'), padListe: pads, raus, padRaus,
    };
  });
}

// Lauf 6: PROJEKT/SETUP sind keine Pad-Modi mehr (Ansicht bzw. Listeneintrag), dafür SPUR und BEARBEITEN.
// Lauf 9: TEIL statt SZENE und SONG.
// Lauf 9, T4: Tastenfeld 2 × 4 — ARP und HILFE sind keine Pad-Modi mehr, dazu FORMEN, MIX, MASTER.
const MODI = ['spiel', 'spuren', 'step' /* 1.2.0 */, 'akkord', 'tonart', 'teil', 'bearbeiten', 'stumm', 'solo', 'kit', 'spurfx', 'fx',
  'sound', 'formen', 'mix', 'master'];

test('Gehäuse, Zonen und Pads bleiben in jedem Modus gleich groß, kein Text ragt heraus', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await bereit(page);
  await page.evaluate(() => document.fonts.ready);
  const start = await messen(page);
  // Längste echte Klangnamen auf allen Spuren, langer Projektname.
  await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    const sounds = Object.values((globalThis as any).__groovebox_sounds) as string[][];
    const alle = sounds.flat().sort((a, b) => b.length - a.length);
    l.setState({
      tracks: l.state.tracks.map((t: any, i: number) => ({ ...t, sound: alle[i % 8] ?? t.sound })),
      projName: 'BETONGARTEN1',
      // längste Anzeigewerte im Kopf-Display (Prüfbefund: Tempo ab 100 und „C# DORISCH“ stauchten PLAY/REC)
      bpm: 200, root: 1, scale: 2,
      // 16 Teile, der letzte vorgemerkt (Gegenprüfung Lauf 9, Befund 11: „TEIL 16 · NÄCHSTER“ brach auf dem Pad um).
      // T4 (Willi 2026-10-25): jeder Teil mit dem längsten Namen (12 Zeichen) — groß auf dem Teil-Pad.
      teile: l.state.teile.concat(Array.from({ length: 16 - l.state.teile.length }, () => ({ mute: {}, pat: null }))).map((x: object) => ({ ...x, name: 'BREAKDOWN 12' })),
      queued: 15, tSel: 15,
    });
  });
  const fehler: string[] = [];
  const gleich = (a: Rechteck, b: Rechteck) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  for (const modus of MODI) for (const shift of [false, true]) for (const view of ['spur', 'alle', 'song', 'projekt', 'setup']) {
    for (const [sel, cat] of [[0, 0], [8, 5], [9, 2]]) {
      await page.evaluate(([m, s, v, sl, c]) => {
        (globalThis as any).__groovebox.setState({ padMode: m, shift: s, view: v, sel: sl, cat: c, sel2: 0, overlay: null, ovHide: false });
      }, [modus, shift, view, sel, cat] as const);
      const m = await messen(page);
      const ort = `${modus}${shift ? '+SHIFT' : ''}/${view}/Spur ${sel + 1}`;
      for (const z of ['gehaeuse', 'kopf', 'ansicht', 'display', 'bedien', 'tasten', 'pads'] as const) {
        if (!gleich(m[z], start[z])) fehler.push(`${ort}: Zone ${z} ${JSON.stringify(m[z])} statt ${JSON.stringify(start[z])}`);
      }
      const reihen = new Set(m.padListe.map((p) => p.h));
      if (reihen.size > 1) fehler.push(`${ort}: Pads ungleich hoch ${[...reihen].join('/')}`);
      for (const p of m.padListe) {
        if (p.y + p.h > m.pads.y + m.pads.h || p.x + p.w > m.pads.x + m.pads.w) fehler.push(`${ort}: Pad ragt aus der Wanne`);
      }
      if (m.raus.length) fehler.push(`${ort}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
      if (m.padRaus.length) fehler.push(`${ort}: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
      for (const [k, b] of Object.entries(m.bauteile)) {
        if (!start.bauteile[k] || !gleich(b, start.bauteile[k])) fehler.push(`${ort}: Bauteil ${k} ${JSON.stringify(b)} statt ${JSON.stringify(start.bauteile[k])}`);
      }
      if (m.ueberlapp.length) fehler.push(`${ort}: Inhalt ragt in die Reglerzeile: ${m.ueberlapp.slice(0, 3).join(' | ')}`);
      if (m.abgeschnitten.length) fehler.push(`${ort}: Text abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
      fehler.push(...m.titel.map((t) => `${ort}: ${t}`));
    }
  }
  // Lauf 13 (B35): alle zehn FORMEN-Abschnitte auf MODUS mit Grundstellung und mit den längsten Werten (Reglerzeile,
  // Beschriftung über den Reglern, Pads der Reihen 3–4).
  for (let ab = 0; ab < 10; ab++) for (const extrem of [false, true]) for (const sel of [1, 8]) {
    await page.evaluate(([a, x, sl]) => {
      const l = (globalThis as any).__groovebox;
      const lang = { start: 99, laenge: 1, tune: -24, att: 99, rel: 99, typ: 2, freq: 37, reso: 100, fenv: 100, lziel: 2, ltempo: 6, ltiefe: 100, lform: 3,
        drive: 100, crush: 100, mono: 2, glide: 100, unison: 4, choke: 2, gpos: 100, ggroesse: 77, gdichte: 100, gstreu: 100,
        pstart: -24, pzeit: 77, pkurve: 100, sart: 0, sstart: 99, slaenge: 100, sblende: 100, zton: 100, zlaut: 100, zstart: 100, zfilter: 100 };
      const tracks = l.state.tracks.map((t: any, i: number) => (i === sl ? { ...t, form: x ? { ...t.form, ...lang } : t.form } : t));
      // Automation L4: mit den längsten Werten zugleich im Lock-Modus auf Step 128 (längster Seitenname „LOCK 128 · …“).
      l.setState({ tracks, padMode: 'formen', shift: true, view: 'spur', page: 'modus', formAb: a, sel: sl, overlay: null, ovHide: false, rec: x, cursor: x ? 127 : 0 });
    }, [ab, extrem, sel] as const);
    const m = await messen(page);
    const ort = `FORMEN Abschnitt ${ab}${extrem ? ' (längste Werte)' : ''}/Spur ${sel + 1}`;
    // Beschriftung und Wert über den Reglern ganz lesbar, auch nicht mit „…“ gekürzt (FEHLER Regel C8; „KORNGRÖSSE“ war es).
    const gekuerzt = await page.locator('[data-zone="reglerzeile"] span').evaluateAll((es) =>
      es.filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    if (gekuerzt.length) fehler.push(`${ort}: Reglerzeile gekürzt: ${gekuerzt.join(' | ')}`);
    for (const z of ['gehaeuse', 'display', 'bedien', 'tasten', 'pads'] as const) if (!gleich(m[z], start[z])) fehler.push(`${ort}: Zone ${z} verschoben`);
    if (m.raus.length) fehler.push(`${ort}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.padRaus.length) fehler.push(`${ort}: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
    if (m.ueberlapp.length) fehler.push(`${ort}: Inhalt ragt in die Reglerzeile: ${m.ueberlapp.slice(0, 3).join(' | ')}`);
    if (m.abgeschnitten.length) fehler.push(`${ort}: Text abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
  }
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ rec: false, cursor: 0 }));
  // Listen und Eingaben, die es nur über Aktionen gibt: Sample-Liste, Kit-Liste, Namenseingabe, Projektliste.
  for (const ov of ['samples', 'kits', 'projekte', 'name', 'setup', 'projekt', 'info' /* Lauf 7, T16: Credits */, 'hilfe' /* Lauf 9 */, 'export' /* Lauf 12, B41 */]) {
    await page.evaluate((o) => {
      const l = (globalThis as any).__groovebox;
      const extra: Record<string, unknown> = o === 'name' ? { nameEd: { chars: 'BETONGARTEN1'.split(''), pos: 11, mode: 'rename' } } : {};
      // Lauf 7, T15: Sample-Liste mit echten Kit-Teilen (Slot 6), eigene Kits mit mehreren Einträgen.
      if (o === 'samples') extra.sel = 5;
      if (o === 'setup') extra.pufferIst = 1024; // längster Eintrag „128 · IST 1024“
      // Lauf 16: LATENZ je Mikro mit dem längsten Wert „−150 MS“, die Liste unten (LATENZ KABEL markiert).
      if (o === 'setup') { extra.setup = l.state.setup.map((x: number, i: number) => (i >= 10 ? 0 : x)); extra.setupSel = 12; }
      if (o === 'kits') extra.kits = ['KIT 01', 'KIT 02', 'KIT 99'].map((name) => ({ name, slots: [] }));
      if (o === 'hilfe') extra.helpIdx = 7; // BEARBEITEN: längster Hilfetext (Lauf 16: NOTE davor)
      if (o === 'info') extra.infoSel = 9; // Lauf 14: Name, Version und „10/44“ in der Kontextzeile
      if (o === 'export') extra.exportFertig = { titel: 'EXPORT STEMS', n: 16 }; // längste Kopfzeile
      // B59/B60: NAME und INTERPRET mit je 12 × W (Namenseingabe), INTERPRET markiert.
      if (o === 'projekt') Object.assign(extra, { projName: 'WWWWWWWWWWWW', interpret: 'WWWWWWWWWWWW', projSel: 1 });
      l.setState({ padMode: 'spiel', overlay: o, shift: false, view: 'projekt', ...extra }); // Lauf 6: PROJEKT ist eine Ansicht
    }, ov);
    const m = await messen(page);
    for (const z of ['gehaeuse', 'tasten', 'pads', 'display'] as const) {
      if (!gleich(m[z], start[z])) fehler.push(`${ov}: Zone ${z} verschoben`);
    }
    if (m.raus.length) fehler.push(`${ov}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.padRaus.length) fehler.push(`${ov}: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
    fehler.push(...m.titel.map((t) => `${ov}: ${t}`));
  }
  // Lauf 12, T5/T6: MASTER mit offenem HALL bzw. ECHO (Bild statt Liste, längste Regler-Werte) und mit der Liste, je mit
  // Summenpegel und Meldung („ZU LAUT“; „LIMIT −5.9 DB“ ist gleich lang wie die längste Stufe darunter).
  for (const seite of ['hall', 'echo', null]) {
    await page.evaluate((s) => {
      const l = (globalThis as any).__groovebox;
      l.setState({ padMode: 'master', shift: true, view: 'spur', page: 'modus', overlay: null, ovHide: false, masterSeite: s,
        raum: { g: 100, d: 100, v: 100, p: 100 }, echoW: { z: 4, r: 90, f: 90, pp: 1 }, masterFx: [{ n: 'LOUDER', m: 100 }] });
      l.pegelSetzen(Array(16).fill(1), [3, 3], 5.9, 1000);
      l.pegelSetzen(Array(16).fill(1), [3, 3], 12, 1001);
    }, seite);
    const m = await messen(page);
    for (const z of ['gehaeuse', 'tasten', 'pads', 'display'] as const) {
      if (!gleich(m[z], start[z])) fehler.push(`master ${seite}: Zone ${z} verschoben`);
    }
    if (m.raus.length) fehler.push(`master ${seite}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.padRaus.length) fehler.push(`master ${seite}: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
    fehler.push(...m.titel.map((t) => `master ${seite}: ${t}`));
  }
  // Lauf 9, T16: jedes HILFE-Thema — kein Text ragt aus dem Display, keine Zeile wird abgeschnitten. Lauf 15: die Zahl
  // der Themen kommt aus der Anzeige („1/20“); bis Lauf 14 stand hier 18 und MASTER (das 19.) blieb ungeprüft.
  const themen = await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    l.setState({ overlay: 'hilfe', helpIdx: 0, view: 'setup' });
    return Number(l.renderVals().ctxRight.split('/')[1]);
  });
  expect(themen).toBe(22); // Lauf 16: NOTE, VOCALS; F15: DRUMS entfällt; 1.2.0: STEP
  for (let thema = 0; thema < themen; thema++) {
    await page.evaluate((i) => (globalThis as any).__groovebox.setState({ overlay: 'hilfe', helpIdx: i, view: 'setup' }), thema);
    const m = await messen(page);
    if (m.raus.length) fehler.push(`HILFE ${thema}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.abgeschnitten.length) fehler.push(`HILFE ${thema}: abgeschnitten: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
  }
  // Lauf 8 (B13): jeder Unterordner jeder Kategorie im SOUND-Modus (Ordner-Pads, Liste mit Zwischenzeilen), dazu die
  // Sample-Liste durchgeblättert.
  const ordnerFehler = await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    const aus: string[] = [];
    // Lauf 15 (B33): Kategorie 8 (SAMPLE) hat einen Ordner (ALLE) und Aktions-Pads; auch mit einem Ordner-Index dahinter
    // (nur per Zustand erreichbar) 16 Pads und kein Absturz (Zwischenhalt Lauf 10, Befund 11).
    for (let c = 0; c < 8; c++) for (let o = 0; o < 8; o++) {
      l.setState({ padMode: 'sound', overlay: null, ovHide: false, shift: false, view: 'spur', cat: c, ordner: o, sel2: 0 });
      const v = l.renderVals();
      if (v.pads.length !== 16) aus.push(`SOUND ${c}/${o}: ${v.pads.length} Pads`);
    }
    return aus;
  });
  fehler.push(...ordnerFehler);
  // Lauf 15 (B33): SAMPLE mit den längsten Namen (12 × W, Namenseingabe) und Grundton-Etikett.
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ samples: [0, 1, 2, 3, 4, 5, 6].map((k) => ({ id: `s-${k}`, name: 'WWWWWWWWWWWW', art: k % 2 ? 'melodie' : 'schlag', grundton: 61, laenge: 30, zeit: k })) }));
  // Lauf 15 (B33): AUFNEHMEN in jeder Phase mit den längsten Werten (−60 DB, 30,0 S, AIRPODS, „SCHNEIDET, NORMALISIERT“).
  for (const phase of ['start', 'bereit', 'laeuft', 'rechnet']) {
    await page.evaluate((p) => (globalThis as any).__groovebox.setState({ padMode: 'sound', cat: 7, overlay: null, ovHide: false, schwelle: -60, aufnahme: { phase: p, mikro: p === 'start' ? '' : 'AIRPODS', pegel: -0.4, sek: 30 } }), phase);
    // Lauf 16 (FEHLER-Eintrag): erst messen, wenn das Bild diesen Zustand zeigt — vorher maß jede Runde den vorigen.
    await page.waitForFunction((p) => document.querySelector('[data-zone="display"]')!.textContent!.includes(({ start: 'MIC …', bereit: 'READY', laeuft: 'RECORDING', rechnet: 'RENDERING' } as Record<string, string>)[p]), phase);
    const m = await messen(page);
    for (const z of ['gehaeuse', 'tasten', 'pads', 'display'] as const) {
      if (!gleich(m[z], start[z])) fehler.push(`AUFNEHMEN ${phase}: Zone ${z} verschoben`);
    }
    if (m.raus.length) fehler.push(`AUFNEHMEN ${phase}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.abgeschnitten.length) fehler.push(`AUFNEHMEN ${phase}: Text abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
    if (m.titel.length) fehler.push(`AUFNEHMEN ${phase}: ${m.titel.join(' | ')}`);
  }
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ aufnahme: null }));
  // Lauf 16 (B34): Take-Aufnahme in jeder Phase mit den längsten Werten (TAKE 8, 999,9 S, OHNE KOPFHÖRER bzw. AIRPODS).
  for (const [phase, kh] of [['start', true], ['wartet', false], ['laeuft', false], ['laeuft', true]] as const) {
    await page.evaluate(([p, k]) => {
      const l = (globalThis as any).__groovebox;
      l.updTrack(5, (t: any) => { t.sound = 'vocals'; });
      const teile = l.state.teile.slice();
      teile[0] = { ...teile[0], takes: { 5: { ids: ['t-1', 't-2', 't-3', 't-4', 't-5', 't-6', 't-7', null], aktiv: 0 } } };
      l.setState({ teile, sel: 5, padMode: 'spiel', overlay: null, view: 'spur', playing: true, takeAufn: { phase: p, nr: 1, teil: 0, spur: 5, mikro: 'AIRPODS', kopfhoerer: k, sek: 999.9 } });
    }, [phase, kh] as const);
    // Das Bild zeichnet React nach dem Zustand neu — erst danach messen (sonst misst die Runde den vorigen Zustand).
    await page.waitForFunction((p) => document.querySelector('[data-zone="display"]')!.textContent!.includes(p === 'start' ? 'MIC …' : p === 'wartet' ? 'WAITING' : 'RECORDING'), phase);
    const m = await messen(page);
    for (const z of ['gehaeuse', 'tasten', 'pads', 'display'] as const) {
      if (!gleich(m[z], start[z])) fehler.push(`TAKE ${phase}: Zone ${z} verschoben`);
    }
    if (m.raus.length) fehler.push(`TAKE ${phase}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.abgeschnitten.length) fehler.push(`TAKE ${phase}: Text abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
    if (m.titel.length) fehler.push(`TAKE ${phase}: ${m.titel.join(' | ')}`);
  }
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ takeAufn: null, playing: false }));
  for (const [c, o] of [[0, 0], [0, 3], [0, 6], [4, 3], [5, 0], [6, 3], [2, 4], [7, 0]]) {
    await page.evaluate(([cc, oo]) => {
      const l = (globalThis as any).__groovebox;
      l.setState({ padMode: 'sound', overlay: null, ovHide: false, shift: false, view: 'spur', cat: cc, ordner: oo, sel2: 1 });
    }, [c, o]);
    const m = await messen(page);
    for (const z of ['gehaeuse', 'tasten', 'pads', 'display'] as const) {
      if (!gleich(m[z], start[z])) fehler.push(`SOUND ${c}/${o}: Zone ${z} verschoben`);
    }
    if (m.raus.length) fehler.push(`SOUND ${c}/${o}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.padRaus.length) fehler.push(`SOUND ${c}/${o}: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
    if (m.abgeschnitten.length) fehler.push(`SOUND ${c}/${o}: Text abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
  }
  // Lauf 7, T15: KIT-Pads mit dem längsten Teil-Namen jeder Slot-Rolle („Teil Kit“ auf dem Pad).
  await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    const tracks = l.state.tracks.slice();
    for (let s = 0; s < 8; s++) {
      // Die Liste zeigt ein Fenster um die Auswahl: einmal durchblättern, um alle Namen zu sehen.
      const namen: string[] = [];
      for (let i = 0; i < 120; i++) {
        l.setState({ sel: s, overlay: 'samples', view: 'spur', smpSel: i });
        namen.push(...l.renderVals().listRows.map((r: { name: string }) => r.name));
      }
      tracks[s] = { ...tracks[s], sound: namen.reduce((a, b) => (b.length > a.length ? b : a), '') };
    }
    l.setState({ tracks, overlay: null, padMode: 'kit', sel: 0, shift: false });
  });
  {
    const m = await messen(page);
    for (const z of ['gehaeuse', 'tasten', 'pads', 'display'] as const) {
      if (!gleich(m[z], start[z])) fehler.push(`KIT lange Teile: Zone ${z} verschoben`);
    }
    if (m.padRaus.length) fehler.push(`KIT lange Teile: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
  }
  // Lauf 10, T4 (B24): Spurnamen = Unterordner der Klänge. Alle 16 Spuren mit den längsten Ordnernamen (auch auf den
  // Kit-Spuren 1–8), Spur 9 mit einem eigenen Klang, dessen Name 12 breite Zeichen hat — auf Pads (SPUR, MIX, STUMM,
  // SOLO, DRUMS, KIT), in ALLE, in der Titelzeile und im MIX-Kontext.
  await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    const ordner = (globalThis as any).__groovebox_ordner as Record<string, { name: string; eintraege: { name: string; kopf?: string }[] }[]>;
    const lang = Object.values(ordner).flat().sort((a, b) => b.name.length - a.name.length);
    const tracks = l.state.tracks.map((t: any, i: number) => ({ ...t, sound: lang[i % lang.length].eintraege.find((e) => !e.kopf)!.name }));
    // geformt (ein ungeformter eigener Klang benennt keine Spur, Zwischenhalt Lauf 10, Befund 2)
    tracks[8] = { ...tracks[8], form: { ...tracks[8].form, freq: 40 } };
    l.setState({ tracks, eigene: [{ name: 'WWWWWWWWWWWW', sound: tracks[8].sound, form: tracks[8].form, decay: tracks[8].knobs.DECAY ?? 100 }] });
  });
  for (const [modus, shift, view] of [['spuren', true, 'spur'], ['mix', false, 'spur'], ['stumm', false, 'alle'], ['solo', true, 'alle'], ['kit', true, 'spur'], ['step', false, 'spur']] as const) {
    for (const sel of [0, 8, 15]) {
      await page.evaluate(([m, s, v, sl]) => (globalThis as any).__groovebox.setState({ padMode: m, shift: s, view: v, sel: sl, overlay: null, ovHide: false }), [modus, shift, view, sel] as const);
      const m = await messen(page);
      const ort = `Ordnernamen ${modus}/${view}/Spur ${sel + 1}`;
      if ((await page.evaluate(() => (globalThis as any).__groovebox.spurName(8))) !== 'WWWWWWWWWWWW') fehler.push(`${ort}: eigener Klang ohne Namen`);
      for (const z of ['gehaeuse', 'tasten', 'pads', 'display'] as const) if (!gleich(m[z], start[z])) fehler.push(`${ort}: Zone ${z} verschoben`);
      if (m.raus.length) fehler.push(`${ort}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
      if (m.padRaus.length) fehler.push(`${ort}: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
      if (m.abgeschnitten.length) fehler.push(`${ort}: Text abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
      fehler.push(...m.titel.map((t) => `${ort}: ${t}`));
    }
  }
  // Zwischenhalt Lauf 10, Befund 8: In ALLE ist die Spurlänge („/127“) nie gekürzt, auch neben den längsten Namen.
  await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    l.setState({ view: 'alle', padMode: 'spiel', shift: false, overlay: null, tracks: l.state.tracks.map((t: any) => ({ ...t, len: 127 })) });
  });
  {
    const eng = await page.locator('[data-zone="spurlaenge"]').evaluateAll((es) => es.filter((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return !e.textContent || r.getBoundingClientRect().width > e.getBoundingClientRect().width + 0.5;
    }).map((e) => e.textContent));
    if (eng.length) fehler.push(`ALLE: Spurlänge gekürzt oder leer: ${eng.join(' ')}`);
  }
  // Lauf 5: SPUR-FX-Pads und Effekt-Liste im Display mit den längsten Preset-Namen (FEHLER.md Nr. 50).
  await page.evaluate((namen) => {
    const l = (globalThis as any).__groovebox;
    l.props.spurFx = () => namen;
    const tracks = l.state.tracks.slice();
    tracks[l.state.sel] = { ...tracks[l.state.sel], chain: namen.slice(0, 3), chainMenge: [100, 100, 100] };
    l.setState({ padMode: 'spurfx', overlay: null, ovHide: false, shift: false, view: 'spur', tracks });
  }, PRESET_NAMEN);
  {
    const m = await messen(page);
    for (const z of ['gehaeuse', 'tasten', 'pads', 'display'] as const) {
      if (!gleich(m[z], start[z])) fehler.push(`Spur-FX: Zone ${z} verschoben`);
    }
    if (m.raus.length) fehler.push(`Spur-FX: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.padRaus.length) fehler.push(`Spur-FX: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
    if (m.abgeschnitten.length) fehler.push(`Spur-FX: Text abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
  }
  // Lauf 17 (Regel 16): Regler-Seiten der drei Stimm-Effekte mit den längsten Werten (TERZ + QUINTE, TÖNE VON mit dem
  // längsten Spurnamen, 100 %) — Beschriftung und Wert ganz lesbar, Pads mit „KORRIGIEREN“. H3 (Fixes nach Build 30):
  // HARMONIE · TÖNE VON auf TONART und auf der Spur mit dem längsten Namen („TERZ + QUINTE · AKKORD nn“).
  for (const [name, werte] of [['Tune', { tempo: 100 }], ['Harmony', { intervall: 2 }], ['Harmony', { intervall: 2, hvon: 1 }], ['Harmony', { intervall: 3 }], ['Vocoder', { klang: 100, mischung: 100 }]] as const) {
    await page.evaluate(([n, w]) => {
      const l = (globalThis as any).__groovebox;
      l.props.spurFx = () => ['Presence', 'De-Ess', 'Phone', 'Radio', 'Double', 'Echo Throw', 'Reverb', 'Tune', 'Harmony', 'Vocoder'];
      const tracks = l.state.tracks.slice();
      // TÖNE VON: die Melodie-Spur mit dem längsten Namen.
      const lang = tracks.map((_: unknown, i: number) => i).filter((i: number) => i !== 5 && l.spurArt(i) === 'melodie')
        .sort((a: number, b: number) => l.spurName(b).length - l.spurName(a).length)[0];
      tracks[5] = { ...tracks[5], sound: 'vocals', chain: ['Tune', 'Harmony', 'Vocoder'], chainMenge: [100, 100, 100], stimmFx: { ...w, von: lang, ...('hvon' in w ? { hvon: lang } : {}) } };
      l.setState({ tracks, sel: 5, padMode: 'spurfx', overlay: null, ovHide: false, shift: false, view: 'spur', page: 'modus', fxSeite: { spur: 5, name: n } });
    }, [name, werte] as const);
    await page.waitForFunction((n) => document.querySelector('[data-zone="reglerzeile"]')!.textContent!.includes(n === 'Tune' ? 'SPEED' : n === 'Harmony' ? 'INTERVAL' : 'SOURCE'), name);
    const m = await messen(page);
    const ort = `Stimm-Effekt ${name} ${JSON.stringify(werte)}`;
    const gekuerzt = await page.locator('[data-zone="reglerzeile"] span').evaluateAll((es) =>
      es.filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    if (gekuerzt.length) fehler.push(`${ort}: Reglerzeile gekürzt: ${gekuerzt.join(' | ')}`);
    for (const z of ['gehaeuse', 'display', 'bedien', 'tasten', 'pads'] as const) if (!gleich(m[z], start[z])) fehler.push(`${ort}: Zone ${z} verschoben`);
    if (m.raus.length) fehler.push(`${ort}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.padRaus.length) fehler.push(`${ort}: Text ragt aus dem Pad: ${m.padRaus.slice(0, 3).join(' | ')}`);
    if (m.abgeschnitten.length) fehler.push(`${ort}: Text abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
    // Visuelles Gate Lauf 17, T1 (FEHLER F1, einzeilige Beschriftungen auf Umbruch prüfen): Der Seitenname links in der
    // Reglerzeile ragt nicht in die Regler, und kein Wort auf einem Pad oder im Seitennamen ist breiter als sein Platz (es
    // bräche mitten im Wort, „KORRIGIERE / N“). Trennstellen: Leerzeichen und weiches Trennzeichen.
    const bruch = await page.evaluate(() => {
      const aus: string[] = [];
      const name = document.querySelector('[data-zone="reglerzeile"] > div > span') as HTMLElement;
      const erster = document.querySelector('[data-zone="reglerzeile"] > div:nth-child(2)') as HTMLElement;
      if (name.getBoundingClientRect().right > erster.getBoundingClientRect().left + 0.5) aus.push(`Seitenname ragt in die Regler: ${name.textContent}`);
      const zuBreit = (e: HTMLElement) => {
        const probe = document.createElement('span');
        probe.style.cssText = `position:absolute; visibility:hidden; white-space:nowrap; font:${getComputedStyle(e).font}; letter-spacing:${getComputedStyle(e).letterSpacing}`;
        document.body.appendChild(probe);
        const breit = (e.firstChild?.textContent ?? '').split(/[ \u00AD]/).filter((w) => { probe.textContent = w; return probe.getBoundingClientRect().width > e.clientWidth + 0.5; });
        probe.remove();
        return breit;
      };
      for (const e of [...document.querySelectorAll('[data-zone="pad"] > span:last-child')] as HTMLElement[]) for (const w of zuBreit(e)) aus.push(`Pad-Wort bricht mitten durch: ${w}`);
      for (const w of zuBreit(name)) aus.push(`Seitenname-Wort bricht mitten durch: ${w}`);
      return aus;
    });
    for (const b of bruch) fehler.push(`${ort}: ${b}`);
  }
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ fxSeite: null }));
  // Meldungsfeld mit dem längsten echten Klangnamen (z. B. nach SOUND → SET „GELADEN“).
  await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    const alle = (Object.values((globalThis as any).__groovebox_sounds) as string[][]).flat().sort((a, b) => b.length - a.length);
    l.setState({ padMode: 'spiel', overlay: null, toast: { l: 'IN SLOT HI-HAT', v: alle[0] } });
  });
  {
    const m = await messen(page);
    if (m.raus.length) fehler.push(`Meldung: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
  }
  // Lauf 15 (B33, Regeln 8, 9, 13): längste Sample-Meldungen — LÖSCHEN-Nachfrage mit Zahl, Mikro abgelehnt, Import.
  for (const toast of [
    { l: 'WWWWWWWWWWWW · 99 PROJECTS · 99 KITS', v: 'PRESS SET AGAIN · DELETE?' },
    { l: 'MIC OFF', v: 'SETTINGS' },
    { l: 'CUT AT 30 S', v: 'WWWWWWWWWWWW' },
    { l: 'PART 16 · RESAMPLE', v: 'RESAMPLE 99' },
  ]) {
    await page.evaluate((t) => (globalThis as any).__groovebox.setState({ padMode: 'sound', cat: 7, overlay: null, toast: t }), toast);
    const m = await messen(page);
    if (m.raus.length) fehler.push(`Meldung ${toast.v}: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
    if (m.abgeschnitten.length) fehler.push(`Meldung ${toast.v}: abgeschnitten ohne „…“: ${m.abgeschnitten.slice(0, 3).join(' | ')}`);
  }
  // Lauf 8 (B4): längste Rückgängig-Meldung.
  await page.evaluate(() => (globalThis as any).__groovebox.setState({ toast: { l: 'UNDO', v: '128 NOTES DELETED' } }));
  {
    const m = await messen(page);
    if (m.raus.length) fehler.push(`Meldung ZURÜCK: Text ragt aus dem Display: ${m.raus.slice(0, 3).join(' | ')}`);
  }
  // Lauf 14 (B32): Namen, Zweitbeschriftungen, Schieberstellungen und SET/ZURÜCK sind ins Blender-Bild graviert und
  // werden darum nicht mehr als HTML gemessen (Lauf 9, T4 und Lauf 8, B4 entfallen; Lesbarkeit prüft das visuelle Gate,
  // Lage gegen die Gravuren der Blender-Nachweis, FEHLER 116). Geprüft wird stattdessen, dass jede Bedienfläche auf ihrer
  // Kappe liegt (Mitte ±4 px, Pads ±1 px), der ANSICHT-Schieber im Gehäuse.
  // Gegenprüfung Lauf 14, Befund 5: gegen die Kappe (`teil`) bzw. den Pad-Platz, nicht gegen das Bild samt Schattenrand.
  const lage = await page.evaluate((G) => {
    const ZU: Record<string, string> = { 'Play / Stop': 'play', Record: 'rec', Back: 'zurueck', Forward: 'vor', 'Set or load (Shift: undo)': 'set' };
    // Funktionstasten: englische Beschriftung → Bauteil im Manifest (Dateinamen bleiben deutsch).
    const TASTE: Record<string, string> = { PLAY: 'spiel', STEP: 'akkord', EDIT: 'bearbeiten', MUTE: 'stumm', CHORD: 'drums' /* 1.2.0: die Bauteile heißen nach ihrem alten Platz */ };
    const aus: string[] = [];
    const geh = document.querySelector('[data-zone="gehaeuse"]')!.getBoundingClientRect();
    const mitte = (e: Element) => { const t = e.getBoundingClientRect(); return [t.left - geh.left + t.width / 2, t.top - geh.top + t.height / 2]; };
    for (const b of document.querySelectorAll('[data-zone="kopf"] button, [data-zone="bedien"] button, [data-zone="tasten"] button')) {
      const name = b.getAttribute('aria-label') ?? '';
      const erstes = name.split(' ')[0];
      const id = ZU[name] ?? (name.startsWith('SHIFT') ? 'shift' : TASTE[erstes] ?? erstes.toLowerCase());
      const t = G.teile[id]?.teil as number[] | undefined;
      if (!t) { aus.push(`${name}: keine Kappe im Manifest`); continue; }
      const [mx, my] = mitte(b);
      if (Math.abs(mx - (t[0] + t[2] / 2)) > 4 || Math.abs(my - (t[1] + t[3] / 2)) > 4) aus.push(`${name}: Mitte ${mx.toFixed(1)}/${my.toFixed(1)} neben der Kappe`);
    }
    document.querySelectorAll('[data-zone="pad"]').forEach((b, i) => {
      const q = G.teile.pad.positionen[i] as number[];
      const [mx, my] = mitte(b);
      if (Math.abs(mx - (q[0] + q[2] / 2)) > 1 || Math.abs(my - (q[1] + q[3] / 2)) > 1) aus.push(`Pad ${i + 1}: neben seinem Platz`);
    });
    const zeile = document.querySelector('[data-zone="ansicht"]')!;
    const bahn = zeile.querySelector('[role="slider"]')!.parentElement!;
    if (bahn.getBoundingClientRect().right > zeile.parentElement!.getBoundingClientRect().right) aus.push('ANSICHT-Schieber ragt heraus');
    return aus;
  }, GERAET_JSON);
  fehler.push(...lage.map((t) => `Bedienfläche: ${t}`));
  const arten = [...new Set(fehler.map((f) => f.replace(/^[^:]*: /, '')))];
  console.log(`${fehler.length} Verstöße, ${arten.length} Arten:\n` + arten.slice(0, 40).join('\n'));
  console.log('Beispiele:\n' + fehler.slice(0, 15).join('\n'));
  expect(fehler).toEqual([]);
});

// Gegenprüfung Lauf 7, Befund 4: Bei dreistelligem Tempo kürzte die Kopfzeile Tonart und Akkord zu „A M…“. Seit Lauf 9
// zeigt sie Tempo · TEIL n/N · Tonart; Teil (mit Vormerkung) und die längste Tonart müssen ganz lesbar sein.
test('Kopfzeile: Teil und Tonart bei 200 BPM, 16 Teilen mit Vormerkung und den längsten Tonarten vollständig', async ({ page }) => {
  await page.goto('/');
  await bereit(page);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  // Schlimmste Fälle: 16 Teile mit und ohne Vormerkung, Grundton mit Kreuz, jede Skala.
  for (const [scale, queued] of [[0, 14], [1, null], [2, 14], [3, null], [3, 14]] as const) {
    await page.evaluate(([scale, queued]) => {
      (globalThis as any).__groovebox.setState({
        bpm: 200, queued, cursor: 0, playing: false, root: 10, scale, teil: 15, teile: Array.from({ length: 16 }, () => ({ mute: {}, pat: null, name: 'BREAKDOWN 12' })),
      });
    }, [scale, queued]);
    await page.waitForTimeout(150);
    const gekuerzt = await page.evaluate(() => {
      const v = (globalThis as any).__groovebox.renderVals();
      const kopf = [...document.querySelectorAll('[data-zone="kopf"] div')].filter(
        (e) => e.children.length === 0 && [v.keyLabel, v.teilLabel, v.teilKopf].map((t: string) => t.replace(/ → /g, '→')).includes(e.textContent),
      );
      return { texte: [v.keyLabel, v.teilLabel, v.teilKopf], gefunden: kopf.length, zuBreit: kopf.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent) };
    });
    // T4: dazu der Name des laufenden Teils (12 Zeichen) über der Nummer. Er darf mit „…“ enden (ganz steht er auf dem
    // Teil-Pad und in SONG), Tonart und Teilnummer nie.
    expect(gekuerzt.gefunden, JSON.stringify(gekuerzt.texte)).toBe(3);
    expect(gekuerzt.zuBreit.filter((t) => t !== 'BREAKDOWN 12'), JSON.stringify(gekuerzt.texte)).toEqual([]);
  }
});

// Lauf 10, T2 (B16): Die Zeichenleiste unter dem Namensfeld passt in jeder Namenseingabe ganz ins Display — alle
// 41 Zeichen sichtbar und ungekürzt, nichts ragt seitlich hinaus oder in die Reglerzeile, genau ein Zeichen hell.
test('Zeichenleiste: in jeder Namenseingabe ganz im Display, jedes Zeichen ungekürzt, genau eines hervorgehoben', async ({ page }) => {
  await page.goto('/');
  await bereit(page);
  await page.evaluate(() => document.fonts.ready);
  const fehler: string[] = [];
  for (const mode of ['rename', 'new', 'kit', 'kitname', 'form']) for (const ch of [' ', 'W', 'M', '8', '-']) {
    await page.evaluate(([mode, ch]) => {
      (globalThis as any).__groovebox.setState({ overlay: 'name', view: 'spur', nameEd: { chars: ('BETONGARTEN' + ch).split(''), pos: 11, mode, kit: 0 } });
    }, [mode, ch]);
    await page.waitForTimeout(30);
    const m = await page.evaluate(() => {
      const leiste = document.querySelector('[data-zone="zeichenleiste"]');
      if (!leiste) return { fehlt: true } as const;
      const db = document.querySelector('[data-zone="display"]')!.getBoundingClientRect();
      const ib = document.querySelector('[data-zone="inhalt"]')!.getBoundingClientRect();
      const rz = document.querySelector('[data-zone="reglerzeile"]')!.getBoundingClientRect();
      const zeichen = [...leiste.querySelectorAll('span')];
      const raus = zeichen.filter((s) => {
        const b = s.getBoundingClientRect();
        return b.left < db.left + 0.5 || b.right > db.right - 0.5 || b.top < ib.top - 0.5 || b.bottom > rz.top + 0.5;
      }).map((s) => s.textContent);
      // ungekürzt: der Text des Zeichens ist nicht breiter als sein Kasten
      const eng = zeichen.filter((s) => {
        const r = document.createRange();
        r.selectNodeContents(s);
        return r.getBoundingClientRect().width > s.getBoundingClientRect().width + 0.5;
      }).map((s) => s.textContent);
      const hell = zeichen.filter((s) => getComputedStyle(s).backgroundColor !== 'rgba(0, 0, 0, 0)').map((s) => s.textContent);
      return { fehlt: false, n: zeichen.length, raus, eng, hell } as const;
    });
    const ort = `${mode}/${ch === ' ' ? '·' : ch}`;
    if (m.fehlt) { fehler.push(`${ort}: keine Leiste`); continue; }
    if (m.n !== 38) fehler.push(`${ort}: ${m.n} Zeichen statt 38`);
    if (m.raus.length) fehler.push(`${ort}: ragt hinaus: ${m.raus.join(' ')}`);
    if (m.eng.length) fehler.push(`${ort}: gekürzt: ${m.eng.join(' ')}`);
    if (JSON.stringify(m.hell) !== JSON.stringify([ch === ' ' ? '·' : ch])) fehler.push(`${ort}: hervorgehoben ${JSON.stringify(m.hell)}`);
  }
  expect(fehler).toEqual([]);
});

// Analyse 2026-11-17, Abschnitt 5 (Willi 2026-11-19): Beschriftungen der Reglerzeile laufen nicht mit dem Nachbarn
// zusammen und sind in SETUP bei keiner Einstellung gekürzt; in ALL nutzt der Spurname den Platz der Längen-Spalte,
// solange die Spur keine eigene Länge zeigt.
test('Reglerzeile: Beschriftungen stehen getrennt, SETUP ungekürzt; ALL: Name nutzt die freie Längen-Spalte', async ({ page }) => {
  await page.goto('/');
  await bereit(page);
  const fehler: string[] = [];
  const bild = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  /** Je Regler: Text, linke und rechte Kante der Beschriftung (am Text gemessen, nicht an der Spalte). */
  const beschriftungen = () => page.locator('[data-zone="reglerzeile"] > div:nth-child(2) > div > span:first-child').evaluateAll((es) =>
    es.map((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const b = r.getBoundingClientRect();
      return { text: e.textContent ?? '', links: b.left, rechts: b.right, gekuerzt: e.scrollWidth > e.clientWidth + 1 };
    }));
  // Ein Leerzeichen der Display-Schrift bei 9 px ist rund 6 px breit: Zwei Beschriftungen brauchen sichtbar mehr.
  const ABSTAND = 10;
  const pruefen = async (ort: string) => {
    await bild();
    const b = await beschriftungen();
    for (let i = 0; i < b.length; i++) {
      if (b[i].gekuerzt) fehler.push(`${ort}: „${b[i].text}“ gekürzt`);
      if (i && b[i].text !== '—' && b[i - 1].text !== '—' && b[i].links - b[i - 1].rechts < ABSTAND)
        fehler.push(`${ort}: „${b[i - 1].text}“ und „${b[i].text}“ nur ${(b[i].links - b[i - 1].rechts).toFixed(1)} px auseinander`);
    }
  };
  for (const view of ['spur', 'projekt'] as const) for (const pageName of ['klang', 'note', 'timing', 'lock', 'spur', 'modus'] as const) {
    await page.evaluate(([v, p]) => (globalThis as any).__groovebox.setState({ view: v, page: p, padMode: 'spiel', shift: false, overlay: null }), [view, pageName] as const);
    await pruefen(`${view}/${pageName}`);
  }
  // Alle zehn SHAPE-Abschnitte (die Beschriftungen mit den meisten Zeichen stehen dort).
  for (let ab = 0; ab < 10; ab++) {
    await page.evaluate((a) => (globalThis as any).__groovebox.setState({ view: 'spur', page: 'modus', padMode: 'formen', shift: true, overlay: null, formAb: a, sel: 8 }), ab);
    await pruefen(`SHAPE Abschnitt ${ab}`);
  }
  const einstellungen = await page.evaluate(() => (globalThis as any).__groovebox.state.setup.length);
  expect(einstellungen).toBeGreaterThan(10);
  for (let i = 0; i < einstellungen; i++) {
    await page.evaluate((n) => (globalThis as any).__groovebox.setState({ view: 'setup', page: 'modus', padMode: 'spiel', shift: false, overlay: null, setupSel: n }), i);
    await pruefen(`SETUP Einstellung ${i + 1}`);
    const b = await beschriftungen();
    if (b[0].text !== 'VALUE') fehler.push(`SETUP Einstellung ${i + 1}: Beschriftung „${b[0].text}“`);
    const aria = await page.getByRole('slider', { name: /^Knob 1: / }).getAttribute('aria-label');
    if (!/^Knob 1: VALUE · .+/.test(aria ?? '')) fehler.push(`SETUP Einstellung ${i + 1}: Vorlesetext „${aria}“`);
  }
  // ALL: Spur 5 mit eigener Länge, alle anderen im Takt; die Step-Zellen beginnen in jeder Zeile an derselben Stelle.
  await page.evaluate(() => {
    const l = (globalThis as any).__groovebox;
    l.setState({ view: 'alle', page: 'klang', padMode: 'spiel', shift: false, overlay: null, tracks: l.state.tracks.map((t: any, i: number) => ({ ...t, len: i === 4 ? 127 : 64 })) });
  });
  await bild();
  const zeilen = await page.locator('[data-zone="spurname"]').evaluateAll((es) => es.map((e) => {
    const laenge = e.nextElementSibling as HTMLElement;
    return { breite: e.getBoundingClientRect().width, laenge: laenge.textContent ?? '', laengeBreite: laenge.getBoundingClientRect().width, zellen: Math.round(e.parentElement!.getBoundingClientRect().right) };
  }));
  expect(zeilen.length).toBe(16);
  zeilen.forEach((z, i) => {
    if (z.zellen !== zeilen[0].zellen) fehler.push(`ALL Zeile ${i + 1}: Step-Zellen beginnen bei ${z.zellen} statt ${zeilen[0].zellen}`);
    if (z.laenge ? z.breite > 89 || z.laengeBreite < 23 : z.breite < 115) fehler.push(`ALL Zeile ${i + 1}: Name ${z.breite.toFixed(0)} px breit bei Länge „${z.laenge}“`);
  });
  expect(zeilen[4].laenge).toBe('/127');
  expect(fehler).toEqual([]);
});
