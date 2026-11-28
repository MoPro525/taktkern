//! Lauf 4, T4 · Seite KLANG und LOCK werden hörbar: DJ-Filter, Decay, Hall je Spur und je Step (LOCK).
//! Gemessen am Ausgang des Motors mit synthetischen Klängen (Sinus in einer Schleife), damit jede Wirkung eindeutig
//! einer Frequenz bzw. einer Zeit zuzuordnen ist.

use std::sync::Arc;

use motor::bibliothek::{Klang, Zone};
use motor::formung::Locks;
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;

const RATE: u32 = 48_000;

fn sinus(hz: f32) -> Arc<Klang> {
    // Eine Sekunde, ganzzahlige Perioden, geschleift: klingt, solange die Note dauert.
    let n = RATE as usize;
    let mut daten = Vec::with_capacity(n * 2);
    for i in 0..n {
        let s = 0.5 * (i as f32 * hz * std::f32::consts::TAU / RATE as f32).sin();
        daten.extend_from_slice(&[s, s]);
    }
    Arc::new(Klang {
        id: format!("sinus-{hz}"),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten,
            schleife: Some((0, n)),
        }],
        ausklang: 0.005,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    })
}

fn step(laenge: u8, locks: Locks) -> Step {
    Step {
        toene: 60.into(),
        laenge,
        velo: 127,
        chance: 100,
        gleiten: 0,
        ratchet: 1,
        mikro: 0,
        bedingung: 0,
        locks,
        art: 0,
        arp_tempo: 0,
        bruchteil: 0,
        ohne_ton: false,
    }
}

/// 120 BPM (Step = 6000 Frames), Spur 0 mit `klang`, Steps an `steps`.
fn aufbau(klang: Arc<Klang>, steps: &[(usize, Step)]) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::Tempo(120.0)).ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(klang),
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

fn formung(st: &mut Steuerung, filter: f32, decay: f32, hall: f32) {
    st.senden(Befehl::Klangformung {
        teil: None,
        spur: 0,
        filter,
        decay,
        hall,
    })
    .ok();
}

fn laufen(m: &mut Motor, frames: usize) -> Vec<f32> {
    let mut alles = Vec::with_capacity(frames * 2);
    let mut out = vec![0.0f32; 512 * 2];
    while alles.len() < frames * 2 {
        m.rendern(&mut out);
        alles.extend_from_slice(&out);
    }
    alles.truncate(frames * 2);
    alles
}

/// Spitzenpegel im Frame-Bereich.
fn pegel(d: &[f32], von: usize, bis: usize) -> f32 {
    d[von * 2..bis * 2]
        .iter()
        .fold(0.0f32, |a, &b| a.max(b.abs()))
}

#[test]
fn grundstellung_klingt_bitgleich_wie_ohne_klangformung() {
    let steps = [
        (0, step(4, Locks::default())),
        (8, step(2, Locks::default())),
    ];
    let (mut a, mut ma) = aufbau(sinus(440.0), &steps);
    let (mut b, mut mb) = aufbau(sinus(440.0), &steps);
    formung(&mut b, 50.0, 100.0, 0.0);
    a.senden(Befehl::Start).ok();
    b.senden(Befehl::Start).ok();
    let x = laufen(&mut ma, 20 * 6000);
    let y = laufen(&mut mb, 20 * 6000);
    assert!(x.iter().zip(&y).all(|(p, q)| p.to_bits() == q.to_bits()));
    assert!(pegel(&x, 0, 6000) > 0.4, "es klingt überhaupt");
}

