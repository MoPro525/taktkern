//! F11 (Pedale): Hörbeispiele über den echten Motor-Weg — ein Beat aus Kick, Snare, Hi-Hat und Bass, zwei Takte, je
//! Datei eine Einstellung: trocken, dann jedes Pedal auf dem Bass und auf allen Drums zusammen, OCTAVE FUZZ dazu auf
//! der Summe. Schreibt WAV (32 bit float) nach `<ziel>` und nennt je Datei Pegel und Rechenzeit.
//!
//! Aufruf: `cargo run --release --example pedal_hoerbeispiele -- <ziel>`

use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::motor::{Befehl, PedalOrt, neu};
use motor::pedale::Pedal;
use motor::sequencer::Step;

const RATE: u32 = 48_000;

fn step(ton: u8, laenge: u8, velo: u8) -> Step {
    Step {
        toene: ton.into(),
        laenge,
        velo,
        chance: 100,
        ratchet: 1,
        ..Step::default()
    }
}

fn beat(k: &std::collections::HashMap<String, Arc<Klang>>) -> Vec<Befehl> {
    let mut b = vec![
        Befehl::Tempo(96.0),
        Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 32.0,
        },
        Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        },
    ];
    for (spur, id) in [
        (0, "fischer-tr808-kit/r808-kick"),
        (1, "fischer-tr808-kit/r808-snare"),
        (3, "fischer-tr808-kit/r808-hat-closed"),
        (8, "ms-sh2-acid-bass"),
    ] {
        b.push(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(k[id].clone()),
        });
        b.push(Befehl::SpurLaenge {
            teil: 0,
            spur,
            laenge: 32,
        });
    }
    let mut setze = |spur: usize, index: usize, s: Step| {
        b.push(Befehl::Step {
            teil: 0,
            spur,
            index,
            step: Some(s),
        })
    };
    for i in [0, 6, 10, 16, 22, 26, 29] {
        setze(0, i, step(60, 1, 120));
    }
    for i in [4, 12, 20, 28] {
        setze(1, i, step(60, 1, 115));
    }
    for i in (0..32).step_by(2) {
        setze(3, i, step(60, 1, if i % 4 == 2 { 110 } else { 80 }));
    }
    for (i, ton, laenge) in [
        (0, 33, 3),
        (3, 33, 1),
        (6, 45, 2),
        (8, 36, 4),
        (12, 31, 4),
        (16, 33, 3),
        (19, 40, 1),
        (22, 45, 2),
        (24, 38, 3),
        (28, 36, 4),
    ] {
        setze(8, i, step(ton, laenge, 115));
    }
    b
}

