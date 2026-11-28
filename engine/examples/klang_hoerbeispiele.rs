//! Runde 23 (Klangpalette): Hörbeispiele neuer Bibliotheks-Klänge über den echten Motor-Weg (Bibliothek laden, Spur,
//! Sequencer, Kette, Master). Je Klang eine kurze Figur nach seiner Rolle und am Ende ein gehaltener Ton, damit Schleife
//! und Ausklang hörbar werden. Schreibt WAV (32 bit float) nach `<ziel>`.
//!
//! Aufruf: `cargo run --release --example klang_hoerbeispiele -- <ziel> <kennung> …`

use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use motor::bibliothek::Bibliothek;
use motor::motor::{Befehl, neu};
use motor::sequencer::{Step, Toene};

const RATE: u32 = 48_000;

/// (Step, Töne, Länge in Steps); 32 Steps bei 120 BPM = 4 s.
type Figur = Vec<(usize, Vec<u8>, u8)>;

fn figur(kategorie: &str, id: &str) -> Figur {
    let n = |i, t: &[u8], l| (i, t.to_vec(), l);
    if id.contains("moonpad") {
        // Akkord-Aufnahme: ein Ton spielt schon den Akkord
        return vec![n(0, &[62], 8), n(8, &[65], 8), n(16, &[57], 16)];
    }
    match kategorie {
        "Synth Pads" => vec![n(0, &[48, 51, 55], 16), n(16, &[53, 56, 60], 16)],
        "Synth Bass" => vec![
            n(0, &[36], 2),
            n(2, &[36], 1),
            n(4, &[48], 2),
            n(6, &[36], 2),
            n(8, &[46], 2),
            n(10, &[43], 2),
            n(12, &[41], 2),
            n(14, &[39], 2),
            n(16, &[36], 16),
        ],
        _ => vec![
            n(0, &[60], 2),
            n(2, &[63], 2),
            n(4, &[65], 2),
            n(6, &[67], 2),
            n(8, &[70], 4),
            n(12, &[67], 2),
            n(14, &[72], 2),
            n(16, &[60], 16),
        ],
    }
}

fn main() -> ExitCode {
    let mut args = std::env::args().skip(1);
    let Some(ziel) = args.next().map(PathBuf::from) else {
        eprintln!("Aufruf: klang_hoerbeispiele <ziel> <kennung> …");
        return ExitCode::FAILURE;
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
    for id in args {
        let (klang, kategorie) = match (bib.laden(&id), bib.instrument(&id)) {
            (Ok(k), Some(i)) => (Arc::new(k), i.category.clone()),
            _ => {
                eprintln!("{id}: nicht ladbar");
                return ExitCode::FAILURE;
            }
        };
        let (mut st, mut m) = neu(RATE);
        let mut befehle = vec![
            Befehl::Tempo(120.0),
            Befehl::SpurLaenge {
                teil: 0,
                spur: 0,
                laenge: 32,
            },
            Befehl::Hoerbar {
                teil: 0,
                maske: 0xFFFF,
            },
            Befehl::Klang {
                teil: None,
                spur: 0,
                klang: Some(klang),
            },
        ];
        for (index, toene, laenge) in figur(&kategorie, &id) {
            befehle.push(Befehl::Step {
                teil: 0,
                spur: 0,
                index,
                step: Some(Step {
                    toene: Toene::neu(&toene),
                    laenge,
                    velo: 127,
                    chance: 100,
                    ..Default::default()
                }),
            });
        }
        befehle.push(Befehl::Start);
        for b in befehle {
            st.senden(b).ok();
        }
        // Ein Durchlauf (4 s), dann Stopp und 1,5 s Ausklang
        let mut alles = Vec::new();
        let mut out = vec![0.0f32; 1024];
        while alles.len() < 4 * RATE as usize * 2 {
            m.rendern(&mut out);
            alles.extend_from_slice(&out);
        }
        st.senden(Befehl::Stopp).ok();
        while alles.len() < (5.5 * RATE as f32) as usize * 2 {
            m.rendern(&mut out);
            alles.extend_from_slice(&out);
        }
        let spitze = alles.iter().fold(0.0f32, |a, x| a.max(x.abs()));
        let pfad = ziel.join(format!("{id}.wav"));
        if let Err(e) = std::fs::write(&pfad, motor::motor::wav(&alles, RATE)) {
            eprintln!("{id}: schreiben: {e}");
            return ExitCode::FAILURE;
        }
        println!(
            "{id}.wav  Spitze {:.1} dBFS",
            20.0 * spitze.max(1e-9).log10()
        );
    }
    ExitCode::SUCCESS
}
