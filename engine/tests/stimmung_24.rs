//! Hotfix B42 (H2) · FORMEN › SAMPLE › STIMMUNG ±24. Die Oberfläche rechnet STIMMUNG auf den Ton (`spurTon` in
//! musik.ts), der Motor spielt einen Schlag dann mit 2^((Ton − 60) / 12). Gemessen mit echten Klängen der Bibliothek
//! (Regel K1/K2): Kick, Snare, Hi-Hat bei Ton 60 ± 24, Bass bei seinem Ton 33 ± 24 — Pegel je Halbton ohne Sprung, Master-
//! und Spurpegel 100/25/10 %, Dauerbetrieb über die Puffergröße, Stopp = still, und die Abweichung vom idealen
//! (bandbegrenzten) Umrechnen je Halbton ohne Bruch.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::stimme::Anschlag;

const RATE: u32 = 48_000;
const KICK: &str = "fischer-tr808-kit/r808-kick";
const SNARE: &str = "fischer-tr808-kit/r808-snare";
const HAT: &str = "fischer-tr808-kit/r808-hat-closed";
const BASS: &str = "fp-lately-bass";
/// Ton eines Schlags ohne STIMMUNG (musik.ts `ton`: Drum- und FX-Teile klingen auf 60).
const SCHLAG: i32 = 60;
/// Ton der Werks-Bassnote A2 (45) auf einem Bass-Klang: eine Oktave tiefer (musik.ts `ton`, P-12).
const BASS_TON: i32 = 33;

fn klaenge() -> HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = [KICK, SNARE, HAT, BASS]
        .iter()
        .map(|s| s.to_string())
        .collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

fn motor_mit(k: &Arc<Klang>) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(k.clone()),
    })
    .ok();
    (st, m)
}