fn main() -> ExitCode {
    let Some(ziel) = std::env::args().nth(1).map(PathBuf::from) else {
        eprintln!("Aufruf: pedal_hoerbeispiele <ziel>");
        return ExitCode::FAILURE;
    };
    if let Err(e) = std::fs::create_dir_all(&ziel) {
        eprintln!("Zielordner: {e}");
        return ExitCode::FAILURE;
    }
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let ids: Vec<String> = [
        "fischer-tr808-kit/r808-kick",
        "fischer-tr808-kit/r808-snare",
        "fischer-tr808-kit/r808-hat-closed",
        "ms-sh2-acid-bass",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    let k = match Bibliothek::oeffnen(&ordner).map(|bib| alle_laden(&bib, &ids)) {
        Ok(Ok(k)) => k,
        _ => {
            eprintln!("Klänge nicht ladbar");
            return ExitCode::FAILURE;
        }
    };
    let nummern = motor::effekte::pedal_presets(&motor::effekte::presets());
    let summen_fx = motor::effekte::master_presets()
        .iter()
        .position(|p| p.name == "OCTAVE FUZZ");
    let (Some(summen_fx), true) = (summen_fx, nummern.iter().all(Option::is_some)) else {
        eprintln!("Pedale fehlen in assets/effekte.json");
        return ExitCode::FAILURE;
    };
    // Ein Pedal auf dem Bass (Platz 1 der Kette) bzw. auf allen Drums zusammen.
    let bass = |p: Pedal, menge: f32, werte: [f32; 3]| {
        vec![
            Befehl::Kette {
                teil: None,
                spur: 8,
                plaetze: [
                    (nummern[p as usize].map(|i| i as u8), menge),
                    (None, 1.0),
                    (None, 1.0),
                ],
            },
            Befehl::Pedal {
                ort: PedalOrt::Spur {
                    teil: None,
                    spur: 8,
                },
                pedal: p,
                werte,
            },
        ]
    };
    let drums = |p: Pedal, menge: f32, werte: [f32; 3]| {
        vec![
            Befehl::DrumPedal { pedal: p, menge },
            Befehl::Pedal {
                ort: PedalOrt::Drums,
                pedal: p,
                werte,
            },
        ]
    };
    let summe = |menge: f32, werte: [f32; 3]| {
        vec![
            Befehl::Summe([
                (Some(summen_fx as u8), menge),
                (None, 1.0),
                (None, 1.0),
                (None, 1.0),
            ]),
            Befehl::Pedal {
                ort: PedalOrt::Summe,
                pedal: Pedal::Fuzz,
                werte,
            },
        ]
    };
    use Pedal::*;
    let faelle: Vec<(&str, Vec<Befehl>)> = vec![
        ("01-trocken", vec![]),
        (
            "02-fuzz-bass-grundstellung",
            bass(Fuzz, 1.0, [0.6, 0.5, 0.5]),
        ),
        (
            "03-fuzz-bass-volle-oktave-voller-gain",
            bass(Fuzz, 1.0, [1.0, 0.5, 1.0]),
        ),
        (
            "04-fuzz-bass-ohne-oktave-mitten-betont",
            bass(Fuzz, 1.0, [0.7, 0.0, 0.0]),
        ),
        ("05-fuzz-bass-ausgehoehlt", bass(Fuzz, 1.0, [0.7, 1.0, 0.4])),
        ("06-fuzz-bass-mix-40", bass(Fuzz, 0.4, [0.8, 0.5, 0.6])),
        ("07-fuzz-drums-zusammen", drums(Fuzz, 1.0, [0.6, 0.5, 0.5])),
        (
            "08-fuzz-drums-zusammen-mix-50",
            drums(Fuzz, 0.5, [0.9, 0.7, 0.3]),
        ),
        ("09-fuzz-summe-mix-35", summe(0.35, [0.5, 0.5, 0.5])),
        ("10-fuzz-summe-voll", summe(1.0, [0.8, 0.6, 0.6])),
        ("11-ring-bass-grundstellung", bass(Ring, 1.0, Ring.grund())),
        (
            "12-ring-bass-tief-mix-50",
            bass(Ring, 0.5, [0.15, 0.3, 0.0]),
        ),
        ("13-ring-bass-bewegt", bass(Ring, 1.0, [0.5, 0.45, 0.7])),
        (
            "14-ring-drums-zusammen-mix-60",
            drums(Ring, 0.6, [0.6, 0.3, 0.0]),
        ),
        (
            "15-ring-drums-zusammen-bewegt",
            drums(Ring, 1.0, [0.7, 0.2, 0.6]),
        ),
        (
            "16-huellfilter-bass-grundstellung",
            bass(Huellfilter, 1.0, Huellfilter.grund()),
        ),
        (
            "17-huellfilter-bass-viel-resonanz",
            bass(Huellfilter, 1.0, [1.0, 0.15, 1.0]),
        ),
        (
            "18-huellfilter-bass-wenig-sens",
            bass(Huellfilter, 1.0, [0.3, 0.4, 0.5]),
        ),
        (
            "19-huellfilter-drums-zusammen",
            drums(Huellfilter, 1.0, [0.9, 0.2, 0.7]),
        ),
        ("20-hart-bass-grundstellung", bass(Hart, 1.0, Hart.grund())),
        ("21-hart-bass-voll-offen", bass(Hart, 1.0, [1.0, 1.0, 0.0])),
        ("22-hart-bass-voll-dumpf", bass(Hart, 1.0, [1.0, 0.2, 0.0])),
        (
            "23-hart-drums-zusammen-mix-50",
            drums(Hart, 0.5, [0.7, 0.6, 0.0]),
        ),
        (
            "24-hart-drums-zusammen-voll",
            drums(Hart, 1.0, [0.9, 0.5, 0.0]),
        ),
        (
            "25-schwell-bass-grundstellung",
            bass(Schwell, 1.0, Schwell.grund()),
        ),
        (
            "26-schwell-bass-langsam",
            bass(Schwell, 1.0, [0.65, 0.5, 0.0]),
        ),
        (
            "27-schwell-drums-zusammen-kurz",
            drums(Schwell, 1.0, [0.2, 0.6, 0.0]),
        ),
        (
            "28-schwell-drums-zusammen-mix-60",
            drums(Schwell, 0.6, [0.4, 0.5, 0.0]),
        ),
    ];
    for (name, mehr) in faelle {
        let (mut st, mut m) = neu(RATE);
        let mut b = beat(&k);
        b.extend(mehr);
        b.push(Befehl::Start);
        for x in b {
            st.senden(x).ok();
        }
        // Zwei Takte (32 Sechzehntel bei 96 BPM = 5 s), dann Stopp und 1,5 s Ausklang.
        let mut alles = Vec::new();
        let mut out = vec![0.0f32; 1024];
        let beginn = std::time::Instant::now();
        while alles.len() < 5 * RATE as usize * 2 {
            m.rendern(&mut out);
            alles.extend_from_slice(&out);
        }
        st.senden(Befehl::Halt).ok();
        while alles.len() < (6.5 * RATE as f32) as usize * 2 {
            m.rendern(&mut out);
            alles.extend_from_slice(&out);
        }
        // Rechenzeit als Anteil der Spieldauer (ein Kern): zeigt, was der Effekt kostet.
        let last = beginn.elapsed().as_secs_f32() / 6.5 * 100.0;
        let spitze = alles.iter().fold(0.0f32, |a, x| a.max(x.abs()));
        let eff = (alles.iter().map(|x| x * x).sum::<f32>() / alles.len() as f32).sqrt();
        if let Err(e) = std::fs::write(
            ziel.join(format!("{name}.wav")),
            motor::motor::wav(&alles, RATE),
        ) {
            eprintln!("{name}: schreiben: {e}");
            return ExitCode::FAILURE;
        }
        println!(
            "{name}.wav  Spitze {:.1} dBFS, Effektivwert {:.1} dBFS, Rechenzeit {last:.2} % der Spieldauer",
            20.0 * spitze.max(1e-9).log10(),
            20.0 * eff.max(1e-9).log10()
        );
    }
    ExitCode::SUCCESS
}
