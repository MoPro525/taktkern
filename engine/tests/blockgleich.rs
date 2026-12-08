//! Lauf 7, T1 · Offline-Render und Echtzeit klingen bei gleicher Eingabe gleich (Prüfbefund 9 aus Lauf 4): Der
//! Klang hängt nicht davon ab, wo ein Audio-Block oder ein Abschnitt (Notenanfang) endet. Geprüft mit allem, was
//! zwischen den Blöcken Zustand trägt: DJ-Filter, der sich während klingender Noten bewegt, kurzes Decay (Stimmen
//! enden mitten im Block), gemeinsamer Hall, Spur-Effekte mit Echo und Pumpen auf der Kick, Drums zusammenkleben.
//! Befehle kommen in jedem Lauf am selben Frame an (wie beim Export, der alles vorher schickt).

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::{Step, Toene};

const RATE: u32 = 48_000;

fn step(ton: u8, laenge: u8) -> Step {
    Step {
        toene: ton.into(),
        laenge,
        velo: 110,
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

fn preset(name: &str) -> u8 {
    motor::effekte::presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Preset in assets/effekte.json") as u8
}

fn klaenge() -> std::collections::HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = [
        "fischer-tr808-kit/r808-kick",
        "fischer-tr808-kit/r808-snare",
        "fischer-tr808-kit/r808-hat-closed",
        "fischer-tr808-kit/r808-hat-open#rueckwaerts",
        "ms-sh2-acid-bass",
        "ms-jx8p-dark-pad",
        "ta-pianet-t",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

/// Rechnet bis genau `ziel` (letzter Block gekürzt), damit Befehle in jedem Lauf am selben Frame wirken.
fn bis(m: &mut Motor, ziel: usize, block: usize, alles: &mut Vec<f32>) {
    while alles.len() < ziel * 2 {
        let n = block.min(ziel - alles.len() / 2);
        let mut out = vec![0.0f32; n * 2];
        m.rendern(&mut out);
        alles.extend_from_slice(&out);
    }
}

fn filter(st: &mut Steuerung, spur: usize, filter: f32, decay: f32, hall: f32) {
    st.senden(Befehl::Klangformung {
        teil: None,
        spur,
        filter,
        decay,
        hall,
    })
    .ok();
}

fn render(k: &std::collections::HashMap<String, Arc<Klang>>, block: usize) -> Vec<f32> {
    let (mut st, mut m) = neu(RATE);
    st.senden(Befehl::Tempo(113.0)).ok();
    let belegung = [
        (0, "fischer-tr808-kit/r808-kick"),
        (1, "fischer-tr808-kit/r808-snare"),
        (2, "fischer-tr808-kit/r808-hat-closed"),
        (8, "ms-sh2-acid-bass"),
        (11, "ms-jx8p-dark-pad"),
        (4, "fischer-tr808-kit/r808-hat-closed"), // Lauf 16: Mini-Noten
        (9, "ms-sh2-acid-bass"),
    ];
    for (spur, id) in belegung {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(k[id].clone()),
        })
        .ok();
    }
    // Lauf 7 (seit Lauf 9 Teil 2): Teil 2 = dasselbe Muster mit leiserem Bass, Hall auf dem Pad; Wechsel mitten im Lauf (am Taktende).
    let mut setzen = |spur: usize, index: usize, s: Step| {
        for teil in [0, 1] {
            st.senden(Befehl::Step {
                teil,
                spur,
                index,
                step: Some(s),
            })
            .ok();
        }
    };
    for i in [0, 4, 8, 10, 12] {
        setzen(0, i, step(60, 0));
    }
    for i in [4, 12] {
        setzen(1, i, step(60, 0));
    }
    for i in 0..16 {
        setzen(2, i, step(60, 0));
    }
    for i in [3, 7, 11, 14] {
        setzen(3, i, step(60, 0)); // Lauf 8, T7: offene Hi-Hat rückwärts, CHOKE mit der geschlossenen
    }
    for (i, ton) in [(0, 33u8), (2, 36), (3, 45), (6, 40), (9, 31), (13, 33)] {
        setzen(8, i, step(ton, 2));
    }
    // Lauf 9, T5: Fläche mit Akkord-Steps (mehrere Töne zugleich).
    setzen(
        11,
        0,
        // Prüfbefund 6 (Lauf 7), seit T8 als Spielart: ARP ↑ 1/32 über einen Teilwechsel — die Arp-Töne vor dem Wechsel
        // gehören zum Step des alten Teils, unabhängig von der Blockgröße.
        Step {
            toene: Toene::neu(&[57, 60, 64]),
            art: 1,
            arp_tempo: 2,
            ..step(57, 16)
        },
    );
    setzen(
        11,
        8,
        Step {
            toene: Toene::neu(&[64, 67, 71, 74]),
            ..step(64, 8)
        },
    );
    // Lauf 16 (B45): Mini-Noten — Hi-Hat 1/8 ST mit MIKRO und RATCHET 4×, Bass-Staccato 1/4 und 1/2 ST mit GLIDE.
    for (i, ratchet, mikro) in [(1, 1, 17), (5, 4, 0), (9, 1, -30), (13, 4, 23)] {
        setzen(
            4,
            i,
            Step {
                bruchteil: 8,
                ratchet,
                mikro,
                ..step(60, 1)
            },
        );
    }
    for (i, ton, bruchteil, gleiten) in [
        (0, 33u8, 4, 0),
        (1, 45, 2, 7),
        (6, 40, 4, 0),
        (7, 31, 8, 10),
    ] {
        setzen(
            9,
            i,
            Step {
                bruchteil,
                gleiten,
                ..step(ton, 1)
            },
        );
    }
    for teil in [0, 1] {
        st.senden(Befehl::Hoerbar {
            teil,
            maske: if teil == 0 { 0xFFFF } else { 0xFFFB },
        })
        .ok();
    }
    st.senden(Befehl::Lautstaerke {
        teil: None,
        spur: 8,
        wert: 0.4,
    })
    .ok();
    for teil in [0, 1] {
        st.senden(Befehl::KickSpuren { teil, maske: 1 }).ok();
    }
    // Spur-Effekte: Pumpen und Echo auf dem Pad, Hall auf dem Bass, Drums zusammenkleben.
    st.senden(Befehl::Kette {
        teil: None,
        spur: 11,
        plaetze: [
            (Some(preset("Pump")), 0.9),
            (Some(preset("Perc Echo")), 0.7),
            (None, 1.0),
        ],
    })
    .ok();
    // Lauf 9, T12: MASTER auf der Summe (KLEBEN, PLATTE, BREITER, LAUTER) und ECHO auf dem Bass.
    st.senden(Befehl::Summe([
        (Some(0), 1.0),
        (Some(3), 0.8),
        (Some(4), 1.0),
        (Some(5), 0.6),
    ]))
    .ok();
    st.senden(Befehl::Echo {
        teil: None,
        spur: 8,
        anteil: 0.4,
    })
    .ok();
    st.senden(Befehl::DrumKleber(0.8)).ok();
    // Lauf 8, T7: Kit-Editor — Kick mit Ausschnitt, Einblende, DRIVE und BITCRUSH; offene Hi-Hat rückwärts, in
    // CHOKE-Gruppe A mit der geschlossenen (schneidet sich mitten im Block ab).
    st.senden(Befehl::Klang {
        teil: None,
        spur: 3,
        klang: Some(k["fischer-tr808-kit/r808-hat-open#rueckwaerts"].clone()),
    })
    .ok();
    st.senden(Befehl::Form {
        teil: None,
        spur: 0,
        form: motor::formen::Form {
            start: 0.03,
            laenge: 0.4,
            attack_s: 0.004,
            drive: 0.7,
            bitcrush: 0.4,
            ..Default::default()
        },
    })
    .ok();
    // Lauf 9, T10: FORMEN auf der Fläche (Spur 11) — Tiefpass mit Resonanz und Hüllkurve, LFO auf den Filter, SUSTAIN,
    // RELEASE, UNISON 3; auf dem Bass (Spur 8) LFO auf die Tonhöhe und MONO mit GLIDE. Alles muss bei jeder Blockgröße
    // bitgleich klingen (Filter-Koeffizienten je 16 Frames ab dem Anschlag, LFO-Phase aus dem Frame).
    st.senden(Befehl::Form {
        teil: None,
        spur: 11,
        form: motor::formen::Form {
            frequenz: 0.45,
            resonanz: 0.6,
            filter_huelle: 0.5,
            lfo_ziel: motor::formen::LfoZiel::Filter,
            lfo_tempo: 5,
            lfo_tiefe: 0.4,
            sustain: 0.5,
            release_s: Some(0.3),
            unison: 3,
            ..Default::default()
        },
    })
    .ok();
    st.senden(Befehl::Form {
        teil: None,
        spur: 8,
        form: motor::formen::Form {
            // F27: mit der Grundstellung blendet das Vibrato über `LFO_EINBLENDE_MS` ein (an den Frames der Stimme
            // gezählt) — dieser Fall prüft damit auch die Einblende auf Blockgleichheit.
            lfo_ziel: motor::formen::LfoZiel::Tonhoehe,
            lfo_tempo: 4,
            lfo_tiefe: 0.1,
            lfo_form: motor::formen::LfoForm::Dreieck,
            stimmen: motor::formen::Stimmen::Mono,
            glide_s: 0.08,
            ..Default::default()
        },
    })
    .ok();
    for spur in [2, 3] {
        st.senden(Befehl::Form {
            teil: None,
            spur,
            form: motor::formen::Form {
                choke: 1,
                ..Default::default()
            },
        })
        .ok();
    }
    filter(&mut st, 8, 22.0, 60.0, 35.0);
    filter(&mut st, 2, 50.0, 8.0, 0.0); // Hats sehr kurz: Stimmen enden mitten im Block
    st.senden(Befehl::Start).ok();
    let mut alles = Vec::new();
    // Während die Noten klingen, wandert der Filter mehrmals (Reglerbewegung).
    let mut f = 0;
    for (i, wert) in [30.0, 75.0, 12.0, 50.0, 88.0, 40.0].into_iter().enumerate() {
        f += 7_919 + i * 1_301;
        bis(&mut m, f, block, &mut alles);
        filter(&mut st, 8, wert, 60.0, 35.0);
        filter(&mut st, 11, 100.0 - wert, 100.0, 20.0);
        if i == 2 {
            st.senden(Befehl::TeilWahl(1)).ok();
        }
    }
    // In Takt 2 von Teil 2 zurück auf Teil 1: Wechsel am Ende dieses Takts (Akkord 2 bis zum Wechsel).
    bis(&mut m, 252_000, block, &mut alles); // bei Block 6000: der letzte Arp-Ton (302 655) und der Wechsel (305 841) im selben Block
    st.senden(Befehl::TeilWahl(0)).ok();
    bis(&mut m, RATE as usize * 8, block, &mut alles);
    // Stopp: Hall und Echo klingen aus, bis sie leer sind (Stille-Erkennung frame-genau).
    st.senden(Befehl::Halt).ok();
    bis(&mut m, RATE as usize * 18, block, &mut alles);
    alles
}

#[test]
fn render_mit_bewegtem_filter_hall_und_effekten_ist_bitgleich_bei_jeder_blockgroesse() {
    let k = klaenge();
    let a = render(&k, 512);
    assert!(a.iter().any(|&x| x.abs() > 0.05), "nicht stumm");
    for block in [37, 64, 256, 333, 1000, 4096, 6000] {
        let b = render(&k, block);
        let erster = a
            .iter()
            .zip(&b)
            .position(|(x, y)| x.to_bits() != y.to_bits());
        assert!(
            erster.is_none(),
            "Blockgröße {block}: erster Unterschied bei Frame {:?}",
            erster.map(|i| i / 2)
        );
    }
}

/// Lauf 12 (Gegenprüfung, Befund 3): die neuen Spur- und Summen-Effekte, HALL/ECHO-Werte, Tempo hoch und wieder
/// herunter (Befund 1) und Stopp/Start mitten im Lauf — bitgleich bei jeder Blockgröße.
fn render_lauf12(k: &std::collections::HashMap<String, Arc<Klang>>, block: usize) -> Vec<f32> {
    let (mut st, mut m) = neu(RATE);
    st.senden(Befehl::Tempo(118.0)).ok();
    for (spur, id) in [
        (1, "fischer-tr808-kit/r808-snare"),
        (2, "fischer-tr808-kit/r808-hat-closed"),
        (8, "ms-sh2-acid-bass"),
        (11, "ms-jx8p-dark-pad"),
    ] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(k[id].clone()),
        })
        .ok();
    }
    for i in [4, 12] {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 1,
            index: i,
            step: Some(step(60, 0)),
        })
        .ok();
    }
    for i in (0..16).step_by(2) {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 2,
            index: i,
            step: Some(step(60, 0)),
        })
        .ok();
    }
    for (i, ton) in [(0, 33u8), (3, 45), (6, 40), (10, 36)] {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 8,
            index: i,
            step: Some(step(ton, 2)),
        })
        .ok();
    }
    st.senden(Befehl::Step {
        teil: 0,
        spur: 11,
        index: 0,
        step: Some(Step {
            toene: Toene::neu(&[57, 60, 64]),
            ..step(57, 16)
        }),
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    let kette = |a: &str, b: &str| [(Some(preset(a)), 1.0), (Some(preset(b)), 0.7), (None, 1.0)];
    st.senden(Befehl::Kette {
        teil: None,
        spur: 1,
        plaetze: kette("Reverse Reverb", "Phone"),
    })
    .ok();
    st.senden(Befehl::Kette {
        teil: None,
        spur: 2,
        plaetze: kette("Jet", "Wander"),
    })
    .ok();
    st.senden(Befehl::Kette {
        teil: None,
        spur: 11,
        plaetze: kette("Float", "Chopped"),
    })
    .ok();
    st.senden(Befehl::Kette {
        teil: None,
        spur: 8,
        plaetze: kette("Tape", "Tighter Bass"),
    })
    .ok();
    // MASTER: BREITER, BASS MONO, TAPE, LUFT (Nummern in `master`)
    st.senden(Befehl::Summe([
        (Some(4), 1.0),
        (Some(6), 0.5),
        (Some(7), 0.6),
        (Some(8), 1.0),
    ]))
    .ok();
    st.senden(Befehl::Raum(motor::formung::RaumWerte {
        groesse: 80.0,
        daempfung: 60.0,
        vor: 40.0,
        pegel: 70.0,
    }))
    .ok();
    st.senden(Befehl::EchoWerte(motor::effekte::EchoWerte {
        zeit: 2,
        rueck: 60.0,
        filter: 20.0,
        ping_pong: true,
    }))
    .ok();
    st.senden(Befehl::Echo {
        teil: None,
        spur: 1,
        anteil: 0.5,
    })
    .ok();
    filter(&mut st, 11, 50.0, 100.0, 40.0);
    st.senden(Befehl::Start).ok();
    let mut alles = Vec::new();
    for (ziel, bpm) in [(31_111, 141.0), (77_777, 96.0), (120_001, 87.0)] {
        bis(&mut m, ziel, block, &mut alles);
        st.senden(Befehl::Tempo(bpm)).ok();
    }
    bis(&mut m, 170_000, block, &mut alles);
    st.senden(Befehl::Halt).ok();
    bis(&mut m, 200_000, block, &mut alles);
    st.senden(Befehl::Tempo(70.0)).ok(); // gestoppt langsamer: der eigene Zähler des RÜCKWÄRTS-HALLS
    bis(&mut m, 230_000, block, &mut alles);
    st.senden(Befehl::Start).ok();
    bis(&mut m, RATE as usize * 8, block, &mut alles);
    alles
}

#[test]
fn neue_effekte_und_tempowechsel_bitgleich_bei_jeder_blockgroesse() {
    let k = klaenge();
    let a = render_lauf12(&k, 512);
    assert!(a.iter().any(|&x| x.abs() > 0.05), "nicht stumm");
    for block in [37, 64, 333, 4096] {
        let b = render_lauf12(&k, block);
        let erster = a
            .iter()
            .zip(&b)
            .position(|(x, y)| x.to_bits() != y.to_bits());
        assert!(
            erster.is_none(),
            "Blockgröße {block}: erster Unterschied bei Frame {:?}",
            erster.map(|i| i / 2)
        );
    }
}

/// Lauf 13 (B35, FEHLER 108): FORMEN Reihe 3 trägt Zustand über Blöcke — Körner (GRANULAR), Tonhöhen-Hüllkurve,
/// eigene Schleife mit Überblende, Zufall je Schlag. Alles zählt ab dem Anschlag, nicht ab dem Block.
fn render_lauf13(k: &std::collections::HashMap<String, Arc<Klang>>, block: usize) -> Vec<f32> {
    use motor::formen::{Form, SchleifeArt};
    let (mut st, mut m) = neu(RATE);
    st.senden(Befehl::Tempo(124.0)).ok();
    st.senden(Befehl::Seed(4711)).ok();
    for (spur, id) in [
        (0, "fischer-tr808-kit/r808-kick"),
        (1, "fischer-tr808-kit/r808-snare"),
        (2, "fischer-tr808-kit/r808-hat-closed"),
        (8, "ms-sh2-acid-bass"),
        (11, "ms-jx8p-dark-pad"),
    ] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(k[id].clone()),
        })
        .ok();
    }
    let formen = [
        // Kick: Tonhöhen-Hüllkurve (gebogen) und Zufall in der Lautstärke.
        (
            0,
            Form {
                ton_start: 19.0,
                ton_zeit_s: 0.07,
                ton_kurve: 0.8,
                zufall_lautst: 0.4,
                ..Form::default()
            },
        ),
        // Snare: Körner mit Streuung, Zufall im Start und im Filter.
        (
            1,
            Form {
                korn_pos: 0.1,
                korn_groesse_s: 0.023,
                korn_dichte: 70.0,
                korn_streuung: 0.6,
                zufall_start: 0.3,
                zufall_filter: 0.7,
                ..Form::default()
            },
        ),
        // Hat: Zufall in Tonhöhe und Lautstärke, eigene kurze Schleife mit Überblende.
        (
            2,
            Form {
                zufall_ton: 0.2,
                zufall_lautst: 0.5,
                schleife: SchleifeArt::An,
                schleife_start: 0.05,
                schleife_laenge: 0.2,
                schleife_blende: 0.6,
                ..Form::default()
            },
        ),
        // Bass: Schleife aus, Tonhöhe von unten.
        (
            8,
            Form {
                ton_start: -12.0,
                ton_zeit_s: 0.2,
                ton_kurve: 0.0,
                schleife: SchleifeArt::Aus,
                ..Form::default()
            },
        ),
        // Pad: eigene Schleife mit Überblende und Körner darin, UNISON 2.
        (
            11,
            Form {
                schleife: SchleifeArt::An,
                schleife_start: 0.3,
                schleife_laenge: 0.1,
                schleife_blende: 1.0,
                korn_pos: 0.35,
                korn_groesse_s: 0.11,
                korn_dichte: 25.0,
                korn_streuung: 0.3,
                unison: 2,
                ..Form::default()
            },
        ),
    ];
    for (spur, form) in formen {
        st.senden(Befehl::Form {
            teil: None,
            spur,
            form,
        })
        .ok();
    }
    for i in (0..16).step_by(4) {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 0,
            index: i,
            step: Some(step(60, 0)),
        })
        .ok();
    }
    for i in [4, 12, 14] {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 1,
            index: i,
            step: Some(step(60, 0)),
        })
        .ok();
    }
    for i in 0..16 {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 2,
            index: i,
            step: Some(step(60, 1)),
        })
        .ok();
    }
    for (i, ton) in [(0, 33u8), (3, 45), (6, 40), (10, 36)] {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 8,
            index: i,
            step: Some(step(ton, 2)),
        })
        .ok();
    }
    st.senden(Befehl::Step {
        teil: 0,
        spur: 11,
        index: 0,
        step: Some(Step {
            toene: Toene::neu(&[57, 64]),
            ..step(57, 12)
        }),
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let mut alles = Vec::new();
    for (ziel, bpm) in [(41_111, 139.0), (99_999, 93.0)] {
        bis(&mut m, ziel, block, &mut alles);
        st.senden(Befehl::Tempo(bpm)).ok();
    }
    bis(&mut m, 150_000, block, &mut alles);
    st.senden(Befehl::Halt).ok();
    bis(&mut m, 170_000, block, &mut alles);
    st.senden(Befehl::Start).ok();
    bis(&mut m, RATE as usize * 6, block, &mut alles);
    alles
}

#[test]
fn formen_reihe3_bitgleich_bei_jeder_blockgroesse() {
    let k = klaenge();
    let a = render_lauf13(&k, 512);
    assert!(a.iter().any(|&x| x.abs() > 0.05), "nicht stumm");
    for block in [37, 64, 333, 4096] {
        let b = render_lauf13(&k, block);
        let erster = a
            .iter()
            .zip(&b)
            .position(|(x, y)| x.to_bits() != y.to_bits());
        assert!(
            erster.is_none(),
            "Blockgröße {block}: erster Unterschied bei Frame {:?}",
            erster.map(|i| i / 2)
        );
    }
}

/// Lauf 17 (B46; FEHLER 108): KORRIGIEREN, HARMONIE und VOCODER auf einem Take (Vokal der Sprachausgabe), VOCODER auf die
/// Reed-Piano-Spur, die ab 1 s stumm ist; mitten im Lauf ändern sich TEMPO/INTERVALL/TÖNE VON, die Mengen, das Tempo (rauf
/// und runter, FEHLER 107), dazu Halt und Start.
fn render_lauf17(k: &std::collections::HashMap<String, Arc<Klang>>, block: usize) -> Vec<f32> {
    use motor::formung::{LockZiel, Locks, ZIEL_STIMM};
    let stimm_lock = |nr: &[(u8, f32)], vocoder: f32| {
        let mut l = Locks::default();
        l.setzen(LockZiel::Fx3, vocoder);
        for &(n, w) in nr {
            l.setzen_nr(n, w);
        }
        Step {
            ohne_ton: true,
            locks: l,
            ..step(60, 1)
        }
    };
    let pfad = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/daten/art/vokal-gehalten.m4a");
    let a = motor::dekoder::dekodieren(&pfad, false).expect("Vokal");
    let take = Arc::new(motor::takes::als_klang(
        "take:p:vokal".into(),
        a.rate,
        a.daten,
    ));
    let werte = |tempo: f32, intervall: u8, von: Option<usize>| motor::stimmfx::StimmWerte {
        tempo,
        intervall,
        // H3: die HARMONIE nimmt den Akkord derselben Spur wie der VOCODER.
        harm_von: von,
        von,
        klang: 0.7,
        mischung: 0.25,
        skala: 0b1010_1011_0101,
        skala7: 0b1010_1011_0101,
    };
    let (mut st, mut m) = neu(RATE);
    for b in [
        Befehl::Tempo(110.0),
        Befehl::Klang {
            teil: None,
            spur: 9,
            klang: Some(k["ta-pianet-t"].clone()),
        },
        Befehl::Klang {
            teil: None,
            spur: 10,
            klang: Some(k["ta-pianet-t"].clone()),
        },
        Befehl::Step {
            teil: 0,
            spur: 5,
            index: 0,
            step: Some(step(60, 0)),
        },
        Befehl::Take {
            teil: 0,
            spur: 5,
            klang: Some(take),
        },
        // B3 (Rest): Reglerbewegungen auf der Vocals-Spur — leere Steps mit Locks auf TEMPO, KLANG und MISCHUNG der
        // Stimm-Effekte und auf die Menge des VOCODERS.
        Befehl::Step {
            teil: 0,
            spur: 5,
            index: 3,
            step: Some(stimm_lock(&[(ZIEL_STIMM, 0.9), (ZIEL_STIMM + 1, 0.2)], 0.3)),
        },
        Befehl::Step {
            teil: 0,
            spur: 5,
            index: 10,
            step: Some(stimm_lock(
                &[
                    (ZIEL_STIMM, 0.1),
                    (ZIEL_STIMM + 1, 0.9),
                    (ZIEL_STIMM + 2, 0.6),
                ],
                1.0,
            )),
        },
        Befehl::Step {
            teil: 0,
            spur: 9,
            index: 0,
            step: Some(Step {
                toene: Toene::neu(&[57, 60, 64]),
                ..step(57, 6)
            }),
        },
        Befehl::Step {
            teil: 0,
            spur: 9,
            index: 8,
            step: Some(Step {
                toene: Toene::neu(&[55, 59, 62]),
                art: 1,
                ..step(55, 6)
            }),
        },
        Befehl::Step {
            teil: 0,
            spur: 10,
            index: 4,
            step: Some(step(67, 8)),
        },
        Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        },
        Befehl::Kette {
            teil: None,
            spur: 5,
            plaetze: [
                (Some(preset("Tune")), 0.9),
                (Some(preset("Harmony")), 0.6),
                (Some(preset("Vocoder")), 0.7),
            ],
        },
        Befehl::Stimme {
            teil: None,
            spur: 5,
            werte: werte(0.6, 2, Some(9)),
        },
        // V2 (OFFSET): der Take beginnt eine Sechzehntel minus 7 ms später (Stille, dann der Take).
        Befehl::TakeVersatz {
            teil: 0,
            spur: 5,
            sechzehntel: 1.0,
            ms: -7.0,
        },
        Befehl::Start,
    ] {
        st.senden(b).ok();
    }
    let mut alles = Vec::new();
    bis(&mut m, 48_000, block, &mut alles);
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: !(1 << 9),
    })
    .ok();
    st.senden(Befehl::Stimme {
        teil: None,
        spur: 5,
        werte: werte(1.0, 3, Some(10)),
    })
    .ok();
    bis(&mut m, 70_000, block, &mut alles);
    // V2: Versatz während der Wiedergabe nach vorn (setzt mitten im Take ein), dann Tempowechsel.
    st.senden(Befehl::TakeVersatz {
        teil: 0,
        spur: 5,
        sechzehntel: -2.0,
        ms: 13.0,
    })
    .ok();
    st.senden(Befehl::Tempo(150.0)).ok();
    st.senden(Befehl::Kette {
        teil: None,
        spur: 5,
        plaetze: [
            (Some(preset("Tune")), 0.4),
            (None, 1.0),
            (Some(preset("Vocoder")), 1.0),
        ],
    })
    .ok();
    bis(&mut m, 100_000, block, &mut alles);
    st.senden(Befehl::Tempo(80.0)).ok();
    st.senden(Befehl::Stimme {
        teil: None,
        spur: 5,
        werte: werte(0.2, 0, Some(9)),
    })
    .ok();
    bis(&mut m, 130_000, block, &mut alles);
    st.senden(Befehl::Halt).ok();
    bis(&mut m, 150_000, block, &mut alles);
    st.senden(Befehl::Start).ok();
    bis(&mut m, RATE as usize * 5, block, &mut alles);
    alles
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn stimm_effekte_bitgleich_bei_jeder_blockgroesse() {
    let k = klaenge();
    let a = render_lauf17(&k, 512);
    assert!(a.iter().any(|&x| x.abs() > 0.02), "nicht stumm");
    for block in [37, 64, 333, 4096] {
        let b = render_lauf17(&k, block);
        let erster = a
            .iter()
            .zip(&b)
            .position(|(x, y)| x.to_bits() != y.to_bits());
        assert!(
            erster.is_none(),
            "Blockgröße {block}: erster Unterschied bei Frame {:?}",
            erster.map(|i| i / 2)
        );
    }
}

