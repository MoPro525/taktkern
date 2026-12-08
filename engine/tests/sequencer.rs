//! Sequencer im Motor (T3): Zeitpunkte sample-genau, Spurlänge, Swing, Spur-Tempo, Chance, Stumm, Halt/Start,
//! Leeren, und der Offline-Render ist unabhängig von der Blockgröße bitgleich (G6, L18).
//!
//! Für die Zeitmessung spielt jede Spur einen Impuls-Klang (ein Sample 1,0, sonst 0) in Originalhöhe bei derselben
//! Abtastrate: Jeder Anschlag erscheint als genau ein Sample im Ausgang, an seinem Frame.

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, Zone, alle_laden};
use motor::motor::{Befehl, Motor, Steuerung, neu, wav};
use motor::sequencer::Step;

const RATE: u32 = 48_000;
/// 120 BPM: ein Sechzehntel = 6000 Frames.
const D: usize = 6000;

fn impuls() -> Arc<Klang> {
    let mut daten = vec![0.0f32; 64];
    daten[0] = 1.0;
    daten[1] = 1.0;
    Arc::new(Klang {
        id: "impuls".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten,
            schleife: None,
        }],
        ausklang: 0.0,
        einstimmig: false,
        perkussiv: true,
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

fn aufbau(spuren: &[(usize, &[usize])]) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::Tempo(120.0)).ok();
    for (spur, steps) in spuren {
        st.senden(Befehl::Klang {
            teil: None,
            spur: *spur,
            klang: Some(impuls()),
        })
        .ok();
        for &i in *steps {
            st.senden(Befehl::Step {
                teil: 0,
                spur: *spur,
                index: i,
                step: Some(step()),
            })
            .ok();
        }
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

fn treffer(daten: &[f32]) -> Vec<usize> {
    (0..daten.len() / 2)
        .filter(|&f| daten[f * 2] > 0.5)
        .collect()
}

#[test]
fn anschlaege_liegen_sample_genau_auf_dem_raster() {
    let (mut st, mut m) = aufbau(&[(0, &[0, 4, 8, 12])]);
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 32 * D, 256));
    assert_eq!(
        t,
        vec![0, 4 * D, 8 * D, 12 * D, 16 * D, 20 * D, 24 * D, 28 * D]
    );
}

#[test]
fn jede_spur_laeuft_in_ihrer_eigenen_laenge() {
    let (mut st, mut m) = aufbau(&[(0, &[0]), (1, &[0])]);
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 0,
        laenge: 3,
    })
    .ok();
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 1,
        laenge: 128,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 10 * D, 512);
    // Spur 0 alle 3 Steps, Spur 1 nur einmal; bei Frame 0 fallen beide zusammen (Wert 2,0).
    let t = treffer(&d);
    assert_eq!(t, vec![0, 3 * D, 6 * D, 9 * D]);
    // Lauf 6, K8: Der Schutz-Limiter am Ende hält die Spitze 2,0 auf −0,3 dBFS (vorher hartes Klemmen auf 1,0).
    assert!(
        (d[0] - 0.966).abs() < 1e-4,
        "Limiter hält auf −0,3 dBFS: {}",
        d[0]
    );
}

#[test]
fn limiter_greift_nur_ueber_der_schwelle_und_gibt_wieder_frei() {
    // K8: Eine Spitze 2,0 wird auf −0,3 dBFS gehalten; 0,5 s später ist der Limiter wieder offen (genau 1).
    let (mut st, mut m) = aufbau(&[(0, &[0]), (1, &[0, 8])]);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 10 * D, 500);
    assert!(d.iter().all(|x| x.abs() <= 0.966 + 1e-6));
    // Step 8 (Frame 48 000, 1 s später): nur Spur 1 → 1,0, knapp über der Schwelle → 0,966
    assert!((d[8 * D * 2] - 0.966).abs() < 1e-4, "{}", d[8 * D * 2]);
    // ein leiser Schlag nach der Erholung bleibt unverändert
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    st.senden(mit(
        0,
        0,
        Step {
            velo: 100,
            ..step()
        },
    ))
    .ok();
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, D, 500);
    let erwartet = motor::stimme::anschlag(100);
    assert_eq!(d[0], erwartet, "unter der Schwelle bitgleich");
}

#[test]
fn swing_verschiebt_jedes_zweite_sechzehntel() {
    let (mut st, mut m) = aufbau(&[(0, &[0, 1, 2, 3, 4])]);
    st.senden(Befehl::Swing {
        teil: None,
        spur: 0,
        anteil: 1.0,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 5 * D, 128));
    // D1 (Willi 2026-11-30): die Achtel (Step 0, 2, 4) bleiben, Step 1 und 3 liegen auf 2/3 ihres Paars (triolisch).
    assert_eq!(t[0], 0);
    assert_eq!(t[1], 8_000);
    assert_eq!(t[2], 2 * D, "Achtel bleibt");
    assert_eq!(t[3], 20_000);
    assert_eq!(t[4], 4 * D, "Zählzeit bleibt");
}

#[test]
fn spur_tempo_doppelt_und_halb() {
    let (mut st, mut m) = aufbau(&[(0, &[0, 1, 2, 3]), (1, &[0, 1])]);
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 0,
        laenge: 4,
    })
    .ok();
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 1,
        laenge: 2,
    })
    .ok();
    st.senden(Befehl::SpurTempo {
        teil: None,
        spur: 0,
        stufe: 2,
    })
    .ok();
    st.senden(Befehl::SpurTempo {
        teil: None,
        spur: 1,
        stufe: 0,
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0b01,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 4 * D, 512));
    assert_eq!(
        t,
        (0..8).map(|i| i * D / 2).collect::<Vec<_>>(),
        "2×: alle halben Sechzehntel"
    );
    let (mut st, mut m) = aufbau(&[(1, &[0, 1])]);
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 1,
        laenge: 2,
    })
    .ok();
    st.senden(Befehl::SpurTempo {
        teil: None,
        spur: 1,
        stufe: 0,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 8 * D, 512));
    assert_eq!(t, vec![0, 2 * D, 4 * D, 6 * D], "½×: alle zwei Sechzehntel");
}

#[test]
fn chance_folgt_dem_projekt_seed_und_nie_dem_zufall() {
    let lauf = |seed: u32| {
        let alle: Vec<usize> = (0..16).collect();
        let (mut st, mut m) = aufbau(&[(0, &alle)]);
        for i in 0..16 {
            st.senden(Befehl::Step {
                teil: 0,
                spur: 0,
                index: i,
                step: Some(Step {
                    chance: 50,
                    ..step()
                }),
            })
            .ok();
        }
        st.senden(Befehl::Seed(seed)).ok();
        st.senden(Befehl::Start).ok();
        treffer(&laufen(&mut m, 160 * D, 500))
    };
    let (a, b, c) = (lauf(7), lauf(7), lauf(8));
    assert_eq!(a, b, "gleicher Seed, gleicher Verlauf");
    assert_ne!(a, c, "anderer Seed, anderer Verlauf");
    assert!((60..100).contains(&a.len()), "{} von 160 bei 50 %", a.len());
}

