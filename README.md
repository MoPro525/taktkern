# TAKTKERN

TAKTKERN is a groovebox for iPhone and iPad that looks, feels and plays like a real analog device: a 16-step
sequencer, drum kits, synths and instruments, chords you play yourself, more than 60 effects, and songs built from
parts. No account, no ads, nothing to buy, and no AI that writes music for you.

**Get it on the App Store:** https://apps.apple.com/app/id6821443872

<p>
  <img src="docs/bilder/taktkern-iphone.jpg" width="230" alt="TAKTKERN on an iPhone: display, knobs, function keys and sixteen pads">
  <img src="docs/bilder/taktkern-ipad.jpg" width="560" alt="TAKTKERN on an iPad in landscape: display and knobs on the left, function keys and pads on the right">
</p>

This repository holds the source code of the app, its sound library, the Blender files the device is rendered from,
and the manual. It is a snapshot of the released version, published with each release.

Version 1.2.0 in the App Store also carries a Christmas update (XMAS skin, Christmas tour and song, Christmas sounds and
presets). That content is not part of this repository; here the Christmas season never unlocks, so the app starts and
behaves as it does for anyone who installs 1.2.0 after the season. See [LICENSING.md](LICENSING.md).

## What is in here

| Folder | What it is |
|---|---|
| `engine/` | The sound engine (crate `groovebox-engine`, library name `motor`): sampler, sequencer, effects and offline render, in pure Rust without any UI, so it runs unchanged on iPhone, Mac and Linux. Tests in `engine/tests/`. |
| `app/` | The app, built with [Tauri 2](https://tauri.app) and React. `src/` is the interface, with the operating logic in `src/logik/`; `src-tauri/` is the Rust side (audio output, microphone, storage, export); `e2e/` holds browser tests (Playwright); `public/geraet/` the device images rendered in Blender. |
| `assets/` | The sound library that ships with the app (`klaenge/instrumente/`, mapping and loop points in `instruments.json`), the UI sounds (`klaenge/bediengeraeusche/`), the licence evidence for every sound source (`klaenge/lizenzen/`) and the effect presets (`effekte.json`). |
| `docs/design/` | How the device looks: the Blender material study and scene (`materialstudie/`), the export of all app images (`app-bilder/`), the wide layouts for landscape and iPad (`breite-layouts/`), the app icon (`icon/`) and the frozen v10 mockup the operating logic started from (`mockup-v10/`). |
| `docs/handbuch/` | The user manual (Markdown source and the PDF that ships inside the app). |
| `scripts/` | Helper scripts: building sounds and kits from recipes, taking over the Blender images into the app, the icon, and the list of third-party licences shown in the app. |

## The code is in German

Names in the code, comments, commit messages of the original project and most documents are German. The app itself
is English. This is deliberate and will stay that way: TAKTKERN is a German name and the project is written in the
language its author thinks in. `docs/uebersetzung/glossar.md` maps the German terms to the English words the app
shows.

## How it was made

TAKTKERN is a hobby project, designed and directed by Wilhelm Connor Mocker. The code was
written with AI coding agents working under his direction: he decided what the instrument does and how it looks,
sounds and feels, played the test builds and decided what stays; the agents wrote and tested the code. The project
rules ask for a test for every behaviour, which is why the test suite is large.

## Build and test

You need [Rust](https://rustup.rs) (stable) and [Node.js](https://nodejs.org) 22 or newer.

```bash
cd app
npm ci
npm test          # unit tests of the interface and operating logic (Vitest)
npm run build     # type check and build of the interface
cd ..
cargo test --workspace   # sound engine and the Rust side of the app
```

The Rust tests of the app need the built interface (`npm run build`), because Tauri embeds it. On Linux, Tauri and
the audio output also need system libraries, for example on Ubuntu:
`libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libasound2-dev`.
`.github/workflows/pruefung.yml` runs the same checks, plus `npm run lint`, `npm run knip`, `cargo fmt` and `cargo clippy`.

23 Rust tests are marked `#[ignore]` here: they read recorded voice and imported piano files that are not
published in this repository (their licences do not allow it), so they only run in the private original.

To try the interface in a browser without the sound engine: `cd app && npm run dev`.

### iPhone and iPad

The app is built for iOS with Xcode on a Mac. Install the iOS targets and LLVM tools once:

```bash
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
rustup component add llvm-tools
```

Then sign with your own Apple developer team: set `APPLE_DEVELOPMENT_TEAM` to your team ID (the project files carry
none) and change the bundle identifier in `app/src-tauri/tauri.conf.json` to one of your own. After that,
`cd app && npx tauri ios dev` runs the app in the simulator or on a connected device.

`app/src-tauri/vendor/swift-rs/` is a copy of swift-rs 1.0.9 with a three-line fix needed for Xcode 27 release
builds (see the comment in `Cargo.toml`); it can go once swift-rs publishes the fix.

## Licences

| What | Licence |
|---|---|
| Source code everywhere in the repository (`engine/`, `app/`, `scripts/`, and every script or build file in `docs/`) | [GPL-3.0-or-later](LICENSE) |
| Blender files, renders, images and texts in `docs/design/`, the device images in `app/public/geraet/`, the manual in `docs/handbuch/` | [CC BY-SA 4.0](LICENSES/CC-BY-SA-4.0.txt) |
| The sounds in `assets/klaenge/` | [CC0 1.0](LICENSES/CC0-1.0.txt) (every source is CC0 or public domain; the source of each sound is named in `assets/klaenge/instrumente/instruments.json` and `assets/klaenge/bediengeraeusche/auswahl.json`) |
| The name TAKTKERN and its logo | not licensed, see [TRADEMARKS.md](TRADEMARKS.md) |

The details, including the third-party parts that keep their own licences, are in [LICENSING.md](LICENSING.md).
Credit line for the CC BY-SA material: “TAKTKERN by Wilhelm Connor Mocker, CC BY-SA 4.0”.

## Bug reports and ideas welcome, pull requests not yet

Please open an issue for a bug, a sound that misbehaves, or an idea. Pull requests are not accepted for now. The reason
is the licence, not a lack of interest: the App Store's terms of use do not fit the GPL, and the app can only be offered
there because one person holds all the rights to the code. Code from other people under the GPL would need a separate
permission from each contributor. That may come later with a contributor agreement; until then, issues are the way to
take part.

## Copyright

Copyright © 2026 Wilhelm Connor Mocker.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public
License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later
version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the [GNU General Public License](LICENSE) for
more details.