/// Teile-Umbau (T1, Willi 2026-10-25): Jeder Teil hat eigene Klänge, Regler, Effekte und Mix; der Wechsel am Teilende
/// übernimmt sie an der Songposition — bei jeder Blockgröße am selben Frame (KETTE, zwei Teile, zweimal durch).
fn render_teile(k: &std::collections::HashMap<String, Arc<Klang>>, block: usize) -> Vec<f32> {
    let (mut st, mut m) = neu(RATE);
    let mut b = vec![
        Befehl::Tempo(124.0),
        Befehl::TeilAnzahl(2),
        Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 16.0,
        },
        Befehl::TeilLaenge {
            teil: 1,
            sechzehntel: 16.0,
        },
        Befehl::TeilKette(true),
    ];
    for (teil, kick, bass) in [
        (0, "fischer-tr808-kit/r808-kick", "ms-sh2-acid-bass"),
        (1, "fischer-tr808-kit/r808-snare", "ms-jx8p-dark-pad"),
    ] {
        b.push(Befehl::Klang {
            teil: Some(teil as u8),
            spur: 0,
            klang: Some(k[kick].clone()),
        });
        b.push(Befehl::Klang {
            teil: Some(teil as u8),
            spur: 8,
            klang: Some(k[bass].clone()),
        });
        b.push(Befehl::Hoerbar {
            teil,
            maske: 0xFFFF,
        });
        for i in (0..16).step_by(4) {
            b.push(Befehl::Step {
                teil,
                spur: 0,
                index: i,
                step: Some(step(60, 0)),
            });
            b.push(Befehl::Step {
                teil,
                spur: 8,
                index: i + 2,
                step: Some(step(45 + teil as u8 * 7, 3)),
            });
        }
    }
    // Teil 1: Bass laut, offen, links, mit Effekt; Teil 2: leiser, Filter zu, rechts, Hall, anderer Effekt.
    b.extend([
        Befehl::Lautstaerke {
            teil: Some(0),
            spur: 8,
            wert: 0.9,
        },
        Befehl::Lautstaerke {
            teil: Some(1),
            spur: 8,
            wert: 0.4,
        },
        Befehl::Pan {
            teil: Some(0),
            spur: 8,
            wert: -0.6,
        },
        Befehl::Pan {
            teil: Some(1),
            spur: 8,
            wert: 0.7,
        },
        Befehl::Klangformung {
            teil: Some(1),
            spur: 8,
            filter: 25.0,
            decay: 60.0,
            hall: 40.0,
        },
        Befehl::Kette {
            teil: Some(0),
            spur: 8,
            plaetze: [(Some(preset("Perc Echo")), 0.8), (None, 1.0), (None, 1.0)],
        },
        Befehl::Kette {
            teil: Some(1),
            spur: 8,
            plaetze: [(Some(preset("Pump")), 0.6), (None, 1.0), (None, 1.0)],
        },
        Befehl::Echo {
            teil: Some(1),
            spur: 0,
            anteil: 0.3,
        },
        // Willi 2026-10-26: Spur-Tempo und SWING je Teil — Teil 2 spielt den Bass doppelt so schnell, die Drums mit Swing.
        Befehl::SpurTempo {
            teil: Some(1),
            spur: 8,
            stufe: 2,
        },
        Befehl::Swing {
            teil: Some(1),
            spur: 0,
            anteil: 0.6,
        },
        Befehl::Start,
    ]);
    for x in b {
        st.senden(x).ok();
    }
    let mut alles = Vec::new();
    // 124 BPM: ein Takt ≈ 1,94 s; vier Takte = zweimal beide Teile.
    bis(&mut m, RATE as usize * 8, block, &mut alles);
    alles
}

