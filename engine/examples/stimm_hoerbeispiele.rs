//! Lauf 17 (B46): Hörbeispiele der Stimm-Effekte über den echten Motor-Weg (Vocals-Spur mit Take, Kette, Befehl `Stimme`).
//! Schreibt WAV-Dateien (32 bit float) nach `<ziel>`; `scripts/stimm-hoerbeispiele.sh` wandelt sie in AAC für
//! `docs/nachweis/<lauf>/`. Quellen: gehaltener Vokal und Sprache der macOS-Sprachausgabe (`tests/daten/art`), dazu seit
//! den Fixes nach Build 30 (B68) eine gesungene Melodie (synthetischer Vokal „a“, kurze Töne knapp daneben, Vibrato) und
//! eine Akkord-Spur (Sinus-Pad Am F C G) für HARMONIE · TÖNE VON.
//!
//! Aufruf: `cargo run --release --example stimm_hoerbeispiele -- <ziel>`

use std::path::{Path, PathBuf};
use std::sync::Arc;

use motor::bibliothek::Klang;
use motor::motor::{Befehl, neu};
use motor::sequencer::Step;
use motor::stimmfx::StimmWerte;

const RATE: u32 = 48_000;
const C_DUR: u16 = 0b1010_1011_0101;

fn take(datei: &str) -> Arc<Klang> {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/daten/art")
        .join(datei);
    let a = motor::dekoder::dekodieren(&p, false).expect("Quelle");
    Arc::new(motor::takes::als_klang(
        format!("take:p:{}", datei.replace('.', "-")),
        a.rate,
        a.daten,
    ))
}

fn preset(name: &str) -> u8 {
    motor::effekte::presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Preset") as u8
}

/// Ein Durchlauf der Vocals-Spur (64 Steps bei 120 BPM = 8 s, gekürzt auf `sekunden`), Spurpegel 0,5.
fn render(t: &Arc<Klang>, kette: &[(&str, f32)], werte: StimmWerte, sekunden: f32) -> Vec<f32> {
    render_mit(t, kette, werte, sekunden, &[])
}

/// Wie `render`, dazu Befehle für andere Spuren (die Akkord-Spur).
fn render_mit(
    t: &Arc<Klang>,
    kette: &[(&str, f32)],
    werte: StimmWerte,
    sekunden: f32,
    dazu: &[Befehl],
) -> Vec<f32> {
    let (mut st, mut m) = neu(RATE);
    for b in dazu {
        st.senden(b.clone()).ok();
    }
    let mut plaetze = [(None, 1.0); 3];
    for (i, (n, menge)) in kette.iter().enumerate() {
        plaetze[i] = (Some(preset(n)), *menge);
    }
    for b in [
        Befehl::Tempo(120.0),
        Befehl::SpurLaenge {
            teil: 0,
            spur: 5,
            laenge: 64,
        },
        Befehl::Step {
            teil: 0,
            spur: 5,
            index: 0,
            step: Some(Step {
                toene: 60.into(),
                laenge: 0,
                velo: 127,
                chance: 100,
                ..Default::default()
            }),
        },
        Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        },
        Befehl::Take {
            teil: 0,
            spur: 5,
            klang: Some(t.clone()),
        },
        Befehl::Lautstaerke {
            teil: None,
            spur: 5,
            wert: 0.5,
        },
        Befehl::Stimme {
            teil: None,
            spur: 5,
            werte,
        },
        Befehl::Kette {
            teil: None,
            spur: 5,
            plaetze,
        },
        Befehl::Start,
    ] {
        st.senden(b).ok();
    }
    let n = (sekunden * RATE as f32) as usize;
    let mut alles = Vec::with_capacity(n * 2);
    let mut out = vec![0.0f32; 1024];
    while alles.len() < n * 2 {
        m.rendern(&mut out);
        alles.extend_from_slice(&out);
    }
    alles.truncate(n * 2);
    alles
}