#[test]
fn stumme_spuren_schlagen_nicht_an() {
    let (mut st, mut m) = aufbau(&[(0, &[0]), (1, &[1])]);
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0b10,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    assert_eq!(treffer(&laufen(&mut m, 16 * D, 256)), vec![D]);
}

#[test]
fn halt_behaelt_die_position_springen_setzt_sie_leeren_raeumt_alles() {
    let (mut st, mut m) = aufbau(&[(0, &[0, 4, 8, 12])]);
    st.senden(Befehl::Start).ok();
    laufen(&mut m, 6 * D, 1000);
    st.senden(Befehl::Halt).ok();
    laufen(&mut m, 2 * D, 1000);
    assert!(
        (st.status.position() - 6.0).abs() < 1e-9,
        "{}",
        st.status.position()
    );
    assert!(!st.status.laeuft());
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 4 * D, 1000));
    assert_eq!(
        t,
        vec![2 * D],
        "weiter ab Step 6: nächster Schlag bei Step 8"
    );
    st.senden(Befehl::Halt).ok();
    st.senden(Befehl::Springen(0.0)).ok();
    st.senden(Befehl::Start).ok();
    assert_eq!(treffer(&laufen(&mut m, D, 1000)), vec![0], "von vorn");
    st.senden(Befehl::Leeren).ok();
    st.senden(Befehl::Start).ok();
    assert!(
        treffer(&laufen(&mut m, 32 * D, 1000)).is_empty(),
        "nach Leeren keine Termine (L11)"
    );
}

#[test]
fn regler_aendern_nur_werte_ohne_doppelte_oder_verlorene_anschlaege() {
    let alle: Vec<usize> = (0..16).collect();
    let (mut st, mut m) = aufbau(&[(0, &alle)]);
    st.senden(Befehl::Start).ok();
    let mut zaehl = 0;
    for runde in 0..64 {
        // Swing und Länge wild drehen, während es läuft (L10).
        st.senden(Befehl::Swing {
            teil: None,
            spur: 0,
            anteil: (runde % 7) as f64 / 6.0,
        })
        .ok();
        zaehl += treffer(&laufen(&mut m, D / 2, 300)).len();
    }
    assert_eq!(
        zaehl, 32,
        "64 halbe Steps = 32 Anschläge, keiner doppelt, keiner verloren"
    );
}

#[test]
fn leeren_nimmt_auch_die_klaenge_mit() {
    // Analyse 2026-11-17: `Leeren` ließ die Klänge der Spuren (und die Einstellungen aller Teile) stehen — ein Pad klang
    // danach noch mit dem Klang des alten Stands, bis die Spur neu belegt war.
    let (mut st, mut m) = aufbau(&[(0, &[0])]);
    let anschlagen = |st: &mut Steuerung| {
        st.senden(Befehl::NoteAn {
            a: motor::stimme::Anschlag {
                spur: 0,
                ton: 60,
                velo: 127,
                dauer: None,
            },
            gleiten_s: 0.0,
        })
        .ok();
    };
    anschlagen(&mut st);
    assert!(
        !treffer(&laufen(&mut m, 1000, 250)).is_empty(),
        "vor dem Leeren klingt das Pad"
    );
    st.senden(Befehl::Leeren).ok();
    laufen(&mut m, 2000, 250);
    anschlagen(&mut st);
    assert!(
        treffer(&laufen(&mut m, 1000, 250)).is_empty(),
        "nach dem Leeren hat die Spur keinen Klang mehr"
    );
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    anschlagen(&mut st);
    assert!(
        !treffer(&laufen(&mut m, 1000, 250)).is_empty(),
        "neu belegt klingt sie wieder"
    );
}

/// Vier Noten je Takt (Steps 3, 7, 11, 15) mit MIKRO und RATCHET, zwei Takte lang; `tempo` liefert je Runde das Tempo,
/// das gesendet wird (`None` = kein Befehl). Zählt die Anschläge, bis die Abspielstelle Step 32 erreicht.
fn anschlaege_mit_tempo(mikro: i8, ratchet: u8, tempo: impl Fn(usize) -> Option<f64>) -> usize {
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    for index in [2, 6, 10, 14] {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 0,
            index,
            step: Some(Step {
                mikro,
                ratchet,
                ..step()
            }),
        })
        .ok();
    }
    st.senden(Befehl::Start).ok();
    let mut zaehl = 0;
    let mut runde = 0;
    while st.status.position() < 32.0 {
        if let Some(bpm) = tempo(runde) {
            st.senden(Befehl::Tempo(bpm)).ok();
        }
        zaehl += treffer(&laufen(&mut m, 250, 250)).len();
        runde += 1;
    }
    zaehl
}

#[test]
fn tempo_drehen_laesst_mikro_und_ratchet_unberuehrt() {
    // Analyse 2026-11-17: Jeder Tempo-Befehl suchte den nächsten Step neu am Raster — vorgezogene Noten klangen noch
    // einmal (MIKRO −50: 24 statt 8), verzögerte fielen weg (MIKRO +50: 0 statt 8), Ratchet ×4 verlor drei von vier.
    for (mikro, ratchet) in [
        (0, 1),
        (-50, 1),
        (-25, 1),
        (25, 1),
        (50, 1),
        (0, 2),
        (0, 4),
        (-50, 4),
        (50, 4),
    ] {
        let soll = 8 * ratchet as usize;
        assert_eq!(
            anschlaege_mit_tempo(mikro, ratchet, |_| None),
            soll,
            "ohne Tempo-Befehl, MIKRO {mikro}, RATCHET {ratchet}"
        );
        assert_eq!(
            anschlaege_mit_tempo(mikro, ratchet, |_| Some(120.0)),
            soll,
            "dasselbe Tempo immer wieder gesendet, MIKRO {mikro}, RATCHET {ratchet}"
        );
        assert_eq!(
            anschlaege_mit_tempo(mikro, ratchet, |r| Some(90.0 + (r * 7 % 61) as f64)),
            soll,
            "Tempo wild gedreht (90–150), MIKRO {mikro}, RATCHET {ratchet}"
        );
    }
}