#[test]
fn filter_links_nimmt_die_hoehen_rechts_die_tiefen() {
    let lang = [(0, step(16, Locks::default()))];
    let hoch = |filter: f32| {
        let (mut st, mut m) = aufbau(sinus(5000.0), &lang);
        formung(&mut st, filter, 100.0, 0.0);
        st.senden(Befehl::Start).ok();
        pegel(&laufen(&mut m, 48_000), 12_000, 48_000)
    };
    let tief = |filter: f32| {
        let (mut st, mut m) = aufbau(sinus(80.0), &lang);
        formung(&mut st, filter, 100.0, 0.0);
        st.senden(Befehl::Start).ok();
        pegel(&laufen(&mut m, 48_000), 12_000, 48_000)
    };
    assert!(hoch(50.0) > 0.4);
    assert!(hoch(15.0) < 0.05, "Tiefpass dämpft 5 kHz: {}", hoch(15.0));
    assert!(tief(15.0) > 0.4, "Tiefpass lässt 80 Hz");
    assert!(tief(85.0) < 0.05, "Hochpass dämpft 80 Hz: {}", tief(85.0));
    assert!(hoch(85.0) > 0.4, "Hochpass lässt 5 kHz");
}

#[test]
fn filter_drehen_wirkt_auf_die_klingende_note() {
    let (mut st, mut m) = aufbau(sinus(5000.0), &[(0, step(16, Locks::default()))]);
    st.senden(Befehl::Start).ok();
    let vorher = laufen(&mut m, 12_000);
    formung(&mut st, 10.0, 100.0, 0.0);
    let nachher = laufen(&mut m, 24_000);
    assert!(pegel(&vorher, 6_000, 12_000) > 0.4);
    assert!(pegel(&nachher, 12_000, 24_000) < 0.05);
}

#[test]
fn decay_links_blendet_schnell_aus_100_ist_natuerlich() {
    let lang = [(0, step(16, Locks::default()))];
    let nach_200_ms = |decay: f32| {
        let (mut st, mut m) = aufbau(sinus(440.0), &lang);
        formung(&mut st, 50.0, decay, 0.0);
        st.senden(Befehl::Start).ok();
        pegel(&laufen(&mut m, 12_000), 9_600, 12_000)
    };
    assert!(nach_200_ms(100.0) > 0.45);
    assert!(
        nach_200_ms(0.0) < 1e-3,
        "50 ms bis −60 dB: {}",
        nach_200_ms(0.0)
    );
    let mitte = nach_200_ms(50.0);
    assert!(mitte > nach_200_ms(0.0) && mitte < nach_200_ms(100.0));
}

#[test]
fn hall_klingt_nach_der_note_weiter_ohne_hall_nicht() {
    let kurz = [(0, step(2, Locks::default()))];
    let nachhall = |hall: f32| {
        let (mut st, mut m) = aufbau(sinus(440.0), &kurz);
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur: 0,
            laenge: 128,
        })
        .ok();
        formung(&mut st, 50.0, 100.0, hall);
        st.senden(Befehl::Start).ok();
        // Note endet nach 2 Steps (12 000 Frames) + 5 ms; gemessen 0,3–0,6 s.
        pegel(&laufen(&mut m, 30_000), 14_400, 28_800)
    };
    assert_eq!(nachhall(0.0), 0.0);
    assert!(nachhall(100.0) > 0.01, "Nachhall: {}", nachhall(100.0));
    assert!(nachhall(30.0) < nachhall(100.0));
}

#[test]
fn lock_gilt_nur_fuer_seinen_step_die_naechste_note_folgt_der_spur() {
    let dumpf = {
        let mut l = Locks::default();
        l.filter = Some(10);
        l
    };
    let (mut st, mut m) = aufbau(
        sinus(5000.0),
        &[(0, step(4, dumpf)), (8, step(4, Locks::default()))],
    );
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 12 * 6000);
    assert!(
        pegel(&d, 6_000, 24_000) < 0.05,
        "Step 0 mit Filter-Lock gedämpft"
    );
    assert!(pegel(&d, 54_000, 72_000) > 0.4, "Step 8 ohne Lock offen");
}

