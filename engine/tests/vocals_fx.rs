//! Lauf 16, T6 (B34, Regel 12) · Vocals-Presets in SPUR-FX, gemessen nach K1: Pegel mit Sprache bei Spurpegel 100, 25
//! und 10 %, Menge 1 % fast unverändert (FEHLER 110), still rein = still raus, Dauerbetrieb, blockgleich (FEHLER 108);
//! ENTZISCHEN senkt Zischlaute und lässt die Tiefen. Quellen: die Sprachaufnahmen aus Lauf 15 (`tests/daten/art`,
//! macOS-Sprachausgabe „Anna“ und „Eddy“ — eine Aufnahme eines echten Menschen liegt nicht im Repo) und die echte
//! Chor-Aufnahme der Bibliothek (`fp-choir-pad`, gesungene Vokale). Am Gerät hört Willi echte Stimmen (Testanleitung).

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, Zone, alle_laden};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;

const RATE: u32 = 48_000;
const VOCALS: [&str; 7] = [
    "Presence",
    "De-Ess",
    "Phone",
    "Radio",
    "Double",
    "Echo Throw",
    "Reverb",
];

fn daten(n: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/daten/art")
        .join(n)
}

/// Ein Take aus einer Datei (wie `takes::laden`: Einmal-Schlag, Ton 60).
fn als_take(id: &str, rate: u32, daten: Vec<f32>) -> Arc<Klang> {
    Arc::new(Klang {
        id: id.into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate,
            daten,
            schleife: None,
        }],
        ausklang: 0.01,
        einstimmig: false,
        perkussiv: true,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    })
}

fn stimmen() -> Vec<(&'static str, Arc<Klang>)> {
    let mut v = Vec::new();
    for n in ["sprache.m4a", "sprache-2.m4a"] {
        let a = motor::dekoder::dekodieren(&daten(n), false).expect("Sprache");
        v.push((n, als_take(n, a.rate, a.daten)));
    }
    let bib = Bibliothek::oeffnen(
        &PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente"),
    )
    .expect("Bibliothek");
    let k = alle_laden(&bib, &["fp-choir-pad".to_string()]).expect("Chor");
    let chor = &k["fp-choir-pad"];
    let z = chor
        .zonen
        .iter()
        .min_by_key(|z| (z.midi as i32 - 60).abs())
        .expect("Zone");
    v.push(("chor", als_take("chor", z.rate, z.stereo().into_owned())));
    v
}

fn preset(name: &str) -> u8 {
    motor::effekte::presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Preset") as u8
}

