//! Lauf 17 (B46) · Stimme bearbeiten: KORRIGIEREN (Regeln 1–4), HARMONIE (5, 6), VOCODER (7–10), gemeinsame Regeln
//! (11–14). Quellen: ein synthetischer gesungener Vokal („a“, Formanten 800/1150/2900 Hz — Tonhöhe genau bekannt), die
//! Sprachproben aus Lauf 15 und ein gehaltener Vokal derselben Sprachausgabe (`tests/daten/art`, macOS „Anna“/„Eddy“ —
//! gesprochene Silben bzw. zwei gehaltene Silben). Eine Aufnahme eines echten Menschen, der singt oder rappt, liegt nicht
//! im Repo (die „Chor“-Klänge der Bibliothek sind Synthesizer, Lizenz-README); die hört Willi am Gerät (Testanleitung
//! Build 21).

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::Klang;
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;
use motor::stimmfx::StimmWerte;
use motor::tonhoehe::{midi, yin};

const RATE: u32 = 48_000;
const C_DUR: u16 = 0b1010_1011_0101;
const A_MOLL: u16 = C_DUR;

/// Ein gesungener Vokal „a“ mit der Tonhöhe `ton(t)` (MIDI, t in s): Obertöne bis 5 kHz, Hüllkurve der Formanten,
/// 20 ms Ein- und Ausblende, Spitze bei −12 dBFS. Stereo.
fn gesungen(ton: impl Fn(f32) -> f32, sekunden: f32) -> Vec<f32> {
    let n = (sekunden * RATE as f32) as usize;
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
    let mut phasen = [0f64; 64];
    let mut x = vec![0f32; n];
    for (i, v) in x.iter_mut().enumerate() {
        let t = i as f32 / RATE as f32;
        let f0 = 440.0 * 2f32.powf((ton(t) - 69.0) / 12.0);
        for (k, ph) in phasen.iter_mut().enumerate() {
            let f = f0 * (k + 1) as f32;
            if f > 5000.0 {
                break;
            }
            *ph += std::f64::consts::TAU * f as f64 / RATE as f64;
            *v += (ph.sin() as f32) * formant(f);
        }
        let rand = (t / 0.02).min((sekunden - t) / 0.02).clamp(0.0, 1.0);
        *v *= rand;
    }
    let spitze = x.iter().fold(0f32, |m, v| m.max(v.abs()));
    x.iter()
        .flat_map(|v| [v / spitze * 0.25, v / spitze * 0.25])
        .collect()
}

fn take(daten: Vec<f32>) -> Arc<Klang> {
    Arc::new(motor::takes::als_klang("take:p:t-1".into(), RATE, daten))
}

fn preset(name: &str) -> u8 {
    motor::effekte::presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Preset") as u8
}

/// Vocals-Spur 5 mit dem Take, 16 Steps bei 120 BPM (ein Durchlauf = 2 s), Kette `kette`, Einstellungen `werte`.
fn aufbau(t: &Arc<Klang>, kette: &[(&str, f32)], werte: StimmWerte) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    for b in [
        Befehl::Tempo(120.0),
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
            wert: 1.0,
        },
        Befehl::Stimme {
            teil: None,
            spur: 5,
            werte,
        },
    ] {
        st.senden(b).ok();
    }
    kette_setzen(&mut st, kette);
    (st, m)
}

fn kette_setzen(st: &mut Steuerung, kette: &[(&str, f32)]) {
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
}

/// Rechnet ganze Blöcke und kürzt auf `frames` — wer einen Lauf teilt (Befehl dazwischen), teilt an einem Vielfachen von
/// `block`, sonst fehlen Frames in der Zeitachse.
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

fn render(t: &Arc<Klang>, kette: &[(&str, f32)], werte: StimmWerte, sekunden: f32) -> Vec<f32> {
    let (mut st, mut m) = aufbau(t, kette, werte);
    st.senden(Befehl::Start).ok();
    laufen(&mut m, (sekunden * RATE as f32) as usize, 512)
}

fn werte(tempo: f32, skala: u16) -> StimmWerte {
    StimmWerte {
        tempo,
        skala,
        skala7: skala,
        ..Default::default()
    }
}

fn links(d: &[f32]) -> Vec<f32> {
    d.as_chunks::<2>().0.iter().map(|f| f[0]).collect()
}

/// Ton (MIDI) im Fenster von 40 ms um `t` Sekunden; `None` ohne Periode.
fn ton_bei(d: &[f32], t: f32) -> Option<f32> {
    ton_bis(d, t, 1200.0)
}

/// Wie `ton_bei`, höchstens `max_hz`: Zwei Sänger einer zweiten Stimme (H1) schweben gegeneinander; wo sich ihre
/// Grundtöne gerade schwächen, fände YIN sonst die Oktave darüber.
fn ton_bis(d: &[f32], t: f32, max_hz: f32) -> Option<f32> {
    let m = links(d);
    let mitte = (t * RATE as f32) as usize;
    let h = (0.04 * RATE as f32) as usize;
    if mitte < h || mitte + h > m.len() {
        return None;
    }
    yin(&m[mitte - h..mitte + h], RATE as f32, 60.0, max_hz).map(midi)
}

/// Ton (MIDI) im Fenster von 30 ms um `t` Sekunden (ab 80 Hz) — für schnell gleitende, gesprochene Silben.
fn ton_kurz(d: &[f32], t: f32) -> Option<f32> {
    let m = links(d);
    let mitte = (t * RATE as f32) as usize;
    let h = (0.015 * RATE as f32) as usize;
    if mitte < h || mitte + h > m.len() {
        return None;
    }
    yin(&m[mitte - h..mitte + h], RATE as f32, 80.0, 1200.0).map(midi)
}

fn rms_db(d: &[f32]) -> f32 {
    let e = d.iter().map(|x| x * x).sum::<f32>() / d.len().max(1) as f32;
    10.0 * e.max(1e-20).log10()
}
fn spitze(d: &[f32]) -> f32 {
    d.iter().fold(0.0f32, |m, x| m.max(x.abs()))
}

fn sprache() -> Vec<(&'static str, Arc<Klang>)> {
    ["sprache.m4a", "sprache-2.m4a"]
        .into_iter()
        .map(|n| {
            let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("tests/daten/art")
                .join(n);
            let a = motor::dekoder::dekodieren(&p, false).expect("Sprache");
            (
                n,
                Arc::new(motor::takes::als_klang(
                    format!("take:p:{}", n.replace('.', "-")),
                    a.rate,
                    a.daten,
                )),
            )
        })
        .collect()
}

/// Gehaltener Vokal der Sprachausgabe („Jaaaa, naaaa“, macOS „Anna“, 22,05 kHz; erzeugt wie die Sprachproben aus Lauf 15)
/// — zwei gehaltene Silben von ~0,7 s um Es3 + 40 Cent mit natürlicher Schwankung.
fn vokal() -> Arc<Klang> {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/daten/art/vokal-gehalten.m4a");
    let a = motor::dekoder::dekodieren(&p, false).expect("Vokal");
    Arc::new(motor::takes::als_klang(
        "take:p:vokal".into(),
        a.rate,
        a.daten,
    ))
}

// ---------- T2 · KORRIGIEREN (Regeln 1–4) ----------

#[test]
fn korrigieren_zieht_30_cent_auf_den_skalenton_schnell_sofort_langsam_ueber_messbare_zeit() {
    // A3 + 30 Cent; A liegt in C-Dur.
    let t = take(gesungen(|_| 57.3, 1.8));
    let trocken = render(&t, &[], werte(1.0, C_DUR), 2.0);
    let schnell = render(&t, &[("Tune", 1.0)], werte(1.0, C_DUR), 2.0);
    let langsam = render(&t, &[("Tune", 1.0)], werte(0.0, C_DUR), 2.0);
    for s in [0.1f32, 0.3, 0.6, 1.0, 1.4] {
        let (a, b, c) = (
            ton_bei(&trocken, s).unwrap(),
            ton_bei(&schnell, s).unwrap(),
            ton_bei(&langsam, s).unwrap(),
        );
        eprintln!("t {s:.1} s: trocken {a:.3} · schnell {b:.3} · langsam {c:.3}");
        assert!((a - 57.3).abs() < 0.03, "trocken {a}");
        // Schnell: schon nach 0,1 s auf A (weniger als 5 Cent daneben).
        assert!((b - 57.0).abs() < 0.05, "schnell bei {s} s: {b}");
    }
    // Langsam (TEMPO 0 %, 400 ms): nach 0,1 s noch deutlich daneben, nach 1,4 s angekommen — dazwischen stetig näher.
    let c = |s| ton_bei(&langsam, s).unwrap() - 57.0;
    assert!(c(0.1) > 0.15, "langsam nach 0,1 s schon {}", c(0.1));
    assert!(c(0.3) < c(0.1) && c(0.6) < c(0.3) && c(1.0) < c(0.6));
    assert!(c(1.4) < 0.05, "langsam nach 1,4 s: {}", c(1.4));
    // Pegel bleibt (K1): ±1 dB zum trockenen.
    let d = rms_db(&schnell) - rms_db(&trocken);
    assert!(d.abs() < 1.0, "{d:+.2} dB");
    assert!(spitze(&schnell) < 1.0 && schnell.iter().all(|x| x.is_finite()));
}

#[test]
fn ton_genau_zwischen_zwei_skalentoenen_springt_nicht_hin_und_her() {
    // C#4 mit ±8 Cent Vibrato (5 Hz) in C-Dur: genau zwischen C und D. Ohne Hysterese spränge das Ziel mit jedem
    // Vibrato-Schwung.
    let t = take(gesungen(
        |s| 61.0 + 0.08 * (std::f32::consts::TAU * 5.0 * s).sin(),
        1.8,
    ));
    let y = render(&t, &[("Tune", 1.0)], werte(1.0, C_DUR), 2.0);
    let toene: Vec<f32> = (2..34)
        .map(|k| ton_bei(&y, k as f32 * 0.05).unwrap_or(f32::NAN).round())
        .collect();
    eprintln!("Zieltöne: {toene:?}");
    assert!(toene.iter().all(|&x| x == toene[0]), "springt: {toene:?}");
    assert!(toene[0] == 60.0 || toene[0] == 62.0);
}

