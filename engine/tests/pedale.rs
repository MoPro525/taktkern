//! Die Pedale im Motor (F11, Regeln P1–P7): auf einer Spur (Platz der Kette), auf allen Drums zusammen (Drum-Bus), OCTAVE
//! FUZZ auch auf der Summe (MASTER). Der Klang der Bausteine selbst wird in `src/fuzz.rs` und `src/pedale.rs` gemessen.

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::motor::{Befehl, PedalOrt, neu};
use motor::pedale::Pedal;
use motor::sequencer::Step;

const RATE: u32 = 48_000;
/// 120 BPM: ein Sechzehntel.
const STEP: usize = 6_000;

fn step(ton: u8) -> Step {
    Step {
        toene: ton.into(),
        laenge: 1,
        velo: 110,
        chance: 100,
        ratchet: 1,
        ..Step::default()
    }
}

fn klaenge() -> std::collections::HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = ["fischer-tr808-kit/r808-kick", "ms-sh2-acid-bass"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

fn preset(name: &str) -> u8 {
    motor::effekte::presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Preset in assets/effekte.json") as u8
}

fn master_preset(name: &str) -> u8 {
    motor::effekte::master_presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Summen-Preset in assets/effekte.json") as u8
}

/// Kick auf Spur 1 (Drum-Bus), Bass auf Spur 9; `stem` = nur diese Spur wie im Stem-Export.
fn rendern(mehr: Vec<Befehl>, stem: Option<usize>) -> Vec<f32> {
    let k = klaenge();
    let (mut st, mut m) = neu(RATE);
    if let Some(s) = stem {
        m.als_stem(s);
    }
    let mut b = vec![
        Befehl::Tempo(120.0),
        Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 16.0,
        },
        Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(k["fischer-tr808-kit/r808-kick"].clone()),
        },
        Befehl::Klang {
            teil: None,
            spur: 8,
            klang: Some(k["ms-sh2-acid-bass"].clone()),
        },
    ];
    for i in (0..16).step_by(4) {
        b.push(Befehl::Step {
            teil: 0,
            spur: 0,
            index: i,
            step: Some(step(60)),
        });
        b.push(Befehl::Step {
            teil: 0,
            spur: 8,
            index: i + 2,
            step: Some(step(45)),
        });
    }
    b.extend(mehr);
    b.push(Befehl::Start);
    for x in b {
        st.senden(x).ok();
    }
    let mut out = vec![0.0f32; 16 * STEP * 2];
    for teil in out.chunks_mut(512 * 2) {
        m.rendern(teil);
    }
    out
}

fn kette(spur: usize, menge: f32) -> Befehl {
    Befehl::Kette {
        teil: None,
        spur,
        plaetze: [
            (Some(preset("Octave Fuzz")), menge),
            (None, 1.0),
            (None, 1.0),
        ],
    }
}

fn werte(ort: PedalOrt, gain: f32, ton: f32, oktave: f32) -> Befehl {
    Befehl::Pedal {
        ort,
        pedal: Pedal::Fuzz,
        werte: [gain, ton, oktave],
    }
}

fn drum_fuzz(menge: f32) -> Befehl {
    Befehl::DrumPedal {
        pedal: Pedal::Fuzz,
        menge,
    }
}

fn spur(spur: usize) -> PedalOrt {
    PedalOrt::Spur { teil: None, spur }
}

fn gleich(a: &[f32], b: &[f32]) -> bool {
    a.iter().zip(b).all(|(x, y)| x.to_bits() == y.to_bits())
}

fn abstand(a: &[f32], b: &[f32]) -> f32 {
    (a.iter().zip(b).map(|(x, y)| (x - y) * (x - y)).sum::<f32>() / a.len() as f32).sqrt()
}

fn im_rahmen(x: &[f32]) -> bool {
    x.iter().all(|v| v.is_finite() && v.abs() <= 1.0)
}