#[test]
fn offline_render_ist_bitgleich_unabhaengig_von_der_blockgroesse() {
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
    let k = alle_laden(&bib, &ids).expect("ladbar");
    let render = |block: usize| {
        let (mut st, mut m) = neu(RATE);
        st.senden(Befehl::Tempo(97.0)).ok();
        st.senden(Befehl::Seed(1234)).ok();
        for (spur, id) in ids.iter().enumerate() {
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
                step: Some(step()),
            })
            .ok();
        }
        for i in 0..16 {
            st.senden(Befehl::Step {
                teil: 0,
                spur: 1,
                index: i,
                step: Some(Step {
                    chance: 60,
                    velo: 70 + i as u8,
                    ..step()
                }),
            })
            .ok();
        }
        st.senden(Befehl::Swing {
            teil: None,
            spur: 1,
            anteil: 0.66,
        })
        .ok();
        for (i, ton) in [(0, 33u8), (3, 36), (4, 40), (8, 31), (11, 33)] {
            st.senden(Befehl::Step {
                teil: 0,
                spur: 2,
                index: i,
                step: Some(Step {
                    toene: ton.into(),
                    laenge: 3,
                    gleiten: 6,
                    ..step()
                }),
            })
            .ok();
        }
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur: 2,
            laenge: 12,
        })
        .ok();
        st.senden(Befehl::Step {
            teil: 0,
            spur: 3,
            index: 0,
            step: Some(Step {
                toene: 57.into(),
                laenge: 24,
                ..step()
            }),
        })
        .ok();
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur: 3,
            laenge: 32,
        })
        .ok();
        st.senden(Befehl::SpurTempo {
            teil: None,
            spur: 3,
            stufe: 0,
        })
        .ok();
        st.senden(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        })
        .ok();
        st.senden(Befehl::Start).ok();
        wav(&laufen(&mut m, RATE as usize * 6, block), RATE)
    };
    let a = render(512);
    assert!(a[58..].iter().any(|&x| x != 0));
    for block in [64, 333, 1024] {
        assert!(
            render(block) == a,
            "Blockgröße {block} ergibt dieselbe Datei"
        );
    }
}

/// Prüfbefund B1 (Lauf 1): Beim reinen Abspielen ohne Befehle endet jede Stimme mit einem Eintrag in der
/// Müll-Warteschlange. Räumt die Bedienung regelmäßig auf, ist ein Klang nach dem Wechsel wirklich frei —
/// auch nach vier Minuten dichter Hats (über 6000 Stimmen-Enden, mehr als die Warteschlange fasst). Ohne regelmäßiges Aufräumen lief die Warteschlange voll und Klänge
/// blieben für immer im Speicher (447 statt 1 Referenz).
#[test]
fn langes_abspielen_ohne_befehle_gibt_jeden_klang_wieder_frei() {
    let alle: Vec<usize> = (0..16).collect();
    let (mut st, mut m) = aufbau(&[(0, &alle)]);
    let klang = impuls();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(klang.clone()),
    })
    .ok();
    st.senden(Befehl::Tempo(200.0)).ok();
    st.senden(Befehl::SpurTempo {
        teil: None,
        spur: 0,
        stufe: 2,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let mut out = vec![0.0f32; 512 * 2];
    let halbe_sekunde = RATE as usize / 2 / 512;
    for _ in 0..480 {
        for _ in 0..halbe_sekunde {
            m.rendern(&mut out);
        }
        // So oft, wie der Wächter der App aufräumt (alle 500 ms) — ohne einen einzigen Befehl.
        st.aufraeumen();
    }
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    m.rendern(&mut out);
    m.rendern(&mut vec![0.0f32; RATE as usize * 2]);
    st.aufraeumen();
    assert_eq!(
        Arc::strong_count(&klang),
        1,
        "nach Wechsel und Aufräumen hält nur noch der Test den Klang"
    );
}

/// Lauf 2, F5 (Willi: „Drums sollten kürzbar sein, um sie knackiger zu machen“): Ein Drum-Schlag mit Länge 0 klingt
/// voll aus (bisheriges Verhalten, Demo-Beat unverändert); mit Länge endet er danach mit 0,1 s Ausklang (P-5).
#[test]
fn drum_schlag_voll_oder_nach_seiner_laenge_gekuerzt() {
    // Drum-Teil: 1 s gleichbleibendes Signal, damit das Ende messbar ist.
    let lang = Arc::new(Klang {
        id: "lang".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.5; RATE as usize * 2],
            schleife: None,
        }],
        ausklang: 0.1,
        einstimmig: false,
        perkussiv: true,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let ende = |laenge: u8| {
        let (mut st, mut m) = neu(RATE);
        st.senden(Befehl::Tempo(120.0)).ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(lang.clone()),
        })
        .ok();
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur: 0,
            laenge: 128,
        })
        .ok();
        st.senden(Befehl::Step {
            teil: 0,
            spur: 0,
            index: 0,
            step: Some(Step { laenge, ..step() }),
        })
        .ok();
        st.senden(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        })
        .ok();
        st.senden(Befehl::Start).ok();
        let d = laufen(&mut m, RATE as usize * 2, 512);
        (0..d.len() / 2)
            .rev()
            .find(|&f| d[f * 2] > 0.0)
            .unwrap_or(0)
    };
    assert!(
        ende(0) >= RATE as usize - 2,
        "voll: bis zum Dateiende (1 s), war {}",
        ende(0)
    );
    // Länge 2 bei 120 BPM = 12 000 Frames, dann 0,1 s = 4800 Frames Ausklang.
    let k = ende(2);
    assert!(
        (12_000 + 4_700..=12_000 + 4_800).contains(&k),
        "gekürzt nach 2 Steps + Ausklang, war {k}"
    );
}

// --- Lauf 4, T3 · Seite TIMING wird hörbar (S3 Ratchet, Mikro-Timing, Bedingungen) -------------------------------

fn mit(spur: usize, index: usize, s: Step) -> Befehl {
    Befehl::Step {
        teil: 0,
        spur,
        index,
        step: Some(s),
    }
}

#[test]
fn ratchet_teilt_den_step_in_gleiche_schlaege_auch_mit_swing_und_ueber_blockgrenzen() {
    for block in [64, 1000, 4096] {
        let (mut st, mut m) = aufbau(&[(0, &[])]);
        st.senden(mit(
            0,
            0,
            Step {
                ratchet: 3,
                ..step()
            },
        ))
        .ok();
        st.senden(mit(
            0,
            2,
            Step {
                ratchet: 2,
                ..step()
            },
        ))
        .ok();
        st.senden(Befehl::Swing {
            teil: None,
            spur: 0,
            anteil: 1.0,
        })
        .ok();
        st.senden(Befehl::Start).ok();
        let t = treffer(&laufen(&mut m, 4 * D, block));
        // Der Ratchet teilt den Step, wie er klingt: Mit vollem Swing reicht Step 0 bis 8000 (Step 1 liegt triolisch
        // später), also drei Schläge bei 0, 2667, 5333. Step 2 bleibt bei 12000 und endet bei Step 3 (20000): zwei
        // Schläge (D1).
        assert_eq!(t, vec![0, 2667, 5333, 12_000, 16_000], "Block {block}");
    }
}