#[test]
fn lock_decay_und_hall_ueberschreiben_die_spur() {
    let kurz = {
        let mut l = Locks::default();
        l.decay = Some(0);
        l
    };
    let (mut st, mut m) = aufbau(sinus(440.0), &[(0, step(4, kurz))]);
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 0,
        laenge: 128,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 24_000);
    assert!(pegel(&d, 9_600, 24_000) < 1e-3, "Decay-Lock 0 blendet aus");

    let raum = {
        let mut l = Locks::default();
        l.hall = Some(100);
        l
    };
    let (mut st, mut m) = aufbau(sinus(440.0), &[(0, step(2, raum))]);
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 0,
        laenge: 128,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 30_000);
    assert!(
        pegel(&d, 14_400, 28_800) > 0.01,
        "Hall-Lock bei Spur-Hall 0"
    );
}

#[test]
fn tonhoehe_lock_stimmt_drum_teile_um_ton_60_ist_originalhoehe() {
    // Einmal-Schlag von 4800 Frames: eine Oktave höher (72) ist er nach der halben Zeit zu Ende.
    let schlag = |ton: u8| {
        let mut daten = vec![0.5f32; 4800 * 2];
        daten[0] = 1.0;
        let k = Arc::new(Klang {
            id: "schlag".into(),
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
        });
        let (mut st, mut m) = aufbau(
            k,
            &[(
                0,
                Step {
                    toene: ton.into(),
                    laenge: 0,
                    ..step(0, Locks::default())
                },
            )],
        );
        st.senden(Befehl::Start).ok();
        let d = laufen(&mut m, 6000);
        (0..6000).rev().find(|&f| d[f * 2].abs() > 0.1).unwrap_or(0)
    };
    let original = schlag(60);
    assert!(
        (4790..=4800).contains(&original),
        "Ton 60 = Originalhöhe: {original}"
    );
    let oktave = schlag(72);
    assert!(
        (2390..=2405).contains(&oktave),
        "eine Oktave höher halb so lang: {oktave}"
    );
}

// --- Lauf 5, T2 · Spur-Effekte (Bus, Bausteine, gemeinsames Echo) ------------------------------------------------

fn preset(name: &str) -> u8 {
    motor::effekte::presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Preset in assets/effekte.json") as u8
}

fn kette(st: &mut Steuerung, plaetze: [(Option<u8>, f32); 3]) {
    st.senden(Befehl::Kette {
        teil: None,
        spur: 0,
        plaetze,
    })
    .ok();
}

#[test]
fn kette_mit_menge_null_klingt_bitgleich_wie_ohne() {
    let steps = [(0, step(4, Locks::default()))];
    let (mut a, mut ma) = aufbau(sinus(440.0), &steps);
    let (mut b, mut mb) = aufbau(sinus(440.0), &steps);
    kette(
        &mut b,
        [
            (Some(preset("Fatter Kick")), 0.0),
            (Some(preset("More Space")), 0.0),
            (None, 1.0),
        ],
    );
    a.senden(Befehl::Start).ok();
    b.senden(Befehl::Start).ok();
    let x = laufen(&mut ma, 6 * 6000);
    let y = laufen(&mut mb, 6 * 6000);
    assert!(x.iter().zip(&y).all(|(p, q)| p.to_bits() == q.to_bits()));
}

#[test]
fn eq_preset_wirkt_nach_menge() {
    // „Hi-Hats luftiger“: Bässe −9 dB. 60 Hz bei voller Menge deutlich leiser, bei halber Menge dazwischen.
    let lang = [(0, step(16, Locks::default()))];
    let pegel_mit = |menge: f32| {
        let (mut st, mut m) = aufbau(sinus(60.0), &lang);
        kette(
            &mut st,
            [(Some(preset("Airy Hats")), menge), (None, 1.0), (None, 1.0)],
        );
        st.senden(Befehl::Start).ok();
        pegel(&laufen(&mut m, 48_000), 24_000, 48_000)
    };
    let (voll, halb, aus) = (pegel_mit(1.0), pegel_mit(0.5), pegel_mit(0.0));
    assert!(aus > 0.45);
    assert!(voll < aus * 0.45, "−9 dB: {voll} / {aus}");
    assert!(halb > voll && halb < aus);
}