#[test]
fn auf_einer_spur_wirkt_er_nur_dort_und_die_regler_aendern_den_klang() {
    let ohne = rendern(vec![], None);
    let mit = rendern(vec![kette(8, 1.0)], None);
    assert!(im_rahmen(&mit));
    assert!(
        abstand(&mit, &ohne) > 0.01,
        "wirkt: {}",
        abstand(&mit, &ohne)
    );
    // Nur der Bass: Im Stem der Kick ändert sich nichts, im Stem des Basses steckt der Effekt.
    assert!(gleich(
        &rendern(vec![kette(8, 1.0)], Some(0)),
        &rendern(vec![], Some(0))
    ));
    assert!(!gleich(
        &rendern(vec![kette(8, 1.0)], Some(8)),
        &rendern(vec![], Some(8))
    ));
    // Jeder der drei Regler ändert den Klang; MIX 0 ist aus.
    let grund = rendern(vec![kette(8, 1.0), werte(spur(8), 0.5, 0.5, 0.5)], None);
    for (name, b) in [
        ("GAIN", werte(spur(8), 1.0, 0.5, 0.5)),
        ("TONE", werte(spur(8), 0.5, 1.0, 0.5)),
        ("OCTAVE", werte(spur(8), 0.5, 0.5, 1.0)),
    ] {
        let d = rendern(vec![kette(8, 1.0), b], None);
        assert!(im_rahmen(&d), "{name}");
        assert!(
            abstand(&d, &grund) > 0.003,
            "{name}: {}",
            abstand(&d, &grund)
        );
    }
    assert!(gleich(&rendern(vec![kette(8, 0.0)], None), &ohne));
    // Werte einer anderen Spur gehen nicht an diese.
    assert!(gleich(
        &rendern(
            vec![
                kette(8, 1.0),
                werte(spur(8), 0.5, 0.5, 0.5),
                werte(spur(3), 1.0, 1.0, 1.0)
            ],
            None
        ),
        &grund
    ));
}

#[test]
fn auf_allen_drums_zusammen_wirkt_er_auf_den_drum_bus_und_nicht_im_stem() {
    let ohne = rendern(vec![], None);
    let mit = rendern(vec![drum_fuzz(1.0)], None);
    assert!(im_rahmen(&mit));
    assert!(
        abstand(&mit, &ohne) > 0.01,
        "wirkt: {}",
        abstand(&mit, &ohne)
    );
    // Der Bass (Spur 9) läuft nicht über den Drum-Bus: sein Stem bleibt; und ein Stem trägt den Drum-Effekt nie.
    for s in [0, 8] {
        assert!(gleich(
            &rendern(vec![drum_fuzz(1.0)], Some(s)),
            &rendern(vec![], Some(s))
        ));
    }
    // Eigene Regler, getrennt von denen der Spuren und der Summe.
    let a = rendern(
        vec![drum_fuzz(1.0), werte(PedalOrt::Drums, 1.0, 0.0, 1.0)],
        None,
    );
    assert!(abstand(&a, &mit) > 0.003);
    assert!(gleich(
        &rendern(
            vec![
                drum_fuzz(1.0),
                werte(spur(0), 1.0, 0.0, 1.0),
                werte(PedalOrt::Summe, 1.0, 0.0, 1.0)
            ],
            None
        ),
        &mit
    ));
    // Mit GLUE zusammen bleibt alles im Rahmen.
    assert!(im_rahmen(&rendern(
        vec![drum_fuzz(1.0), Befehl::DrumKleber(1.0)],
        None
    )));
    // Menge 0 ist aus.
    assert!(gleich(&rendern(vec![drum_fuzz(0.0)], None), &ohne));
}

#[test]
fn auf_der_summe_wirkt_er_mit_eigenen_reglern_und_leeren_setzt_alles_zurueck() {
    let fx = master_preset("OCTAVE FUZZ");
    let summe =
        |menge: f32| Befehl::Summe([(Some(fx), menge), (None, 1.0), (None, 1.0), (None, 1.0)]);
    let ohne = rendern(vec![], None);
    let mit = rendern(vec![summe(1.0)], None);
    assert!(im_rahmen(&mit));
    assert!(abstand(&mit, &ohne) > 0.01);
    let a = rendern(
        vec![summe(1.0), werte(PedalOrt::Summe, 0.1, 1.0, 0.0)],
        None,
    );
    assert!(abstand(&a, &mit) > 0.003);
    // Nicht in Stems (wie jeder Summen-Effekt).
    assert!(gleich(
        &rendern(vec![summe(1.0)], Some(8)),
        &rendern(vec![], Some(8))
    ));
    // Leeren: Regler in Grundstellung, Drum-Effekt aus — danach klingt ein frischer Stand wie ohne alles davor.
    let nach_leeren = rendern(
        vec![
            werte(spur(8), 1.0, 1.0, 1.0),
            werte(PedalOrt::Summe, 1.0, 1.0, 1.0),
            drum_fuzz(1.0),
            Befehl::Leeren,
        ],
        None,
    );
    assert!(
        nach_leeren.iter().all(|x| *x == 0.0),
        "nach dem Leeren ist nichts mehr da"
    );
}