#[test]
fn teile_mit_eigenen_klaengen_bitgleich_bei_jeder_blockgroesse() {
    let k = klaenge();
    let a = render_teile(&k, 512);
    assert!(a.iter().any(|&x| x.abs() > 0.02), "nicht stumm");
    for block in [37, 64, 333, 4096] {
        let b = render_teile(&k, block);
        let erster = a
            .iter()
            .zip(&b)
            .position(|(x, y)| x.to_bits() != y.to_bits());
        assert!(
            erster.is_none(),
            "Blockgröße {block}: erster Unterschied bei Frame {:?}",
            erster.map(|i| i / 2)
        );
    }
}

/// Automation L1–L3: FORMEN- und LAUTST.-Locks je Step, leere Steps mit Locks auf einem langen Pad, stehende
/// Effekt-Mengen (auch von einem Step, der nicht spielt) über zwei Teile mit KETTE.
fn render_automation(k: &std::collections::HashMap<String, Arc<Klang>>, block: usize) -> Vec<f32> {
    use motor::formung::{
        LockZiel, Locks, ZIEL_DRUM_MIX, ZIEL_PEDAL_DRUMS, ZIEL_PEDAL_SPUR, ZIEL_PEDAL_SUMME,
    };
    use motor::motor::PedalOrt;
    use motor::pedale::Pedal;
    let pedal = |ort: PedalOrt, pedal: Pedal, werte: [f32; 3]| Befehl::Pedal { ort, pedal, werte };
    let spur = |spur: usize| PedalOrt::Spur { teil: None, spur };
    let gelockt = |s: Step, l: &[(LockZiel, f32)]| {
        let mut x = Locks::default();
        for &(z, w) in l {
            x.setzen(z, w);
        }
        Step { locks: x, ..s }
    };
    let leer = |l: &[(LockZiel, f32)]| Step {
        ohne_ton: true,
        ..gelockt(step(60, 1), l)
    };
    let (mut st, mut m) = neu(RATE);
    let mut b = vec![
        Befehl::Tempo(118.0),
        Befehl::TeilAnzahl(2),
        Befehl::TeilKette(true),
    ];
    for teil in 0..2usize {
        b.push(Befehl::TeilLaenge {
            teil,
            sechzehntel: 16.0,
        });
        b.push(Befehl::Hoerbar {
            teil,
            maske: 0xFFFF,
        });
        b.push(Befehl::SpurLaenge {
            teil,
            spur: motor::sequencer::SUMMEN_BAHN,
            laenge: 16,
        });
        let mut s = |spur: usize, index: usize, step: Step| {
            b.push(Befehl::Step {
                teil,
                spur,
                index,
                step: Some(step),
            })
        };
        for i in (0..16).step_by(4) {
            let w = (i + teil * 3) as f32;
            s(
                0,
                i,
                gelockt(
                    step(60, 0),
                    &[(LockZiel::Attack, 0.002 * w), (LockZiel::TonStart, w - 6.0)],
                ),
            );
        }
        s(8, 0, step(57 + teil as u8 * 3, 16));
        s(
            8,
            5,
            leer(&[(LockZiel::Frequenz, 0.4), (LockZiel::Drive, 0.6)]),
        );
        s(
            8,
            9,
            leer(&[(LockZiel::Lautst, 0.3), (LockZiel::LfoTiefe, 0.5)]),
        );
        s(8, 13, leer(&[(LockZiel::Frequenz, 0.9)]));
        for i in (0..16).step_by(2) {
            s(9, i, step(45, 1));
        }
        s(
            9,
            3,
            Step {
                chance: 0,
                ..gelockt(
                    step(45, 1),
                    &[
                        (LockZiel::Fx1, 0.2 + 0.5 * teil as f32),
                        // B3: PAN und ECHO-Anteil stehen wie die Mengen, auch wenn der Step nicht spielt.
                        (LockZiel::Pan, -0.8 + 0.6 * teil as f32),
                        (LockZiel::Echo, 0.5),
                    ],
                )
            },
        );
        s(
            9,
            10,
            gelockt(
                step(48, 1),
                &[
                    (LockZiel::Fx1, 1.0),
                    (LockZiel::Lautst, 0.5),
                    (LockZiel::Pan, 0.7),
                    (LockZiel::Echo, 0.0),
                ],
            ),
        );
        // B3 (Rest): Regler der Pedale als Locks — OCTAVE FUZZ der Spur 10 und RING MOD der Spur 9 auf leeren Steps, auf
        // der Summen-Bahn OCTAVE FUZZ der Drums (Regler und MIX), SWELL der Drums (MIX aus und wieder an) und OCTAVE FUZZ
        // in MASTER.
        let nr = |l: &[(u8, f32)]| {
            let mut x = leer(&[]);
            for &(n, w) in l {
                x.locks.setzen_nr(n, w);
            }
            x
        };
        let t = teil as f32;
        s(
            9,
            7,
            nr(&[
                (ZIEL_PEDAL_SPUR, 0.3 + 0.4 * t),
                (ZIEL_PEDAL_SPUR + 1, 0.9),
                (ZIEL_PEDAL_SPUR + 2, 0.2),
            ]),
        );
        s(9, 15, nr(&[(ZIEL_PEDAL_SPUR, 1.0)]));
        s(
            8,
            3,
            nr(&[(ZIEL_PEDAL_SPUR + 3, 0.8), (ZIEL_PEDAL_SPUR + 4, 0.1)]),
        );
        s(
            motor::sequencer::SUMMEN_BAHN,
            5,
            nr(&[
                (ZIEL_PEDAL_DRUMS, 0.9),
                (ZIEL_PEDAL_DRUMS + 1, 0.2 + 0.5 * t),
                (ZIEL_DRUM_MIX, 1.0),
                (ZIEL_DRUM_MIX + 4, 0.0),
                (ZIEL_PEDAL_SUMME, 0.8),
                (ZIEL_PEDAL_SUMME + 2, 0.4),
            ]),
        );
        s(
            motor::sequencer::SUMMEN_BAHN,
            12,
            nr(&[(ZIEL_DRUM_MIX, 0.2), (ZIEL_DRUM_MIX + 4, 0.9)]),
        );
        // B4: Summen-Bahn — Mengen der Summen-Effekte, ECHO, REVERB und GLUE je Teil, mitten im Takt und am Anfang.
        let bahn = motor::sequencer::SUMMEN_BAHN;
        s(
            bahn,
            teil * 2,
            leer(&[
                (LockZiel::Summe1, 0.2),
                (LockZiel::RaumPegel, 80.0),
                (LockZiel::EchoRueck, 60.0),
                (LockZiel::Kleber, 0.9),
            ]),
        );
        s(
            bahn,
            9,
            leer(&[
                (LockZiel::Summe1, 1.0),
                (LockZiel::Summe2, 0.3),
                (LockZiel::RaumGroesse, 20.0 + 50.0 * teil as f32),
                (LockZiel::RaumDaempfung, 70.0),
                (LockZiel::RaumVor, 15.0),
                (LockZiel::EchoFilter, 10.0),
                (LockZiel::Kleber, 0.0),
            ]),
        );
    }
    b.extend([
        Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(k["fischer-tr808-kit/r808-kick"].clone()),
        },
        Befehl::Klang {
            teil: None,
            spur: 8,
            klang: Some(k["ms-jx8p-dark-pad"].clone()),
        },
        Befehl::Klang {
            teil: None,
            spur: 9,
            klang: Some(k["ms-sh2-acid-bass"].clone()),
        },
        Befehl::Form {
            teil: None,
            spur: 8,
            form: motor::formen::Form {
                frequenz: 0.7,
                resonanz: 0.4,
                ..Default::default()
            },
        },
        Befehl::Kette {
            teil: None,
            spur: 9,
            plaetze: [
                (Some(preset("Dirtier")), 0.7),
                (Some(preset("Perc Echo")), 0.5),
                (Some(preset("Octave Fuzz")), 0.6),
            ],
        },
        // F11: die Pedale — OCTAVE FUZZ auf Spur 10 (oben), Ringmodulator, Hüllkurven-Filter und harte Verzerrung auf dem
        // Pad (Spur 9), OCTAVE FUZZ und Einblenden auf allen Drums zusammen, OCTAVE FUZZ auf der Summe; je eigene Regler.
        Befehl::Kette {
            teil: None,
            spur: 8,
            plaetze: [
                (Some(preset("Ring Mod")), 0.5),
                (Some(preset("Env Filter")), 0.8),
                (Some(preset("Hard Drive")), 0.4),
            ],
        },
        pedal(spur(9), Pedal::Fuzz, [0.9, 0.2, 0.7]),
        pedal(spur(8), Pedal::Ring, [0.4, 0.6, 0.5]),
        pedal(spur(8), Pedal::Huellfilter, [0.9, 0.2, 0.8]),
        pedal(spur(8), Pedal::Hart, [0.7, 0.3, 0.0]),
        Befehl::DrumPedal {
            pedal: Pedal::Fuzz,
            menge: 0.5,
        },
        Befehl::DrumPedal {
            pedal: Pedal::Schwell,
            menge: 0.6,
        },
        pedal(PedalOrt::Drums, Pedal::Fuzz, [0.4, 0.8, 0.3]),
        pedal(PedalOrt::Drums, Pedal::Schwell, [0.2, 0.7, 0.0]),
        pedal(PedalOrt::Summe, Pedal::Fuzz, [0.3, 0.5, 1.0]),
        Befehl::Summe([(Some(5), 0.8), (Some(2), 1.0), (Some(10), 0.4), (None, 1.0)]),
        Befehl::DrumKleber(0.4),
        Befehl::Start,
    ]);
    for x in b {
        st.senden(x).ok();
    }
    let mut alles = Vec::new();
    bis(&mut m, RATE as usize * 9, block, &mut alles);
    alles
}