/// „Wie ein Tonband“ um `halbtoene` verschoben (Formanten wandern mit) und zum Original gemischt — zum Vergleich mit HARMONIE.
fn micky_maus(d: &[f32], halbtoene: f32) -> Vec<f32> {
    let f = 2f64.powf(halbtoene as f64 / 12.0);
    let n = d.len() / 2;
    (0..n)
        .flat_map(|i| {
            let p = i as f64 * f;
            let a = p.floor() as usize;
            let v = if a + 1 < n {
                let t = (p - p.floor()) as f32;
                d[a * 2] + (d[a * 2 + 2] - d[a * 2]) * t
            } else {
                0.0
            };
            [d[i * 2] + v, d[i * 2 + 1] + v]
        })
        .collect()
}

/// Gesungene Melodie: Vokal „a“ (Formanten 800/1150/2900 Hz), Töne `(MIDI, Sekunden)` mit Vibrato 5 Hz ±15 Cent und
/// 30 ms Gleiten zwischen den Tönen, Spitze −12 dBFS.
fn melodie(toene: &[(f32, f32)]) -> Arc<Klang> {
    let gesamt: f32 = toene.iter().map(|t| t.1).sum();
    let n = (gesamt * RATE as f32) as usize;
    let ton = |s: f32| {
        let (mut a, mut vorher) = (0.0, toene[0].0);
        for &(m, d) in toene {
            if s < a + d {
                let g = ((s - a) / 0.03).min(1.0);
                return vorher + (m - vorher) * g;
            }
            a += d;
            vorher = m;
        }
        vorher
    };
    let formant = |f: f32| {
        [
            (800.0f32, 80.0f32, 1.0f32),
            (1150.0, 90.0, 0.6),
            (2900.0, 120.0, 0.25),
        ]
        .iter()
        .map(|&(m, b, g)| g / (1.0 + ((f - m) / b).powi(2)))
        .sum::<f32>()
            + 0.02
    };
    let mut phasen = [0f64; 48];
    let mut x = vec![0f32; n];
    for (i, v) in x.iter_mut().enumerate() {
        let t = i as f32 / RATE as f32;
        let m = ton(t) + 0.15 * (std::f32::consts::TAU * 5.0 * t).sin();
        let f0 = 440.0 * 2f32.powf((m - 69.0) / 12.0);
        for (k, ph) in phasen.iter_mut().enumerate() {
            let f = f0 * (k + 1) as f32;
            if f > 5000.0 {
                break;
            }
            *ph += std::f64::consts::TAU * f as f64 / RATE as f64;
            *v += (ph.sin() as f32) * formant(f);
        }
        *v *= (t / 0.02).min((gesamt - t) / 0.02).clamp(0.0, 1.0);
    }
    let spitze = x.iter().fold(0f32, |m, v| m.max(v.abs()));
    let daten = x.iter().flat_map(|v| [v / spitze * 0.25; 2]).collect();
    Arc::new(motor::takes::als_klang(
        "take:p:melodie".into(),
        RATE,
        daten,
    ))
}