/// Vocals-Spur 5 mit dem Take, Spur 16 Steps bei 120 BPM (ein Durchlauf = 2 s), Spurpegel `pegel`, Kette `kette`.
fn aufbau(take: &Arc<Klang>, pegel: f32, kette: &[(&str, f32)]) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::Tempo(120.0)).ok();
    st.senden(Befehl::Step {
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
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    st.senden(Befehl::Take {
        teil: 0,
        spur: 5,
        klang: Some(take.clone()),
    })
    .ok();
    st.senden(Befehl::Lautstaerke {
        teil: None,
        spur: 5,
        wert: pegel,
    })
    .ok();
    let mut plaetze = [(None, 1.0); 3];
    for (i, (n, menge)) in kette.iter().enumerate() {
        plaetze[i] = (Some(preset(n)), *menge);
    }
    st.senden(Befehl::Kette {
        teil: None,
        spur: 5,
        plaetze,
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

fn render(take: &Arc<Klang>, pegel: f32, kette: &[(&str, f32)], sekunden: f32) -> Vec<f32> {
    let (mut st, mut m) = aufbau(take, pegel, kette);
    st.senden(Befehl::Start).ok();
    laufen(&mut m, (sekunden * RATE as f32) as usize, 512)
}

fn rms_db(d: &[f32]) -> f32 {
    let e = d.iter().map(|x| x * x).sum::<f32>() / d.len().max(1) as f32;
    10.0 * e.max(1e-20).log10()
}
fn spitze(d: &[f32]) -> f32 {
    d.iter().fold(0.0f32, |m, x| m.max(x.abs()))
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn jedes_vocals_preset_pegel_bei_100_25_und_10_prozent_ohne_uebersteuern() {
    for (q, take) in stimmen() {
        let trocken = rms_db(&render(&take, 1.0, &[], 4.0));
        for p in VOCALS {
            let voll = render(&take, 1.0, &[(p, 1.0)], 4.0);
            let db = rms_db(&voll);
            eprintln!(
                "{q:14} {p:11} {:+5.1} dB zum trockenen, Spitze {:.2}",
                db - trocken,
                spitze(&voll)
            );
            assert!(
                (-12.0..=6.0).contains(&(db - trocken)),
                "{q} {p}: {:+.1} dB",
                db - trocken
            );
            assert!(spitze(&voll) <= 1.0, "{q} {p}: übersteuert");
            assert!(voll.iter().all(|x| x.is_finite()));
            // Spurpegel 25 % und 10 % (die Oberfläche quadriert: 0,0625 und 0,01): leiser, nie lauter. Der Spurpegel sitzt
            // vor der Kette (wie bei jeder Spur): ein Kompressor drückt leise Eingänge weniger, darum gemessen statt
            // −24/−40 dB genau: 25 % zwischen −27 und −12 dB, 10 % zwischen −44 und −24 dB.
            let mut vorher = db;
            for (pegel, von, bis) in [(0.0625f32, -27.0f32, -12.0f32), (0.01, -44.0, -24.0)] {
                let leise = rms_db(&render(&take, pegel, &[(p, 1.0)], 4.0));
                eprintln!("{q:14} {p:11}   bei {pegel}: {:+5.1} dB", leise - db);
                assert!(leise < vorher, "{q} {p}: {pegel} nicht leiser");
                assert!(
                    (von..=bis).contains(&(leise - db)),
                    "{q} {p} bei {pegel}: {:+.1} dB",
                    leise - db
                );
                vorher = leise;
            }
        }
    }
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn menge_1_prozent_fast_unveraendert_und_still_rein_still_raus() {
    let (_, take) = stimmen().remove(0);
    let trocken = render(&take, 1.0, &[], 3.0);
    let still = als_take("still", RATE, vec![0.0; RATE as usize * 4]);
    for p in VOCALS {
        let wenig = render(&take, 1.0, &[(p, 0.01)], 3.0);
        let abweichung = wenig
            .iter()
            .zip(&trocken)
            .fold(0.0f32, |m, (a, b)| m.max((a - b).abs()));
        assert!(
            abweichung < 0.02 * spitze(&trocken),
            "{p}: 1 % weicht um {abweichung} ab"
        );
        assert!((rms_db(&wenig) - rms_db(&trocken)).abs() < 0.3, "{p}");
        let s = render(&still, 1.0, &[(p, 1.0)], 3.0);
        assert!(
            s.iter().all(|x| *x == 0.0),
            "{p}: still rein, aber nicht still raus"
        );
    }
}

/// Hoher und tiefer Teil (zwei Ein-Pol-Filter hintereinander, linker Kanal) je 10-ms-Abschnitt, als Energie.
fn abschnitte(d: &[f32], hz: f32) -> Vec<(f32, f32)> {
    let a = (-2.0 * std::f32::consts::PI * hz / RATE as f32).exp();
    let (mut t1, mut t2) = (0.0f32, 0.0f32);
    let n = RATE as usize / 100;
    d.as_chunks::<2>()
        .0
        .chunks(n)
        .map(|c| {
            let (mut h, mut t) = (0.0f32, 0.0f32);
            for f in c {
                t1 = f[0] + a * (t1 - f[0]);
                t2 = t1 + a * (t2 - t1);
                h += (f[0] - t2).powi(2);
                t += t2 * t2;
            }
            (h, t)
        })
        .collect()
}
fn db(e: f32) -> f32 {
    10.0 * e.max(1e-20).log10()
}

/// Stimm-Ton (220 Hz mit Obertönen bis 2,6 kHz, −12 dBFS) und alle 500 ms 100 ms „S“ (Rauschen über 5 kHz, −12 dBFS).
fn s_laute() -> Arc<Klang> {
    let n = 2 * RATE as usize;
    let mut zufall = 0x9E37_79B9u32;
    let mut tief = 0.0f32;
    let a = (-2.0 * std::f32::consts::PI * 5000.0 / RATE as f32).exp();
    let mut d = Vec::with_capacity(n * 2);
    for i in 0..n {
        let t = i as f32 / RATE as f32;
        let ton: f32 = (1..=12)
            .map(|k| (2.0 * std::f32::consts::PI * 220.0 * k as f32 * t).sin() / k as f32)
            .sum::<f32>()
            * 0.08;
        zufall ^= zufall << 13;
        zufall ^= zufall >> 17;
        zufall ^= zufall << 5;
        let r = zufall as f32 / u32::MAX as f32 * 2.0 - 1.0;
        tief = r + a * (tief - r);
        let s = if (i % (RATE as usize / 2)) < RATE as usize / 10 {
            (r - tief) * 0.5
        } else {
            0.0
        };
        d.push(ton + s);
        d.push(ton + s);
    }
    als_take("s-laute", RATE, d)
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn entzischen_senkt_zischlaute_und_laesst_die_tiefen() {
    // Eindeutiges Signal: Höhen über 6 kHz während der „S“ deutlich leiser, zwischen den „S“ und in den Tiefen fast gleich.
    let take = s_laute();
    let trocken = abschnitte(&render(&take, 1.0, &[], 2.0), 6000.0);
    let messen = |menge: f32| {
        let nass = abschnitte(&render(&take, 1.0, &[("De-Ess", menge)], 2.0), 6000.0);
        let (mut zh, mut zt, mut ruhig, mut tn, mut tt) = (0.0, 0.0, 0.0f32, 0.0, 0.0);
        for (k, ((h0, t0), (h1, t1))) in trocken.iter().zip(&nass).enumerate() {
            tt += t0;
            tn += t1;
            // 10-ms-Abschnitte: 1–9 liegen sicher im „S“, 15–45 sicher dazwischen.
            match k % 50 {
                1..=9 => {
                    zt += h0;
                    zh += h1;
                }
                // Zwischen den „S“ gibt es kaum Höhen (der Ton reicht bis 2,6 kHz): der Gesamtpegel zählt.
                15..=45 => ruhig = ruhig.max((db(h1 + t1) - db(h0 + t0)).abs()),
                _ => {}
            }
        }
        (db(zh) - db(zt), db(tn) - db(tt), ruhig)
    };
    let (zisch, tief, ruhig) = messen(1.0);
    eprintln!(
        "S-Laute: Zischlaute {zisch:+.1} dB, Tiefen {tief:+.2} dB, zwischen den S höchstens {ruhig:.2} dB"
    );
    assert!((-10.5..-6.0).contains(&zisch), "Zischlaute {zisch:+.1} dB");
    assert!(tief.abs() < 0.5, "Tiefen {tief:+.2} dB");
    assert!(ruhig < 0.3, "zwischen den S {ruhig:.2} dB");
    let (halb, _, _) = messen(0.5);
    assert!(halb < -2.0 && halb > zisch, "halbe Menge {halb:+.1} dB");
    // Sprache (Sprachausgabe): Höhen der Zischlaut-Abschnitte sinken, Tiefen bleiben. Wie stark, stellt Willi am Gerät mit
    // einer echten Stimme ein (Testanleitung).
    for (q, take) in stimmen().into_iter().take(2) {
        let t0 = abschnitte(&render(&take, 1.0, &[], 2.0), 6000.0);
        let t1 = abschnitte(&render(&take, 1.0, &[("De-Ess", 1.0)], 2.0), 6000.0);
        let (mut zh, mut zt, mut tn, mut tt) = (0.0, 0.0, 0.0, 0.0);
        for ((h0, l0), (h1, l1)) in t0.iter().zip(&t1) {
            tt += l0;
            tn += l1;
            if *l0 > 1e-3 && db(*h0) - db(*l0) > -12.0 {
                zt += h0;
                zh += h1;
            }
        }
        eprintln!(
            "{q}: Zischlaute {:+.1} dB, Tiefen {:+.2} dB",
            db(zh) - db(zt),
            db(tn) - db(tt)
        );
        assert!(db(zh) - db(zt) < -0.5, "{q}");
        assert!((db(tn) - db(tt)).abs() < 0.5, "{q}");
    }
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn vocals_effekte_im_dauerbetrieb_und_nach_stopp_still() {
    let (_, take) = stimmen().remove(1);
    let (mut st, mut m) = aufbau(
        &take,
        1.0,
        &[("Presence", 1.0), ("Double", 0.8), ("Echo Throw", 1.0)],
    );
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 20 * RATE as usize, 333);
    assert!(d.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
    st.senden(Befehl::Halt).ok();
    // Echo und Hall klingen nach dem Stopp aus; danach still.
    let _ = laufen(&mut m, 8 * RATE as usize, 512);
    assert!(
        laufen(&mut m, RATE as usize, 512)
            .iter()
            .all(|x| x.abs() < 1e-6)
    );
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn vocals_effekte_bitgleich_bei_jeder_blockgroesse() {
    let (_, take) = stimmen().remove(0);
    let kette = [("De-Ess", 1.0), ("Radio", 0.7), ("Double", 1.0)];
    let mit = |block: usize| {
        let (mut st, mut m) = aufbau(&take, 0.8, &kette);
        st.senden(Befehl::Start).ok();
        laufen(&mut m, 5 * RATE as usize, block)
    };
    let a = mit(512);
    for block in [37, 4096] {
        assert_eq!(mit(block), a, "Block {block}");
    }
    let hall = |block: usize| {
        let (mut st, mut m) = aufbau(
            &take,
            0.8,
            &[("Presence", 1.0), ("Echo Throw", 1.0), ("Reverb", 1.0)],
        );
        st.senden(Befehl::Start).ok();
        laufen(&mut m, 5 * RATE as usize, block)
    };
    let b = hall(512);
    assert_eq!(hall(37), b);
}

/// Last im schlimmsten Fall (Prompt T6): 16 Spuren laufen — 4 Vocals-Spuren mit je drei Effekten (VORNE, RADIO,
/// DOPPLER), 12 weitere mit Takes als Dauerklang und je drei Effekten. Misst, wie viel Echtzeit 10 s Audio kosten.
/// Nur im Release-Build aussagekräftig: `cargo test --release -p groovebox-engine --test vocals_fx -- --ignored --nocapture`.
#[test]
#[ignore]
fn last_16_spuren_davon_4_vocals_mit_effekten() {
    let st_ = stimmen();
    let (mut st, mut m) = neu(RATE);
    st.senden(Befehl::Tempo(120.0)).ok();
    for spur in 0..16 {
        let take = &st_[spur % st_.len()].1;
        st.senden(Befehl::Step {
            teil: 0,
            spur,
            index: 0,
            step: Some(Step {
                toene: 60.into(),
                laenge: 0,
                velo: 127,
                chance: 100,
                ..Default::default()
            }),
        })
        .ok();
        st.senden(Befehl::Take {
            teil: 0,
            spur,
            klang: Some(take.clone()),
        })
        .ok();
        let kette = if spur < 4 {
            ["Presence", "Radio", "Double"]
        } else {
            ["De-Ess", "Double", "Reverb"]
        };
        st.senden(Befehl::Kette {
            teil: None,
            spur,
            plaetze: kette.map(|n| (Some(preset(n)), 1.0)),
        })
        .ok();
    }
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let t = std::time::Instant::now();
    let d = laufen(&mut m, 10 * RATE as usize, 128);
    let s = t.elapsed().as_secs_f64();
    println!(
        "16 Spuren (4 Vocals) mit je 3 Effekten, Puffer 128: 10 s Audio in {:.3} s = {:.1} % Echtzeit, {} Stimmen",
        s,
        s / 10.0 * 100.0,
        m.klingend()
    );
    assert!(d.iter().all(|x| x.is_finite()));
}
