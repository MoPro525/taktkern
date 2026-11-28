//! Lauf 16, T1 · Mini-Noten (B45, Regeln M1–M5, Vorbild Digitone): Eine Note klingt 1/2, 1/4 oder 1/8 Step und klingt
//! dann aus wie jede endende Note — auf Melodie- und Drum-Spuren, mit MIKRO, RATCHET und GLIDE, bei Tempowechsel in
//! beide Richtungen und unabhängig davon, wie lange der Motor vorher lief (Songposition statt Frame-Zähler, FEHLER 113).
//!
//! Gemessen wird mit einem gleichbleibenden Klang (0,25 über 2 s): Wo der Ausgang auf 0 fällt, endet die Note.

use std::sync::Arc;

use motor::bibliothek::{Klang, Zone};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;

const RATE: u32 = 48_000;
/// 120 BPM: ein Sechzehntel = 6000 Frames.
const D: usize = 6000;

fn flach(perkussiv: bool) -> Arc<Klang> {
    flach_art(perkussiv, false)
}

fn flach_art(perkussiv: bool, einstimmig: bool) -> Arc<Klang> {
    Arc::new(Klang {
        id: "flach".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.25f32; RATE as usize * 4],
            schleife: None,
        }],
        ausklang: 0.0,
        einstimmig,
        perkussiv,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    })
}

fn step() -> Step {
    Step {
        toene: 60.into(),
        laenge: 1,
        velo: 127,
        chance: 100,
        gleiten: 0,
        ratchet: 1,
        mikro: 0,
        bedingung: 0,
        locks: Default::default(),
        art: 0,
        arp_tempo: 0,
        bruchteil: 0,
        ohne_ton: false,
    }
}

fn aufbau(klang: Arc<Klang>, steps: &[(usize, Step)]) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::Tempo(120.0)).ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(klang),
    })
    .ok();
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 0,
        laenge: 64,
    })
    .ok();
    for &(index, s) in steps {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 0,
            index,
            step: Some(s),
        })
        .ok();
    }
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    (st, m)
}

fn laufen(m: &mut Motor, frames: usize, block: usize) -> Vec<f32> {
    let mut alles = Vec::with_capacity(frames * 2);
    let mut out = vec![0.0f32; block * 2];
    while alles.len() < frames * 2 {
        m.rendern(&mut out);
        alles.extend_from_slice(&out);
    }
    alles.truncate(frames * 2);
    alles
}

/// Abschnitte, in denen der linke Kanal klingt: (erster, letzter Frame).
fn abschnitte(d: &[f32]) -> Vec<(usize, usize)> {
    let mut aus = Vec::new();
    let mut an: Option<usize> = None;
    for f in 0..d.len() / 2 {
        let klingt = d[f * 2].abs() > 1e-6;
        match (klingt, an) {
            (true, None) => an = Some(f),
            (false, Some(a)) => {
                aus.push((a, f - 1));
                an = None;
            }
            _ => {}
        }
    }
    if let Some(a) = an {
        aus.push((a, d.len() / 2 - 1));
    }
    aus
}

fn eine_note(perkussiv: bool, s: Step) -> (usize, usize) {
    let (mut st, mut m) = aufbau(flach(perkussiv), &[(0, s)]);
    st.senden(Befehl::Start).ok();
    let a = abschnitte(&laufen(&mut m, 2 * D, 256));
    assert_eq!(a.len(), 1, "eine Note, ein Abschnitt: {a:?}");
    a[0]
}

#[test]
fn mini_noten_klingen_halb_viertel_achtel_step_auf_melodie_und_drum_spuren() {
    for perkussiv in [false, true] {
        // Bezug: eine Note von 1 Step (auf Drums gekürzt, Länge 1). Ihr Ende = 1 Step + Ausklang der Hüllkurve.
        let (_, ende_1) = eine_note(perkussiv, step());
        assert!(ende_1 >= D, "1 Step klingt mindestens 1 Step: {ende_1}");
        let ausklang = ende_1 - D;
        for b in [2u8, 4, 8] {
            let (anfang, ende) = eine_note(
                perkussiv,
                Step {
                    bruchteil: b,
                    ..step()
                },
            );
            assert_eq!(anfang, 0);
            let soll = D / b as usize + ausklang;
            assert!(
                ende.abs_diff(soll) <= 2,
                "perkussiv {perkussiv}, 1/{b} ST: Ende {ende}, soll {soll} (1 Step endete bei {ende_1})"
            );
        }
    }
}

#[test]
fn bruchteil_wirkt_nur_auf_noten_von_einem_step_und_unbekannte_werte_gar_nicht() {
    // Eine längere Note bleibt lang (der Regler stellt ab 1 ST den Bruchteil zurück; der Motor verlässt sich nicht darauf).
    let (_, lang) = eine_note(
        false,
        Step {
            laenge: 3,
            ..step()
        },
    );
    let (_, lang_mit) = eine_note(
        false,
        Step {
            laenge: 3,
            bruchteil: 4,
            ..step()
        },
    );
    assert_eq!(lang, lang_mit);
    let (_, normal) = eine_note(false, step());
    let (_, unbekannt) = eine_note(
        false,
        Step {
            bruchteil: 3,
            ..step()
        },
    );
    assert_eq!(normal, unbekannt, "nur 2, 4, 8 sind Mini-Längen");
}