fn note(st: &mut Steuerung, ton: i32, dauer: Option<u64>) {
    st.senden(Befehl::NoteAn {
        a: Anschlag {
            spur: 0,
            ton: ton.clamp(0, 127) as u8,
            velo: 100,
            dauer,
        },
        gleiten_s: 0.0,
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

/// Ein Schlag bzw. eine Bassnote (½ s) auf Ton `ton`, `frames` lang, mit Spur- und Masterpegel.
fn hoeren(k: &Arc<Klang>, ton: i32, frames: usize, spur: f32, master: f32) -> Vec<f32> {
    let (mut st, mut m) = motor_mit(k);
    st.senden(Befehl::Lautstaerke {
        teil: None,
        spur: 0,
        wert: spur,
    })
    .ok();
    st.senden(Befehl::Master(master)).ok();
    note(&mut st, ton, if k.perkussiv { None } else { Some(24_000) });
    laufen(&mut m, frames)
}

fn effektiv(d: &[f32]) -> f32 {
    (d.iter().map(|x| x * x).sum::<f32>() / d.len().max(1) as f32).sqrt()
}

fn spitze(d: &[f32]) -> f32 {
    d.iter().fold(0.0f32, |a, &b| a.max(b.abs()))
}

fn db(a: f32, b: f32) -> f32 {
    20.0 * (a / b).log10()
}

/// Grundton eines Klangs auf der Spur und die Töne bei STIMMUNG −24 … +24.
fn toene(id: &str) -> (i32, std::ops::RangeInclusive<i32>) {
    let g = if id == BASS { BASS_TON } else { SCHLAG };
    (g, g - 24..=g + 24)
}

#[test]
fn stimmung_24_pegel_je_halbton_ohne_sprung_und_ohne_uebersteuern() {
    let k = klaenge();
    for id in [KICK, SNARE, HAT, BASS] {
        let (g, bereich) = toene(id);
        // Lautheit = Effektivwert der ersten 10 ms (die Hi-Hat ist bei +24 nach gut 30 ms vorbei; ihre Spitze schwankt
        // bei starker Spiegelung je Halbton um ±2 dB wie ein Rauschwert und taugt nicht als Lautheit).
        let laut = |d: &[f32]| effektiv(&d[..RATE as usize / 100 * 2]);
        let mitte = laut(&hoeren(&k[id], g, RATE as usize, 1.0, 1.0));
        let mut vorher: Option<f32> = None;
        let mut zeile = Vec::new();
        for t in bereich {
            let d = hoeren(&k[id], t, RATE as usize, 1.0, 1.0);
            assert!(d.iter().all(|x| x.is_finite()), "{id} Ton {t}: endlich");
            let p = spitze(&d);
            assert!(p > 1e-3, "{id} Ton {t}: hörbar ({p})");
            assert!(p <= 1.0, "{id} Ton {t}: übersteuert nicht ({p})");
            let l = laut(&d);
            // Gegen den Grundton: höchstens 12 dB leiser, nie mehr als 6 dB lauter.
            let zu_mitte = db(l, mitte);
            assert!(
                (-12.0..=6.0).contains(&zu_mitte),
                "{id} Ton {t}: {zu_mitte:.1} dB zum Grundton"
            );
            // Kein Pegelsprung zwischen zwei Nachbar-Halbtönen.
            if let Some(v) = vorher {
                let s = db(l, v).abs();
                assert!(s < 3.0, "{id} Ton {} → {t}: Sprung {s:.1} dB", t - 1);
            }
            vorher = Some(l);
            zeile.push(format!("{:+}:{zu_mitte:+.1}", t - g));
        }
        println!("{id}: {}", zeile.join(" · "));
    }
}

#[test]
fn stimmung_24_master_und_spurpegel_100_25_10_wirken_wie_bei_stimmung_0() {
    let k = klaenge();
    for id in [KICK, HAT, BASS] {
        let (g, _) = toene(id);
        for t in [g - 24, g, g + 24] {
            let voll = spitze(&hoeren(&k[id], t, RATE as usize / 2, 1.0, 1.0));
            for p in [0.25f32, 0.10] {
                let spur = spitze(&hoeren(&k[id], t, RATE as usize / 2, p, 1.0));
                let master = spitze(&hoeren(&k[id], t, RATE as usize / 2, 1.0, p));
                // Leiser in derselben Ordnung wie der Pegel, nie lauter; 0 = still.
                assert!(spur < voll * 0.8 && spur > 0.0, "{id} Ton {t}: Spur {p}");
                assert!(
                    master < voll * 0.8 && master > 0.0,
                    "{id} Ton {t}: Master {p}"
                );
            }
            assert_eq!(
                spitze(&hoeren(&k[id], t, RATE as usize / 4, 0.0, 1.0)),
                0.0,
                "{id} Ton {t}: Spur 0 still"
            );
            assert_eq!(
                spitze(&hoeren(&k[id], t, RATE as usize / 4, 1.0, 0.0)),
                0.0,
                "{id} Ton {t}: Master 0 still"
            );
        }
    }
}

#[test]
fn stimmung_24_dauerbetrieb_und_stopp_still() {
    let k = klaenge();
    for id in [HAT, BASS] {
        let (g, _) = toene(id);
        for t in [g - 24, g + 24] {
            let (mut st, mut m) = motor_mit(&k[id]);
            // 10 s lang alle 1/8 s ein neuer Ton (weit mehr Anschläge, als die Warteschlange fasst).
            let mut alles = Vec::new();
            for _ in 0..80 {
                note(&mut st, t, if k[id].perkussiv { None } else { Some(3_000) });
                alles.extend(laufen(&mut m, RATE as usize / 8));
            }
            assert!(
                alles.iter().all(|x| x.is_finite() && x.abs() <= 1.0),
                "{id} Ton {t}: Dauerbetrieb"
            );
            assert!(
                spitze(&alles[alles.len() - RATE as usize / 4..]) > 1e-3,
                "{id} Ton {t}: spielt am Ende noch"
            );
            st.senden(Befehl::Stopp).ok();
            laufen(&mut m, RATE as usize);
            assert!(
                spitze(&laufen(&mut m, RATE as usize / 2)) < 1e-4,
                "{id} Ton {t}: nach Stopp still"
            );
        }
    }
}

/// Bandbegrenzt umgerechnet (gefensterter Sinc, Kaiser-artig über Blackman), linker Kanal einer Zone, ab Frame 0 mit
/// Schrittweite `r` Quell-Frames je Ausgabe-Frame. Die Grenzfrequenz folgt `r`, damit nichts gespiegelt wird.
fn ideal(z: &motor::bibliothek::Zone, r: f64, n: usize) -> Vec<f64> {
    let fc = 0.5 * (1.0 / r).min(1.0);
    let breite = (32.0 * r.max(1.0)).ceil() as i64;
    let x = |i: i64| {
        if i < 0 || i as usize >= z.frames() {
            0.0
        } else {
            z.wert(i as usize, 0) as f64
        }
    };
    (0..n)
        .map(|j| {
            let ort = j as f64 * r;
            let mitte = ort.floor() as i64;
            let mut s = 0.0;
            for i in mitte - breite..=mitte + breite {
                let d = ort - i as f64;
                let w = d / breite as f64;
                if w.abs() >= 1.0 {
                    continue;
                }
                let fenster = 0.42
                    + 0.5 * (std::f64::consts::PI * w).cos()
                    + 0.08 * (2.0 * std::f64::consts::PI * w).cos();
                let sinc = if d == 0.0 {
                    2.0 * fc
                } else {
                    (std::f64::consts::PI * 2.0 * fc * d).sin() / (std::f64::consts::PI * d)
                };
                s += x(i) * sinc * fenster;
            }
            s
        })
        .collect()
}

/// Abweichung des Motors vom idealen Umrechnen in dB (Fehlerenergie zu Signalenergie, Pegel angeglichen).
fn abweichung(k: &Arc<Klang>, ton: i32, n: usize) -> f64 {
    let z = &k.zonen[k.zone_fuer(ton as u8).expect("Zone")];
    let r = z.rate as f64 / RATE as f64 * 2f64.powf((ton - z.midi as i32) as f64 / 12.0);
    let r = if k.perkussiv {
        z.rate as f64 / RATE as f64 * 2f64.powf((ton - 60) as f64 / 12.0)
    } else {
        r
    };
    // Nur solange die Quelle läuft (minus Filterbreite): am Dateiende endet die Stimme, das misst nicht die Spiegelung.
    let n = n.min(((z.frames() as f64 / r) as usize).saturating_sub(64));
    let ref_ = ideal(z, r, n);
    let o: Vec<f64> = hoeren(k, ton, n, 1.0, 1.0)
        .chunks(2)
        .map(|f| f[0] as f64)
        .collect();
    let g = o.iter().zip(&ref_).map(|(a, b)| a * b).sum::<f64>()
        / ref_.iter().map(|b| b * b).sum::<f64>();
    let fehler: f64 = o.iter().zip(&ref_).map(|(a, b)| (a - g * b).powi(2)).sum();
    let signal: f64 = o.iter().map(|a| a * a).sum();
    10.0 * (fehler / signal).log10()
}

#[test]
fn stimmung_24_spiegelung_waechst_stetig_ohne_bruch() {
    let k = klaenge();
    for id in [KICK, SNARE, HAT] {
        let mut zeile = Vec::new();
        let mut vorher: Option<f64> = None;
        for t in SCHLAG..=SCHLAG + 24 {
            let a = abweichung(&k[id], t, 4_800);
            assert!(a.is_finite(), "{id} Ton {t}");
            // Kein Bruch: von Halbton zu Halbton höchstens 6 dB mehr Abweichung.
            if let Some(v) = vorher {
                assert!(a - v < 6.0, "{id} Ton {} → {t}: {v:.1} → {a:.1} dB", t - 1);
            }
            vorher = Some(a);
            zeile.push(format!("{:+}:{a:.1}", t - SCHLAG));
        }
        println!(
            "{id} Abweichung vom idealen Umrechnen: {}",
            zeile.join(" · ")
        );
    }
}