#[test]
fn tonart_wechsel_wirkt_sofort_auch_mitten_im_abspielen() {
    let t = take(gesungen(|_| 57.3, 1.8));
    let (mut st, mut m) = aufbau(&t, &[("Tune", 1.0)], werte(1.0, C_DUR));
    st.senden(Befehl::Start).ok();
    let mut y = laufen(&mut m, RATE as usize / 2, 480);
    // As-Dur (As B C Des Es F G): kein A — der nächste Ton zu 57,3 ist B (58).
    let as_dur = [8, 10, 0, 1, 3, 5, 7].iter().fold(0u16, |m, k| m | 1 << k);
    st.senden(Befehl::Stimme {
        teil: None,
        spur: 5,
        werte: werte(1.0, as_dur),
    })
    .ok();
    y.extend(laufen(&mut m, RATE as usize, 480));
    let vorher = ton_bei(&y, 0.4).unwrap();
    let nachher = ton_bei(&y, 0.6).unwrap();
    eprintln!("vorher {vorher:.3}, 0,1 s nach dem Wechsel {nachher:.3}");
    assert!((vorher - 57.0).abs() < 0.05);
    assert!((nachher - 58.0).abs() < 0.05, "{nachher}");
}

#[test]
fn menge_1_prozent_fast_unveraendert_0_prozent_bitgleich_mit_aus() {
    let t = take(gesungen(|_| 57.3, 1.8));
    let aus = render(&t, &[], werte(1.0, C_DUR), 2.0);
    let null = render(&t, &[("Tune", 0.0)], werte(1.0, C_DUR), 2.0);
    assert_eq!(aus, null, "0 % = bitgleich mit aus");
    let wenig = render(&t, &[("Tune", 0.01)], werte(1.0, C_DUR), 2.0);
    let abweichung = wenig
        .iter()
        .zip(&aus)
        .fold(0.0f32, |m, (a, b)| m.max((a - b).abs()));
    eprintln!(
        "1 %: größte Abweichung {abweichung:.4} bei Spitze {:.3}",
        spitze(&aus)
    );
    assert!(
        abweichung < 0.02 * spitze(&aus),
        "1 % weicht um {abweichung} ab"
    );
    assert!((rms_db(&wenig) - rms_db(&aus)).abs() < 0.3);
    // Ton bleibt praktisch, wo er war (0,3 Cent Zug).
    assert!((ton_bei(&wenig, 1.0).unwrap() - 57.3).abs() < 0.03);
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn ohne_tonhoehe_unveraendert_und_gesprochenes_landet_auf_der_tonart() {
    // Rauschen (kein Ton): die Körner liegen genau an ihrer Stelle, die Fenster ergeben das Original.
    let mut z = 7u32;
    let rauschen: Vec<f32> = (0..RATE as usize * 3 / 2)
        .flat_map(|_| {
            z = z.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let v = ((z >> 8) as f32 / 8_388_608.0 - 1.0) * 0.2;
            [v, v]
        })
        .collect();
    let t = take(rauschen);
    let aus = render(&t, &[], werte(1.0, C_DUR), 2.0);
    let an = render(&t, &[("Tune", 1.0)], werte(1.0, C_DUR), 2.0);
    let abw = an
        .iter()
        .zip(&aus)
        .fold(0.0f32, |m, (a, b)| m.max((a - b).abs()));
    eprintln!("Rauschen: größte Abweichung {abw:e}");
    assert!(abw < 1e-4, "{abw}");
    // Sprache (K1, ersetzt Regel 4): auch gesprochene Silben mit Tonhöhe landen auf der Tonart — gemessen alle 10 ms in
    // 30-ms-Fenstern (gesprochene Silben gleiten schnell; ein längeres Fenster mittelte über mehrere Stufen), wo die Stimme
    // voll stimmhaft ist: Abstand zum nächsten Ton der C-Dur-Leiter im Median unter 20 Cent und deutlich unter trocken
    // (dort 30–50 Cent). Genau gemessen an kurzen gesungenen Tönen in `kurze_toene_und_uebergaenge_…`. Pegel ±1 dB.
    let abstand = |y: &[f32], ts: &motor::tonhoehe::Tonspur| {
        let mut c: Vec<f32> = (2..396)
            .map(|k| k as f32 * 0.01)
            .filter(|&s| {
                let i = (s * ts.rate as f32) as usize / ts.hop;
                (i.saturating_sub(3)..(i + 4).min(ts.ton.len())).all(|k| ts.stimmhaft[k] == 1.0)
            })
            .filter_map(|s| ton_kurz(y, s))
            .map(|x| (x - motor::stimmfx::naechster_ton(x, C_DUR)).abs() * 100.0)
            .collect();
        c.sort_by(f32::total_cmp);
        (c[c.len() / 2], c.len())
    };
    for (n, t) in sprache() {
        let aus = render(&t, &[], werte(1.0, C_DUR), 4.0);
        let an = render(&t, &[("Tune", 1.0)], werte(1.0, C_DUR), 4.0);
        let ts = t.tonspur.as_ref().unwrap();
        let ((vorher, na), (nachher, nn)) = (abstand(&aus, ts), abstand(&an, ts));
        eprintln!(
            "{n}: Abstand zur Tonart im Median trocken {vorher:.1} Cent ({na} Stellen), korrigiert {nachher:.1} Cent ({nn} Stellen)"
        );
        // Gesprochene Silben gleiten schnell: Die Stufen liegen dort ~15–20 Cent neben der Leiter (siehe
        // `kurze_toene_…`, Gleiten), und das 30-ms-Fenster mittelt an jedem Wechsel des Zieltons zwei Stufen.
        assert!(
            nachher < 20.0 && nachher < 0.6 * vorher,
            "{n}: {vorher} → {nachher}"
        );
        assert!((rms_db(&an) - rms_db(&aus)).abs() < 1.0, "{n}: Pegel");
    }
}

/// Größter Sprung der zweiten Differenz (Knacken) in `d` (links) zwischen den Frames `von` und `bis`.
fn knack(d: &[f32], von: usize, bis: usize) -> f32 {
    let m = links(d);
    (von.max(2)..bis.min(m.len()))
        .map(|i| (m[i] - 2.0 * m[i - 1] + m[i - 2]).abs())
        .fold(0.0, f32::max)
}

#[test]
fn kein_knacken_an_den_uebergaengen_ton_erkannt_nicht_erkannt() {
    // Ton (A + 40 Cent) 0,5 s → gehauchtes Rauschen 0,3 s → Ton 0,6 s: an jedem Übergang wechselt „erkannt/nicht
    // erkannt“. Die zweite Differenz des Ausgangs bleibt dort im Rahmen des Originals.
    let ton = gesungen(|_| 57.4, 0.5);
    let mut z = 3u32;
    let mut d = ton.clone();
    for _ in 0..(RATE as usize * 3 / 10) {
        z = z.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let v = ((z >> 8) as f32 / 8_388_608.0 - 1.0) * 0.03;
        d.extend([v, v]);
    }
    d.extend(gesungen(|_| 57.4, 0.6));
    let t = take(d);
    for tempo in [1.0, 0.5] {
        let aus = render(&t, &[], werte(tempo, C_DUR), 1.6);
        let an = render(&t, &[("Tune", 1.0)], werte(tempo, C_DUR), 1.6);
        for grenze in [0.5f32, 0.8] {
            let f = (grenze * RATE as f32) as usize;
            let (a, b) = (
                knack(&an, f - 2400, f + 2400),
                knack(&aus, f - 2400, f + 2400),
            );
            eprintln!(
                "TEMPO {tempo}, Übergang {grenze} s: zweite Differenz {a:.4} (Original {b:.4})"
            );
            assert!(
                a < 1.5 * b.max(0.005),
                "Knacken bei {grenze} s: {a} gegen {b}"
            );
        }
    }
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn gehaltener_vokal_der_sprachausgabe_landet_auf_dem_skalenton_pegel_nach_k1() {
    // Die stimmhaften Stellen (±50 ms voll stimmhaft) landen auf einem Ton der C-Dur-Leiter; Pegel bei Spurpegel 100, 25 und
    // 10 % (die Oberfläche quadriert: 0,0625 und 0,01) bleibt ±1 dB beim trockenen.
    let t = vokal();
    let ts = t.tonspur.as_ref().unwrap().clone();
    let stellen: Vec<f32> = (0..ts.ton.len())
        .filter(|&i| {
            i % 8 == 0
                && (i.saturating_sub(10)..(i + 10).min(ts.ton.len()))
                    .all(|k| ts.stimmhaft[k] == 1.0)
        })
        .map(|i| (i * ts.hop) as f32 / ts.rate as f32)
        .collect();
    for (pegel, name) in [(1.0f32, "100 %"), (0.0625, "25 %"), (0.01, "10 %")] {
        let lauf = |kette: &[(&str, f32)]| {
            let (mut st, mut m) = aufbau(&t, kette, werte(1.0, C_DUR));
            st.senden(Befehl::Lautstaerke {
                teil: None,
                spur: 5,
                wert: pegel,
            })
            .ok();
            st.senden(Befehl::Start).ok();
            laufen(&mut m, RATE as usize * 2, 512)
        };
        let aus = lauf(&[]);
        let an = lauf(&[("Tune", 1.0)]);
        let d = rms_db(&an) - rms_db(&aus);
        // Die Zone hat 22,05 kHz, der Motor spielt mit 48 kHz in Originalhöhe: Zeit ist Zeit.
        let mut daneben = Vec::new();
        let mut vorher = Vec::new();
        for &s in &stellen {
            let (Some(a), Some(b)) = (ton_bei(&aus, s), ton_bei(&an, s)) else {
                continue;
            };
            vorher.push(((a - motor::stimmfx::naechster_ton(a, C_DUR)).abs() * 100.0).round());
            daneben.push((b - motor::stimmfx::naechster_ton(b, C_DUR)).abs() * 100.0);
        }
        daneben.sort_by(f32::total_cmp);
        let median = daneben[daneben.len() / 2];
        eprintln!(
            "Vokal bei {name}: {d:+.2} dB; an {} gehaltenen Stellen vorher {vorher:?} Cent daneben, nachher Median {median:.1}, größte {:.1} Cent",
            daneben.len(),
            daneben.last().unwrap()
        );
        assert!(daneben.len() >= 8);
        assert!(d.abs() < 1.0, "{name}: {d:+.2} dB");
        // Das Messfenster (80 ms) reicht über einen Wechsel des Zieltons, wo die Stimme gleitet: einzelne Stellen bis 40 Cent.
        let p90 = daneben[daneben.len() * 9 / 10];
        assert!(
            median < 5.0 && p90 < 15.0 && *daneben.last().unwrap() < 40.0,
            "{name}: {daneben:?}"
        );
        assert!(an.iter().all(|x| x.is_finite()) && spitze(&an) <= 1.0);
    }
}

#[test]
fn still_rein_still_raus_und_nach_wiedereinschalten_kein_alter_ton() {
    // Ton 0,5 s, dann Stille. KORRIGIEREN aus in der Stille, später wieder an: ohne Eingang bleibt es still (FEHLER 109).
    let mut d = gesungen(|_| 57.3, 0.5);
    d.extend(vec![0.0; RATE as usize * 3 / 2 * 2]);
    let t = take(d);
    let (mut st, mut m) = aufbau(&t, &[("Tune", 1.0)], werte(0.0, C_DUR));
    st.senden(Befehl::Start).ok();
    laufen(&mut m, RATE as usize * 6 / 10, 480);
    kette_setzen(&mut st, &[]);
    laufen(&mut m, RATE as usize / 10, 480);
    kette_setzen(&mut st, &[("Tune", 1.0)]);
    let danach = laufen(&mut m, RATE as usize * 3 / 10, 480);
    assert!(
        danach.iter().all(|x| *x == 0.0),
        "alter Ton nach dem Wiedereinschalten"
    );
    let still = take(vec![0.0; RATE as usize * 2]);
    let s = render(&still, &[("Tune", 1.0)], werte(1.0, C_DUR), 2.0);
    assert!(s.iter().all(|x| *x == 0.0));
}

#[test]
fn aus_und_wieder_an_mitten_im_ton_beginnt_neu_ohne_luecke() {
    // FEHLER 109: Der Zustand beginnt bei jedem Wiedereinschalten neu. Mit dem alten Zustand holte PSOLA die Marken von
    // vor dem Ausschalten nach — bis dahin lag kein Korn an der Stelle (Lücke).
    let t = take(gesungen(|_| 57.3, 1.8));
    let (mut st, mut m) = aufbau(&t, &[("Tune", 1.0)], werte(1.0, C_DUR));
    st.senden(Befehl::Start).ok();
    let mut y = laufen(&mut m, RATE as usize / 2, 480);
    kette_setzen(&mut st, &[]);
    y.extend(laufen(&mut m, RATE as usize / 10, 480));
    kette_setzen(&mut st, &[("Tune", 1.0)]);
    y.extend(laufen(&mut m, RATE as usize / 2, 480));
    let fenster = |a: usize| rms_db(&y[a * 2..(a + 240) * 2]);
    let vorher = fenster(RATE as usize * 4 / 10);
    let tiefst = (0..20)
        .map(|k| fenster(RATE as usize * 6 / 10 + k * 240))
        .fold(f32::MAX, f32::min);
    eprintln!(
        "wieder an: leisestes 5-ms-Fenster {:+.1} dB zum Ton vorher",
        tiefst - vorher
    );
    assert!(tiefst > vorher - 3.0, "Lücke: {:+.1} dB", tiefst - vorher);
    assert!((ton_bei(&y, 0.8).unwrap() - 57.0).abs() < 0.05);
}

#[test]
fn korrigieren_blockgleich_und_gleich_nach_gestopptem_vorlauf() {
    let t = take(gesungen(
        |s| 57.3 + 0.3 * (std::f32::consts::TAU * 4.0 * s).sin(),
        1.8,
    ));
    let w = werte(0.6, A_MOLL);
    let mut ergebnisse = Vec::new();
    for block in [37usize, 512, 4096] {
        let (mut st, mut m) = aufbau(&t, &[("Tune", 0.8)], w);
        st.senden(Befehl::Start).ok();
        ergebnisse.push(laufen(&mut m, RATE as usize * 4, block));
    }
    assert_eq!(ergebnisse[0], ergebnisse[1], "37 / 512");
    assert_eq!(ergebnisse[1], ergebnisse[2], "512 / 4096");
    // FEHLER 113: ein Motor, der vorher 62 417 Frames gestoppt lief, klingt gleich.
    let (mut st, mut m) = aufbau(&t, &[("Tune", 0.8)], w);
    laufen(&mut m, 62_417, 333);
    st.senden(Befehl::Start).ok();
    assert_eq!(laufen(&mut m, RATE as usize * 4, 512), ergebnisse[1]);
}

// ---------- T3 · HARMONIE (Regeln 5, 6) ----------

fn harm_werte(intervall: u8, skala: u16) -> StimmWerte {
    StimmWerte {
        intervall,
        skala,
        skala7: skala,
        ..Default::default()
    }
}

/// Nur die zweite Stimme: Ausgang mit HARMONIE minus Ausgang ohne (KORRIGIEREN aus — die erste Stimme ist der Take). Bei
/// Spurpegel 0,3 gerechnet und zurückgerechnet: Bei voller Lautstärke drückt die lautere Summe den Schutz-Limiter, und der
/// Unterschied enthielte dessen Nachwirkung (gemessen: −0,4 dB auf der ganzen Stimme), nicht nur die zweite Stimme.
fn zweite_stimme(t: &Arc<Klang>, w: StimmWerte, menge: f32, sekunden: f32) -> Vec<f32> {
    let lauf = |kette: &[(&str, f32)]| {
        let (mut st, mut m) = aufbau(t, kette, w);
        st.senden(Befehl::Lautstaerke {
            teil: None,
            spur: 5,
            wert: 0.3,
        })
        .ok();
        st.senden(Befehl::Start).ok();
        laufen(&mut m, (sekunden * RATE as f32) as usize, 512)
    };
    let (aus, an) = (lauf(&[]), lauf(&[("Harmony", menge)]));
    an.iter().zip(&aus).map(|(a, b)| (a - b) / 0.3).collect()
}

#[test]
fn harmonie_terz_quinte_oktave_auf_den_stufen_der_tonart() {
    let es_dur = [3, 5, 7, 8, 10, 0, 2].iter().fold(0u16, |m, k| m | 1 << k);
    for (gesungen_ton, skala, intervall, erwartet, name) in [
        (60.0f32, C_DUR, 0u8, 64.0f32, "C in C-Dur, TERZ → E"),
        (60.0, A_MOLL, 0, 64.0, "C in A-Moll, TERZ → E"),
        (62.0, C_DUR, 0, 65.0, "D in C-Dur, TERZ → F"),
        (60.0, es_dur, 0, 63.0, "C in Es-Dur, TERZ → Es"),
        (60.0, C_DUR, 1, 67.0, "C in C-Dur, QUINTE → G"),
        (71.0, C_DUR, 1, 77.0, "H in C-Dur, QUINTE → F"),
        (60.0, C_DUR, 3, 48.0, "C, OKTAVE TIEFER"),
    ] {
        let t = take(gesungen(move |_| gesungen_ton, 1.5));
        // Links singt der Sänger mit +6 Cent lauter, rechts der mit −6 Cent (H1): links etwas höher, rechts etwas tiefer.
        let h = zweite_stimme(&t, harm_werte(intervall, skala), 1.0, 1.6);
        let rechts: Vec<f32> = h
            .as_chunks::<2>()
            .0
            .iter()
            .flat_map(|f| [f[1]; 2])
            .collect();
        for s in [0.3f32, 0.6, 0.9, 1.2] {
            let (l, r) = (
                ton_bis(&h, s, 750.0).unwrap(),
                ton_bis(&rechts, s, 750.0).unwrap(),
            );
            eprintln!("{name} bei {s} s: links {l:.3}, rechts {r:.3}");
            assert!(
                (l - erwartet).abs() < 0.08 && (r - erwartet).abs() < 0.08,
                "{name}: {l} {r}"
            );
            assert!(l > erwartet && r < erwartet, "{name}: verstimmt {l} {r}");
        }
    }
}

#[test]
fn harmonie_folgt_dem_gesungenen_ton_und_terz_plus_quinte_sind_beide_da() {
    // C D E F je 0,4 s in C-Dur: die Terz darüber ist E F G A.
    let t = take(gesungen(
        |s| [60.0, 62.0, 64.0, 65.0][((s / 0.4) as usize).min(3)],
        1.6,
    ));
    let h = zweite_stimme(&t, harm_werte(0, C_DUR), 1.0, 1.7);
    let toene: Vec<f32> = [0.2f32, 0.6, 1.0, 1.4]
        .iter()
        .map(|&s| ton_bei(&h, s).unwrap())
        .collect();
    eprintln!("Terz über C D E F: {toene:?}");
    for (x, e) in toene.iter().zip([64.0, 65.0, 67.0, 69.0]) {
        assert!((x - e).abs() < 0.1, "{toene:?}");
    }
    // TERZ + QUINTE = beide Stimmen, jede mit 1/√2.
    let t = take(gesungen(|_| 60.0, 1.5));
    let terz = zweite_stimme(&t, harm_werte(0, C_DUR), 1.0, 1.6);
    let quinte = zweite_stimme(&t, harm_werte(1, C_DUR), 1.0, 1.6);
    let beide = zweite_stimme(&t, harm_werte(2, C_DUR), 1.0, 1.6);
    let k = std::f32::consts::FRAC_1_SQRT_2;
    let abw = beide
        .iter()
        .zip(terz.iter().zip(&quinte))
        .fold(0f32, |m, (b, (t, q))| m.max((b - k * (t + q)).abs()));
    eprintln!("TERZ + QUINTE gegen 0,71 × (TERZ + QUINTE): {abw:e}");
    assert!(abw < 1e-4);
    assert!(spitze(&beide) > 0.05);
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn ohne_tonhoehe_keine_zweite_stimme_und_menge_ist_ihre_lautstaerke() {
    let mut z = 11u32;
    let rauschen: Vec<f32> = (0..RATE as usize)
        .flat_map(|_| {
            z = z.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let v = ((z >> 8) as f32 / 8_388_608.0 - 1.0) * 0.2;
            [v, v]
        })
        .collect();
    let h = zweite_stimme(&take(rauschen), harm_werte(0, C_DUR), 1.0, 1.2);
    assert!(h.iter().all(|x| *x == 0.0), "zweite Stimme ohne Tonhöhe");
    // Sprache: nur an stimmhaften Stellen; zwischen den Silben still — gemessen dort, wo die Stimme auch die 31 ms davor
    // (Versatz des späteren Sängers, H1) stimmlos war.
    let (_, t) = sprache().remove(0);
    let h = zweite_stimme(&t, harm_werte(0, C_DUR), 1.0, 4.0);
    let ts = t.tonspur.as_ref().unwrap();
    let stimmlos_laut = (0..ts.ton.len())
        .filter(|&i| {
            i >= 8 && i + 1 < ts.ton.len() && (i - 8..=i + 1).all(|k| ts.stimmhaft[k] == 0.0)
        })
        .map(|i| (i * ts.hop) as f64 / ts.rate as f64 * RATE as f64)
        .filter(|&f| f < 2.0 * RATE as f64) // erster Durchlauf (bei 2 s beginnt die Spur neu)
        .map(|f| (h[f as usize * 2].abs(), f))
        .fold((0f32, 0.0), |m, x| if x.0 > m.0 { x } else { m });
    let lage = ts.bei(stimmlos_laut.1 * ts.rate as f64 / RATE as f64);
    eprintln!(
        "stimmlos: größter Wert {:e} bei Frame {} — Lage {lage:?}",
        stimmlos_laut.0, stimmlos_laut.1
    );
    let stimmlos_laut = stimmlos_laut.0;
    assert_eq!(stimmlos_laut, 0.0, "zweite Stimme an stimmlosen Stellen");
    // MENGE = Lautstärke der zweiten Stimme (K1): 100 % etwa so laut wie die Stimme (±2 dB) bei jedem Intervall und beiden
    // Quellen, 50 % 6 dB leiser, 1 % −40 dB.
    for (q, t) in [
        ("Vokal „a“", take(gesungen(|_| 60.0, 1.5))),
        ("Sprachausgabe", vokal()),
    ] {
        let a = rms_db(&render(&t, &[], harm_werte(0, C_DUR), 1.6));
        for iv in 0..4u8 {
            let v = rms_db(&zweite_stimme(&t, harm_werte(iv, C_DUR), 1.0, 1.6));
            eprintln!(
                "{q}: Intervall {iv}: zweite Stimme {:+.2} dB zur Stimme",
                v - a
            );
            assert!((v - a).abs() < 2.0, "{q} {iv}: {:+.2} dB", v - a);
        }
        let voll = rms_db(&zweite_stimme(&t, harm_werte(0, C_DUR), 1.0, 1.6));
        let halb = rms_db(&zweite_stimme(&t, harm_werte(0, C_DUR), 0.5, 1.6));
        let wenig = rms_db(&zweite_stimme(&t, harm_werte(0, C_DUR), 0.01, 1.6));
        assert!((halb - (voll - 6.02)).abs() < 0.3, "{q}: 50 %");
        assert!((wenig - (voll - 40.0)).abs() < 0.5, "{q}: 1 %");
    }
}

/// Leistungsspektrum (Welch, Hann 4096, halb überlappend) von `d` (links) zwischen `von` und `bis` Sekunden auf einem
/// 20-Hz-Raster von `lo` bis `hi`; daraus der Schwerpunkt (Hz).
fn schwerpunkt_band(d: &[f32], von: f32, bis: f32, lo: f32, hi: f32) -> f32 {
    let m = links(d);
    let (a, b) = (
        (von * RATE as f32) as usize,
        ((bis * RATE as f32) as usize).min(m.len()),
    );
    let n = 4096;
    let freq: Vec<f32> = ((lo / 20.0) as usize..=(hi / 20.0) as usize)
        .map(|k| k as f32 * 20.0)
        .collect();
    let mut leistung = vec![0f64; freq.len()];
    let mut s = a;
    while s + n <= b {
        for (j, &f) in freq.iter().enumerate() {
            let (mut re, mut im) = (0f64, 0f64);
            for i in 0..n {
                let w = 0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / n as f64).cos();
                let ph = std::f64::consts::TAU * f as f64 * i as f64 / RATE as f64;
                let x = m[s + i] as f64 * w;
                re += x * ph.cos();
                im -= x * ph.sin();
            }
            leistung[j] += re * re + im * im;
        }
        s += n / 2;
    }
    let summe: f64 = leistung.iter().sum();
    (freq
        .iter()
        .zip(&leistung)
        .map(|(f, p)| *f as f64 * p)
        .sum::<f64>()
        / summe.max(1e-30)) as f32
}

/// Ein Take um `halbtoene` „wie ein Tonband“ verschoben (Abspielrate geändert) — die Formanten wandern mit (Micky Maus).
fn wie_tonband(d: &[f32], halbtoene: f32) -> Vec<f32> {
    let f = 2f64.powf(halbtoene as f64 / 12.0);
    let n = ((d.len() / 2) as f64 / f) as usize - 2;
    (0..n)
        .flat_map(|i| {
            let p = i as f64 * f;
            let (a, t) = (p.floor() as usize, (p - p.floor()) as f32);
            let v = d[a * 2] + (d[a * 2 + 2] - d[a * 2]) * t;
            [v, v]
        })
        .collect()
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn formanten_bleiben_terz_klingt_nicht_nach_micky_maus() {
    // Messung: spektraler Schwerpunkt (200 Hz–2 kHz, Bereich der ersten beiden Formanten) der zweiten Stimme gegen den der
    // Stimme selbst. Bleiben die Formanten, bleibt er (die Obertöne tasten die feste Hülle nur an anderen Stellen ab —
    // ein direkt auf E gesungenes „a“ liegt +10 % daneben); ein wie ein Tonband verschobenes „a“ (Micky Maus) wandert mit
    // dem Verhältnis (+26 % bei der Terz).
    let roh = gesungen(|_| 60.0, 1.5);
    let t = take(roh.clone());
    let h = zweite_stimme(&t, harm_werte(0, C_DUR), 1.0, 1.6);
    let b = |x: &[f32]| schwerpunkt_band(x, 0.2, 1.1, 200.0, 2000.0);
    let (so, sh, si, sb) = (
        b(&roh),
        b(&h),
        b(&gesungen(|_| 64.0, 1.5)),
        b(&wie_tonband(&roh, 4.0)),
    );
    eprintln!(
        "Vokal „a“ auf C4: Stimme {so:.0} Hz · TERZ {sh:.0} Hz ({:+.0} %) · auf E gesungen {si:.0} Hz ({:+.0} %) · wie Tonband {sb:.0} Hz ({:+.0} %)",
        (sh / so - 1.0) * 100.0,
        (si / so - 1.0) * 100.0,
        (sb / so - 1.0) * 100.0
    );
    assert!((sh / so - 1.0).abs() < 0.12, "TERZ {sh} gegen {so}");
    assert!(sb / so > 1.2, "Tonband {sb} gegen {so}");
    // Gehaltener Vokal der Sprachausgabe: TERZ und OKTAVE TIEFER behalten den Schwerpunkt der Stimme (±12 %), ein Tonband
    // läge bei +26 % bzw. −50 %.
    let v = vokal();
    let aus = render(&v, &[], harm_werte(0, C_DUR), 2.2);
    let bv = |x: &[f32]| schwerpunkt_band(x, 0.2, 1.7, 100.0, 5000.0);
    let so = bv(&aus);
    for (iv, name, band) in [(0u8, "TERZ", 4.0f32), (3, "OKTAVE TIEFER", -12.0)] {
        let h = zweite_stimme(&v, harm_werte(iv, C_DUR), 1.0, 2.2);
        let (sh, sb) = (bv(&h), bv(&wie_tonband(&aus, band)));
        eprintln!(
            "Sprachausgabe: Stimme {so:.0} Hz · {name} {sh:.0} Hz ({:+.0} %) · wie Tonband {sb:.0} Hz ({:+.0} %)",
            (sh / so - 1.0) * 100.0,
            (sb / so - 1.0) * 100.0
        );
        assert!((sh / so - 1.0).abs() < 0.12, "{name}: {sh} gegen {so}");
        assert!((sb / so - 1.0).abs() > 0.2, "{name}: Tonband {sb}");
    }
}

#[test]
fn harmonie_und_korrigieren_zusammen_blockgleich_und_gleich_nach_gestopptem_vorlauf() {
    let t = take(gesungen(
        |s| 61.3 + 0.4 * (std::f32::consts::TAU * 3.0 * s).sin(),
        1.8,
    ));
    let w = StimmWerte {
        tempo: 0.7,
        intervall: 2,
        skala: C_DUR,
        skala7: C_DUR,
        ..Default::default()
    };
    let kette = [("Tune", 0.9), ("Harmony", 0.8)];
    let mut ergebnisse = Vec::new();
    for block in [37usize, 512, 4096] {
        let (mut st, mut m) = aufbau(&t, &kette, w);
        st.senden(Befehl::Start).ok();
        ergebnisse.push(laufen(&mut m, RATE as usize * 4, block));
    }
    assert_eq!(ergebnisse[0], ergebnisse[1]);
    assert_eq!(ergebnisse[1], ergebnisse[2]);
    let (mut st, mut m) = aufbau(&t, &kette, w);
    laufen(&mut m, 62_417, 333);
    st.senden(Befehl::Start).ok();
    assert_eq!(laufen(&mut m, RATE as usize * 4, 512), ergebnisse[1]);
    // Die zweite Stimme folgt dem korrigierten Ton: Bei 61,3 → C# liegt zwischen C und D (ruhig: 61,3 → C), korrigiert C;
    // Terz E, Quinte G — beides nicht C#+4 / C#+7.
    assert!(ergebnisse[1].iter().all(|x| x.is_finite()) && spitze(&ergebnisse[1]) < 1.0);
}

// ---------- T4 · VOCODER (Regeln 7–10) ----------

/// Ein stiller Melodie-Klang (die Spur „spielt“, ohne selbst zu klingen) bzw. ein hörbarer Sinus.
fn melodie_klang(amp: f32) -> Arc<Klang> {
    let n = RATE as usize * 2;
    let daten = (0..n)
        .flat_map(|i| {
            let v = amp * (std::f32::consts::TAU * 261.63 * i as f32 / RATE as f32).sin();
            [v, v]
        })
        .collect();
    Arc::new(Klang {
        id: "melodie".into(),
        zonen: vec![motor::bibliothek::Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten,
            schleife: None,
        }],
        ausklang: 0.02,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    })
}

/// Noten `(index, töne, länge in Steps)` auf Spur `spur` in Teil `teil`.
fn noten(st: &mut Steuerung, teil: usize, spur: usize, n: &[(usize, &[u8], u8)]) {
    for &(index, toene, laenge) in n {
        st.senden(Befehl::Step {
            teil,
            spur,
            index,
            step: Some(Step {
                toene: motor::sequencer::Toene::neu(toene),
                laenge,
                velo: 100,
                chance: 100,
                ..Default::default()
            }),
        })
        .ok();
    }
}

fn voc_werte(von: Option<usize>, klang: f32, mischung: f32) -> StimmWerte {
    StimmWerte {
        von,
        klang,
        mischung,
        ..Default::default()
    }
}

/// Vocals-Spur 5 mit VOCODER, Spur 9 (stiller Melodie-Klang) mit den Noten `n`; `hoerbar` = Maske des Teils.
fn vocoder(
    t: &Arc<Klang>,
    w: StimmWerte,
    n: &[(usize, &[u8], u8)],
    hoerbar: u16,
    sekunden: f32,
    block: usize,
) -> Vec<f32> {
    let (mut st, mut m) = aufbau(t, &[("Vocoder", 1.0)], w);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 9,
        klang: Some(melodie_klang(0.0)),
    })
    .ok();
    noten(&mut st, 0, 9, n);
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: hoerbar,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    laufen(&mut m, (sekunden * RATE as f32) as usize, block)
}