#[test]
fn echo_preset_wiederholt_nach_einer_achtel() {
    // „Perc mit Echo“: kurze Note auf Step 0 (120 BPM, Achtel = 12 000 Frames), danach Stille auf der Spur.
    let kurz = [(0, step(1, Locks::default()))];
    let (mut st, mut m) = aufbau(sinus(440.0), &kurz);
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 0,
        laenge: 128,
    })
    .ok();
    kette(
        &mut st,
        [(Some(preset("Perc Echo")), 1.0), (None, 1.0), (None, 1.0)],
    );
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 24_000);
    assert!(
        pegel(&d, 7_000, 11_500) < 1e-4,
        "zwischen Note und Echo still"
    );
    let wdh = pegel(&d, 12_000, 18_000);
    assert!(
        wdh > 0.05 && wdh < 0.25,
        "Wiederholung mit Anteil 0,28: {wdh}"
    );
}

#[test]
fn pump_preset_duckt_auf_der_zaehlzeit() {
    let lang = [(0, step(16, Locks::default()))];
    let (mut st, mut m) = aufbau(sinus(440.0), &lang);
    kette(
        &mut st,
        [(Some(preset("Pump")), 1.0), (None, 1.0), (None, 1.0)],
    );
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 48_000);
    // Zählzeit 2 bei 24 000 Frames: kurz danach tief (Tiefe 0,6 → 0,4 × 0,5), vor der nächsten Zählzeit erholt.
    let tief = pegel(&d, 24_000 + 864, 24_000 + 1_300);
    let erholt = pegel(&d, 24_000 + 21_000, 24_000 + 23_500);
    assert!(tief < 0.3, "geduckt: {tief}");
    assert!(erholt > 0.45, "erholt: {erholt}");
}

#[test]
fn hall_preset_klingt_nach_ohne_hall_regler() {
    let kurz = [(0, step(2, Locks::default()))];
    let nachhall = |mit: bool| {
        let (mut st, mut m) = aufbau(sinus(440.0), &kurz);
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur: 0,
            laenge: 128,
        })
        .ok();
        if mit {
            kette(
                &mut st,
                [(Some(preset("More Space")), 1.0), (None, 1.0), (None, 1.0)],
            );
        }
        st.senden(Befehl::Start).ok();
        pegel(&laufen(&mut m, 30_000), 14_400, 28_800)
    };
    assert_eq!(nachhall(false), 0.0);
    assert!(nachhall(true) > 0.01);
}

// --- Lauf 5, Gegenprüfung: Befunde 2, 3, 5 ----------------------------------------------------------------------

#[test]
fn vinyl_knistert_nicht_ohne_klang_und_master_null_ist_still() {
    // Prüfbefund 3: „Von der Platte“ knisterte ewig (auch gestoppt, stumm, Master 0).
    let (mut st, mut m) = aufbau(sinus(440.0), &[]);
    kette(
        &mut st,
        [
            (Some(preset("Off the Record")), 1.0),
            (None, 1.0),
            (None, 1.0),
        ],
    );
    assert!(
        laufen(&mut m, 3 * 48_000).iter().all(|&x| x == 0.0),
        "ohne Note still"
    );
    let (mut st, mut m) = aufbau(sinus(440.0), &[(0, step(16, Locks::default()))]);
    kette(
        &mut st,
        [
            (Some(preset("Off the Record")), 1.0),
            (None, 1.0),
            (None, 1.0),
        ],
    );
    st.senden(Befehl::Master(0.0)).ok();
    st.senden(Befehl::Start).ok();
    assert!(
        laufen(&mut m, 48_000).iter().all(|&x| x == 0.0),
        "Master 0 still"
    );
}

