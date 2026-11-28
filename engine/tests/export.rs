//! Lauf 7, T7 · Export WAV und Stems (G6): derselbe Motor wie in Echtzeit, Länge nach Willis Regeln, Ausklang
//! höchstens 4 s, Stems je hörbarer Spur ohne Summen-Teile. Gerechnet mit echten Klängen der Bibliothek.

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::export::{self, AUSKLANG_MAX_S, RATE};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;
use motor::stimme::Anschlag;

fn klaenge() -> std::collections::HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = [
        "fischer-tr808-kit/r808-kick",
        "fischer-tr808-kit/r808-hat-closed",
        "ms-sh2-acid-bass",
        "ms-jx8p-dark-pad",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

fn step(ton: u8, laenge: u8) -> Step {
    Step {
        toene: ton.into(),
        laenge,
        velo: 100,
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

/// Der ganze Stand, wie ihn die Oberfläche schickt: Teil 1 (1 Takt) und mit `zwei` Teil 2 (2 Takte), Hall, Echo,
/// Pumpen auf die Kick, Drums zusammenkleben. Spur 1 (Hats) ist in Teil 2 stumm, Spur 5 hat Noten, ist aber überall
/// stumm. Ohne `zwei` ist Teil 1 so lang wie das Pad (24 Steps → 2 Takte).
fn stand(
    k: &std::collections::HashMap<String, Arc<Klang>>,
    zwei: bool,
    master: f32,
) -> Vec<Befehl> {
    let mut b = vec![
        Befehl::Leeren,
        Befehl::Tempo(118.0),
        Befehl::Seed(99),
        Befehl::Master(master),
    ];
    for (spur, id) in [
        (0, "fischer-tr808-kit/r808-kick"),
        (1, "fischer-tr808-kit/r808-hat-closed"),
        (5, "fischer-tr808-kit/r808-hat-closed"),
        (8, "ms-sh2-acid-bass"),
        (11, "ms-jx8p-dark-pad"),
    ] {
        b.push(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(k[id].clone()),
        });
    }
    for teil in [0, 1] {
        for i in [0, 4, 8, 12] {
            b.push(Befehl::Step {
                teil,
                spur: 0,
                index: i,
                step: Some(step(60, 0)),
            });
        }
        for i in (0..16).step_by(2) {
            b.push(Befehl::Step {
                teil,
                spur: 1,
                index: i,
                step: Some(Step {
                    bedingung: if teil == 1 { 1 } else { 0 },
                    ..step(60, 0)
                }),
            });
        }
        b.push(Befehl::Step {
            teil,
            spur: 5,
            index: 2,
            step: Some(step(60, 0)),
        });
        for (i, ton) in [(0, 33u8), (6, 36), (10, 31)] {
            b.push(Befehl::Step {
                teil,
                spur: 8,
                index: i,
                step: Some(step(ton + teil as u8 * 2, 3)),
            });
        }
        b.push(Befehl::Step {
            teil,
            spur: 11,
            index: 0,
            step: Some(step(57, 16)),
        });
        b.push(Befehl::Hoerbar {
            teil,
            maske: if teil == 0 { 0xFFDF } else { 0xFFDD },
        });
    }
    b.push(Befehl::Klangformung {
        teil: None,
        spur: 8,
        filter: 30.0,
        decay: 80.0,
        hall: 40.0,
    });
    b.push(Befehl::SpurLaenge {
        teil: 0,
        spur: 11,
        laenge: 24,
    });
    b.push(Befehl::Kette {
        teil: None,
        spur: 11,
        plaetze: [(Some(13), 0.8), (Some(6), 0.6), (None, 1.0)], // Pump, Perc mit Echo
    });
    for teil in [0, 1] {
        b.push(Befehl::KickSpuren { teil, maske: 1 });
    }
    b.push(Befehl::DrumKleber(0.7));
    if zwei {
        b.push(Befehl::TeilAnzahl(2));
        b.push(Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 16.0,
        });
        b.push(Befehl::TeilLaenge {
            teil: 1,
            sechzehntel: 32.0,
        });
    } else {
        b.push(Befehl::TeilAnzahl(1));
        b.push(Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 32.0,
        });
    }
    b.push(Befehl::TeilWahl(0));
    b
}

fn motor_mit(b: Vec<Befehl>) -> (Steuerung, Motor) {
    let (mut st, mut m) = neu(RATE);
    export::befehle_geben(&mut st, &mut m, b);
    (st, m)
}