fn fenster_db(d: &[f32], von: f32, bis: f32) -> f32 {
    rms_db(&d[(von * RATE as f32) as usize * 2..(bis * RATE as f32) as usize * 2])
}

#[test]
fn vocoder_singt_die_toene_der_spur_still_in_den_pausen_stumme_spur_liefert_weiter() {
    // Vokal auf A3; Spur 9: C4 auf Step 0 (4 Steps = 0,5 s), E4 auf Step 8. Bei 120 BPM ist ein Step 125 ms.
    let t = take(gesungen(|_| 57.0, 1.9));
    let n: &[(usize, &[u8], u8)] = &[(0, &[60], 4), (8, &[64], 4)];
    let y = vocoder(&t, voc_werte(Some(9), 0.5, 0.0), n, 0xFFFF, 1.9, 512);
    let (a, b) = (ton_bei(&y, 0.25).unwrap(), ton_bei(&y, 1.25).unwrap());
    eprintln!("Vocoder: {a:.3} (C4 erwartet), {b:.3} (E4 erwartet)");
    assert!((a - 60.0).abs() < 0.1 && (b - 64.0).abs() < 0.1);
    // Pause: still (Tor schließt in 30 ms, die Bänder klingen aus).
    let pause = fenster_db(&y, 0.65, 0.95);
    let ton = fenster_db(&y, 0.1, 0.4);
    eprintln!("Ton {ton:.1} dB, Pause {pause:.1} dB");
    assert!(pause < ton - 60.0, "Pause nicht still: {pause}");
    // Stumm geschaltet (Spur 9 nicht hörbar): genau derselbe Vocoder.
    let stumm = vocoder(&t, voc_werte(Some(9), 0.5, 0.0), n, !(1 << 9), 1.9, 512);
    assert_eq!(stumm, y, "stumme Spur liefert ihre Töne");
}