#[test]
fn mikro_mit_achtel_step_verschiebt_den_anfang_und_behaelt_die_laenge() {
    let (a0, e0) = eine_note(
        false,
        Step {
            bruchteil: 8,
            ..step()
        },
    );
    let (mut st, mut m) = aufbau(
        flach(false),
        &[(
            4,
            Step {
                bruchteil: 8,
                mikro: 40,
                ..step()
            },
        )],
    );
    st.senden(Befehl::Start).ok();
    let a = abschnitte(&laufen(&mut m, 8 * D, 300));
    assert_eq!(a.len(), 1, "{a:?}");
    assert_eq!(a[0].0, 4 * D + D * 40 / 100, "MIKRO +40 % auf Step 5");
    assert_eq!(a[0].1 - a[0].0, e0 - a0, "gleich lang wie ohne MIKRO");
}

#[test]
fn ratchet_4_mit_achtel_step_gibt_vier_kurze_schlaege() {
    for perkussiv in [false, true] {
        let (_, ende_1) = eine_note(perkussiv, step());
        let ausklang = ende_1 - D;
        let (mut st, mut m) = aufbau(
            flach(perkussiv),
            &[(
                0,
                Step {
                    bruchteil: 8,
                    ratchet: 4,
                    ..step()
                },
            )],
        );
        st.senden(Befehl::Start).ok();
        let a = abschnitte(&laufen(&mut m, 2 * D, 512));
        assert_eq!(
            a.len(),
            4,
            "vier getrennte Schläge (perkussiv {perkussiv}): {a:?}"
        );
        for (k, (anfang, ende)) in a.iter().enumerate() {
            assert_eq!(*anfang, k * D / 4, "Schlag {k} auf dem Ratchet-Raster");
            let soll = anfang + D / 8 + ausklang;
            assert!(
                ende.abs_diff(soll) <= 2,
                "Schlag {k}: Ende {ende}, soll {soll}"
            );
        }
        // Ohne Mini-Länge klingt jeder Ratchet-Schlag bis zum nächsten: ein zusammenhängender Abschnitt.
        let (mut st, mut m) = aufbau(
            flach(perkussiv),
            &[(
                0,
                Step {
                    ratchet: 4,
                    ..step()
                },
            )],
        );
        st.senden(Befehl::Start).ok();
        let a = abschnitte(&laufen(&mut m, 2 * D, 512));
        assert_eq!(a.len(), 1, "Gegenprobe ohne Mini-Länge: {a:?}");
    }
}

/// Grundfrequenz über Nulldurchgänge im Fenster [von, bis).
fn frequenz(d: &[f32], von: usize, bis: usize) -> f64 {
    let mut n = 0;
    for f in von + 1..bis {
        if (d[(f - 1) * 2] <= 0.0) != (d[f * 2] <= 0.0) {
            n += 1;
        }
    }
    n as f64 / 2.0 / ((bis - von) as f64 / RATE as f64)
}

#[test]
fn glide_auf_einer_mini_note_gleitet_in_ihrer_kurzen_laenge() {
    // Einstimmiger Sinus (C6), Step 1 hält 2 Steps; Step 2 gleitet eine Oktave hoch — einmal als 1/8 ST, einmal als
    // 1 ST. GLIDE 10 = über die volle Notenlänge: die Mini-Note ist nach 1/8 Step oben, die normale erst bei 1/8 des Wegs.
    let sinus = Arc::new(Klang {
        id: "sinus".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 84,
            rate: RATE,
            daten: (0..RATE as usize * 4)
                .map(|i| {
                    (i as f64 * 2.0 * std::f64::consts::PI * 1046.502 / RATE as f64).sin() as f32
                        * 0.25
                })
                .collect(),
            schleife: None,
        }],
        ausklang: 0.0,
        einstimmig: true,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let messen = |bruchteil: u8| {
        let (mut st, mut m) = aufbau(
            sinus.clone(),
            &[
                (
                    0,
                    Step {
                        toene: 84.into(),
                        laenge: 2,
                        ..step()
                    },
                ),
                (
                    1,
                    Step {
                        toene: 96.into(),
                        gleiten: 10,
                        bruchteil,
                        ..step()
                    },
                ),
            ],
        );
        st.senden(Befehl::Start).ok();
        let d = laufen(&mut m, 3 * D, 128);
        // Ausgangston: die halbe Step vor dem Gleiten; Fenster: das letzte Viertel der Mini-Note (Step 2 + 3/32 … + 4/32).
        (
            frequenz(&d, D / 2, D),
            frequenz(&d, D + 3 * D / 32, D + D / 8),
        )
    };
    let (f0, mini) = messen(8);
    let (g0, normal) = messen(0);
    assert!((f0 - g0).abs() < 1.0, "derselbe Ausgangston");
    // Gemessen: Mini-Note 1,62 × (fast die Oktave), normale Note 1,37 × zur selben Zeit.
    assert!(
        mini / f0 > 1.5 && mini / f0 < 2.05,
        "Mini-Note am Ende fast eine Oktave höher: {:.2}",
        mini / f0
    );
    assert!(
        normal / f0 > 1.05 && normal / f0 < 1.45,
        "normale Note erst unterwegs: {:.2}",
        normal / f0
    );
}