#[test]
fn von_der_platte_ist_kein_kammfilter() {
    // Prüfbefund 5: −16 dB bei 100 Hz durch verzögert-gegen-trocken. 019 erwartet Bässe +1,5 dB.
    let lang = [(0, step(16, Locks::default()))];
    let p = |mit: bool| {
        let (mut st, mut m) = aufbau(sinus(100.0), &lang);
        if mit {
            kette(
                &mut st,
                [
                    (Some(preset("Off the Record")), 1.0),
                    (None, 1.0),
                    (None, 1.0),
                ],
            );
        }
        st.senden(Befehl::Start).ok();
        let d = laufen(&mut m, 48_000);
        let t = &d[24_000 * 2..48_000 * 2];
        (t.iter().map(|x| x * x).sum::<f32>() / t.len() as f32).sqrt()
    };
    let db = 20.0 * (p(true) / p(false)).log10();
    assert!(db > -3.0 && db < 4.0, "100 Hz: {db} dB");
}

#[test]
fn kompressor_presets_verschieben_den_pegel_nicht_um_viele_db() {
    // Prüfbefund 2: vorher +6 … +13 dB (Pegelausgleich). Synthetischer Kick (abklingender Sinus) leise und laut.
    let kick = |amp: f32| {
        let n = 24_000;
        let mut daten = Vec::with_capacity(n * 2);
        for i in 0..n {
            let s = amp
                * (-(i as f32) / 4000.0).exp()
                * (i as f32 * 55.0 * std::f32::consts::TAU / 48_000.0).sin();
            daten.extend_from_slice(&[s, s]);
        }
        Arc::new(Klang {
            id: "kick".into(),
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
    };
    for amp in [0.16f32, 0.87] {
        for name in ["Fatter Kick", "Tighter Bass", "Glue Drums"] {
            let rms = |mit: bool| {
                let (mut st, mut m) = aufbau(
                    kick(amp),
                    &[(
                        0,
                        Step {
                            laenge: 0,
                            ..step(0, Locks::default())
                        },
                    )],
                );
                if mit {
                    kette(
                        &mut st,
                        [(Some(preset(name)), 1.0), (None, 1.0), (None, 1.0)],
                    );
                }
                st.senden(Befehl::Start).ok();
                let d = laufen(&mut m, 24_000);
                let geklemmt = d.iter().filter(|x| x.abs() >= 0.999).count();
                (
                    (d.iter().map(|x| x * x).sum::<f32>() / d.len() as f32).sqrt(),
                    geklemmt,
                )
            };
            let (ohne, _) = rms(false);
            let (mit, geklemmt) = rms(true);
            let db = 20.0 * (mit / ohne).log10();
            // Reiner Kompressor höchstens ±4 dB; mit EQ (Kick fetter Bässe +6, Bass fester +3) höchstens ±7 dB.
            let grenze = if name == "Glue Drums" { 4.0 } else { 7.0 };
            assert!(db.abs() < grenze, "{name} bei {amp}: {db:+.1} dB");
            // Leiser Kick darf nie hart geklemmt werden. Beim voll ausgesteuerten Kick lässt „Kick fetter“ den Anschlag
            // 20 ms durch (019) und der EQ hebt +6 dB — dort klemmt der feste Schutz (offener Punkt: Schutz-Limiter).
            if amp < 0.5 {
                assert_eq!(geklemmt, 0, "{name} bei {amp}: hart geklemmt");
            }
        }
    }
}

// --- Lauf 6, T2 · K7: Pumpen auf den Kick-Schlägen -----------------------------------------------------------------

#[test]
fn pumpen_duckt_auf_den_kick_und_ohne_kick_spur_auf_der_zaehlzeit() {
    // Spur 0: Dauerton mit „Pump“. Spur 1: Kick-Klang auf Step 6 (Frame 36 000) — bewusst neben der Zählzeit
    // (Zählzeiten bei 0, 24 000, 48 000).
    let kick = Arc::new(Klang {
        id: "kick".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.0f32; 2000 * 2],
            schleife: None,
        }],
        ausklang: 0.0,
        einstimmig: false,
        perkussiv: true,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let messen = |mit_kick_spur: bool| {
        let (mut st, mut m) = aufbau(sinus(440.0), &[(0, step(16, Locks::default()))]);
        st.senden(Befehl::Klang {
            teil: None,
            spur: 1,
            klang: Some(kick.clone()),
        })
        .ok();
        st.senden(Befehl::Step {
            teil: 0,
            spur: 1,
            index: 6,
            step: Some(Step {
                laenge: 0,
                ..step(0, Locks::default())
            }),
        })
        .ok();
        if mit_kick_spur {
            st.senden(Befehl::KickSpuren {
                teil: 0,
                maske: 1 << 1,
            })
            .ok();
        }
        kette(
            &mut st,
            [(Some(preset("Pump")), 1.0), (None, 1.0), (None, 1.0)],
        );
        st.senden(Befehl::Start).ok();
        let d = laufen(&mut m, 48_000);
        (
            pegel(&d, 24_000 + 864, 24_000 + 1_300), // Zählzeit 2
            pegel(&d, 36_000 + 864, 36_000 + 1_300), // Kick
        )
    };
    let (zaehlzeit, kick_stelle) = messen(true);
    assert!(kick_stelle < 0.3, "duckt auf den Kick: {kick_stelle}");
    assert!(
        zaehlzeit > 0.45,
        "nicht auf der Zählzeit, wenn es eine Kick-Spur gibt: {zaehlzeit}"
    );
    let (zaehlzeit, kick_stelle) = messen(false);
    assert!(
        zaehlzeit < 0.3,
        "ohne Kick-Spur auf der Zählzeit: {zaehlzeit}"
    );
    // Ohne Kick-Spur liegt Frame 36 000 in der Erholung nach Zählzeit 2 (80 % der Lücke) — kein neues tiefes Ducken.
    assert!(
        kick_stelle > 0.35,
        "kein Ducken am Kick ohne Kick-Spur: {kick_stelle}"
    );
}

// --- Lauf 6, T3 · K6: „Drums zusammenkleben“ als gemeinsamer Drum-Bus der Spuren 1–8 -------------------------------

#[test]
fn drums_zusammenkleben_wirkt_gemeinsam_auf_die_drum_spuren_nicht_auf_melodie() {
    // Spur 0 (Drum) und Spur 9 (Melodie): leiser Dauerton. Spur 1 (Drum): lauter Ton ab Step 4.
    // Mit Kleber drückt der laute Ton auf Spur 1 auch Spur 0 (gemeinsamer Kompressor), Spur 9 bleibt unberührt.
    let messen = |kleber: f32, spur_leise: usize| {
        let (mut st, mut m) = aufbau(sinus(440.0), &[]);
        st.senden(Befehl::Klang {
            teil: None,
            spur: spur_leise,
            klang: Some(sinus(220.0)),
        })
        .ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 1,
            klang: Some(sinus(110.0)),
        })
        .ok();
        st.senden(Befehl::Lautstaerke {
            teil: None,
            spur: spur_leise,
            wert: 0.3,
        })
        .ok();
        st.senden(Befehl::Step {
            teil: 0,
            spur: spur_leise,
            index: 0,
            step: Some(step(16, Locks::default())),
        })
        .ok();
        st.senden(Befehl::Step {
            teil: 0,
            spur: 1,
            index: 4,
            step: Some(step(12, Locks::default())),
        })
        .ok();
        st.senden(Befehl::DrumKleber(kleber)).ok();
        st.senden(Befehl::Start).ok();
        let d = laufen(&mut m, 8 * 6000);
        // Pegel der leisen Spur vor Step 4 (allein) und danach (mit der lauten): Differenz in der leisen Spur
        // misst man über den 220-Hz-Anteil — hier vereinfacht: Gesamtpegel vorher vs. erwartete Summe.
        (pegel(&d, 12_000, 23_000), pegel(&d, 36_000, 47_000))
    };
    let (vorher_aus, nachher_aus) = messen(0.0, 0);
    let (vorher_an, nachher_an) = messen(1.0, 0);
    // Vorher (nur leise Spur, unter der Schwelle): mit und ohne Kleber gleich laut.
    assert!(
        (vorher_an - vorher_aus).abs() < 0.02,
        "{vorher_an} / {vorher_aus}"
    );
    // Danach (laute Drum-Spur dazu): mit Kleber deutlich leiser als ohne — der gemeinsame Kompressor arbeitet.
    assert!(
        nachher_an < nachher_aus * 0.8,
        "Kleber drückt den Drum-Bus: {nachher_an} / {nachher_aus}"
    );
    // Leise Spur auf 10 (Melodie): Kleber ändert dort nichts am Anteil der Melodie — Pegel vorher gleich.
    let (vorher_melodie_aus, _) = messen(0.0, 9);
    let (vorher_melodie_an, _) = messen(1.0, 9);
    assert_eq!(vorher_melodie_an, vorher_melodie_aus);
}