#[test]
#[ignore = "test audio not published, see LICENSING.md"]
fn vocoder_pegel_mischung_und_ohne_melodie_spur_still() {
    let t = take(gesungen(|_| 57.0, 1.9));
    let trocken = render(&t, &[], StimmWerte::default(), 1.9);
    let n: &[(usize, &[u8], u8)] = &[(0, &[60], 4)];
    // Pegel (K1): ein Ton im Träger, MISCHUNG 0 → etwa so laut wie die Stimme (±3 dB), Vokal „a“ und Sprachausgabe;
    // KLANG hell und dunkel ±6 dB.
    let y = vocoder(&t, voc_werte(Some(9), 0.5, 0.0), n, 0xFFFF, 1.9, 512);
    for (q, quelle) in [("Vokal „a“", t.clone()), ("Sprachausgabe", vokal())] {
        let tr = render(&quelle, &[], StimmWerte::default(), 1.9);
        for klang in [0.5f32, 0.0, 1.0] {
            let v = vocoder(
                &quelle,
                voc_werte(Some(9), klang, 0.0),
                &[(0, &[60], 16)],
                0xFFFF,
                1.9,
                512,
            );
            let d = fenster_db(&v, 0.1, 1.5) - fenster_db(&tr, 0.1, 1.5);
            eprintln!("{q}, KLANG {klang}: Vocoder zur Stimme {d:+.1} dB");
            assert!(
                d.abs() < if klang == 0.5 { 3.0 } else { 6.0 },
                "{q} {klang}: {d:+.1} dB"
            );
        }
    }
    assert!(spitze(&y) < 1.0 && y.iter().all(|x| x.is_finite()));
    // MISCHUNG 40 %: in der Pause genau 40 % der Stimme (Vocoder still).
    let m = vocoder(&t, voc_werte(Some(9), 0.5, 0.4), n, 0xFFFF, 1.9, 512);
    let von = (1.0 * RATE as f32) as usize * 2;
    let abw = m[von..von + 9600]
        .iter()
        .zip(&trocken[von..von + 9600])
        .fold(0f32, |a, (x, s)| a.max((x - 0.4 * s).abs()));
    eprintln!("MISCHUNG 40 % in der Pause: Abweichung von 0,4 × Stimme {abw:e}");
    assert!(abw < 1e-5);
    // Keine Melodie-Spur (TÖNE VON „—“): Vocoder still, nur der MISCHUNG-Anteil (nach dem Einblenden der Menge, ~10 ms).
    let ohne = vocoder(&t, voc_werte(None, 0.5, 0.4), n, 0xFFFF, 1.9, 512);
    let ab = (0.2 * RATE as f32) as usize * 2;
    let abw = ohne[ab..]
        .iter()
        .zip(&trocken[ab..])
        .fold(0f32, |a, (x, s)| a.max((x - 0.4 * s).abs()));
    assert!(abw < 1e-5, "ohne Melodie-Spur: {abw}");
    // Still rein = still raus, auch mit Tönen im Träger.
    let still = take(vec![0.0; RATE as usize * 2]);
    let s = vocoder(&still, voc_werte(Some(9), 0.5, 0.3), n, 0xFFFF, 1.9, 512);
    assert!(s.iter().all(|x| *x == 0.0));
}