#[test]
fn mikro_verschiebt_um_bis_zu_einen_halben_step_in_beide_richtungen() {
    for block in [64, 4096] {
        let (mut st, mut m) = aufbau(&[(0, &[0])]);
        st.senden(mit(
            0,
            4,
            Step {
                mikro: 50,
                ..step()
            },
        ))
        .ok();
        st.senden(mit(
            0,
            8,
            Step {
                mikro: -50,
                ..step()
            },
        ))
        .ok();
        st.senden(mit(
            0,
            12,
            Step {
                mikro: -20,
                ..step()
            },
        ))
        .ok();
        st.senden(Befehl::Start).ok();
        let t = treffer(&laufen(&mut m, 16 * D, block));
        assert_eq!(
            t,
            vec![0, 4 * D + 3000, 8 * D - 3000, 12 * D - 1200],
            "Block {block}"
        );
    }
}

#[test]
fn bedingungen_zaehlen_die_durchlaeufe_der_eigenen_spur() {
    let (mut st, mut m) = aufbau(&[(0, &[]), (1, &[])]);
    for spur in [0, 1] {
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur,
            laenge: 4,
        })
        .ok();
    }
    st.senden(mit(
        0,
        0,
        Step {
            bedingung: 1,
            ..step()
        },
    ))
    .ok(); // jedes 2.
    st.senden(mit(
        1,
        1,
        Step {
            bedingung: 2,
            ..step()
        },
    ))
    .ok(); // jedes 4.
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 32 * D, 512));
    // Durchläufe zu je 4 Steps: Spur 0 im 2., 4., 6., 8. (Start 4, 12, 20, 28); Spur 1 im 4. und 8. (Step 1).
    assert_eq!(t, vec![4 * D, 12 * D, 13 * D, 20 * D, 28 * D, 29 * D]);
}

#[test]
fn ein_step_ohne_timing_werte_klingt_wie_vorher() {
    // Risiko-Gate: Ratchet 0/1, Mikro 0, Bedingung 0 ändern nichts (gespeicherte Projekte klingen gleich).
    let (mut st, mut m) = aufbau(&[(0, &[0, 3, 5, 9])]);
    st.senden(mit(
        0,
        3,
        Step {
            ratchet: 0,
            ..step()
        },
    ))
    .ok();
    st.senden(Befehl::Start).ok();
    assert_eq!(
        treffer(&laufen(&mut m, 16 * D, 300)),
        vec![0, 3 * D, 5 * D, 9 * D]
    );
}

#[test]
fn ratchet_aendern_oder_loeschen_waehrend_er_spielt_verschiebt_die_folgenden_steps_nicht() {
    // Prüfbefund 4 (Gegenprüfung Lauf 4): Step 0 mit Ratchet 4 (Schläge 0, 1500, 3000, 4500), Steps 1–3 normal.
    for (neu, erwartet) in [
        (None, vec![0, 1500, 3000, 6000, 12_000, 18_000]),
        (
            Some(Step {
                ratchet: 2,
                ..step()
            }),
            vec![0, 1500, 3000, 6000, 12_000, 18_000],
        ),
    ] {
        let (mut st, mut m) = aufbau(&[(0, &[1, 2, 3])]);
        st.senden(mit(
            0,
            0,
            Step {
                ratchet: 4,
                ..step()
            },
        ))
        .ok();
        st.senden(Befehl::Start).ok();
        // Bis nach dem 3. Schlag (3000) laufen, dann Step 0 löschen bzw. auf Ratchet 2 drehen.
        let mut t = treffer(&laufen(&mut m, 3500, 500));
        st.senden(Befehl::Step {
            teil: 0,
            spur: 0,
            index: 0,
            step: neu,
        })
        .ok();
        t.extend(
            treffer(&laufen(&mut m, 20_000, 500))
                .into_iter()
                .map(|f| f + 3500),
        );
        assert_eq!(t, erwartet, "neu: {neu:?}");
    }
}

// --- Lauf 5, T1 · K5: Drum-Spuren einstimmig wie gängige Drum-Maschinen (Elektron, Roland TR) -------------------

/// Gleichmäßiger Klang (0,25) über 4 Steps: Überlappen zweier Stimmen ergibt 0,5, eine allein 0,25.
fn lang(perkussiv: bool) -> Arc<Klang> {
    Arc::new(Klang {
        id: "lang".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.25f32; 4 * D * 2],
            schleife: None,
        }],
        ausklang: 0.0,
        einstimmig: false,
        perkussiv,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    })
}

fn pegel_bei(d: &[f32], f: usize) -> f32 {
    d[f * 2]
}

#[test]
fn drum_schlag_beendet_den_vorigen_derselben_spur_auch_im_ratchet() {
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(lang(true)),
    })
    .ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 1,
        klang: Some(lang(true)),
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    // Spur 0: Schläge auf 0 und 1 (voll ausklingend, Länge 0); Step 4 mit Ratchet 2. Spur 1: Schlag auf 0.
    for (spur, i, r) in [(0, 0, 1), (0, 1, 1), (0, 4, 2), (1, 0, 1)] {
        st.senden(mit(
            spur,
            i,
            Step {
                laenge: 0,
                ratchet: r,
                ..step()
            },
        ))
        .ok();
    }
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 6 * D, 500);
    // Vor Step 1: Spur 0 + Spur 1 = 0,5. Nach Step 1 + 5 ms: Spur 0 hat nur noch eine Stimme, Spur 1 klingt weiter.
    assert!((pegel_bei(&d, D / 2) - 0.5).abs() < 1e-4);
    assert!(
        (pegel_bei(&d, D + 1000) - 0.5).abs() < 1e-4,
        "{}",
        pegel_bei(&d, D + 1000)
    );
    // Spur 1 endet nach 4 Steps; danach nur Spur 0. Ratchet auf Step 4 (Schläge 4·D und 4·D+3000): eine Stimme.
    assert!(
        (pegel_bei(&d, 4 * D + 4000) - 0.25).abs() < 1e-4,
        "{}",
        pegel_bei(&d, 4 * D + 4000)
    );
}