#[test]
fn glide_hinter_einer_mini_note_setzt_neu_an() {
    // Die Mini-Note ist vor dem nächsten Step schon zu Ende — auf der einstimmigen Spur hält keine Stimme mehr, an die
    // die nächste gleiten könnte (Gleiten nur an gehaltene Stimmen, `motor.rs` `note_an_mit`). Darum klingt Step 2 mit
    // GLIDE wie ohne (Anzeige im Raster: keine Gleit-Schräge, `maschine.js`). Gegenprobe: hinter einer Note von 1 Step
    // gleitet sie.
    let render = |bruchteil: u8, gleiten: u8| {
        let (mut st, mut m) = aufbau(
            flach_art(false, true),
            &[
                (
                    0,
                    Step {
                        bruchteil,
                        ..step()
                    },
                ),
                (
                    1,
                    Step {
                        toene: 67.into(),
                        gleiten,
                        ..step()
                    },
                ),
            ],
        );
        st.senden(Befehl::Start).ok();
        laufen(&mut m, 3 * D, 256)
    };
    assert_eq!(render(4, 8), render(4, 0));
    assert_ne!(
        render(0, 8),
        render(0, 0),
        "Gegenprobe: hinter einer ganzen Note wirkt GLIDE"
    );
}

#[test]
fn tempowechsel_rauf_und_runter_mitten_im_lauf_mini_noten_folgen_dem_neuen_tempo() {
    // Mini-Noten auf jedem 2. Step (1/4 ST), Tempo 120 → 60 → 180 mitten im Lauf (FEHLER 107: beide Richtungen).
    let steps: Vec<(usize, Step)> = (0..32)
        .step_by(2)
        .map(|i| {
            (
                i,
                Step {
                    bruchteil: 4,
                    ratchet: if i % 8 == 6 { 4 } else { 1 },
                    ..step()
                },
            )
        })
        .collect();
    let (_, ende_1) = eine_note(true, step());
    let ausklang = ende_1 - D;
    let (mut st, mut m) = aufbau(flach(true), &steps);
    st.senden(Befehl::Start).ok();
    let mut d = laufen(&mut m, 5 * D, 333);
    st.senden(Befehl::Tempo(60.0)).ok();
    d.extend(laufen(&mut m, 12 * D, 333));
    st.senden(Befehl::Tempo(180.0)).ok();
    d.extend(laufen(&mut m, 8 * D, 333));
    assert!(d.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
    let a = abschnitte(&d);
    // Langsam (60 BPM, ein Step = 12 000 Frames): ein Viertel-Step = 3000 Frames; schnell (180): 1000.
    let langsam = a
        .iter()
        .find(|(x, _)| *x > 7 * D)
        .copied()
        .expect("Note im langsamen Abschnitt");
    assert!(
        (langsam.1 - langsam.0).abs_diff(3000 + ausklang) <= 2,
        "{langsam:?}"
    );
    let schnell = a
        .iter()
        .rev()
        .find(|(x, e)| *x > 18 * D && e - x < 2000)
        .copied()
        .expect("Note im schnellen Abschnitt");
    assert!(
        (schnell.1 - schnell.0).abs_diff(1000 + ausklang) <= 2,
        "{schnell:?}"
    );
}

#[test]
fn mini_noten_klingen_gleich_egal_wie_lange_der_motor_vorher_gestoppt_lief() {
    // FEHLER 113: Das Ende hängt an der Songposition. Derselbe Ablauf in einem Motor, der vorher 62 417 Frames
    // gestoppt lief, ist bitgleich.
    let steps = [
        (
            0,
            Step {
                bruchteil: 8,
                ratchet: 4,
                ..step()
            },
        ),
        (
            3,
            Step {
                bruchteil: 4,
                mikro: -27,
                ..step()
            },
        ),
        (
            6,
            Step {
                bruchteil: 2,
                ..step()
            },
        ),
    ];
    let (mut st, mut m) = aufbau(flach(false), &steps);
    st.senden(Befehl::Start).ok();
    let frisch = laufen(&mut m, 16 * D, 256);
    let (mut st, mut m) = aufbau(flach(false), &steps);
    let _ = laufen(&mut m, 62_417, 97);
    st.senden(Befehl::Start).ok();
    let spaeter = laufen(&mut m, 16 * D, 256);
    assert_eq!(frisch, spaeter);
}