#[test]
fn export_gleich_echtzeit_alle_teile_einmal_dann_ausklang_hoechstens_4_s() {
    let k = klaenge();
    assert_eq!(motor::effekte::presets()[13].name, "Pump", "Preset-Nummern");
    let (mut st, mut m) = motor_mit(stand(&k, true, 0.7));
    let datei = export::rendern(&mut st, &mut m);
    // Beide Teile einmal: 3 Takte bei 118 BPM.
    let fjs = RATE as f64 * 60.0 / (118.0 * 4.0);
    let musik = (48.0 * fjs).round() as usize;
    assert!(datei.len() / 2 > musik, "mit Ausklang");
    assert!(
        datei.len() / 2 <= musik + (AUSKLANG_MAX_S * RATE as f64) as usize,
        "höchstens 4 s Ausklang"
    );
    // Echtzeit: derselbe Stand, PLAY mit KETTE ab Teil 1, anderer Block (wie das Gerät mit 333 Frames).
    let (mut st2, mut m2) = motor_mit(stand(&k, true, 0.7));
    export::befehle_geben(&mut st2, &mut m2, [Befehl::TeilKette(true), Befehl::Start]);
    let mut echt = Vec::new();
    let mut out = vec![0.0f32; 333 * 2];
    while echt.len() < musik * 2 {
        m2.rendern(&mut out);
        echt.extend_from_slice(&out);
    }
    let erster = (0..musik * 2).find(|&i| datei[i].to_bits() != echt[i].to_bits());
    assert_eq!(erster, None, "Export = Echtzeit bis zum letzten Takt");
    assert!(
        datei[..musik * 2].iter().any(|x| x.abs() > 0.1),
        "nicht stumm"
    );
}

#[test]
fn export_ist_so_lang_wie_alle_teile_zusammen_unabhaengig_von_kette() {
    let k = klaenge();
    // Ein Teil (2 Takte).
    let (_, m) = motor_mit(stand(&k, false, 0.7));
    assert_eq!(export::laenge(&m.seq), 32.0);
    // Zwei Teile (1 + 2 Takte), KETTE aus: trotzdem beide.
    let (_, m) = motor_mit(stand(&k, true, 0.7));
    assert_eq!(export::laenge(&m.seq), 48.0);
    // Leeres Projekt (die Oberfläche schickt 1 Takt): ein Takt.
    let (_, m) = motor_mit(vec![
        Befehl::Leeren,
        Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 16.0,
        },
    ]);
    assert_eq!(export::laenge(&m.seq), 16.0);
}

#[test]
fn stems_je_hoerbarer_spur_ergeben_zusammen_den_mix_ohne_summen_teile() {
    let k = klaenge();
    // Leise genug, dass der Limiter nie greift; Drums kleben gehört zur Summe → im Vergleichs-Mix aus.
    let mut ohne_kleber = stand(&k, true, 0.25);
    ohne_kleber.push(Befehl::DrumKleber(0.0));
    let (mut st, mut m) = motor_mit(ohne_kleber);
    assert_eq!(
        export::hoerbare_spuren(&m.seq),
        vec![0, 1, 8, 11],
        "Spur 5 ist überall stumm"
    );
    let mix = export::rendern(&mut st, &mut m);
    let mut summe = vec![0.0f32; mix.len()];
    for spur in export::hoerbare_spuren(&m.seq) {
        let (mut st, mut m) = motor_mit(stand(&k, true, 0.25));
        m.als_stem(spur);
        let s = export::rendern(&mut st, &mut m);
        assert!(s.iter().any(|x| x.abs() > 0.01), "Stem {spur} klingt");
        for (a, b) in summe.iter_mut().zip(&s) {
            *a += *b;
        }
    }
    let abweichung = mix
        .iter()
        .zip(&summe)
        .map(|(a, b)| (a - b).abs())
        .fold(0.0f32, f32::max);
    assert!(abweichung < 1e-4, "Stems = Mix, Abweichung {abweichung}");
}