#[test]
fn melodie_klaenge_ueberlappen_weiter() {
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(lang(false)),
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    for i in [0, 1] {
        st.senden(mit(
            0,
            i,
            Step {
                laenge: 3,
                ..step()
            },
        ))
        .ok();
    }
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 2 * D, 500);
    assert!((pegel_bei(&d, D + 1000) - 0.5).abs() < 1e-4);
}

// --- Lauf 9 · Teile mit eigenen Mustern (ersetzen Szenen und Song) ----------------------------------------------

fn setzen(st: &mut Steuerung, teil: usize, spur: usize, steps: &[usize]) {
    for &i in steps {
        st.senden(Befehl::Step {
            teil,
            spur,
            index: i,
            step: Some(step()),
        })
        .ok();
    }
}

/// Alle 16 Teile vorhanden und in allen alles hörbar.
fn hoerbar_alle(st: &mut Steuerung) {
    st.senden(Befehl::TeilAnzahl(16)).ok();
    for teil in 0..16 {
        st.senden(Befehl::Hoerbar {
            teil,
            maske: 0xFFFF,
        })
        .ok();
    }
}

#[test]
fn jeder_teil_hat_eigene_muster_wechsel_am_taktende_alle_spuren_ab_step_1() {
    // Teil 1: Spur 0 auf 0 und 8, Spur 1 (Länge 12) auf 0. Teil 2: Spur 0 auf 4, Spur 1 (Länge 12) auf 0.
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 1,
        klang: Some(impuls()),
    })
    .ok();
    hoerbar_alle(&mut st);
    setzen(&mut st, 0, 0, &[0, 8]);
    setzen(&mut st, 0, 1, &[0]);
    setzen(&mut st, 1, 0, &[4]);
    setzen(&mut st, 1, 1, &[0]);
    for teil in [0, 1] {
        st.senden(Befehl::SpurLaenge {
            teil,
            spur: 1,
            laenge: 12,
        })
        .ok();
    }
    st.senden(Befehl::Start).ok();
    let mut d = laufen(&mut m, 5 * D, 250);
    // Mitten im ersten Takt Teil 2 wählen: Wechsel erst am Taktende (Step 16).
    st.senden(Befehl::TeilWahl(1)).ok();
    d.extend(laufen(&mut m, 27 * D, 250));
    let t = treffer(&d);
    // Takt 1 (Teil 1): Spur 0 auf 0 und 8, Spur 1 auf 0 und 12. Ab 16 Teil 2: Spur 1 beginnt bei Step 1 (16, nicht
    // 24 wie ohne Neustart), Spur 0 auf 16 + 4; Spur 1 wieder auf 16 + 12 = 28.
    assert_eq!(t, vec![0, 8 * D, 12 * D, 16 * D, 20 * D, 28 * D]);
    assert_eq!(m.seq.teil, 1);
}

#[test]
fn teil_im_stand_sofort_laufend_am_taktende() {
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    hoerbar_alle(&mut st);
    setzen(&mut st, 0, 0, &[14]);
    setzen(&mut st, 1, 0, &[0]);
    st.senden(Befehl::TeilWahl(1)).ok();
    st.senden(Befehl::Start).ok();
    assert_eq!(
        treffer(&laufen(&mut m, 2 * D, 250)),
        vec![0],
        "Teil 2 gilt sofort"
    );
    // Läuft: zurück nach Teil 1 am Taktende (Step 16) — dort spielt Step 14 im Takt danach.
    st.senden(Befehl::TeilWahl(0)).ok();
    let t = treffer(&laufen(&mut m, 31 * D, 250));
    assert_eq!(t, vec![(14 + 14) * D]);
}

#[test]
fn stumm_je_teil_und_bedingung_zaehlt_ab_teilstart() {
    // Prüfbefund 10 (Lauf 4): „jedes 2.“ zählt ab dem Start des Teils. Teil 2 beginnt nach einem Takt Teil 1; sein
    // Step mit „jedes 2.“ spielt im 2. Durchlauf von Teil 2 (Takt 3), nicht im 2. Takt seit PLAY.
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 1,
        klang: Some(impuls()),
    })
    .ok();
    hoerbar_alle(&mut st);
    st.senden(Befehl::Step {
        teil: 1,
        spur: 0,
        index: 0,
        step: Some(Step {
            bedingung: 1,
            ..step()
        }),
    })
    .ok();
    setzen(&mut st, 0, 1, &[2]);
    setzen(&mut st, 1, 1, &[2]);
    // Spur 1 in Teil 2 stumm.
    st.senden(Befehl::Hoerbar {
        teil: 1,
        maske: 0b01,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    st.senden(Befehl::TeilWahl(1)).ok();
    let t = treffer(&laufen(&mut m, 64 * D, 250));
    // Gezählt seit PLAY wäre Takt 2 (Frame 16·D) schon der 2. Durchlauf; ab Teilstart ist es Takt 3 (32·D).
    assert_eq!(
        t,
        vec![2 * D, 32 * D],
        "Teil 1: Spur 1 auf 2; Teil 2: Spur 1 stumm, Spur 0 erst im 2. Durchlauf"
    );
}

/// T2 (Willi 2026-11-27): PLAY beginnt am Cursor. Der Teil hat bei 0 begonnen, gespielt wird ab Step 4: der Schlag
/// auf Step 3 fällt weg, der auf Step 6 kommt nach zwei Sechzehnteln, und die Runde danach beginnt bei 16.
#[test]
fn springen_im_teil_spielt_ab_der_stelle_weiter() {
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    hoerbar_alle(&mut st);
    setzen(&mut st, 0, 0, &[3, 6]);
    st.senden(Befehl::SpringenImTeil {
        pos: 4.0,
        start: 0.0,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    assert_eq!(
        treffer(&laufen(&mut m, 16 * D, 250)),
        vec![2 * D, 15 * D],
        "Step 6 nach zwei Sechzehnteln, Step 3 der nächsten Runde nach fünfzehn"
    );
}

#[test]
fn springen_startet_den_teil_neu_und_leeren_alle_teile() {
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    hoerbar_alle(&mut st);
    setzen(&mut st, 2, 0, &[3]);
    st.senden(Befehl::TeilWahl(2)).ok();
    st.senden(Befehl::Start).ok();
    laufen(&mut m, 7 * D, 250);
    st.senden(Befehl::Halt).ok();
    st.senden(Befehl::Springen(0.0)).ok();
    st.senden(Befehl::Start).ok();
    assert_eq!(treffer(&laufen(&mut m, 8 * D, 250)), vec![3 * D]);
    st.senden(Befehl::Leeren).ok();
    hoerbar_alle(&mut st);
    st.senden(Befehl::TeilWahl(2)).ok();
    st.senden(Befehl::Start).ok();
    assert!(
        treffer(&laufen(&mut m, 40 * D, 250)).is_empty(),
        "alle Teile leer"
    );
    assert_eq!(m.seq.teil, 2, "nach Leeren im Stand sofort gewählt");
}

#[test]
fn anzeige_zaehlt_steps_ab_dem_teilanfang() {
    let (mut st, mut m) = aufbau(&[(0, &[0])]);
    hoerbar_alle(&mut st);
    st.senden(Befehl::Start).ok();
    laufen(&mut m, 3 * D, 250);
    st.senden(Befehl::TeilWahl(1)).ok();
    laufen(&mut m, 15 * D + D / 2, 250);
    // Position 18,5: Teil 2 begann bei 16 → Step 2.
    let pos = st.status.position();
    assert!((pos - 18.5).abs() < 0.1, "{pos}");
    assert_eq!(st.status.teil(), 1);
    assert_eq!(st.steps_bei(pos)[0], 2);
}

// --- Lauf 9 · Teil-Länge, Wiederholung und KETTE -----------------------------------------------------------------

/// Spur 0 spielt in Teil 1 auf Step 0, in Teil 2 auf Step 4; Spur 1 (Länge 12) in beiden auf Step 0. Teil 1 ist einen
/// Takt lang, Teil 2 zwei.
fn zwei_teile() -> (Steuerung, Motor) {
    let (mut st, m) = aufbau(&[]);
    for spur in [0, 1] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(impuls()),
        })
        .ok();
    }
    hoerbar_alle(&mut st);
    st.senden(Befehl::TeilAnzahl(2)).ok();
    setzen(&mut st, 0, 0, &[0]);
    setzen(&mut st, 1, 0, &[4]);
    for teil in [0, 1] {
        setzen(&mut st, teil, 1, &[0]);
        st.senden(Befehl::SpurLaenge {
            teil,
            spur: 1,
            laenge: 12,
        })
        .ok();
        st.senden(Befehl::TeilLaenge {
            teil,
            sechzehntel: 16.0 * (teil + 1) as f64,
        })
        .ok();
    }
    (st, m)
}

