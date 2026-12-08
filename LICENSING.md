# Licensing

Copyright © 2026 Wilhelm Connor Mocker, unless a file or folder below names another author.

Three licences apply, depending on the kind of file. Where a rule by folder and a rule by file type meet, the file
type wins: a Python script inside `docs/design/` is code, a PNG inside `app/` is an image.

## 1. Code: GPL-3.0-or-later

All source code and build files: Rust, TypeScript, JavaScript, Python, shell, HTML and CSS of the app, and the
configuration that builds it (`Cargo.toml`, `package.json`, `tauri.conf.json`, the Xcode project, workflows). This
covers `engine/`, `app/` (except the images named below), `scripts/`, and every script in `docs/` (for example
`docs/design/**/*.py`, `*.mjs`, `*.sh` and `docs/handbuch/*.mjs`). The effect presets `assets/effekte.json` and
`assets/klang-ordner.json` are program data and fall under the GPL as well.

Licence text: [LICENSE](LICENSE). SPDX: `GPL-3.0-or-later`.

## 2. Design and manual: CC BY-SA 4.0

- `docs/design/`: Blender files, renders, images, SVGs, JSON layout data and texts.
- `app/public/geraet/`: the device images the app is drawn from.
- `docs/handbuch/`: the manual text (`TAKTKERN-Manual.md`) and the PDF built from it.

Licence text: [LICENSES/CC-BY-SA-4.0.txt](LICENSES/CC-BY-SA-4.0.txt). SPDX: `CC-BY-SA-4.0`.
Credit line: “TAKTKERN by Wilhelm Connor Mocker, CC BY-SA 4.0”.

## 3. Sounds: CC0 1.0

All audio in `assets/klaenge/` (`instrumente/` and `bediengeraeusche/`) and the mapping file `instruments.json`.
Every source sound is itself CC0 1.0 or public domain (Unlicense), so music made with TAKTKERN needs no credit. The
source of each instrument is named in the `credits` list of `assets/klaenge/instrumente/instruments.json`, the UI
sounds in `assets/klaenge/bediengeraeusche/auswahl.json`; the evidence for each source (licence files and per-file
licence records) is in `assets/klaenge/lizenzen/`. The Tine and Reed E-Pianos are synthesised for TAKTKERN
(`scripts/epiano-synth.py`) and dedicated to the public domain under CC0 1.0 as well.

Licence text: [LICENSES/CC0-1.0.txt](LICENSES/CC0-1.0.txt). SPDX: `CC0-1.0`.

## Third-party parts that keep their own licence

| Path | Licence |
|---|---|
| `app/src-tauri/vendor/swift-rs/` | MIT or Apache-2.0 (copy of swift-rs 1.0.9 with a small fix), see the licence files in that folder |
| `docs/design/**/fonts/MartianMono-*` | SIL Open Font License 1.1, see `MartianMono-OFL.txt` next to the fonts |
| `docs/design/materialstudie/textures/` | CC0 1.0, from ambientCG |
| `assets/klaenge/lizenzen/` | licence documents of the sound sources, reproduced as published by their authors |
| Rust crates and npm packages the app depends on | their own licences, listed with full text in `app/src/logik/lizenzen.json` (shown in the app under SETUP › INFO › SOFTWARE LICENSES) |

## Not published: test audio

The private original tests voice processing with phrases from the macOS speech voice and audio import with files
made from a CC BY piano. Neither may be published under the licences above, so `engine/tests/daten/` is missing here
and the tests that read it are marked `#[ignore]`.

## Not published: Christmas content

The Christmas update of version 1.2.0 stays with the App Store version: the XMAS skin and its renders, the Christmas
tour and song, the kit XMAS Pop, the folder FX › XMAS and the XMAS presets. The code that unlocks it during the season
is here, but the season never unlocks in this repository, and the tests that check the unlocked content are skipped.
The manual still describes the Christmas content as it appears in the App Store version.

## Not licensed: name and logo

None of the licences above grants any right to the name TAKTKERN, its wordmark or its app icon, including where they
appear inside licensed images or renders. See [TRADEMARKS.md](TRADEMARKS.md).