#[test]
fn stem_ohne_limiter_und_ohne_kleber() {
    // Ein lauter Klang (Sinus mit Spitze 1,5): Im WAV hält der Limiter auf −0,3 dBFS, im Stem rechnet nichts von der
    // Summe mit (der Wert bleibt über 1; die 24-Bit-Datei begrenzt erst beim Schreiben).
    let n = RATE as usize;
    let daten: Vec<f32> = (0..n)
        .flat_map(|i| {
            let s = 1.5 * (i as f32 * 220.0 * std::f32::consts::TAU / RATE as f32).sin();
            [s, s]
        })
        .collect();
    let laut = Arc::new(Klang {
        id: "laut".into(),
        zonen: vec![motor::bibliothek::Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten,
            schleife: Some((0, n)),
        }],
        ausklang: 0.01,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let b = vec![
        Befehl::Leeren,
        Befehl::Tempo(120.0),
        Befehl::Klang {
            teil: None,
            spur: 9,
            klang: Some(laut),
        },
        Befehl::Step {
            teil: 0,
            spur: 9,
            index: 0,
            step: Some(Step {
                velo: 127,
                ..step(60, 16)
            }),
        },
        Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        },
        Befehl::DrumKleber(1.0),
    ];
    let (mut st, mut m) = motor_mit(b.clone());
    let wav = export::rendern(&mut st, &mut m);
    assert!(wav.iter().all(|x| x.abs() <= 0.967), "WAV mit Limiter");
    let (mut st, mut m) = motor_mit(b);
    m.als_stem(9);
    let stem = export::rendern(&mut st, &mut m);
    assert!(stem.iter().any(|x| x.abs() > 1.2), "Stem ohne Limiter");
    // Prüfbefund 14: In der 24-bit-Datei wird der Stem bei 0 dBFS hart begrenzt (wie ein Ganzzahl-Export einer DAW).
    let w = export::wav24(&stem, RATE);
    let groesster = w[44..]
        .as_chunks::<3>()
        .0
        .iter()
        .map(|b| ((i32::from_le_bytes([b[0], b[1], b[2], 0]) << 8) >> 8).abs())
        .max()
        .unwrap_or(0);
    assert_eq!(groesster, 8_388_607, "Vollaussteuerung, nicht übergelaufen");
}

#[test]
fn export_gibt_jeden_klang_wieder_frei_auch_bei_vielen_anschlaegen() {
    // Prüfbefund 6: Ohne Aufräumen lief die Müll-Warteschlange voll (4096) und Klänge blieben für immer belegt.
    let k = klaenge();
    let kick = k["fischer-tr808-kit/r808-kick"].clone();
    let vorher = Arc::strong_count(&kick);
    let mut b = vec![
        Befehl::Leeren,
        Befehl::Tempo(200.0),
        Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(kick.clone()),
        },
        Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        },
    ];
    for i in 0..16 {
        b.push(Befehl::Step {
            teil: 0,
            spur: 0,
            index: i,
            step: Some(Step {
                ratchet: 4,
                ..step(60, 0)
            }),
        });
    }
    b.push(Befehl::TeilAnzahl(2));
    for teil in [0, 1] {
        b.push(Befehl::TeilLaenge {
            teil,
            sechzehntel: 64.0 * 16.0,
        });
    }
    {
        let (mut st, mut m) = motor_mit(b);
        let n = export::rendern_in(&mut st, &mut m, &mut |_| {});
        assert!(
            n > 128 * 16 * 3000,
            "128 Takte = 8192 Ratchet-Kicks gerechnet"
        );
        // Motor und Steuerung fallen hier weg (wie nach dem Export).
        drop(m);
        st.aufraeumen();
    }
    assert_eq!(
        Arc::strong_count(&kick),
        vorher,
        "keine Referenz übrig (8192 Ratchet-Kicks)"
    );
}

#[test]
fn ausklang_am_4_s_limit_blendet_aus_statt_hart_abzubrechen() {
    // Prüfbefund 13: Eine Fläche, die über das Ende hinaus klingt, endete mitten im Ton (Knack).
    let k = klaenge();
    let b = vec![
        Befehl::Leeren,
        Befehl::Tempo(120.0),
        Befehl::Klang {
            teil: None,
            spur: 11,
            klang: Some(k["ms-jx8p-dark-pad"].clone()),
        },
        Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        },
        Befehl::Step {
            teil: 0,
            spur: 11,
            index: 15,
            step: Some(step(57, 64)),
        },
        Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 16.0,
        },
    ];
    let (mut st, mut m) = motor_mit(b);
    let d = export::rendern(&mut st, &mut m);
    let musik = 16 * 6000;
    assert_eq!(d.len() / 2, musik + 4 * 48_000, "bis zum Limit");
    let ende = &d[d.len() - 20..];
    assert!(
        ende.iter().all(|x| x.abs() < 2e-3),
        "ausgeblendet: {ende:?}"
    );
    assert_eq!(d[d.len() - 1], 0.0, "letzter Wert 0");
    let vor_blende = &d[(musik + 4 * 48_000 - 2_000) * 2..(musik + 4 * 48_000 - 1_000) * 2];
    assert!(
        vor_blende.iter().any(|x| x.abs() > 0.01),
        "klang vorher noch"
    );
}

// --- Lauf 9, T12 · MASTER (Summen-Effekte) und MIX · ECHO — drei Messungen je Baustein (FEHLER 59) ---------------