#[test]
fn teil_beginnt_am_ende_von_vorn_kuerzere_spuren_wiederholen_sich_darin() {
    // Teil 1 (1 Takt): Spur 1 (Länge 12) auf 0 und 12, am Teilende (16) wieder ab Step 1 — nicht auf 24 weiter.
    let (mut st, mut m) = zwei_teile();
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 48 * D, 250));
    assert_eq!(
        t,
        [0, 12, 16, 28, 32, 44]
            .iter()
            .map(|x| x * D)
            .collect::<Vec<_>>()
    );
    assert_eq!(st.status.teil(), 0, "ohne KETTE bleibt Teil 1");
}

#[test]
fn kette_spielt_die_teile_nacheinander_nach_dem_letzten_wieder_teil_1() {
    let (mut st, mut m) = zwei_teile();
    st.senden(Befehl::TeilKette(true)).ok();
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 64 * D, 250));
    // Teil 1 (1 Takt): 0 (beide Spuren), Spur 1 auf 12. Teil 2 (2 Takte) ab 16: Spur 1 neu ab Step 1 → 16, 28, 40;
    // Spur 0 auf 20 und 36. Ende → Teil 1 ab 48 (48, Spur 1 auf 60).
    assert_eq!(
        t,
        [0, 12, 16, 20, 28, 36, 40, 48, 60]
            .iter()
            .map(|x| x * D)
            .collect::<Vec<_>>()
    );
    assert_eq!(st.status.teil(), 0);
    // KETTE aus während Teil 1 läuft: er wiederholt sich (Teil 2 kommt nicht mehr).
    st.senden(Befehl::TeilKette(false)).ok();
    laufen(&mut m, 32 * D, 250);
    assert_eq!(st.status.teil(), 0);
}

#[test]
fn bedingung_zaehlt_die_durchlaeufe_ab_teilstart_ueber_die_wiederholungen() {
    // Teil 1 einen Takt lang. Spur 0 (Länge 16) „jedes 2.“ auf Step 0: Durchläufe 2, 4, … = Takt 2, 4 (16, 48).
    // Spur 1 (Länge 12) „jedes 2.“ auf Step 0: je Wiederholung zwei Durchläufe (0–11 und der angefangene 12–15) —
    // der zweite (Step 0 auf 12) ist der 2., 4., … Durchlauf: 12, 28, 44, 60.
    let (mut st, mut m) = aufbau(&[]);
    for spur in [0, 1] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(impuls()),
        })
        .ok();
    }
    hoerbar_alle(&mut st);
    st.senden(Befehl::TeilAnzahl(1)).ok();
    st.senden(Befehl::TeilLaenge {
        teil: 0,
        sechzehntel: 16.0,
    })
    .ok();
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 1,
        laenge: 12,
    })
    .ok();
    for spur in [0, 1] {
        st.senden(Befehl::Step {
            teil: 0,
            spur,
            index: 0,
            step: Some(Step {
                bedingung: 1,
                ..step()
            }),
        })
        .ok();
    }
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 64 * D, 250));
    assert_eq!(
        t,
        [12, 16, 28, 44, 48, 60]
            .iter()
            .map(|x| x * D)
            .collect::<Vec<_>>()
    );
}

#[test]
fn teil_kuerzen_waehrend_er_laeuft_endet_am_naechsten_taktende() {
    let (mut st, mut m) = zwei_teile();
    st.senden(Befehl::TeilLaenge {
        teil: 0,
        sechzehntel: 128.0,
    })
    .ok();
    st.senden(Befehl::TeilKette(true)).ok();
    st.senden(Befehl::Start).ok();
    let mut d = laufen(&mut m, 37 * D, 250);
    // Im 3. Takt auf 1 Takt gekürzt: Teil 1 endet am Ende des 3. Takts (48), dann Teil 2 (Spur 0 auf 48 + 4, Spur 1 ab
    // Step 1 auf 48 und 60).
    st.senden(Befehl::TeilLaenge {
        teil: 0,
        sechzehntel: 16.0,
    })
    .ok();
    d.extend(laufen(&mut m, 27 * D, 250));
    let t: Vec<usize> = treffer(&d).into_iter().filter(|&f| f >= 36 * D).collect();
    assert_eq!(
        t,
        [36, 48, 52, 60].iter().map(|x| x * D).collect::<Vec<_>>()
    );
    assert_eq!(st.status.teil(), 1);
}

