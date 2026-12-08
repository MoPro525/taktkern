//! F25 (XMAS-Update 1.2.0): je fertigem Kit ein Beat über den echten Motor-Weg, damit Willi die Kits vor dem Einbau
//! hört. Die Rezeptdatei (JSON) nennt je Kit `name`, `tempo`, `muster` (Stil der Figur) und `slots`: acht Kennungen
//! „Kit/Teil“ aus `instruments.json` für die Drum-Spuren 1–8 (Kick, Snare, Clap, Hat zu, Hat offen, Tom, Rim, Perc).
//! Jedes Teil spielt in Grundstellung, so wie ein frisch geladenes Kit klingt. Zwei Takte, zweimal.
//!
//! Aufruf: `cargo run --release --example kit_beats -- <kits.json> <ziel>`

use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use motor::bibliothek::Bibliothek;
use motor::motor::{Befehl, neu};
use motor::sequencer::{Step, Toene};

const RATE: u32 = 48_000;

/// Acht Zeilen je Stil, 16 Steps (ein Takt, wird wiederholt); `x` laut, `o` leise.
fn muster(stil: &str) -> [&'static str; 8] {
    match stil {
        "house" => [
            "x...x...x...x...",
            "................",
            "....x.......x...",
            "..x...x...x...x.",
            "..............x.",
            "...........o..o.",
            "......o.......o.",
            "o.o.o.o.o.o.o.o.",
        ],
        "techno" => [
            "x...x...x...x...",
            "............o...",
            "....x.......x...",
            "..x...x...x...x.",
            "......x.......x.",
            "...o.......o....",
            "o.o.o.o.o.o.o.o.",
            "..............x.",
        ],
        "trap" => [
            "x......x..x.....",
            "........x.......",
            "........x.......",
            "x.x.x.x.xoxox.x.",
            "..............x.",
            "x.........x.....",
            "...o.......o....",
            "......o.......o.",
        ],
        "boombap" => [
            "x......x.x......",
            "....x.......x...",
            "............o...",
            "x.x.x.x.x.x.x.x.",
            "...............o",
            ".............o..",
            "..o.......o.....",
            "......o.......o.",
        ],
        "amapiano" => [
            "x.......x.......",
            "......x.......x.",
            "....x.......x...",
            "x.x.x.x.x.x.x.x.",
            ".o.o.o.o.o.o.o.o",
            "...x..x.....x...",
            "..o.....o.o.....",
            "o...o...o...o...",
        ],
        "rock" => [
            "x.....x.x.......",
            "....x.......x...",
            "................",
            "x.x.x.x.x.x.x.x.",
            "..............x.",
            ".............xx.",
            "................",
            "................",
        ],
        "perc" => [
            "x.....x...x.....",
            "....x.......x...",
            "............o...",
            "xoxoxoxoxoxoxoxo",
            "..x.......x.....",
            "...x..x.....x.x.",
            "..o...o.o...o...",
            "x...x...x...x...",
        ],
        "pop" => [
            "x.......x.x.....",
            "....x.......x...",
            "............x...",
            "x.x.x.x.x.x.x.x.",
            "......x.......x.",
            "....x.......x...",
            "x...............",
            "..............x.",
        ],
        // electro
        _ => [
            "x.....x...x.....",
            "....x.......x...",
            "....x.......x...",
            "x.x.x.x.x.x.x.x.",
            "......x.......x.",
            "..........o.o...",
            "...o.......o....",
            ".......o.......o",
        ],
    }
}

fn main() -> ExitCode {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let [rezept, ziel] = a.as_slice() else {
        eprintln!("Aufruf: kit_beats <kits.json> <ziel>");
        return ExitCode::FAILURE;
    };
    let ziel = PathBuf::from(ziel);
    let kits: Vec<serde_json::Value> = match std::fs::read_to_string(rezept)
        .map_err(|e| e.to_string())
        .and_then(|t| serde_json::from_str(&t).map_err(|e| e.to_string()))
    {
        Ok(k) => k,
        Err(e) => {
            eprintln!("Rezept: {e}");
            return ExitCode::FAILURE;
        }
    };
    if let Err(e) = std::fs::create_dir_all(&ziel) {
        eprintln!("Zielordner: {e}");
        return ExitCode::FAILURE;
    }
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = match Bibliothek::oeffnen(&ordner) {
        Ok(b) => b,
        Err(e) => {
            eprintln!("Verzeichnis nicht lesbar: {e:?}");
            return ExitCode::FAILURE;
        }
    };
    for kit in &kits {
        let name = kit["name"].as_str().unwrap_or("kit");
        let tempo = kit["tempo"].as_f64().unwrap_or(110.0);
        let figur = muster(kit["muster"].as_str().unwrap_or(""));
        let slots: Vec<&str> = kit["slots"]
            .as_array()
            .map(|s| s.iter().filter_map(|x| x.as_str()).collect())
            .unwrap_or_default();
        let (mut st, mut m) = neu(RATE);
        let mut befehle = vec![
            Befehl::Tempo(tempo),
            Befehl::Hoerbar {
                teil: 0,
                maske: 0xFFFF,
            },
        ];
        for (spur, id) in slots.iter().enumerate().take(8) {
            let klang = match bib.laden(id) {
                Ok(k) => Arc::new(k),
                Err(e) => {
                    eprintln!("{id}: nicht ladbar ({e:?})");
                    return ExitCode::FAILURE;
                }
            };
            befehle.push(Befehl::Klang {
                teil: None,
                spur,
                klang: Some(klang),
            });
            befehle.push(Befehl::SpurLaenge {
                teil: 0,
                spur,
                laenge: 16,
            });
            for (index, c) in figur[spur].chars().enumerate() {
                let velo = match c {
                    'x' => 115,
                    'o' => 70,
                    _ => continue,
                };
                befehle.push(Befehl::Step {
                    teil: 0,
                    spur,
                    index,
                    step: Some(Step {
                        toene: Toene::neu(&[60]),
                        laenge: 1,
                        velo,
                        chance: 100,
                        ..Default::default()
                    }),
                });
            }
        }
        befehle.push(Befehl::Start);
        for b in befehle {
            st.senden(b).ok();
        }
        // vier Takte, dann 1,5 s Ausklang
        let lauf = (16.0 * 60.0 / tempo * RATE as f64) as usize * 2;
        let mut alles = Vec::new();
        let mut out = vec![0.0f32; 1024];
        while alles.len() < lauf {
            m.rendern(&mut out);
            alles.extend_from_slice(&out);
        }
        st.senden(Befehl::Stopp).ok();
        while alles.len() < lauf + (1.5 * RATE as f32) as usize * 2 {
            m.rendern(&mut out);
            alles.extend_from_slice(&out);
        }
        let spitze = alles.iter().fold(0.0f32, |a, v| a.max(v.abs()));
        let datei = name.to_lowercase().replace(' ', "-");
        if let Err(e) = std::fs::write(
            ziel.join(format!("{datei}.wav")),
            motor::motor::wav(&alles, RATE),
        ) {
            eprintln!("{name}: schreiben: {e}");
            return ExitCode::FAILURE;
        }
        println!(
            "{datei}.wav  Spitze {:.1} dBFS",
            20.0 * spitze.max(1e-9).log10()
        );
    }
    ExitCode::SUCCESS
}