fn effektiv(d: &[f32]) -> f32 {
    (d.iter().map(|x| x * x).sum::<f32>() / d.len().max(1) as f32).sqrt()
}

fn db(a: f32, b: f32) -> f32 {
    20.0 * (a / b).log10()
}

fn summe(i: Option<u8>) -> Befehl {
    Befehl::Summe([(i, 1.0), (None, 1.0), (None, 1.0), (None, 1.0)])
}

#[test]
fn master_effekte_pegel_wirkung_stems_und_stille() {
    let k = klaenge();
    let mit = |extra: Vec<Befehl>, master: f32| {
        let mut b = stand(&k, true, master);
        b.extend(extra);
        let (mut st, mut m) = motor_mit(b);
        export::rendern(&mut st, &mut m)
    };
    let trocken = mit(vec![], 0.5);
    let namen = [
        "GLUE",
        "WARMER",
        "BRIGHTER",
        "VINYL",
        "WIDER",
        "LOUDER",
        "BASS MONO",
        "TAPE",
        "AIR",
        "MAXIMIZER",
        "OCTAVE FUZZ",
        "RING MOD",
        "ENV FILTER",
        "HARD DRIVE",
        "SWELL",
    ]; // Lauf 12, T7: drei neue; 2026-10-26: MAXIMIZER (Willi: Export zu leise); F11: fünf Pedale
    assert_eq!(
        motor::effekte::master_presets()
            .iter()
            .map(|p| p.name.as_str())
            .collect::<Vec<_>>(),
        namen
    );
    for (i, name) in namen.iter().enumerate() {
        let d = mit(vec![summe(Some(i as u8))], 0.5);
        // (1) Pegel bei Grundpegel mit echten Klängen: ±6 dB (LAUTER: lauter, aber nie über Vollaussteuerung) …
        let p = db(effektiv(&d), effektiv(&trocken));
        let (lo, hi) = if *name == "LOUDER" || *name == "MAXIMIZER" {
            (1.0, 9.0)
        } else {
            (-6.0, 6.0)
        };
        assert!(p > lo && p < hi, "{name}: {p:.1} dB");
        assert!(
            d.iter().all(|x| x.is_finite() && x.abs() <= 1.0),
            "{name}: Spitze"
        );
        // … und es wirkt überhaupt.
        let anders = d
            .iter()
            .zip(&trocken)
            .filter(|(a, b)| (*a - *b).abs() > 1e-3)
            .count();
        assert!(
            // Ein Kompressor greift nur an lauten Stellen: 1 % der Werte reicht als „wirkt“.
            anders > d.len() / 100,
            "{name} wirkt: {anders} von {} Werten anders",
            d.len()
        );
    }
    // Vier zugleich (die Grenze der Oberfläche): endlich, im Rahmen.
    let vier = mit(
        vec![Befehl::Summe([
            (Some(0), 1.0),
            (Some(3), 1.0),
            (Some(4), 1.0),
            (Some(5), 1.0),
        ])],
        0.5,
    );
    let p = db(effektiv(&vier), effektiv(&trocken));
    assert!(
        vier.iter().all(|x| x.is_finite()) && p.abs() < 9.0,
        "vier zugleich: {p:.1} dB"
    );
    // Nicht in Stems: ein Stem mit MASTER ist bitgleich zum Stem ohne.
    for spur in [0, 11] {
        let stem = |extra: Vec<Befehl>| {
            let mut b = stand(&k, true, 0.5);
            b.extend(extra);
            let (mut st, mut m) = motor_mit(b);
            m.als_stem(spur);
            export::rendern(&mut st, &mut m)
        };
        assert!(
            stem(vec![summe(Some(3))]) == stem(vec![]),
            "Stem {spur} ohne MASTER"
        );
    }
    // (3) Master 0: still, auch mit PLATTE (Knistern) und LAUTER.
    let still = mit(
        vec![Befehl::Summe([
            (Some(3), 1.0),
            (Some(5), 1.0),
            (None, 1.0),
            (None, 1.0),
        ])],
        0.0,
    );
    assert!(still.iter().all(|x| *x == 0.0), "Master 0 still");
}