#[test]
fn weniger_teile_waehlt_den_letzten_vorhandenen() {
    let (mut st, mut m) = zwei_teile();
    st.senden(Befehl::TeilWahl(1)).ok();
    laufen(&mut m, D, 250);
    assert_eq!(m.seq.teil, 1);
    st.senden(Befehl::TeilAnzahl(1)).ok();
    laufen(&mut m, D, 250);
    assert_eq!(m.seq.teil, 0);
    st.senden(Befehl::TeilWahl(5)).ok();
    laufen(&mut m, D, 250);
    assert_eq!(m.seq.teil, 0, "nur Teil 1 vorhanden");
}

#[test]
fn laufender_teil_faellt_weg_sofort_auf_den_letzten_vorhandenen() {
    // Gegenprüfung Lauf 9, Befund 1: Teil 2 läuft, die Oberfläche löscht ihn. Der Motor meldet im nächsten Block Teil 1,
    // nicht erst am Taktende (sonst meldete er einen Teil, den die Oberfläche nicht mehr hat).
    let (mut st, mut m) = zwei_teile();
    st.senden(Befehl::TeilWahl(1)).ok();
    st.senden(Befehl::Start).ok();
    laufen(&mut m, D, 250);
    assert_eq!(st.status.teil(), 1);
    st.senden(Befehl::TeilAnzahl(1)).ok();
    laufen(&mut m, 256, 256);
    assert_eq!(m.seq.teil, 0);
    assert_eq!(st.status.teil(), 0, "Meldung im selben Block");
    // Wie die Oberfläche beim Löschen: Anzahl, dann die Wahl des Nachrückers — der Wechsel bleibt sofort.
    let (mut st, mut m) = zwei_teile();
    st.senden(Befehl::TeilWahl(1)).ok();
    st.senden(Befehl::Start).ok();
    laufen(&mut m, D, 250);
    st.senden(Befehl::TeilAnzahl(1)).ok();
    st.senden(Befehl::TeilWahl(0)).ok();
    laufen(&mut m, 256, 256);
    assert_eq!(st.status.teil(), 0);
}

// --- Lauf 7, T8 · Metronom und Vorzähler -----------------------------------------------------------------------------

/// Frames, an denen ein Klick beginnt (erster Wert über der Schwelle nach Stille), auf 1000 Frames gerundet (der Klick
/// steigt in 1 ms an, der erste Wert über der Schwelle kommt 1–2 Frames nach dem Einsatz).
fn klicks(d: &[f32]) -> Vec<usize> {
    let mut aus = Vec::new();
    let mut still = 1000;
    for f in 0..d.len() / 2 {
        if d[f * 2].abs() > 1e-3 {
            if still > 500 {
                aus.push((f + 500) / 1000 * 1000);
            }
            still = 0;
        } else {
            still += 1;
        }
    }
    aus
}

fn metronom(st: &mut Steuerung, an: bool) {
    st.senden(Befehl::Metronom {
        an,
        pegel: 0.5,
        art: 1,
    })
    .ok();
}

#[test]
fn metronom_klickt_nur_beim_aufnehmen_auf_den_vierteln_messung_1_bis_3() {
    // Ohne Spuren: nur das Metronom ist zu hören. 120 BPM, Viertel = 24 000 Frames.
    let (mut st, mut m) = aufbau(&[]);
    hoerbar_alle(&mut st);
    st.senden(Befehl::Start).ok();
    assert!(
        klicks(&laufen(&mut m, 48_000, 250)).is_empty(),
        "ohne Aufnahme still"
    );
    metronom(&mut st, true);
    let d = laufen(&mut m, 4 * 16 * D, 250);
    let k = klicks(&d);
    // Position 8 (Frame 48 000) → nächste Viertel ab 8: 8, 12, 16 … (Raster ab Teilanfang 0).
    assert_eq!(k.len(), 16, "{k:?}");
    assert!(
        k.iter().zip(k.iter().skip(1)).all(|(a, b)| b - a == 4 * D),
        "gleichmäßig: {k:?}"
    );
    // (1) Pegel: Zählzeit 1 (Position 16 = Frame 48 000 nach Beginn dieses Laufs) lauter als die anderen.
    let spitze = |f: usize| {
        d[f * 2..(f + 2_000) * 2]
            .iter()
            .fold(0.0f32, |a, &b| a.max(b.abs()))
    };
    let eins = k
        .iter()
        .find(|&&f| (f + 48_000) % (16 * D) == 0)
        .copied()
        .expect("Zählzeit 1");
    let andere = k
        .iter()
        .find(|&&f| (f + 48_000) % (16 * D) != 0)
        .copied()
        .expect("Viertel");
    assert!(spitze(eins) > spitze(andere), "betont");
    assert!(
        spitze(eins) > 0.1 && spitze(eins) < 0.6,
        "Pegel {}",
        spitze(eins)
    );
    // (2) Dauerbetrieb: 30 Takte später gleich laut.
    laufen(&mut m, 30 * 16 * D, 250);
    let spaeter = laufen(&mut m, 16 * D, 250);
    let ks = klicks(&spaeter);
    assert_eq!(ks.len(), 4);
    // (3) Aus / Master 0 / Stopp = still.
    metronom(&mut st, false);
    assert!(klicks(&laufen(&mut m, 16 * D, 250)).is_empty(), "aus");
    metronom(&mut st, true);
    st.senden(Befehl::Master(0.0)).ok();
    // B8: MASTER wirkt seit 1.2.0 am Ende auch auf das Metronom und gleitet dort wie überall (K1, bis zur Stille
    // unter 1e-5 etwa 5 500 Frames).
    laufen(&mut m, 8_000, 250);
    assert!(
        laufen(&mut m, 16 * D, 250).iter().all(|&x| x == 0.0),
        "Master 0"
    );
    st.senden(Befehl::Master(1.0)).ok();
    st.senden(Befehl::Halt).ok();
    laufen(&mut m, 4_000, 250);
    assert!(
        laufen(&mut m, 16 * D, 250).iter().all(|&x| x == 0.0),
        "Stopp"
    );
}

#[test]
fn vorzaehler_ein_takt_nur_metronom_dann_spielen_die_spuren_ab_der_abspielstelle() {
    let (mut st, mut m) = aufbau(&[(0, &[0, 4])]);
    hoerbar_alle(&mut st);
    st.senden(Befehl::StartMitVorzaehler(1)).ok();
    let d = laufen(&mut m, 32 * D, 250);
    // Vorzähler: Klicks auf 0, 4, 8, 12 (vier Viertel), Spur erst ab Frame 16·D (ihr Step 0) und 20·D.
    let spur: Vec<usize> = treffer(&d);
    assert_eq!(spur, vec![16 * D, 20 * D], "Spuren nach dem Vorzähler");
    let k: Vec<usize> = klicks(&d).into_iter().filter(|&f| f < 16 * D).collect();
    assert_eq!(k, vec![0, 4 * D, 8 * D, 12 * D], "vier Klicks im Vorzähler");
    // Ohne Aufnahme hört das Metronom nach dem Vorzähler auf.
    let nach: Vec<usize> = klicks(&d[17 * D * 2..]).into_iter().collect();
    assert!(
        nach.iter().all(|&f| f + 17 * D == 20 * D),
        "danach nur noch die Spur: {nach:?}"
    );
}