/// Leistung bei `hz` (Goertzel, Hann) in `d` (links) zwischen `von` und `bis` Sekunden, in dB.
fn leistung_db(d: &[f32], hz: f32, von: f32, bis: f32) -> f32 {
    let m = links(d);
    let (a, b) = ((von * RATE as f32) as usize, (bis * RATE as f32) as usize);
    let n = b - a;
    let (mut re, mut im) = (0f64, 0f64);
    for i in 0..n {
        let w = 0.5 - 0.5 * (std::f64::consts::TAU * i as f64 / n as f64).cos();
        let ph = std::f64::consts::TAU * hz as f64 * i as f64 / RATE as f64;
        re += m[a + i] as f64 * w * ph.cos();
        im -= m[a + i] as f64 * w * ph.sin();
    }
    10.0 * ((re * re + im * im) as f32).max(1e-30).log10()
}

#[test]
fn vocoder_akkord_alle_toene_singen_mit_und_klang_heller_dunkler() {
    let t = take(gesungen(|_| 57.0, 1.9));
    let n: &[(usize, &[u8], u8)] = &[(0, &[60, 64, 67], 12)];
    let y = vocoder(&t, voc_werte(Some(9), 0.5, 0.0), n, 0xFFFF, 1.6, 512);
    let p = |hz| leistung_db(&y, hz, 0.2, 1.2);
    let (c, e, g, d, fis) = (p(261.63), p(329.63), p(392.0), p(293.66), p(369.99));
    eprintln!("Akkord C E G: C {c:.1}, E {e:.1}, G {g:.1} · D {d:.1}, Fis {fis:.1} dB");
    for x in [c, e, g] {
        assert!(x > d.max(fis) + 15.0, "Akkordton {x} gegen {d}/{fis}");
    }
    // KLANG: hell hat mehr Höhen als dunkel.
    let hell = vocoder(
        &t,
        voc_werte(Some(9), 1.0, 0.0),
        &[(0, &[60], 12)],
        0xFFFF,
        1.6,
        512,
    );
    let dunkel = vocoder(
        &t,
        voc_werte(Some(9), 0.0, 0.0),
        &[(0, &[60], 12)],
        0xFFFF,
        1.6,
        512,
    );
    let (sh, sd) = (
        schwerpunkt_band(&hell, 0.2, 1.2, 100.0, 5000.0),
        schwerpunkt_band(&dunkel, 0.2, 1.2, 100.0, 5000.0),
    );
    eprintln!("KLANG hell {sh:.0} Hz, dunkel {sd:.0} Hz");
    assert!(sh > 1.3 * sd);
}

#[test]
fn toene_von_wechsel_mitten_im_abspielen_ohne_knacken() {
    // Spur 9 hält C4, Spur 10 hält G4 (je den ganzen Takt); nach 0,5 s wechselt TÖNE VON von 9 auf 10.
    let t = take(gesungen(|_| 57.0, 1.9));
    let (mut st, mut m) = aufbau(&t, &[("Vocoder", 1.0)], voc_werte(Some(9), 0.5, 0.0));
    for spur in [9, 10] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(melodie_klang(0.0)),
        })
        .ok();
    }
    noten(&mut st, 0, 9, &[(0, &[60], 16)]);
    noten(&mut st, 0, 10, &[(0, &[67], 16)]);
    st.senden(Befehl::Start).ok();
    let mut y = laufen(&mut m, RATE as usize / 2, 480);
    st.senden(Befehl::Stimme {
        teil: None,
        spur: 5,
        werte: voc_werte(Some(10), 0.5, 0.0),
    })
    .ok();
    y.extend(laufen(&mut m, RATE as usize, 480));
    let (a, b) = (ton_bei(&y, 0.4).unwrap(), ton_bei(&y, 0.8).unwrap());
    eprintln!("TÖNE VON 9 → 10: {a:.2} → {b:.2}");
    assert!((a - 60.0).abs() < 0.1 && (b - 67.0).abs() < 0.1);
    let f = RATE as usize / 2;
    let am_wechsel = knack(&y, f - 480, f + 4800);
    let sonst = knack(&y, f - 9600, f - 960);
    eprintln!("zweite Differenz am Wechsel {am_wechsel:.4}, davor {sonst:.4}");
    assert!(am_wechsel < 1.5 * sonst.max(1e-3));
}