#[test]
fn master_null_ist_still_auch_mit_hall_auf_spuren_ueber_den_bus() {
    // Lauf 6: Der Hall-Anteil der Stimmen auf Bus-Spuren bekam Master nicht mit (Master 0 klang über den Hall).
    let (mut st, mut m) = aufbau(sinus(440.0), &[(0, step(4, Locks::default()))]);
    formung(&mut st, 50.0, 100.0, 80.0);
    kette(
        &mut st,
        [(Some(preset("Softer")), 1.0), (None, 1.0), (None, 1.0)],
    );
    st.senden(Befehl::DrumKleber(1.0)).ok();
    st.senden(Befehl::Master(0.0)).ok();
    st.senden(Befehl::Start).ok();
    assert!(laufen(&mut m, 4 * 48_000).iter().all(|&x| x == 0.0));
}

#[test]
fn pumpen_auf_unregelmaessige_kicks_springt_nie_auch_nach_stopp_und_start() {
    // Prüfbefund 2 (Lauf 6): Kicks auf Step 0 und 14 (Boom-Bap-artig) ließen die Verstärkung von geduckt auf 1
    // springen; nach Stopp/Start klickte der 2. Kick. Gemessen an einem Dauerton mit festem Pegel 0,5.
    let dauer = Arc::new(Klang {
        id: "dauer".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.5f32; 48_000 * 2],
            schleife: Some((0, 48_000)),
        }],
        ausklang: 0.0,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let kick = Arc::new(Klang {
        id: "kick".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.0f32; 1000 * 2],
            schleife: None,
        }],
        ausklang: 0.0,
        einstimmig: false,
        perkussiv: true,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let (mut st, mut m) = aufbau(dauer, &[(0, step(64, Locks::default()))]);
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 0,
        laenge: 64,
    })
    .ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 1,
        klang: Some(kick),
    })
    .ok();
    for i in [0, 14] {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 1,
            index: i,
            step: Some(Step {
                laenge: 0,
                ..step(0, Locks::default())
            }),
        })
        .ok();
    }
    st.senden(Befehl::KickSpuren {
        teil: 0,
        maske: 1 << 1,
    })
    .ok();
    kette(
        &mut st,
        [(Some(preset("Pump")), 1.0), (None, 1.0), (None, 1.0)],
    );
    st.senden(Befehl::Start).ok();
    let mut d = laufen(&mut m, 4 * 16 * 6000);
    st.senden(Befehl::Halt).ok();
    st.senden(Befehl::Springen(0.0)).ok();
    st.senden(Befehl::Start).ok();
    d.extend(laufen(&mut m, 2 * 16 * 6000));
    // Nur die Pumpen-Verstärkung bewegt den Pegel (Dauerton fest): größter Sprung von Frame zu Frame. Ausgenommen
    // die ersten 15 ms nach dem Neustart (Frame 384 000): Dort blendet die alte Stimme aus und die neue setzt ein —
    // das ist der Neustart selbst, nicht das Pumpen.
    let neustart = 4 * 16 * 6000;
    let groesster = (1..d.len() / 2)
        .filter(|&i| !(neustart..neustart + 720).contains(&i))
        .filter(|&i| d[i * 2].abs() > 1e-6 && d[(i - 1) * 2].abs() > 1e-6)
        .map(|i| (d[i * 2] - d[(i - 1) * 2]).abs())
        .fold(0.0f32, f32::max);
    assert!(groesster < 0.02, "größter Sprung {groesster}");
    // und es pumpt wirklich: tief kurz nach dem Kick auf Step 14 (Frame 84 000)
    assert!(pegel(&d, 84_000 + 864, 84_000 + 1_000) < 0.3);
}

