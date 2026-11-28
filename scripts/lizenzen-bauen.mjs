#!/usr/bin/env node
// Schreibt app/src/logik/lizenzen.json: alle fremden Bibliotheken, die in der iOS-App stecken, mit Lizenz und vollem
// Lizenztext (SETUP › INFO › SOFTWARE LICENSES). MIT, BSD und Apache verlangen, dass Copyright-Hinweis und Lizenztext mit der
// App ausgeliefert werden (Willi 2026-10-30).
//   node scripts/lizenzen-bauen.mjs
// Läuft vor jedem TestFlight-Build (`scripts/testflight.sh`), damit die Liste nicht veraltet.
//
// Quellen: Rust = `cargo metadata` für aarch64-apple-ios, nur normale Abhängigkeiten (keine Build- und Test-Pakete),
// ohne die eigenen Pakete (App, Klangmotor); npm = Produktions-Pakete aus app/package-lock.json. Bei einer Wahl
// („MIT OR Apache-2.0“) gilt die kürzere MIT, sofern ihr Text im Paket liegt. Texte stehen einmal in `texte`, die Einträge verweisen per Nummer darauf.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(repo, 'app');
const ziel = join(app, 'src/logik/lizenzen.json');

/** Bevorzugte Lizenz bei einer Wahl, kürzeste zuerst, und woran man ihren Text erkennt. */
const MERKMAL = {
  'MIT': /Permission is hereby granted/i, 'MIT-0': /Permission is hereby granted/i, 'Zlib': /arising from the use of this software/i,
  'ISC': /Permission to use, copy, modify/i, 'BSD-2-Clause': /Redistribution and use in source/i,
  'BSD-3-Clause': /Redistribution and use in source/i, 'CC0-1.0': /CC0 1\.0/i, 'Unicode-3.0': /UNICODE LICENSE/i,
  'Apache-2.0': /Apache License/i, 'MPL-2.0': /Mozilla Public License/i, 'OFL-1.1': /SIL OPEN FONT LICENSE/i,
};
const VORZUG = Object.keys(MERKMAL);
const rang = (l) => (VORZUG.indexOf(l) + 1 || 99);

/** Lizenzdateien eines Paketordners (Text je Datei). */
function dateien(ordner) {
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner).filter((d) => /^(LICEN[CS]E|COPYING|NOTICE|UNLICENSE)/i.test(d)).sort()
    .map((d) => readFileSync(join(ordner, d), 'utf8').replace(/\r\n/g, '\n').trim());
}

/** Lizenz und Text eines Pakets. „A AND B“ gilt zusammen: alle Dateien. Bei einer Wahl („A OR B“, „A/B“) die erste
 * Lizenz nach VORZUG, deren Text im Paket liegt; ohne Datei die bevorzugte (Text dann aus der Vorlage). */
function lizenzVon(ausdruck, texte) {
  if (/\sAND\s/.test(ausdruck)) {
    const kurz = ausdruck.split(/\s+AND\s+/).map((teil) => lizenzVon(teil, []).lizenz).join(' + ');
    return { lizenz: kurz, text: texte.join('\n\n') || null };
  }
  const wahl = ausdruck.replace(/[()]/g, ' ').split(/\s+OR\s+|\//).map((x) => x.trim()).filter(Boolean).sort((a, b) => rang(a) - rang(b));
  for (const l of wahl) {
    const t = texte.find((x) => MERKMAL[l]?.test(x));
    if (t) return { lizenz: l, text: t };
  }
  return { lizenz: wahl[0], text: texte.length === 1 ? texte[0] : null };
}

const eintraege = [];

// ---------- Rust ----------
const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--filter-platform', 'aarch64-apple-ios',
  '--manifest-path', join(app, 'src-tauri/Cargo.toml')], { encoding: 'utf8', maxBuffer: 64 << 20 }));
const pakete = new Map(meta.packages.map((p) => [p.id, p]));
const knoten = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
const eigen = (p) => p.source === null && !p.manifest_path.includes('/vendor/');
const gesehen = new Set();
const offen = [meta.resolve.root];
while (offen.length) {
  const id = offen.pop();
  if (gesehen.has(id)) continue;
  gesehen.add(id);
  for (const d of knoten.get(id)?.deps ?? []) if (d.dep_kinds.some((k) => k.kind === null)) offen.push(d.pkg);
}
for (const id of gesehen) {
  const p = pakete.get(id);
  if (!p || eigen(p)) continue;
  const ordner = dirname(p.manifest_path);
  const texte = p.license_file && existsSync(join(ordner, p.license_file)) ? [readFileSync(join(ordner, p.license_file), 'utf8').trim()] : dateien(ordner);
  const { lizenz, text } = lizenzVon(p.license ?? 'SEE TEXT', texte);
  eintraege.push({ name: p.name, version: p.version, lizenz, text, autoren: p.authors ?? [] });
}

// ---------- npm (nur was in die App gebündelt wird) ----------
const lock = JSON.parse(readFileSync(join(app, 'package-lock.json'), 'utf8'));
for (const [pfad, p] of Object.entries(lock.packages)) {
  if (!pfad || p.dev || p.devOptional || p.link) continue;
  const ordner = join(app, pfad);
  const name = pfad.replace(/^.*node_modules\//, '');
  const { lizenz, text } = lizenzVon(p.license ?? 'SEE TEXT', dateien(ordner));
  eintraege.push({ name, version: p.version, lizenz, text, autoren: [] });
}

// ---------- ohne Lizenzdatei: Standardtext mit den Autoren als Copyright ----------
const fehlend = eintraege.filter((e) => !e.text);
const vorlageVon = (e) => join(repo, 'scripts/lizenz-vorlagen', e.lizenz + '.txt');
const ohne = fehlend.filter((e) => !existsSync(vorlageVon(e)));
if (ohne.length) throw new Error('Kein Lizenztext und keine Vorlage in scripts/lizenz-vorlagen/ für: ' + ohne.map((e) => `${e.name} ${e.version} (${e.lizenz})`).join(', '));
for (const e of fehlend) {
  const vorlage = vorlageVon(e);
  const wer = e.autoren.length ? e.autoren.map((a) => a.replace(/\s*<[^>]*>/, '')).join(', ') : `the ${e.name} authors`;
  e.text = `Copyright (c) ${wer}\n\n` + readFileSync(vorlage, 'utf8').trim();
}

// ---------- Texte zusammenlegen, sortiert ausgeben ----------
eintraege.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const texte = [];
const nummer = new Map();
const liste = eintraege.map((e) => {
  if (!nummer.has(e.text)) { nummer.set(e.text, texte.length); texte.push(e.text); }
  return { n: e.name, v: e.version, l: e.lizenz, t: nummer.get(e.text) };
});
writeFileSync(ziel, JSON.stringify({ liste, texte }) + '\n');
console.log(`${liste.length} Bibliotheken, ${texte.length} Texte, ${(JSON.stringify({ liste, texte }).length / 1024).toFixed(0)} KB → ${ziel}` +
  (fehlend.length ? `; Standardtext für ${fehlend.map((e) => e.name).join(', ')}` : ''));