#[test]
fn automation_bitgleich_bei_jeder_blockgroesse() {
    let k = klaenge();
    let a = render_automation(&k, 512);
    assert!(a.iter().any(|&x| x.abs() > 0.02), "nicht stumm");
    for block in [37, 64, 333, 4096] {
        let b = render_automation(&k, block);
        let erster = a
            .iter()
            .zip(&b)
            .position(|(x, y)| x.to_bits() != y.to_bits());
        assert!(
            erster.is_none(),
            "Blockgröße {block}: erster Unterschied bei Frame {:?}",
            erster.map(|i| i / 2)
        );
    }
}

/// Klang-Paket (Willi 2026-11-19, K1–K5): Alles, was seitdem gleitet, statt zu springen, trägt Zustand über Blöcke —
/// MASTER, PAN, REVERB- und ECHO-Anteil, Frequenz und Resonanz des FORMEN-Filters, die Mengen der Spur- und
/// Summen-Effekte (Regler, Ein- und Ausschalten), die Echo-Zeit bei Tempo- und ZEIT-Wechsel, DECAY zurück auf
/// „natürlich“. Jeder Wechsel kommt mitten in klingenden Noten.
fn render_klang_paket(k: &std::collections::HashMap<String, Arc<Klang>>, block: usize) -> Vec<f32> {
    use motor::effekte::EchoWerte;
    use motor::formen::Form;
    let (mut st, mut m) = neu(RATE);
    st.senden(Befehl::Tempo(118.0)).ok();
    st.senden(Befehl::Seed(4711)).ok();
    for (spur, id) in [
        (0, "fischer-tr808-kit/r808-kick"),
        (1, "fischer-tr808-kit/r808-snare"),
        (8, "ms-sh2-acid-bass"),
        (11, "ms-jx8p-dark-pad"),
        (12, "ta-pianet-t"),
    ] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(k[id].clone()),
        })
        .ok();
    }
    for i in (0..16).step_by(4) {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 0,
            index: i,
            step: Some(step(36, 1)),
        })
        .ok();
        st.senden(Befehl::Step {
            teil: 0,
            spur: 1,
            index: i + 2,
            step: Some(step(38, 1)),
        })
        .ok();
    }
    for i in (0..16).step_by(2) {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 8,
            index: i,
            step: Some(step(33 + (i % 5) as u8, 2)),
        })
        .ok();
    }
    st.senden(Befehl::Step {
        teil: 0,
        spur: 11,
        index: 0,
        step: Some(step(57, 16)),
    })
    .ok();
    st.senden(Befehl::Step {
        teil: 0,
        spur: 12,
        index: 1,
        step: Some(step(64, 6)),
    })
    .ok();
    st.senden(Befehl::Step {
        teil: 0,
        spur: 12,
        index: 9,
        step: Some(step(67, 6)),
    })
    .ok();
    st.senden(Befehl::Echo {
        teil: None,
        spur: 1,
        anteil: 0.5,
    })
    .ok();
    st.senden(Befehl::Kette {
        teil: None,
        spur: 8,
        plaetze: [(Some(preset("Dirtier")), 0.8), (None, 1.0), (None, 1.0)],
    })
    .ok();
    st.senden(Befehl::Kette {
        teil: None,
        spur: 11,
        plaetze: [
            (Some(preset("Float")), 1.0),
            (Some(preset("Wider")), 0.6),
            (None, 1.0),
        ],
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let summe = |name: &str| {
        motor::effekte::master_presets()
            .iter()
            .position(|p| p.name == name)
            .expect("Summen-Preset") as u8
    };
    let mut alles = Vec::new();
    let mut frame = 0;
    // Wechsel alle 2311 Frames (kein Vielfaches einer Blockgröße oder des 16er-Rasters).
    let mut weiter = |st: &mut Steuerung, m: &mut Motor, b: Vec<Befehl>| {
        for x in b {
            st.senden(x).ok();
        }
        frame += 2311;
        bis(m, frame, block, &mut alles);
    };
    weiter(&mut st, &mut m, vec![]);
    weiter(&mut st, &mut m, vec![Befehl::Master(0.3)]);
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Pan {
            teil: None,
            spur: 8,
            wert: -0.8,
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![
            Befehl::Master(0.0),
            Befehl::Pan {
                teil: None,
                spur: 11,
                wert: 0.6,
            },
        ],
    );
    weiter(&mut st, &mut m, vec![Befehl::Master(0.9)]);
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Klangformung {
            teil: None,
            spur: 11,
            filter: 50.0,
            decay: 100.0,
            hall: 80.0,
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Echo {
            teil: None,
            spur: 12,
            anteil: 0.7,
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Form {
            teil: None,
            spur: 11,
            form: Form {
                frequenz: 0.35,
                resonanz: 0.7,
                ..Form::default()
            },
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Form {
            teil: None,
            spur: 11,
            form: Form {
                frequenz: 0.8,
                resonanz: 0.1,
                ..Form::default()
            },
        }],
    );
    // Menge drehen, Effekt aus, wieder an, anderer Effekt auf dem Platz.
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Kette {
            teil: None,
            spur: 8,
            plaetze: [(Some(preset("Dirtier")), 0.2), (None, 1.0), (None, 1.0)],
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Kette {
            teil: None,
            spur: 8,
            plaetze: [(None, 1.0), (None, 1.0), (None, 1.0)],
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Kette {
            teil: None,
            spur: 8,
            plaetze: [(Some(preset("Jet")), 1.0), (None, 1.0), (None, 1.0)],
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Kette {
            teil: None,
            spur: 8,
            plaetze: [
                (Some(preset("Double")), 0.7),
                (Some(preset("Perc Echo")), 1.0),
                (None, 1.0),
            ],
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Summe([
            (Some(summe("WARMER")), 1.0),
            (Some(summe("VINYL")), 0.5),
            (None, 1.0),
            (None, 1.0),
        ])],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Summe([
            (Some(summe("WARMER")), 0.3),
            (None, 1.0),
            (None, 1.0),
            (None, 1.0),
        ])],
    );
    // Echo-Zeit: Tempo und ZEIT, während Wiederholungen klingen.
    weiter(&mut st, &mut m, vec![Befehl::Tempo(96.0)]);
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::EchoWerte(EchoWerte {
            zeit: 3,
            ..EchoWerte::default()
        })],
    );
    weiter(&mut st, &mut m, vec![Befehl::Tempo(141.0)]);
    // DECAY kurz, dann zurück auf „natürlich“, während der Ton abklingt.
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Klangformung {
            teil: None,
            spur: 12,
            filter: 50.0,
            decay: 35.0,
            hall: 0.0,
        }],
    );
    weiter(
        &mut st,
        &mut m,
        vec![Befehl::Klangformung {
            teil: None,
            spur: 12,
            filter: 50.0,
            decay: 100.0,
            hall: 0.0,
        }],
    );
    // Gehaltene Zeit-Effekte des PUNCH-IN (STOTTERN, TAPE STOP) fehlen hier mit Absicht: Ihr Band-Modell entscheidet je
    // Audio-Block, wie weit der Motor rechnet (`PunchIn::bedarf`), und ist darum von der Blockgröße abhängig — schon vor
    // dem Klang-Paket (mit dieser Szene nachgemessen, 2026-11-19). Sie sind Live-Gesten, deren Befehl ohnehin an einer
    // Blockgrenze ankommt; dass ein gehaltener Effekt über einen Tempowechsel seine Länge behält, prüft `punchin.rs`.
    for _ in 0..8 {
        weiter(&mut st, &mut m, vec![]);
    }
    alles
}

#[test]
fn klang_paket_bitgleich_bei_jeder_blockgroesse() {
    let k = klaenge();
    let a = render_klang_paket(&k, 512);
    assert!(a.iter().any(|&x| x.abs() > 0.05), "nicht stumm");
    assert!(a.iter().all(|x| x.is_finite()), "keine Nicht-Zahl");
    for block in [37, 64, 333, 4096] {
        let b = render_klang_paket(&k, block);
        let erster = a
            .iter()
            .zip(&b)
            .position(|(x, y)| x.to_bits() != y.to_bits());
        assert!(
            erster.is_none(),
            "Blockgröße {block}: erster Unterschied bei Frame {:?}",
            erster.map(|i| i / 2)
        );
    }
}