// --- Lauf 9, T14 · TAKTART -------------------------------------------------------------------------------------------

#[test]
fn taktart_metronom_betonung_und_schlaege() {
    // 3/4: Viertel (4 Sechzehntel), betont alle 12; 6/8: Achtel (2 Sechzehntel), betont alle 12. Ohne Spuren nur das
    // Metronom; Lauf ab Position 0.
    for (art, schlag, je_takt) in [(1u8, 4usize, 3usize), (2, 2, 6)] {
        let (mut st, mut m) = aufbau(&[]);
        hoerbar_alle(&mut st);
        st.senden(Befehl::Taktart(art)).ok();
        metronom(&mut st, true);
        st.senden(Befehl::Start).ok();
        let d = laufen(&mut m, 2 * 12 * D, 250);
        let k = klicks(&d);
        assert_eq!(k.len(), 2 * je_takt, "Taktart {art}: {k:?}");
        assert!(
            k.windows(2).all(|w| w[1] - w[0] == schlag * D),
            "Taktart {art}: {k:?}"
        );
        let spitze = |f: usize| {
            d[f * 2..(f + 2_000) * 2]
                .iter()
                .fold(0.0f32, |a, &b| a.max(b.abs()))
        };
        assert!(
            spitze(k[0]) > spitze(k[1]) && spitze(k[je_takt]) > spitze(k[1]),
            "Eins betont"
        );
    }
}

#[test]
fn taktart_teilwechsel_am_ende_des_12er_takts_und_teil_laenge_in_ganzen_takten() {
    let (mut st, mut m) = zwei_teile();
    st.senden(Befehl::Taktart(1)).ok();
    st.senden(Befehl::TeilLaenge {
        teil: 0,
        sechzehntel: 20.0,
    })
    .ok();
    laufen(&mut m, 1, 1);
    assert_eq!(m.seq.laenge[0], 24.0, "20 Sechzehntel → 2 Takte à 12");
    st.senden(Befehl::Start).ok();
    laufen(&mut m, 5 * D, 250);
    st.senden(Befehl::TeilWahl(1)).ok();
    laufen(&mut m, 6 * D, 250);
    assert_eq!(st.status.teil(), 0, "Takt 1 läuft bis Step 12");
    laufen(&mut m, 2 * D, 250);
    assert_eq!(st.status.teil(), 1, "Wechsel am Ende des 12er-Takts");
}

#[test]
fn taktart_vorzaehler_ein_takt_in_3_4_und_6_8() {
    // Abschluss-Prüfung Lauf 9: Der Vorzähler dauert einen Takt der Taktart (12 Sechzehntel) und klickt deren Schläge,
    // die Spur beginnt danach.
    for (art, klicks_soll) in [
        (1u8, vec![0, 4 * D, 8 * D]),
        (2, vec![0, 2 * D, 4 * D, 6 * D, 8 * D, 10 * D]),
    ] {
        let (mut st, mut m) = aufbau(&[(0, &[0, 4])]);
        hoerbar_alle(&mut st);
        st.senden(Befehl::Taktart(art)).ok();
        st.senden(Befehl::StartMitVorzaehler(1)).ok();
        let d = laufen(&mut m, 24 * D, 250);
        assert_eq!(
            treffer(&d),
            vec![12 * D, 16 * D],
            "Taktart {art}: Spur nach dem Vorzähler"
        );
        let k: Vec<usize> = klicks(&d).into_iter().filter(|&f| f < 12 * D).collect();
        assert_eq!(k, klicks_soll, "Taktart {art}: Klicks im Vorzähler");
    }
}

#[test]
fn taktart_export_laenge_in_ganzen_takten_der_taktart() {
    // Abschluss-Prüfung Lauf 9: Ein Teil ist mindestens einen Takt lang — in 3/4 und 6/8 also 12 Sechzehntel.
    for (art, soll) in [(0u8, 16.0), (1, 12.0), (2, 12.0)] {
        let (mut st, mut m) = aufbau(&[]);
        st.senden(Befehl::Taktart(art)).ok();
        st.senden(Befehl::TeilAnzahl(1)).ok();
        st.senden(Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 5.0,
        })
        .ok();
        laufen(&mut m, 1, 1);
        assert_eq!(motor::export::laenge(&m.seq), soll, "Taktart {art}");
    }
}

#[test]
fn spur_tempo_und_swing_gelten_je_teil() {
    // Willi 2026-10-26: Spur-Tempo 2× in Teil 2 ändert Teil 1 nicht. Spur 0 auf jedem 4. Step, beide Teile einen Takt,
    // KETTE: Teil 1 (1×) auf 0, 4, 8, 12; Teil 2 (2×) ab 16 zweimal durch: 16, 18, 20, 22, 24, 26, 28, 30; danach wieder
    // Teil 1 mit 1× ab 32. SWING nur in Teil 2 gesetzt verschiebt nur dort (hier auf geraden Steps, also ohne Wirkung
    // auf die Treffer — geprüft wird, dass Teil 1 unverschoben bleibt).
    let (mut st, mut m) = aufbau(&[]);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(impuls()),
    })
    .ok();
    hoerbar_alle(&mut st);
    st.senden(Befehl::TeilAnzahl(2)).ok();
    for teil in [0, 1] {
        setzen(&mut st, teil, 0, &[0, 4, 8, 12]);
        st.senden(Befehl::TeilLaenge {
            teil,
            sechzehntel: 16.0,
        })
        .ok();
    }
    st.senden(Befehl::SpurTempo {
        teil: Some(1),
        spur: 0,
        stufe: 2,
    })
    .ok();
    st.senden(Befehl::Swing {
        teil: Some(1),
        spur: 0,
        anteil: 1.0,
    })
    .ok();
    st.senden(Befehl::TeilKette(true)).ok();
    st.senden(Befehl::Start).ok();
    let t = treffer(&laufen(&mut m, 48 * D, 250));
    assert_eq!(
        t,
        [0, 4, 8, 12, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 44]
            .iter()
            .map(|x| x * D)
            .collect::<Vec<_>>()
    );
}