#[test]
fn master_dauerbetrieb_und_stopp_still() {
    // (2) Dauerbetrieb: Pad 10 s gehalten mit KLEBEN, PLATTE, BREITER, LAUTER — endlich und stabil; nach Stopp still.
    let k = klaenge();
    let (mut st, mut m) = motor_mit(vec![
        Befehl::Klang {
            teil: None,
            spur: 11,
            klang: Some(k["ms-jx8p-dark-pad"].clone()),
        },
        Befehl::Summe([
            (Some(0), 1.0),
            (Some(3), 1.0),
            (Some(4), 1.0),
            (Some(5), 1.0),
        ]),
        Befehl::NoteAn {
            a: Anschlag {
                spur: 11,
                ton: 57,
                velo: 100,
                dauer: None,
            },
            gleiten_s: 0.0,
        },
    ]);
    let mut d = vec![0.0f32; 10 * RATE as usize * 2];
    m.rendern(&mut d);
    assert!(d.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
    let sek =
        |von: usize, bis: usize| effektiv(&d[von * RATE as usize * 2..bis * RATE as usize * 2]);
    assert!(sek(8, 10) < sek(5, 7) * 1.5 && sek(8, 10) > 0.0, "stabil");
    st.senden(Befehl::Stopp).ok();
    let mut nach = vec![0.0f32; 4 * RATE as usize * 2];
    m.rendern(&mut nach);
    // Knistern und Filter klingen kurz nach; nach 3 s ist es still (unter −120 dB: Reste im Filterzustand).
    let rest = nach[3 * RATE as usize * 2..]
        .iter()
        .fold(0.0f32, |a, &b| a.max(b.abs()));
    assert!(rest < 1e-6, "nach Stopp still (kein Knistern): {rest}");
}

#[test]
fn echo_dauerbetrieb_und_stopp_still() {
    // Abschluss-Prüfung Lauf 9, Messung (2) für ECHO: Pad 10 s gehalten mit ECHO 100 % — endlich, nicht über
    // Vollaussteuerung, stabil (das Echo schaukelt sich nicht auf); nach Stopp klingt es aus und wird still.
    let k = klaenge();
    let (mut st, mut m) = motor_mit(vec![
        Befehl::Klang {
            teil: None,
            spur: 11,
            klang: Some(k["ms-jx8p-dark-pad"].clone()),
        },
        Befehl::Echo {
            teil: None,
            spur: 11,
            anteil: 1.0,
        },
        Befehl::NoteAn {
            a: Anschlag {
                spur: 11,
                ton: 57,
                velo: 100,
                dauer: None,
            },
            gleiten_s: 0.0,
        },
    ]);
    let mut d = vec![0.0f32; 10 * RATE as usize * 2];
    m.rendern(&mut d);
    assert!(d.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
    let sek =
        |von: usize, bis: usize| effektiv(&d[von * RATE as usize * 2..bis * RATE as usize * 2]);
    assert!(sek(8, 10) < sek(5, 7) * 1.5 && sek(8, 10) > 0.0, "stabil");
    st.senden(Befehl::Stopp).ok();
    let mut nach = vec![0.0f32; 8 * RATE as usize * 2];
    m.rendern(&mut nach);
    let spitze = |von: usize, bis: usize| {
        nach[von * RATE as usize * 2..bis * RATE as usize * 2]
            .iter()
            .fold(0.0f32, |a, &b| a.max(b.abs()))
    };
    assert!(spitze(0, 1) > 1e-3, "Echo klingt nach dem Stopp nach");
    assert!(spitze(7, 8) < 1e-6, "danach still: {}", spitze(7, 8));
}

#[test]
fn mix_echo_je_spur_pegel_nachklang_stille() {
    let k = klaenge();
    let mit = |echo: f32, master: f32| {
        let mut b = stand(&k, false, master);
        b.push(Befehl::Echo {
            teil: None,
            spur: 8,
            anteil: echo,
        });
        let (mut st, mut m) = motor_mit(b);
        export::rendern(&mut st, &mut m)
    };
    let ohne = mit(0.0, 0.5);
    let echo = mit(0.6, 0.5);
    // (1) Pegel: hörbar mehr, aber im Rahmen; (2) der Nachklang reicht über das Ende der trockenen Fassung hinaus.
    let p = db(effektiv(&echo), effektiv(&ohne));
    assert!(p > 0.1 && p < 6.0, "ECHO {p:.1} dB");
    let letzter = |d: &[f32]| d.iter().rposition(|x| x.abs() > 1e-4).unwrap_or(0);
    // Gleich lang ist möglich: den Schluss bestimmt hier der längere Hall; den Echo-Nachklang selbst misst
    // `echo_dauerbetrieb_und_stopp_still`.
    assert!(letzter(&echo) >= letzter(&ohne));
    assert!(echo.iter().zip(&ohne).any(|(a, b)| (a - b).abs() > 1e-3));
    // (3) Master 0: still.
    assert!(mit(0.6, 0.0).iter().all(|x| *x == 0.0));
}