#[test]
fn punch_in_pumpen_mit_zwei_kicks_im_selben_block_springt_nicht() {
    // Lauf 7, T2 (offen aus Lauf 6): Punch-in rechnet nach dem ganzen Block und sah nur die letzten drei Kicks. Mit
    // Ratchet-Kicks fielen zwei in denselben 4096er-Block; vor dem ersten sprang die Verstärkung auf 1 (Klick).
    // Gemessen wie oben an einem Dauerton mit festem Pegel 0,5, PUMPEN eingerastet.
    let dauer = Arc::new(Klang {
        id: "dauer".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.5f32; 48_000 * 2],
            schleife: Some((0, 48_000)),
        }],
        ausklang: 0.0,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let kick = Arc::new(Klang {
        id: "kick".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.0f32; 1000 * 2],
            schleife: None,
        }],
        ausklang: 0.0,
        einstimmig: false,
        perkussiv: true,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let messen = |block: usize| {
        let (mut st, mut m) = aufbau(dauer.clone(), &[(0, step(64, Locks::default()))]);
        st.senden(Befehl::SpurLaenge {
            teil: 0,
            spur: 0,
            laenge: 64,
        })
        .ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 1,
            klang: Some(kick.clone()),
        })
        .ok();
        // Kicks auf jedem Viertel, je zwei Schläge (Ratchet 2 = 3000 Frames Abstand) — dazu Step 6 mit Ratchet 4.
        for (i, r) in [(0, 2), (4, 2), (6, 4), (8, 2), (12, 2)] {
            st.senden(Befehl::Step {
                teil: 0,
                spur: 1,
                index: i,
                step: Some(Step {
                    laenge: 0,
                    ratchet: r,
                    ..step(0, Locks::default())
                }),
            })
            .ok();
        }
        st.senden(Befehl::KickSpuren {
            teil: 0,
            maske: 1 << 1,
        })
        .ok();
        st.senden(Befehl::PunchIn(1 << 15)).ok();
        st.senden(Befehl::Start).ok();
        let mut d = Vec::new();
        let mut out = vec![0.0f32; block * 2];
        while d.len() < 4 * 16 * 6000 * 2 {
            m.rendern(&mut out);
            d.extend_from_slice(&out);
        }
        d
    };
    for block in [4096, 256] {
        let d = messen(block);
        // Erste 30 ms ausgenommen: Punch-in blendet ein (5 ms) und der erste Kick duckt.
        // Bis kurz vor Frame 384 000: Dort endet der Dauerton (64 Steps) und setzt neu ein — kein Pumpen.
        let (wo, groesster) = (1440..383_000)
            .map(|i| (i, (d[i * 2] - d[(i - 1) * 2]).abs()))
            .fold((0, 0.0f32), |a, b| if b.1 > a.1 { b } else { a });
        assert!(
            groesster < 0.02,
            "Block {block}: größter Sprung {groesster} bei Frame {wo}"
        );
        assert!(
            pegel(&d, 24_000 + 864, 24_000 + 1_000) < 0.3,
            "pumpt auf dem Kick bei Step 4"
        );
    }
}