#[test]
fn jedes_pedal_wirkt_auf_spur_und_drums_mit_eigenen_reglern_und_bleibt_im_rahmen() {
    let nummern = motor::effekte::pedal_presets(&motor::effekte::presets());
    let ohne = rendern(vec![], None);
    for p in Pedal::ALLE {
        let nr = nummern[p as usize].expect("Preset des Pedals") as u8;
        let auf_spur = |menge: f32| Befehl::Kette {
            teil: None,
            spur: 8,
            plaetze: [(Some(nr), menge), (None, 1.0), (None, 1.0)],
        };
        let regler = |ort: PedalOrt, werte: [f32; 3]| Befehl::Pedal {
            ort,
            pedal: p,
            werte,
        };
        // Auf der Spur: wirkt, bleibt im Rahmen, steckt im Stem des Basses und nicht in dem der Kick.
        let mit = rendern(vec![auf_spur(1.0)], None);
        assert!(im_rahmen(&mit), "{p:?}");
        assert!(
            abstand(&mit, &ohne) > 0.003,
            "{p:?} wirkt: {}",
            abstand(&mit, &ohne)
        );
        assert!(
            gleich(
                &rendern(vec![auf_spur(1.0)], Some(0)),
                &rendern(vec![], Some(0))
            ),
            "{p:?}: Stem der Kick"
        );
        assert!(
            gleich(&rendern(vec![auf_spur(0.0)], None), &ohne),
            "{p:?}: MIX 0"
        );
        // Eigene Regler: Der erste ändert den Klang; die eines anderen Pedals oder Orts ändern nichts.
        let grund = rendern(vec![auf_spur(1.0), regler(spur(8), p.grund())], None);
        assert!(gleich(&grund, &mit), "{p:?}: Grundstellung");
        let mut anders = p.grund();
        anders[0] = if anders[0] > 0.5 { 0.05 } else { 0.95 };
        let gedreht = rendern(vec![auf_spur(1.0), regler(spur(8), anders)], None);
        assert!(im_rahmen(&gedreht), "{p:?} gedreht");
        assert!(
            abstand(&gedreht, &grund) > 0.001,
            "{p:?} Regler 1: {}",
            abstand(&gedreht, &grund)
        );
        let fremd = Pedal::ALLE[(p as usize + 1) % Pedal::ALLE.len()];
        assert!(
            gleich(
                &rendern(
                    vec![
                        auf_spur(1.0),
                        Befehl::Pedal {
                            ort: spur(8),
                            pedal: fremd,
                            werte: [0.9, 0.9, 0.9]
                        },
                        regler(PedalOrt::Drums, anders),
                        regler(spur(3), anders),
                    ],
                    None
                ),
                &grund
            ),
            "{p:?}: fremde Regler"
        );
        // Auf allen Drums zusammen: wirkt, bleibt im Rahmen, nie im Stem.
        let alle = rendern(
            vec![Befehl::DrumPedal {
                pedal: p,
                menge: 1.0,
            }],
            None,
        );
        assert!(im_rahmen(&alle), "{p:?} Drums");
        assert!(
            abstand(&alle, &ohne) > 0.003,
            "{p:?} Drums wirkt: {}",
            abstand(&alle, &ohne)
        );
        for s in [0, 8] {
            assert!(
                gleich(
                    &rendern(
                        vec![Befehl::DrumPedal {
                            pedal: p,
                            menge: 1.0
                        }],
                        Some(s)
                    ),
                    &rendern(vec![], Some(s))
                ),
                "{p:?}: Stem {s}"
            );
        }
    }
    // Alle fünf zugleich auf den Drums, dazu GLUE: endlich und im Rahmen.
    let mut alles: Vec<Befehl> = Pedal::ALLE
        .iter()
        .map(|&p| Befehl::DrumPedal {
            pedal: p,
            menge: 0.7,
        })
        .collect();
    alles.push(Befehl::DrumKleber(1.0));
    assert!(im_rahmen(&rendern(alles, None)));
}