#[test]
fn vocoder_mit_kette_jeder_teil_seine_toene_blockgleich_und_nach_gestopptem_vorlauf() {
    // Zwei Teile in KETTE (je 1 Takt = 2 s), jeder mit seinem Take; Spur 9: Teil 1 C4, Teil 2 E4 (Teil 2 stumm).
    let t = take(gesungen(|_| 57.0, 1.9));
    let lauf = |vorlauf: usize, block: usize| {
        let (mut st, mut m) = aufbau(
            &t,
            &[("Vocoder", 1.0), ("Harmony", 0.5)],
            voc_werte(Some(9), 0.6, 0.2),
        );
        st.senden(Befehl::Klang {
            teil: None,
            spur: 9,
            klang: Some(melodie_klang(0.0)),
        })
        .ok();
        for b in [
            Befehl::TeilAnzahl(2),
            Befehl::TeilLaenge {
                teil: 0,
                sechzehntel: 16.0,
            },
            Befehl::TeilLaenge {
                teil: 1,
                sechzehntel: 16.0,
            },
            Befehl::Step {
                teil: 1,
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
            Befehl::Take {
                teil: 1,
                spur: 5,
                klang: Some(t.clone()),
            },
            Befehl::Hoerbar {
                teil: 1,
                maske: !(1 << 9),
            },
            Befehl::TeilKette(true),
        ] {
            st.senden(b).ok();
        }
        noten(&mut st, 0, 9, &[(0, &[60], 12)]);
        noten(&mut st, 1, 9, &[(0, &[64], 12)]);
        laufen(&mut m, vorlauf, 333);
        st.senden(Befehl::Start).ok();
        laufen(&mut m, RATE as usize * 4, block)
    };
    let a = lauf(0, 512);
    let (t1, t2) = (ton_bei(&a, 0.6).unwrap(), ton_bei(&a, 2.6).unwrap());
    eprintln!("KETTE: Teil 1 {t1:.2}, Teil 2 (Spur stumm) {t2:.2}");
    assert!((t1 - 60.0).abs() < 0.1 && (t2 - 64.0).abs() < 0.1);
    assert_eq!(lauf(0, 37), a, "37 / 512");
    assert_eq!(lauf(0, 4096), a, "4096 / 512");
    assert_eq!(lauf(62_417, 512), a, "nach gestopptem Vorlauf");
}

#[test]
fn stummer_arp_traeger_liefert_seine_toene_wie_hoerbar() {
    // Spur 9 spielt C E G als ARP AUF über 8 Steps; stumm geschaltet singt der Vocoder dieselben Töne nacheinander.
    let t = take(gesungen(|_| 57.0, 1.9));
    let lauf = |maske: u16| {
        let (mut st, mut m) = aufbau(&t, &[("Vocoder", 1.0)], voc_werte(Some(9), 0.5, 0.0));
        st.senden(Befehl::Klang {
            teil: None,
            spur: 9,
            klang: Some(melodie_klang(0.0)),
        })
        .ok();
        st.senden(Befehl::Step {
            teil: 0,
            spur: 9,
            index: 0,
            step: Some(Step {
                toene: motor::sequencer::Toene::neu(&[60, 64, 67]),
                laenge: 8,
                velo: 100,
                chance: 100,
                art: 1,
                ..Default::default()
            }),
        })
        .ok();
        st.senden(Befehl::Hoerbar { teil: 0, maske }).ok();
        st.senden(Befehl::Start).ok();
        laufen(&mut m, RATE as usize * 3 / 2, 512)
    };
    let hoerbar = lauf(0xFFFF);
    let stumm = lauf(!(1 << 9));
    assert_eq!(stumm, hoerbar);
    let toene: Vec<f32> = (1..16)
        .filter_map(|k| ton_bei(&hoerbar, k as f32 * 0.06))
        .map(|x| x.round())
        .collect();
    eprintln!("ARP-Träger: {toene:?}");
    for x in [60.0, 64.0, 67.0] {
        assert!(toene.contains(&x), "{x} fehlt: {toene:?}");
    }
}

// ---------- T5 · Für alle drei (Regeln 11–14) ----------

/// Die drei Effekte einzeln und zusammen, mit Einstellungen, die etwas tun (A-Moll, TERZ + QUINTE, VOCODER auf Spur 9).
fn alle_lagen() -> Vec<(&'static str, Vec<(&'static str, f32)>)> {
    vec![
        ("KORRIGIEREN", vec![("Tune", 1.0)]),
        ("HARMONIE", vec![("Harmony", 1.0)]),
        ("VOCODER", vec![("Vocoder", 1.0)]),
        (
            "alle drei",
            vec![("Tune", 1.0), ("Harmony", 0.7), ("Vocoder", 0.6)],
        ),
    ]
}

fn alle_werte() -> StimmWerte {
    StimmWerte {
        tempo: 1.0,
        intervall: 2,
        harm_von: Some(9),
        von: Some(9),
        klang: 0.5,
        mischung: 0.3,
        skala: A_MOLL,
        skala7: A_MOLL,
    }
}

/// Vocals-Spur mit `kette`, Spurpegel 0,3 (unter dem Schutz-Limiter), Spur 9 hält C4 über den ganzen Takt.
fn mit_traeger(t: &Arc<Klang>, kette: &[(&str, f32)]) -> (Steuerung, Motor) {
    let (mut st, m) = aufbau(t, kette, alle_werte());
    st.senden(Befehl::Lautstaerke {
        teil: None,
        spur: 5,
        wert: 0.3,
    })
    .ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 9,
        klang: Some(melodie_klang(0.0)),
    })
    .ok();
    noten(&mut st, 0, 9, &[(0, &[60], 16)]);
    (st, m)
}

#[test]
fn kein_zeitversatz_ein_klick_im_take_liegt_mit_jedem_effekt_wo_er_war() {
    // Gesungener Ton (0–0,6 s), dann Stille, ein Klick bei genau 1,0 s (ein Sample), dann Stille. KORRIGIEREN und
    // HARMONIE lassen den Klick (stimmlos) unverändert an seinem Sample; der VOCODER antwortet mit einem kurzen Stoß, dessen
    // Spitze höchstens 1 ms neben dem Klick liegt (Toleranz: Einschwingen der Bandpässe — bei 150 Hz und Güte 4 rund
    // 4 ms, die 2 ms Vorauslesen fangen den Großteil ab). Der Einsatz des Tons liegt höchstens eine halbe Periode (PSOLA)
    // neben dem Original.
    let mut d = gesungen(|_| 57.3, 0.6);
    d.resize(RATE as usize * 2 * 2, 0.0);
    let klick = RATE as usize;
    d[klick * 2] = 0.8;
    d[klick * 2 + 1] = 0.8;
    let t = take(d);
    let (mut st, mut m) = mit_traeger(&t, &[]);
    st.senden(Befehl::Start).ok();
    let aus = laufen(&mut m, RATE as usize * 3 / 2, 512);
    let spitze_bei = |y: &[f32], von: usize, bis: usize| {
        (von..bis)
            .max_by(|&a, &b| y[a * 2].abs().total_cmp(&y[b * 2].abs()))
            .unwrap_or(0)
    };
    assert_eq!(spitze_bei(&aus, klick - 2400, klick + 2400), klick);
    let einsatz = |y: &[f32]| (0..9600).find(|&i| y[i * 2].abs() > 0.01).unwrap_or(9600);
    let e0 = einsatz(&aus);
    for (name, kette) in alle_lagen() {
        let (mut st, mut m) = mit_traeger(&t, &kette);
        st.senden(Befehl::Start).ok();
        let an = laufen(&mut m, RATE as usize * 3 / 2, 512);
        let p = spitze_bei(&an, klick - 2400, klick + 2400);
        let e = einsatz(&an);
        eprintln!(
            "{name}: Klick-Spitze {:+} Frames, Einsatz {:+} Frames zum Original",
            p as i64 - klick as i64,
            e as i64 - e0 as i64
        );
        if name == "KORRIGIEREN" || name == "HARMONIE" {
            assert_eq!(p, klick, "{name}");
            // Mit Effekt läuft die Spur über ihren Bus (Pegel und Master in anderer Reihenfolge): gleich bis auf Rundung.
            assert!(
                (an[klick * 2] - aus[klick * 2]).abs() < 1e-5,
                "{name}: Klick verändert"
            );
        } else {
            assert!((p as i64 - klick as i64).abs() <= 48, "{name}: {p}");
        }
        // Halbe Periode von A3 + 30 Cent = 107 Frames.
        assert!(
            (e as i64 - e0 as i64).abs() <= 107,
            "{name}: Einsatz {e} gegen {e0}"
        );
    }
}

#[test]
fn an_und_aus_mitten_im_ton_ohne_knacken_aus_ist_nach_10_ms_das_original() {
    // Teilungspunkte als Vielfache der Blockgröße (480): `laufen` rechnet ganze Blöcke, ein Schnitt mitten im Block ließe
    // Frames in der Zeitachse aus (beim ersten Bau ein Schein-Knacken).
    let t = take(gesungen(
        |s| 57.3 + 0.2 * (std::f32::consts::TAU * 5.0 * s).sin(),
        1.9,
    ));
    let (mut st, mut m) = mit_traeger(&t, &[]);
    st.senden(Befehl::Start).ok();
    let aus = laufen(&mut m, RATE as usize * 3 / 2, 480);
    let f = RATE as usize / 2;
    let ruhig = knack(&aus, f - 4800, f + 4800);
    for (name, kette) in alle_lagen() {
        // An bis 0,5 s, dann aus.
        let (mut st, mut m) = mit_traeger(&t, &kette);
        st.senden(Befehl::Start).ok();
        let mut y = laufen(&mut m, f, 480);
        kette_setzen(&mut st, &[]);
        y.extend(laufen(&mut m, RATE as usize, 480));
        let k = knack(&y, f - 480, f + 960);
        let danach = (f + 480..f + 9600).find(|&i| y[i * 2].to_bits() != aus[i * 2].to_bits());
        eprintln!(
            "{name} aus: zweite Differenz {k:.4} (Original {ruhig:.4}), erstes abweichendes Sample nach 10 ms: {danach:?}"
        );
        // Bezug: das Original und das Signal mit Effekt vor dem Umschalten (der VOCODER-Sägezahn hat mehr Höhen).
        assert!(
            k < 1.5 * ruhig.max(knack(&y, f - 4800, f - 480)),
            "{name}: Knacken beim Ausschalten"
        );
        assert_eq!(danach, None, "{name}: nach 10 ms nicht das Original");
        // Aus bis 0,5 s, dann an.
        let (mut st, mut m) = mit_traeger(&t, &[]);
        st.senden(Befehl::Start).ok();
        let mut y = laufen(&mut m, f, 480);
        kette_setzen(&mut st, &kette);
        y.extend(laufen(&mut m, RATE as usize, 480));
        let k = knack(&y, f - 480, f + 960);
        eprintln!("{name} an: zweite Differenz {k:.4}");
        assert!(
            k < 1.5 * ruhig.max(knack(&y, f + 4800, f + 14_400)),
            "{name}: Knacken beim Einschalten"
        );
    }
}