/// Akkord-Spur 9: leises Sinus-Pad, je Takt (16 Steps, 2 s) ein Akkord.
fn akkorde(folge: &[&[u8]]) -> Vec<Befehl> {
    let daten: Vec<f32> = (0..RATE as usize * 2)
        .flat_map(|i| [0.08 * (std::f32::consts::TAU * 261.63 * i as f32 / RATE as f32).sin(); 2])
        .collect();
    let pad = Arc::new(Klang {
        id: "pad".into(),
        zonen: vec![motor::bibliothek::Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten,
            schleife: Some((0, RATE as usize * 2)),
        }],
        ausklang: 0.05,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let mut b = vec![
        Befehl::Klang {
            teil: None,
            spur: 9,
            klang: Some(pad),
        },
        Befehl::SpurLaenge {
            teil: 0,
            spur: 9,
            laenge: 64,
        },
    ];
    for (i, toene) in folge.iter().enumerate() {
        b.push(Befehl::Step {
            teil: 0,
            spur: 9,
            index: i * 16,
            step: Some(Step {
                toene: motor::sequencer::Toene::neu(toene),
                laenge: 16,
                velo: 100,
                chance: 100,
                ..Default::default()
            }),
        });
    }
    b
}

fn schreiben(ziel: &Path, name: &str, d: &[f32]) {
    std::fs::write(ziel.join(format!("{name}.wav")), motor::motor::wav(d, RATE))
        .expect("schreiben");
    println!("{name}.wav");
}

fn main() {
    let ziel = PathBuf::from(std::env::args().nth(1).expect("Zielordner"));
    std::fs::create_dir_all(&ziel).expect("Ordner");
    let w = |tempo: f32, intervall: u8| StimmWerte {
        tempo,
        intervall,
        skala: C_DUR,
        skala7: C_DUR,
        ..Default::default()
    };
    let vokal = take("vokal-gehalten.m4a");
    let original = render(&vokal, &[], w(0.5, 0), 2.4);
    schreiben(&ziel, "hoer-vokal-original", &original);
    schreiben(
        &ziel,
        "hoer-vokal-korrigieren-schnell",
        &render(&vokal, &[("Tune", 1.0)], w(1.0, 0), 2.4),
    );
    schreiben(
        &ziel,
        "hoer-vokal-korrigieren-langsam",
        &render(&vokal, &[("Tune", 1.0)], w(0.2, 0), 2.4),
    );
    schreiben(
        &ziel,
        "hoer-vokal-harmonie-terz",
        &render(&vokal, &[("Harmony", 0.8)], w(0.5, 0), 2.4),
    );
    schreiben(
        &ziel,
        "hoer-vokal-harmonie-terz-quinte",
        &render(&vokal, &[("Harmony", 0.8)], w(0.5, 2), 2.4),
    );
    schreiben(
        &ziel,
        "hoer-vokal-harmonie-oktave-tiefer",
        &render(&vokal, &[("Harmony", 0.8)], w(0.5, 3), 2.4),
    );
    schreiben(
        &ziel,
        "hoer-vokal-micky-maus-terz-vergleich",
        &micky_maus(&original, 4.0),
    );
    // Fixes nach Build 30: kurze gesungene Töne knapp neben A-Moll (K1/K2) und die zweite Stimme nach den Akkorden (H3).
    let lied = melodie(&[
        (57.3, 0.25),
        (60.35, 0.25),
        (59.7, 0.25),
        (64.3, 0.75),
        (62.4, 0.25),
        (60.3, 0.25),
        (59.35, 0.5),
        (57.4, 0.5),
        (60.3, 0.25),
        (64.35, 0.25),
        (65.3, 0.5),
        (64.4, 0.5),
        (62.3, 0.5),
        (60.4, 0.25),
        (59.3, 0.25),
        (57.35, 1.0),
    ]);
    let n = 6.6;
    schreiben(
        &ziel,
        "hoer-melodie-original",
        &render(&lied, &[], w(0.9, 0), n),
    );
    schreiben(
        &ziel,
        "hoer-melodie-korrigieren-grundwert-90",
        &render(&lied, &[("Tune", 1.0)], w(0.9, 0), n),
    );
    schreiben(
        &ziel,
        "hoer-melodie-korrigieren-hart-100",
        &render(&lied, &[("Tune", 1.0)], w(1.0, 0), n),
    );
    schreiben(
        &ziel,
        "hoer-melodie-harmonie-terz-tonart",
        &render(&lied, &[("Harmony", 0.8)], w(0.9, 0), n),
    );
    let folge = akkorde(&[&[57, 60, 64], &[53, 57, 60], &[48, 52, 55], &[55, 59, 62]]);
    schreiben(
        &ziel,
        "hoer-melodie-akkorde-am-f-c-g-ohne-effekt",
        &render_mit(&lied, &[], w(0.9, 0), n, &folge),
    );
    schreiben(
        &ziel,
        "hoer-melodie-harmonie-terz-nach-akkorden",
        &render_mit(
            &lied,
            &[("Tune", 1.0), ("Harmony", 0.8)],
            StimmWerte {
                harm_von: Some(9),
                ..w(0.9, 0)
            },
            n,
            &folge,
        ),
    );
    let sprache = take("sprache.m4a");
    schreiben(
        &ziel,
        "hoer-sprache-original",
        &render(&sprache, &[], w(1.0, 0), 4.8),
    );
    schreiben(
        &ziel,
        "hoer-sprache-korrigieren-schnell",
        &render(&sprache, &[("Tune", 1.0)], w(1.0, 0), 4.8),
    );
}
