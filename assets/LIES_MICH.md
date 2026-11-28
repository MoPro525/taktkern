# Klänge

- `klaenge/instrumente/` — die Klangbibliothek für die App: 134 Instrumente als AAC (seit Lauf 12 zwölf lange 808er aus den Kits zusätzlich als Bass, dieselben Dateien; seit Runde 23 zwölf digitale Synth-Klänge, gebaut mit `scripts/klaenge-bauen.py`; seit Runde 24 das Hardtekk-Kit aus `scripts/kit-bauen.py`; seit Runde 25 die Kits Boom-Bap und Lo-Fi Staub, das FX-Kit Scratch und zwei E-Pianos; seit Runde 26 nur noch Quellen ohne Nennungspflicht, siehe unten, mit dem Kawai-Flügel aus VCSL und einem Hardstyle-Kit aus CC0-Aufnahmen als Ersatz; seit Runde 27 Tine und Reed E-Piano aus eigener Synthese, `scripts/epiano-synth.py`) (`.m4a`, 44,1 kHz),
  gestimmt, im Pegel angeglichen, Schleifenpunkte passend zu genau diesen Dateien. `instruments.json` ordnet je
  Instrument MIDI-Ton → Datei zu und nennt Schleifenpunkte, Ausklang, Kit-Rollen und die Quelle je Klang.
  **Nicht neu kodieren:** Die Schleifenpunkte hängen an diesen Dateien (Übernahme-Liste, Lehre L6).
- `klaenge/lizenzen/` — Lizenzbelege je Quelle (LICENSE-Dateien, Lizenz-JSONs je Datei, abgelegte
  Produkt-/Videotexte), Ordnerstruktur wie im Archiv. Seit Runde 26 (Willi 2026-10-30) ist jede Quelle CC0 oder
  gemeinfrei (Unlicense), damit Nutzer ihre Musik ohne Namensnennung veröffentlichen können: Klänge mit
  Nennungspflicht (CC BY, MIT …) kommen nicht in die Bibliothek. Liste der Quellen: `credits` in `instruments.json`.
- `originale/` — verlustfreie Ausgangsdateien (~4 GB), nur als Archiv, falls ein Instrument neu gebaut wird.
  Nicht in Git, nicht in der App.

Neue Instrumente baut `scripts/klaenge-bauen.py` aus einem Rezept (Runde 23: `scripts/klaenge-runde23.json`, Originale
in `originale/_Runde23-Quellen/`, Lizenzbelege in `klaenge/lizenzen/_Runde23-Quellen/`). Naht-Nachweis der Schleifen am
App-Dekoder: `cargo run -p groovebox-engine --release --example schleifen_pruefen -- <kennung …>`.

Herkunft: einmalige Übernahme aus Projekt 019 am 2026-10-10 nach der freigegebenen Übernahme-Liste
(`Cowork/Knowledge/wiki/projekte/projekt-029-uebernahme-liste.md`). Weggelassen: Sneakybass, The Hat With The
Phat (Lizenz nicht belegt), P-6-Aufnahmen und alles ohne Lizenz.