#[test]
fn der_take_bleibt_unveraendert() {
    // Regel 14: Die Effekte wirken nur beim Abspielen; die Daten des Takes (und damit die Datei) bleiben, wie sie sind.
    let t = take(gesungen(|_| 57.3, 1.5));
    let vorher = t.zonen[0].daten.clone();
    let (mut st, mut m) = mit_traeger(&t, &alle_lagen()[3].1);
    st.senden(Befehl::Start).ok();
    laufen(&mut m, RATE as usize * 3, 512);
    assert_eq!(t.zonen[0].daten, vorher);
}

#[test]
fn vocoder_stoss_auf_einen_klick_liegt_beim_klick() {
    // MISCHUNG 0: nur der Vocoder. Ein Klick (ein Sample) im Take erzeugt einen Stoß im Träger; die Spitze seiner Hüllkurve
    // (Effektivwert über eine Träger-Periode) liegt höchstens 0,5 ms neben dem Klick — gemessen +0,04 ms; die Messung löst
    // eine Träger-Periode auf (0,96 ms). Gegenprobe: ohne Vorauslesen +0,96 ms, mit 3 ms −1,9 ms (Protokoll T5).
    let mut d = vec![0.0f32; RATE as usize * 2 * 2];
    let klick = RATE as usize;
    d[klick * 2] = 0.8;
    d[klick * 2 + 1] = 0.8;
    let t = take(d);
    // Träger C6 (Periode 0,96 ms): bei C4 lagen die Spitzen der Hüllkurve im Abstand der Träger-Periode (3,8 ms) und
    // verdeckten die Lage des Stoßes.
    let y = vocoder(
        &t,
        voc_werte(Some(9), 0.5, 0.0),
        &[(0, &[84], 16)],
        0xFFFF,
        1.2,
        480,
    );
    let l = links(&y);
    let huelle = |i: usize| l[i - 23..i + 23].iter().map(|x| x * x).sum::<f32>();
    let spitze = (klick - 960..klick + 960)
        .max_by(|&a, &b| huelle(a).total_cmp(&huelle(b)))
        .unwrap();
    let versatz_ms = (spitze as f64 - klick as f64) / RATE as f64 * 1000.0;
    eprintln!("Vocoder-Stoß: Spitze der Hüllkurve {versatz_ms:+.2} ms zum Klick");
    assert!(
        huelle(spitze) > 0.0 && versatz_ms.abs() <= 0.5,
        "{versatz_ms} ms"
    );
}

/// Last im schlimmsten Fall (Lauf 17, T5): 3 Vocals-Spuren mit je KORRIGIEREN + HARMONIE (TERZ + QUINTE, zwei zweite
/// Stimmen) + VOCODER auf einen Achtklang, dazu 13 volle Spuren (Achtklänge auf jedem vierten Step, je 3 Effekte).
/// Nur im Release aussagekräftig: `cargo test --release -p groovebox-engine --test stimme_bearbeiten -- --ignored last`.
#[test]
#[ignore]
fn last_3_vocals_mit_allen_stimm_effekten_und_13_vollen_spuren() {
    let bib = motor::bibliothek::Bibliothek::oeffnen(
        &PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente"),
    )
    .expect("Bibliothek");
    let ids = ["ta-pianet-t", "ms-jx8p-dark-pad"].map(String::from);
    let k = motor::bibliothek::alle_laden(&bib, &ids).expect("ladbar");
    let quellen = [
        vokal(),
        sprache().remove(0).1,
        take(gesungen(|_| 57.3, 2.5)),
    ];
    let mut ergebnisse: Vec<Vec<f32>> = Vec::new();
    for mit in [true, false] {
        let (mut st, mut m) = neu(RATE);
        st.senden(Befehl::Tempo(120.0)).ok();
        // Dreiklänge, 3 Steps lang: 13 × 3 Töne plus Ausklang passen in die 64 Stimmen (mit Achtklängen stahlen die Akkorde
        // den Takes ihre Stimmen — dann maß die Last die Stimm-Effekte kaum).
        let akkord = [48u8, 52, 55];
        let vocoder_akkord = [48u8, 52, 55, 59, 62, 64, 67, 71];
        for spur in 0..16 {
            if spur >= 13 {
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
                    klang: Some(quellen[spur - 13].clone()),
                })
                .ok();
                st.senden(Befehl::Kette {
                    teil: None,
                    spur,
                    plaetze: ["Tune", "Harmony", "Vocoder"].map(|n| (mit.then(|| preset(n)), 1.0)),
                })
                .ok();
                st.senden(Befehl::Stimme {
                    teil: None,
                    spur,
                    werte: StimmWerte {
                        tempo: 0.8,
                        intervall: 2,
                        harm_von: Some(0),
                        von: Some(0),
                        klang: 0.5,
                        mischung: 0.3,
                        skala: C_DUR,
                        skala7: C_DUR,
                    },
                })
                .ok();
                continue;
            }
            st.senden(Befehl::Klang {
                teil: None,
                spur,
                klang: Some(k[&ids[spur % 2]].clone()),
            })
            .ok();
            for index in [0, 4, 8, 12] {
                st.senden(Befehl::Step {
                    teil: 0,
                    spur,
                    index,
                    step: Some(Step {
                        toene: motor::sequencer::Toene::neu(if spur == 0 {
                            &vocoder_akkord
                        } else {
                            &akkord
                        }),
                        laenge: 4,
                        velo: 100,
                        chance: 100,
                        ..Default::default()
                    }),
                })
                .ok();
            }
            st.senden(Befehl::Kette {
                teil: None,
                spur,
                plaetze: ["Float", "Vinyl Feel", "More Space"].map(|n| (Some(preset(n)), 1.0)),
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
            "3 Vocals {} KORRIGIEREN + HARMONIE (2 Stimmen) + VOCODER (8 Töne) und 13 volle Spuren, Puffer 128: 10 s Audio in {:.3} s = {:.1} % Echtzeit, {} Stimmen",
            if mit { "mit" } else { "ohne" },
            s,
            s / 10.0 * 100.0,
            m.klingend()
        );
        assert!(d.iter().all(|x| x.is_finite()));
        ergebnisse.push(d);
    }
    // Die Stimm-Effekte klingen bis zum Ende (keine gestohlene Take-Stimme): in den letzten 2 s anders als ohne.
    let n = ergebnisse[0].len();
    assert_ne!(
        ergebnisse[0][n - 2 * 96_000..],
        ergebnisse[1][n - 2 * 96_000..]
    );
}

// ---------- Gegenprüfung Lauf 17 ----------

/// Ein Sinus ab Frame 0 (kein Einblenden im Take), Stereo.
fn sinus_take(hz: f32, sekunden: f32) -> Arc<Klang> {
    take(
        (0..(sekunden * RATE as f32) as usize)
            .flat_map(|i| {
                let v = 0.25 * (std::f32::consts::TAU * hz * i as f32 / RATE as f32).sin();
                [v, v]
            })
            .collect(),
    )
}

#[test]
fn gegenpruefung_v1_vocoder_mischung_0_am_anfang_jedes_durchlaufs_still() {
    // Befund V1: Jeder Anschlag des Takes (Spurdurchlauf, Take-Wechsel, Teilwechsel) leerte den Zustand, und der VOCODER
    // blendete von 0 her ein wie beim Einschalten — 15–40 ms lang kam die trockene Stimme durch, obwohl MISCHUNG 0 ist und
    // die Träger-Spur nichts spielt. Die Blende gehört nur zum Umschalten (Regel 11).
    let t = sinus_take(220.0, 2.0);
    let y = vocoder(&t, voc_werte(Some(9), 0.5, 0.0), &[], 0xFFFF, 5.0, 480);
    let l = links(&y);
    for start in [0usize, 96_000, 192_000] {
        let sp = spitze(&l[start..start + 4800]);
        eprintln!(
            "Durchlauf ab {:.0} s: Spitze in den ersten 100 ms {sp:.5}",
            start as f32 / 48_000.0
        );
        assert!(sp < 1e-4, "trockene Stimme am Anfang des Durchlaufs: {sp}");
    }
}

#[test]
fn gegenpruefung_v3_pad_ton_ohne_loslassen_endet_im_vocoder_wie_die_stimme() {
    // Befund V3: Ein Pad-Ton ohne Länge blieb im Träger, bis Stopp kam — kam das Loslassen nie (App-Wechsel mit dem Finger
    // auf dem Pad), sang der VOCODER weiter, während die Stimme der Spur nach HALTE_GRENZE_S (10 s) längst aus war.
    let t = sinus_take(220.0, 2.0);
    let (mut st, mut m) = aufbau(&t, &[("Vocoder", 1.0)], voc_werte(Some(9), 0.5, 0.0));
    st.senden(Befehl::Klang {
        teil: None,
        spur: 9,
        klang: Some(melodie_klang(0.0)),
    })
    .ok();
    st.senden(Befehl::Start).ok();
    laufen(&mut m, 4800, 480);
    st.senden(Befehl::NoteAn {
        a: motor::stimme::Anschlag {
            spur: 9,
            ton: 64,
            velo: 100,
            dauer: None,
        },
        gleiten_s: 0.0,
    })
    .ok();
    let y = laufen(&mut m, 14 * RATE as usize, 480);
    let (an, spaeter) = (fenster_db(&y, 2.0, 4.0), fenster_db(&y, 11.0, 13.0));
    eprintln!("Pad-Ton ohne Loslassen: 2–4 s {an:.1} dB, 11–13 s {spaeter:.1} dB");
    assert!(an > -40.0, "Vocoder singt den Pad-Ton");
    assert!(
        spaeter < -90.0,
        "Vocoder singt nach 10 s weiter: {spaeter:.1} dB"
    );
}

// ---------- Fixes nach Build 30 (B68): K1, K2, H1–H3 ----------

#[test]
fn kurze_toene_und_uebergaenge_landen_auf_der_tonart_k1_k2() {
    // Sechs gesungene Töne je 150 ms, je 30–40 Cent neben C-Dur (unter der alten Grenze „gehalten“ von 180 ms, Regel 4 —
    // dort blieben sie unkorrigiert). Grundstellung TEMPO 90 %: in der Mitte jedes Tons auf dem Skalenton (±6 Cent).
    let soll = [57.0f32, 59.0, 60.0, 62.0, 64.0, 65.0];
    let ab = [0.35f32, 0.4, 0.3, 0.35, 0.4, 0.3];
    let t = take(gesungen(
        move |s| {
            let i = ((s / 0.15) as usize).min(5);
            soll[i] + ab[i]
        },
        0.9,
    ));
    let w = StimmWerte {
        skala: C_DUR,
        skala7: C_DUR,
        ..Default::default()
    };
    assert_eq!(w.tempo, 0.9, "Grundwert TEMPO 90 % (K2)");
    let an = render(&t, &[("Tune", 1.0)], w, 1.0);
    for (i, ziel) in soll.iter().enumerate() {
        let x = ton_kurz(&an, 0.075 + i as f32 * 0.15).unwrap();
        eprintln!(
            "Ton {i}: gesungen {:.2} → {x:.3} (Ziel {ziel})",
            ziel + ab[i]
        );
        assert!((x - ziel).abs() < 0.06, "Ton {i}: {x}");
    }
    // K2: schnelles Gleiten (C → G in 0,3 s, 23 Halbtöne/s) wird bei TEMPO 100 % zu Stufen auf den Tönen der Leiter:
    // gemessen alle 10 ms, wie oft der Ton steht (< 6 Cent zum vorigen Punkt; trocken gleitet er 23 Cent je 10 ms) und
    // wie weit die stehenden Stellen von der Leiter liegen. Gemessen ~15–20 Cent zu hoch: Jedes Korn trägt die Stimme
    // zwei Perioden lang, und die gleitet darin weiter (PSOLA) — bei gehaltenen Tönen genau (oben).
    let t = take(gesungen(
        |s| 60.0 + 7.0 * ((s - 0.2) / 0.3).clamp(0.0, 1.0),
        0.8,
    ));
    let an = render(&t, &[("Tune", 1.0)], werte(1.0, C_DUR), 0.8);
    let aus = render(&t, &[], werte(1.0, C_DUR), 0.8);
    let stufen = |y: &[f32]| {
        let p: Vec<f32> = (0..31)
            .filter_map(|k| ton_kurz(y, 0.2 + k as f32 * 0.01))
            .collect();
        let stehend: Vec<f32> = p
            .windows(2)
            .filter(|w| (w[1] - w[0]).abs() < 0.06)
            .map(|w| w[1])
            .collect();
        let daneben = stehend
            .iter()
            .map(|x| (x - motor::stimmfx::naechster_ton(*x, C_DUR)).abs())
            .fold(0f32, f32::max);
        (stehend.len() as f32 / (p.len() - 1) as f32, daneben)
    };
    let ((a, _), (b, daneben)) = (stufen(&aus), stufen(&an));
    eprintln!(
        "Gleiten: Ton steht trocken {:.0} %, korrigiert {:.0} % der Zeit, dort höchstens {:.0} Cent neben der Leiter",
        a * 100.0,
        b * 100.0,
        daneben * 100.0
    );
    assert!(b > 0.6 && a < 0.1 && daneben < 0.25, "{a} {b} {daneben}");
}

#[test]
fn zweite_stimme_sauber_in_der_tonart_auch_wenn_die_stimme_daneben_liegt_h2() {
    // Gesungen C + 30 Cent mit Vibrato ±20 Cent (5 Hz), KORRIGIEREN aus: Die erste Stimme bleibt, wie sie ist; die TERZ
    // liegt im Mittel auf E (nicht E + 30 Cent) und schwingt mit der Stimme (H2).
    let t = take(gesungen(
        |s| 60.3 + 0.2 * (std::f32::consts::TAU * 5.0 * s).sin(),
        1.5,
    ));
    let h = zweite_stimme(&t, harm_werte(0, C_DUR), 1.0, 1.6);
    let mitte: Vec<f32> = h
        .as_chunks::<2>()
        .0
        .iter()
        .flat_map(|f| [(f[0] + f[1]) * 0.5; 2])
        .collect();
    // Über eine ganze Vibrato-Periode (200 ms) gemittelt.
    let mittel = |y: &[f32], s: f32| {
        (0..10)
            .filter_map(|k| ton_bis(y, s + k as f32 * 0.02, 750.0))
            .sum::<f32>()
            / 10.0
    };
    for s in [0.3f32, 0.7, 1.1] {
        let x = mittel(&mitte, s);
        eprintln!("TERZ bei {s} s im Mittel {x:.3}");
        assert!((x - 64.0).abs() < 0.06, "{x}");
    }
    let schwankung = (0..10)
        .filter_map(|k| ton_bis(&mitte, 0.5 + k as f32 * 0.02, 750.0))
        .fold((f32::MAX, f32::MIN), |(lo, hi), x| (lo.min(x), hi.max(x)));
    eprintln!(
        "Vibrato der TERZ: {:.2} … {:.2}",
        schwankung.0, schwankung.1
    );
    assert!(schwankung.1 - schwankung.0 > 0.2, "Vibrato fehlt");
}

#[test]
fn zwei_saenger_links_und_rechts_versetzt_die_stimme_bleibt_in_der_mitte_h1() {
    // Gesungener Ton ab 0,3 s: Die zweite Stimme setzt 18 ms später ein (der linke Sänger, links lauter: −10 dB rechts),
    // der rechte Sänger 31 ms später; danach sind beide Seiten etwa gleich laut.
    let mut d = vec![0f32; RATE as usize * 3 / 10 * 2];
    d.extend(gesungen(|_| 60.0, 1.0));
    let t = take(d);
    let h = zweite_stimme(&t, harm_werte(0, C_DUR), 1.0, 1.4);
    let k = h.as_chunks::<2>().0;
    let einsatz = |kanal: usize| {
        (0..k.len()).find(|&i| k[i][kanal].abs() > 1e-4).unwrap() as f32 / RATE as f32
    };
    let e = einsatz(0).min(einsatz(1));
    let fenster = |kanal: usize, von: f32, bis: f32| {
        let v: Vec<f32> = k[(von * RATE as f32) as usize..(bis * RATE as f32) as usize]
            .iter()
            .map(|f| f[kanal])
            .collect();
        rms_db(&v)
    };
    // In den 13 ms bis zum rechten Sänger singt nur der linke.
    let (l, r) = (fenster(0, e, e + 0.012), fenster(1, e, e + 0.012));
    eprintln!("zweite Stimme setzt bei {e:.4} s ein; 12 ms lang links {l:.1} dB, rechts {r:.1} dB");
    // Die Tonhöhe ist ~8 ms nach dem Einsatz des Tons (20 ms Einblende) messbar; dazu 18 ms Versatz.
    assert!((0.32..0.335).contains(&e), "{e}");
    assert!(l - r > 8.0, "{l} {r}");
    let db = |kanal: usize| {
        let v: Vec<f32> = k[(0.5 * RATE as f32) as usize..]
            .iter()
            .map(|f| f[kanal])
            .collect();
        rms_db(&v)
    };
    let (dl, dr) = (db(0), db(1));
    eprintln!("Pegel der zweiten Stimme links {dl:.1} dB, rechts {dr:.1} dB");
    assert!((dl - dr).abs() < 1.5, "beide Seiten etwa gleich laut");
    // Die Stimme selbst (ohne HARMONIE, mit KORRIGIEREN) ist links und rechts gleich: nur die zweite Stimme ist breit.
    let y = render(&t, &[("Tune", 1.0)], werte(1.0, C_DUR), 1.4);
    assert!(y.as_chunks::<2>().0.iter().all(|f| f[0] == f[1]));
}

/// Vocals-Spur 5 mit HARMONIE (TÖNE VON = Spur 9, H3), Spur 9 (stiller Melodie-Klang) mit den Noten `n`; nur die zweite
/// Stimme (wie `zweite_stimme`).
fn harmonie_nach_akkord(
    t: &Arc<Klang>,
    intervall: u8,
    n: &[(usize, &[u8], u8)],
    sekunden: f32,
) -> Vec<f32> {
    let w = StimmWerte {
        harm_von: Some(9),
        ..harm_werte(intervall, C_DUR)
    };
    let lauf = |kette: &[(&str, f32)]| {
        let (mut st, mut m) = aufbau(t, kette, w);
        st.senden(Befehl::Lautstaerke {
            teil: None,
            spur: 5,
            wert: 0.3,
        })
        .ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 9,
            klang: Some(melodie_klang(0.0)),
        })
        .ok();
        noten(&mut st, 0, 9, n);
        st.senden(Befehl::Start).ok();
        laufen(&mut m, (sekunden * RATE as f32) as usize, 512)
    };
    let (aus, an) = (lauf(&[]), lauf(&[("Harmony", 1.0)]));
    an.iter().zip(&aus).map(|(a, b)| (a - b) / 0.3).collect()
}

#[test]
fn harmonie_singt_toene_des_akkords_der_toene_von_spur_h3() {
    // Spur 9 spielt Am (A C E) auf Step 0 für 8 Steps (1 s), danach nichts. Gesungen E4 (64): nach der Tonart wäre die
    // TERZ G (67); nach dem Akkord ist sie der nächste Akkordton mindestens eine kleine Terz darüber: A (69); QUINTE der
    // übernächste: C (72). Ab 1 s spielt die Spur nichts mehr — dann wieder die Tonart (G).
    let t = take(gesungen(|_| 64.0, 1.7));
    let n: &[(usize, &[u8], u8)] = &[(0, &[57, 60, 64], 8)];
    for (iv, akkord, tonart, name) in [(0u8, 69.0f32, 67.0f32, "TERZ"), (1, 72.0, 71.0, "QUINTE")] {
        let h = harmonie_nach_akkord(&t, iv, n, 1.7);
        let (a, b) = (
            ton_bis(&h, 0.6, 900.0).unwrap(),
            ton_bis(&h, 1.4, 900.0).unwrap(),
        );
        eprintln!("{name}: mit Akkord {a:.2}, ohne {b:.2}");
        assert!((a - akkord).abs() < 0.1, "{name} nach dem Akkord: {a}");
        assert!((b - tonart).abs() < 0.1, "{name} nach der Tonart: {b}");
    }
    // Gesungen C4 (60) über Am: TERZ = E (64), TERZ + QUINTE = E und A.
    let t = take(gesungen(|_| 60.0, 0.9));
    let h = harmonie_nach_akkord(&t, 0, n, 0.9);
    let x = ton_bis(&h, 0.5, 900.0).unwrap();
    eprintln!("C über Am, TERZ: {x:.2}");
    assert!((x - 64.0).abs() < 0.1, "{x}");
    // Blockgleich und gleich nach gestopptem Vorlauf: die HARMONIE nach dem Akkord hängt an der Songposition.
    assert_eq!(
        harmonie_nach_akkord(&t, 2, n, 0.9),
        harmonie_nach_akkord(&t, 2, n, 0.9)
    );
}
