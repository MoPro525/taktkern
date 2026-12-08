//! Lauf 8, T7 · Kit-Editor im Motor (B12): START, LÄNGE, ATTACK, RÜCKWÄRTS, DRIVE, BITCRUSH, CHOKE je Drum-Spur.
//! Gemessen mit echten Klängen der Bibliothek (TR-808) bei Grundpegel. Je Baustein drei Messungen (FEHLER.md Nr. 59):
//! Pegel vorher/nachher, Dauerbetrieb, still bei Stopp/Master 0.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::formen::Form;
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;
use motor::stimme::Anschlag;

const RATE: u32 = 48_000;

fn klaenge() -> HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = [
        "fischer-tr808-kit/r808-kick",
        "fischer-tr808-kit/r808-snare",
        "fischer-tr808-kit/r808-hat-closed",
        "fischer-tr808-kit/r808-hat-open",
        "fischer-tr808-kit/r808-snare#rueckwaerts",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

fn motor_mit(k: &Arc<Klang>, spur: usize, kit: Option<Form>) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::Klang {
        teil: None,
        spur,
        klang: Some(k.clone()),
    })
    .ok();
    if let Some(e) = kit {
        st.senden(Befehl::Form {
            teil: None,
            spur,
            form: e,
        })
        .ok();
    }
    (st, m)
}

fn schlag(st: &mut Steuerung, spur: usize) {
    st.senden(Befehl::NoteAn {
        a: Anschlag {
            spur,
            ton: 60,
            velo: 100,
            dauer: None,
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

/// Ein Schlag, `frames` lang gerechnet.
fn hoeren(k: &Arc<Klang>, kit: Option<Form>, frames: usize) -> Vec<f32> {
    let (mut st, mut m) = motor_mit(k, 0, kit);
    schlag(&mut st, 0);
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

/// Letzter Frame mit hörbarem Signal (> −80 dBFS).
fn letzter_ton(d: &[f32]) -> usize {
    d.as_chunks::<2>()
        .0
        .iter()
        .rposition(|f| f[0].abs().max(f[1].abs()) > 1e-4)
        .unwrap_or(0)
}

#[test]
fn grundstellung_ist_bitgleich_wie_ohne_kit_befehl() {
    let k = klaenge();
    for id in [
        "fischer-tr808-kit/r808-kick",
        "fischer-tr808-kit/r808-hat-open",
    ] {
        let a = hoeren(&k[id], None, RATE as usize);
        let b = hoeren(&k[id], Some(Form::default()), RATE as usize);
        assert!(
            a.iter().zip(&b).all(|(x, y)| x.to_bits() == y.to_bits()),
            "{id}"
        );
        assert!(spitze(&a) > 0.02, "es klingt: {}", spitze(&a));
    }
}

#[test]
fn start_und_laenge_waehlen_den_ausschnitt_das_gekuerzte_ende_knackt_nicht() {
    let k = klaenge();
    let kick = &k["fischer-tr808-kit/r808-kick"];
    let n = RATE as usize * 2;
    let voll = hoeren(kick, None, n);
    let ende_voll = letzter_ton(&voll);
    // START 50 %: der Anschlag (laut) fehlt, der Ausklang beginnt sofort; der Klang endet früher.
    let mitte = hoeren(
        kick,
        Some(Form {
            start: 0.5,
            ..Default::default()
        }),
        n,
    );
    assert!(
        effektiv(&mitte[..2 * 480]) < 0.5 * effektiv(&voll[..2 * 480]),
        "ohne den Anschlag leiser"
    );
    assert!(
        letzter_ton(&mitte) < ende_voll * 6 / 10,
        "{} vs {}",
        letzter_ton(&mitte),
        ende_voll
    );
    // LÄNGE 10 %: endet nach ≈ 10 % der Dateilänge (plus Ausblende), und die letzten Frames laufen weich gegen null.
    let frames_datei = kick.zonen[0].frames() as f64 * RATE as f64 / kick.zonen[0].rate as f64;
    let kurz = hoeren(
        kick,
        Some(Form {
            laenge: 0.1,
            ..Default::default()
        }),
        n,
    );
    let ende = letzter_ton(&kurz) as f64;
    assert!(
        (ende - 0.1 * frames_datei).abs() < 0.006 * RATE as f64 + 2.0,
        "Ende bei {ende}, Ziel {}",
        0.1 * frames_datei
    );
    let sprung = kurz
        .as_chunks::<2>()
        .0
        .windows(2)
        .map(|w| (w[1][0] - w[0][0]).abs())
        .fold(0.0f32, f32::max);
    let sprung_voll = voll
        .as_chunks::<2>()
        .0
        .windows(2)
        .map(|w| (w[1][0] - w[0][0]).abs())
        .fold(0.0f32, f32::max);
    assert!(
        sprung <= sprung_voll * 1.01,
        "kein Knack am Schnitt: {sprung} vs {sprung_voll}"
    );
}

#[test]
fn attack_blendet_ein() {
    let k = klaenge();
    let snare = &k["fischer-tr808-kit/r808-snare"];
    let voll = hoeren(snare, None, RATE as usize / 2);
    let weich = hoeren(
        snare,
        Some(Form {
            attack_s: 0.05,
            ..Default::default()
        }),
        RATE as usize / 2,
    );
    assert!(
        effektiv(&weich[..2 * 240]) < 0.1 * effektiv(&voll[..2 * 240]),
        "die ersten 5 ms fast still"
    );
    // Nach der Einblende ist es wieder das Original.
    let ab = 2 * (RATE as usize / 20 + 10);
    assert!(
        weich[ab..ab + 200]
            .iter()
            .zip(&voll[ab..ab + 200])
            .all(|(a, b)| (a - b).abs() < 1e-6)
    );
}

#[test]
fn rueckwaerts_ist_der_umgedrehte_puffer_ohne_unhoerbaren_ausklang() {
    let k = klaenge();
    let vor = &k["fischer-tr808-kit/r808-snare"].zonen[0].stereo();
    let zur = &k["fischer-tr808-kit/r808-snare#rueckwaerts"].zonen[0].stereo();
    // Lauf 11 (B30): der unhörbare Ausklang fällt weg — rückwärts kürzer; nach der Einblende (5 ms) ist das erste Frame
    // schon hörbar, das allererste ist 0 (kein Knacks am Schnitt).
    let spitze = vor.iter().fold(0.0f32, |a, x| a.max(x.abs()));
    let n = zur.len() / 2;
    let ein = (motor::formen::RUECKWAERTS_EINBLENDE_S * RATE as f32) as usize;
    assert!(n < vor.len() / 2, "gekürzt: {n} von {}", vor.len() / 2);
    assert_eq!([zur[0], zur[1]], [0.0, 0.0]);
    let gleich_danach = zur[2 * ein..2 * (2 * ein)]
        .iter()
        .fold(0.0f32, |a, x| a.max(x.abs()));
    assert!(
        gleich_danach > spitze * 0.01,
        "hörbar direkt nach der Einblende"
    );
    // Was nach der Einblende bleibt, ist genau der umgedrehte Anfang des Klangs.
    for i in [ein, ein + 1, n / 2, n - 1] {
        assert_eq!(zur[2 * i], vor[2 * (n - 1 - i)]);
        assert_eq!(zur[2 * i + 1], vor[2 * (n - 1 - i) + 1]);
    }
    // Hörbar: das Lauteste kommt am Ende statt am Anfang.
    let a = hoeren(
        &k["fischer-tr808-kit/r808-snare#rueckwaerts"],
        None,
        RATE as usize,
    );
    let ende = letzter_ton(&a);
    assert!(effektiv(&a[2 * (ende - 2400)..2 * ende]) > 3.0 * effektiv(&a[..2 * 2400]));
}

#[test]
fn drive_messung_1_pegel_bleibt_im_rahmen_und_unter_vollaussteuerung() {
    let k = klaenge();
    for id in [
        "fischer-tr808-kit/r808-kick",
        "fischer-tr808-kit/r808-snare",
        "fischer-tr808-kit/r808-hat-closed",
    ] {
        let a = hoeren(&k[id], None, RATE as usize);
        for menge in [0.3f32, 1.0] {
            let b = hoeren(
                &k[id],
                Some(Form {
                    drive: menge,
                    ..Default::default()
                }),
                RATE as usize,
            );
            let d = db(effektiv(&b), effektiv(&a));
            assert!((-1.0..=6.0).contains(&d), "{id} DRIVE {menge}: {d:.1} dB");
            assert!(spitze(&b) < 1.0, "{id}: Spitze {}", spitze(&b));
            assert!(
                b.iter().zip(&a).any(|(x, y)| (x - y).abs() > 1e-3),
                "{id}: DRIVE wirkt"
            );
        }
    }
}

#[test]
fn drive_haengt_nicht_vom_master_ab() {
    let k = klaenge();
    let kit = Some(Form {
        drive: 1.0,
        ..Default::default()
    });
    let laut = hoeren(&k["fischer-tr808-kit/r808-kick"], kit, RATE as usize / 4);
    let (mut st, mut m) = motor_mit(&k["fischer-tr808-kit/r808-kick"], 0, kit);
    st.senden(Befehl::Master(0.25)).ok();
    schlag(&mut st, 0);
    let leise = laufen(&mut m, RATE as usize / 4);
    // Gleiche Form, nur leiser: Verhältnis überall 0,25 (sonst zerrte es bei lautem Master stärker).
    for (x, y) in laut.iter().zip(&leise).filter(|(x, _)| x.abs() > 0.01) {
        assert!((y / x - 0.25).abs() < 1e-3, "{y} / {x}");
    }
}

#[test]
fn bitcrush_messung_1_pegel_und_wirkung() {
    let k = klaenge();
    for id in [
        "fischer-tr808-kit/r808-kick",
        "fischer-tr808-kit/r808-snare",
    ] {
        let a = hoeren(&k[id], None, RATE as usize);
        let b = hoeren(
            &k[id],
            Some(Form {
                bitcrush: 1.0,
                ..Default::default()
            }),
            RATE as usize,
        );
        let d = db(effektiv(&b), effektiv(&a));
        assert!((-3.0..=3.0).contains(&d), "{id}: {d:.1} dB");
        // 12 Frames gehalten: die meisten klingenden Frames gleichen ihrem Nachbarn (ohne BITCRUSH fast keiner)
        let anteil = |d: &[f32]| {
            let f = d.as_chunks::<2>().0;
            let klingend = f.iter().filter(|x| x[0] != 0.0).count().max(1);
            f.windows(2)
                .filter(|w| w[0] == w[1] && w[0][0] != 0.0)
                .count() as f32
                / klingend as f32
        };
        assert!(
            anteil(&b) > 0.8 && anteil(&a) < 0.05,
            "{id}: {} / {}",
            anteil(&b),
            anteil(&a)
        );
    }
}

/// Messung 2 (Dauerbetrieb) und 3 (Stille) für DRIVE, BITCRUSH, ATTACK, START/LÄNGE und CHOKE zusammen: ein Beat über
/// 16 Takte, gleichmäßiger Pegel von Anfang bis Ende, kein NaN, still nach Stopp und bei Master 0.
#[test]
fn messung_2_und_3_dauerbetrieb_und_stille() {
    let k = klaenge();
    let aufbau = || {
        let (mut st, m) = neu(RATE);
        st.senden(Befehl::Tempo(120.0)).ok();
        for (spur, id) in [
            (0, "fischer-tr808-kit/r808-kick"),
            (1, "fischer-tr808-kit/r808-snare#rueckwaerts"),
            (2, "fischer-tr808-kit/r808-hat-closed"),
            (3, "fischer-tr808-kit/r808-hat-open"),
        ] {
            st.senden(Befehl::Klang {
                teil: None,
                spur,
                klang: Some(k[id].clone()),
            })
            .ok();
            st.senden(Befehl::Form {
                teil: None,
                spur,
                form: Form {
                    start: 0.02 * spur as f32,
                    laenge: 0.6,
                    attack_s: 0.002,
                    drive: 0.8,
                    bitcrush: 0.5,
                    choke: if spur >= 2 { 1 } else { 0 },
                    ..Default::default()
                },
            })
            .ok();
        }
        for i in 0..16 {
            let spur = [0, 2, 3, 2][i % 4];
            let s = Step {
                toene: 60.into(),
                laenge: 0,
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
            };
            st.senden(Befehl::Step {
                teil: 0,
                spur,
                index: i,
                step: Some(s),
            })
            .ok();
            if i % 8 == 4 {
                st.senden(Befehl::Step {
                    teil: 0,
                    spur: 1,
                    index: i,
                    step: Some(s),
                })
                .ok();
            }
        }
        st.senden(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        })
        .ok();
        st.senden(Befehl::Start).ok();
        (st, m)
    };
    let (mut st, mut m) = aufbau();
    let takt = RATE as usize * 2; // 120 BPM, 4/4
    let d = laufen(&mut m, 16 * takt);
    assert!(d.iter().all(|x| x.is_finite()));
    assert!(spitze(&d) < 1.0);
    let erster = effektiv(&d[..2 * takt]);
    let letzter = effektiv(&d[2 * 15 * takt..]);
    assert!(
        db(letzter, erster).abs() < 0.5,
        "Dauerbetrieb: {erster} → {letzter}"
    );
    // Stopp: nach dem Ausklang still (kein Rest aus Drive/Crush-Zustand).
    st.senden(Befehl::Halt).ok();
    let nach = laufen(&mut m, RATE as usize);
    assert_eq!(spitze(&nach[2 * RATE as usize / 2..]), 0.0);
    // Master 0: still.
    let (mut st, mut m) = aufbau();
    st.senden(Befehl::Master(0.0)).ok();
    assert_eq!(spitze(&laufen(&mut m, 4 * takt)), 0.0);
}

#[test]
fn choke_schneidet_die_andere_spur_derselben_gruppe_ab_werkskits_nicht() {
    let k = klaenge();
    let messen = |gruppen: [u8; 2]| {
        let (mut st, mut m) = neu(RATE);
        for (spur, id) in [
            (2, "fischer-tr808-kit/r808-hat-closed"),
            (3, "fischer-tr808-kit/r808-hat-open"),
        ] {
            st.senden(Befehl::Klang {
                teil: None,
                spur,
                klang: Some(k[id].clone()),
            })
            .ok();
            st.senden(Befehl::Form {
                teil: None,
                spur,
                form: Form {
                    choke: gruppen[spur - 2],
                    ..Default::default()
                },
            })
            .ok();
        }
        schlag(&mut st, 3); // offene Hi-Hat
        laufen(&mut m, RATE as usize / 10);
        schlag(&mut st, 2); // geschlossene
        laufen(&mut m, RATE as usize / 50); // 20 ms: Ausblende (5 ms) ist vorbei
        m.klingend()
    };
    assert_eq!(messen([0, 0]), 2, "ohne Gruppe klingen beide");
    assert_eq!(messen([1, 2]), 2, "verschiedene Gruppen schneiden nicht");
    assert_eq!(messen([1, 1]), 1, "Gruppe A: die offene endet");
}

#[test]
fn bitcrush_haengt_nicht_vom_master_ab_und_verstummt_nie() {
    // Abschluss-Gegenprüfung Lauf 8, Befund 1: bei Master 25 % war die Hi-Hat mit BITCRUSH 100 % still.
    let k = klaenge();
    for id in [
        "fischer-tr808-kit/r808-hat-closed",
        "fischer-tr808-kit/r808-kick",
    ] {
        let kit = Some(Form {
            bitcrush: 1.0,
            ..Default::default()
        });
        let laut = hoeren(&k[id], kit, RATE as usize / 4);
        for master in [0.25f32, 0.1] {
            let (mut st, mut m) = motor_mit(&k[id], 0, kit);
            st.senden(Befehl::Master(master)).ok();
            schlag(&mut st, 0);
            let leise = laufen(&mut m, RATE as usize / 4);
            assert!(effektiv(&leise) > 0.0, "{id} bei Master {master} still");
            for (x, y) in laut.iter().zip(&leise).filter(|(x, _)| x.abs() > 0.01) {
                assert!((y / x - master).abs() < 1e-3, "{id}: {y} / {x}");
            }
        }
    }
}

// --- Lauf 9, T10 · FORMEN für Melodie-Klänge: Hüllkurve, Filter, LFO, Unison, MONO/POLY, GLIDE ---------------------
// Je Baustein drei Messungen (FEHLER 59): Pegel mit echten Klängen bei Grundpegel, Dauerbetrieb, still bei Master 0/Stopp.

fn melodie() -> HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = ["ms-jx8p-dark-pad", "fp-lately-bass", "ta-pianet-t"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

fn ton(st: &mut Steuerung, spur: usize, ton: u8, dauer: Option<u64>) {
    st.senden(Befehl::NoteAn {
        a: Anschlag {
            spur,
            ton,
            velo: 100,
            dauer,
        },
        gleiten_s: 0.0,
    })
    .ok();
}

/// Ein Ton (A3) der Spur 11 mit `form`, `frames` lang.
fn melodie_hoeren(k: &Arc<Klang>, form: Option<Form>, frames: usize) -> Vec<f32> {
    let (mut st, mut m) = motor_mit(k, 11, form);
    ton(&mut st, 11, 57, Some(frames as u64 / 2));
    laufen(&mut m, frames)
}

#[test]
fn formen_grundstellung_bitgleich_auch_fuer_melodie() {
    let k = melodie();
    for id in ["ms-jx8p-dark-pad", "fp-lately-bass", "ta-pianet-t"] {
        let a = melodie_hoeren(&k[id], None, RATE as usize);
        let b = melodie_hoeren(&k[id], Some(Form::default()), RATE as usize);
        assert!(
            a.iter().zip(&b).all(|(x, y)| x.to_bits() == y.to_bits()),
            "{id}"
        );
        assert!(spitze(&a) > 0.01, "{id} klingt");
    }
}

#[test]
fn formen_filter_pegel_dauer_stille() {
    use motor::formen::{FilterTyp, LfoZiel};
    let k = melodie();
    let pad = &k["ms-jx8p-dark-pad"];
    let trocken = melodie_hoeren(pad, None, RATE as usize);
    // (1) Pegel: Tiefpass zu = leiser, Resonanz voll höchstens +12 dB Spitze, Hochpass/Bandpass endlich und leiser.
    for (typ, f, reso) in [
        (FilterTyp::Tiefpass, 0.3, 0.0),
        (FilterTyp::Tiefpass, 0.5, 1.0),
        (FilterTyp::Hochpass, 0.6, 0.5),
        (FilterTyp::Bandpass, 0.5, 1.0),
    ] {
        let form = Form {
            filter: typ,
            frequenz: f,
            resonanz: reso,
            ..Form::default()
        };
        let d = melodie_hoeren(pad, Some(form), RATE as usize);
        assert!(d.iter().all(|x| x.is_finite()), "{typ:?}");
        let (de, ds) = (
            db(effektiv(&d), effektiv(&trocken)),
            db(spitze(&d), spitze(&trocken)),
        );
        // Untergrenze (Zwischenhalt 2, Befund 11): auch mit voller Resonanz nicht fast stumm. Obergrenze seit B4
        // (Effekt-Prüfung, Willi 2026-11-30): der Ausgleich halbiert sich, die Betonung an der Eckfrequenz darf einen
        // Klang mit viel Energie dort um ein paar dB anheben (gemessen +2,7 dB beim Pad mit Tiefpass 0,5, Resonanz voll).
        assert!(
            de < 4.0 && de > -24.0 && ds < 12.0,
            "{typ:?} f{f} r{reso}: {de:.1} dB eff., {ds:.1} dB Spitze"
        );
    }
    // Jeder Typ filtert überhaupt (FEHLER 74/Befund 11: eine Obergrenze allein wäre auch für „tut nichts“ grün):
    // Tiefpass ganz unten und Hochpass ganz oben nehmen das meiste weg, Bandpass ohne Resonanz liegt dazwischen.
    for (typ, f, unter, ober) in [
        (FilterTyp::Tiefpass, 0.1, -60.0, -10.0),
        (FilterTyp::Hochpass, 0.9, -60.0, -10.0),
        (FilterTyp::Bandpass, 0.5, -30.0, -2.0),
    ] {
        let d = melodie_hoeren(
            pad,
            Some(Form {
                filter: typ,
                frequenz: f,
                ..Form::default()
            }),
            RATE as usize,
        );
        let de = db(effektiv(&d), effektiv(&trocken));
        assert!(
            de > unter && de < ober,
            "{typ:?} f{f}: {de:.1} dB statt {unter}…{ober}"
        );
    }
    // (2) Dauerbetrieb: gehalten 10 s, Resonanz voll, LFO auf den Filter und Hüllkurve — bleibt stabil.
    let form = Form {
        frequenz: 0.4,
        resonanz: 1.0,
        filter_huelle: 0.8,
        lfo_ziel: LfoZiel::Filter,
        lfo_tempo: 6,
        lfo_tiefe: 1.0,
        sustain: 0.6,
        ..Form::default()
    };
    // Das Pad schwillt selbst an: verglichen wird mit demselben Ton ohne FORMEN-Filter, und Sekunde 8–10 mit 5–7.
    let zehn = |f: Form| {
        let (mut st, mut m) = motor_mit(pad, 11, Some(f));
        st.senden(Befehl::Klangformung {
            teil: None,
            spur: 11,
            filter: 50.0,
            decay: 40.0,
            hall: 0.0,
        })
        .ok();
        ton(&mut st, 11, 57, None);
        laufen(&mut m, 10 * RATE as usize)
    };
    let d = zehn(form);
    let ohne = zehn(Form {
        sustain: 0.6,
        ..Form::default()
    });
    assert!(d.iter().all(|x| x.is_finite()));
    let sek = |d: &[f32], von: usize, bis: usize| {
        spitze(&d[von * RATE as usize * 2..bis * RATE as usize * 2])
    };
    let (mitte, ende, roh) = (sek(&d, 5, 7), sek(&d, 8, 10), sek(&ohne, 8, 10));
    assert!(
        ende > 0.0 && ende < mitte * 1.5 && db(ende, roh) < 12.0,
        "stabil: 5–7 s {mitte}, 8–10 s {ende}, ohne Filter {roh}"
    );
    // (3) Master 0 = still.
    let (mut st, mut m) = motor_mit(pad, 11, Some(form));
    st.senden(Befehl::Master(0.0)).ok();
    ton(&mut st, 11, 57, None);
    assert_eq!(spitze(&laufen(&mut m, RATE as usize)), 0.0);
}

#[test]
fn formen_lfo_lautstaerke_tonhoehe_pegel_und_stille() {
    use motor::formen::{LfoForm, LfoZiel};
    let k = melodie();
    let pad = &k["ms-jx8p-dark-pad"];
    let trocken = melodie_hoeren(pad, None, RATE as usize);
    // Lautstärke, Tiefe voll: leiser, aber nicht still; schwankt im Takt.
    let laut = melodie_hoeren(
        pad,
        Some(Form {
            lfo_ziel: LfoZiel::Lautstaerke,
            lfo_tempo: 5,
            lfo_tiefe: 1.0,
            lfo_form: LfoForm::Rechteck,
            ..Form::default()
        }),
        RATE as usize,
    );
    let d = db(effektiv(&laut), effektiv(&trocken));
    assert!((-8.0..-1.0).contains(&d), "Tremolo {d:.1} dB");
    // Rechteck bei voller Tiefe: in der einen Hälfte jedes Schritts still.
    let stille = laut[..RATE as usize]
        .as_chunks::<2>()
        .0
        .iter()
        .filter(|f| f[0] == 0.0 && f[1] == 0.0)
        .count();
    // 1/8 bei 90 BPM = 16 000 Frames je Schritt, die zweite Hälfte still: in den ersten 0,5 s (Note an) 8000 Frames.
    assert!(
        stille >= 7_900,
        "Rechteck schaltet ab: {stille} stille Frames"
    );
    // Tonhöhe: anderer Verlauf, Pegel bleibt (±3 dB).
    let ton_lfo = melodie_hoeren(
        pad,
        Some(Form {
            lfo_ziel: LfoZiel::Tonhoehe,
            lfo_tempo: 4,
            lfo_tiefe: 0.2,
            ..Form::default()
        }),
        RATE as usize,
    );
    assert!(ton_lfo != trocken);
    assert!(db(effektiv(&ton_lfo), effektiv(&trocken)).abs() < 3.0);
    // Dauerbetrieb 10 s mit Tonhöhen-LFO: endlich, klingt bis zum Ende.
    let (mut st, mut m) = motor_mit(
        pad,
        11,
        Some(Form {
            lfo_tiefe: 1.0,
            lfo_tempo: 6,
            ..Form::default()
        }),
    );
    ton(&mut st, 11, 57, None);
    let d = laufen(&mut m, 10 * RATE as usize);
    assert!(d.iter().all(|x| x.is_finite()) && spitze(&d[d.len() - 4_800..]) > 0.0);
}

#[test]
fn formen_unison_stimmen_pegel_stopp() {
    let k = melodie();
    let pad = &k["ms-jx8p-dark-pad"];
    // F27: Mit UNISON ±8 Cent schweben die Stimmen langsamer; gemessen über 4 s, damit eine Schwebung ganz drin ist.
    let eine = {
        let (mut st, mut m) = motor_mit(pad, 11, None);
        ton(&mut st, 11, 57, None);
        laufen(&mut m, 4 * RATE as usize)
    };
    for n in 2..=4u8 {
        let form = Form {
            unison: n,
            ..Form::default()
        };
        let (mut st, mut m) = motor_mit(pad, 11, Some(form));
        ton(&mut st, 11, 57, None);
        let d = laufen(&mut m, 4 * RATE as usize);
        assert_eq!(m.klingend(), n as usize, "UNISON {n}: {n} Stimmen je Ton");
        let pegel = db(effektiv(&d), effektiv(&eine));
        assert!(pegel.abs() < 3.0, "UNISON {n}: {pegel:.1} dB");
        st.senden(Befehl::Stopp).ok();
        laufen(&mut m, 512);
        assert_eq!(m.klingend(), 0, "Stopp beendet alle Unison-Stimmen");
    }
}

#[test]
fn formen_sustain_und_release() {
    let k = melodie();
    let pad = &k["ms-jx8p-dark-pad"];
    // SUSTAIN 0,5 mit DECAY 30: nach 3 s um −6 dB (±1,5 dB) gegenüber demselben Ton ohne Abklingen (das Pad schwillt
    // selbst an, darum der Vergleich am selben Zeitpunkt), und die Stimme klingt weiter.
    let mit_decay = |decay: f32| {
        let (mut st, mut m) = motor_mit(
            pad,
            11,
            Some(Form {
                sustain: 0.5,
                ..Form::default()
            }),
        );
        st.senden(Befehl::Klangformung {
            teil: None,
            spur: 11,
            filter: 50.0,
            decay,
            hall: 0.0,
        })
        .ok();
        ton(&mut st, 11, 57, None);
        let d = laufen(&mut m, 4 * RATE as usize);
        (
            effektiv(&d[RATE as usize * 6..RATE as usize * 7]),
            m.klingend(),
        )
    };
    let ((gehalten, n), (offen, _)) = (mit_decay(30.0), mit_decay(100.0));
    let abfall = db(gehalten, offen);
    assert!(
        (-7.5..-4.5).contains(&abfall),
        "Sustain-Pegel {abfall:.1} dB"
    );
    assert!(n > 0);
    // Ohne SUSTAIN endet sie (wie bisher).
    let (mut st, mut m) = motor_mit(pad, 11, None);
    st.senden(Befehl::Klangformung {
        teil: None,
        spur: 11,
        filter: 50.0,
        decay: 30.0,
        hall: 0.0,
    })
    .ok();
    ton(&mut st, 11, 57, None);
    laufen(&mut m, 4 * RATE as usize);
    assert_eq!(m.klingend(), 0);
    // RELEASE 50 ms: 0,1 s nach dem Notenende still; natürlich klingt das Pad dann noch.
    let kurz = melodie_hoeren(
        pad,
        Some(Form {
            release_s: Some(0.05),
            ..Form::default()
        }),
        RATE as usize,
    );
    let natur = melodie_hoeren(pad, None, RATE as usize);
    let nach = RATE as usize / 2 + RATE as usize / 10;
    assert_eq!(spitze(&kurz[nach * 2..]), 0.0, "RELEASE 50 ms");
    assert!(
        spitze(&natur[nach * 2..]) > 0.001,
        "natürlicher Ausklang länger"
    );
}

#[test]
fn formen_mono_poly_und_glide() {
    use motor::formen::Stimmen;
    let k = melodie();
    // Pad (vom Klang mehrstimmig) auf MONO: der zweite Ton beendet den ersten.
    let (mut st, mut m) = motor_mit(
        &k["ms-jx8p-dark-pad"],
        11,
        Some(Form {
            stimmen: Stimmen::Mono,
            ..Form::default()
        }),
    );
    ton(&mut st, 11, 57, None);
    laufen(&mut m, 4_800);
    ton(&mut st, 11, 60, None);
    laufen(&mut m, 4_800);
    assert_eq!(m.klingend(), 1);
    // Bass (vom Klang einstimmig) auf POLY: beide klingen.
    let (mut st, mut m) = motor_mit(
        &k["fp-lately-bass"],
        8,
        Some(Form {
            stimmen: Stimmen::Poly,
            ..Form::default()
        }),
    );
    ton(&mut st, 8, 45, None);
    laufen(&mut m, 4_800);
    ton(&mut st, 8, 48, None);
    laufen(&mut m, 4_800);
    assert_eq!(m.klingend(), 2);
    // GLIDE 0,1 s auf dem Bass: der zweite Ton gleitet — dieselbe Stimme, kein neuer Anschlag, keine Ausblende.
    let (mut st, mut m) = motor_mit(
        &k["fp-lately-bass"],
        8,
        Some(Form {
            glide_s: 0.1,
            ..Form::default()
        }),
    );
    ton(&mut st, 8, 45, None);
    laufen(&mut m, 4_800);
    ton(&mut st, 8, 48, None);
    let d = laufen(&mut m, 4_800);
    assert_eq!(m.klingend(), 1);
    assert!(spitze(&d) > 0.01);
    // Ohne GLIDE schneidet der zweite Ton den ersten (5 ms Ausblende, neuer Anschlag) — wie bisher; es klingt anders.
    let (mut st, mut m) = motor_mit(&k["fp-lately-bass"], 8, None);
    ton(&mut st, 8, 45, None);
    laufen(&mut m, 4_800);
    ton(&mut st, 8, 48, None);
    let ohne = laufen(&mut m, 4_800);
    assert_eq!(m.klingend(), 1);
    assert!(ohne != d, "GLIDE gleitet statt neu anzuschlagen");
    // … und die Tonhöhe ändert sich wirklich (Zwischenhalt 2, Befund 19): anders als derselbe Ton ohne zweite Note.
    let (mut st, mut m) = motor_mit(
        &k["fp-lately-bass"],
        8,
        Some(Form {
            glide_s: 0.1,
            ..Form::default()
        }),
    );
    ton(&mut st, 8, 45, None);
    laufen(&mut m, 4_800);
    let bleibt = laufen(&mut m, 4_800);
    assert!(bleibt != d, "GLIDE ändert die Tonhöhe");
}

#[test]
fn formen_attack_vor_decay_und_locks_fuer_unison_und_arp() {
    // Zwischenhalt 2, Befund 1: DECAY beginnt nach der Einblende — ATTACK 0,5 s + DECAY 30 erreicht fast die volle Höhe.
    let k = melodie();
    let reed = &k["ta-pianet-t"];
    let mit = |form: Form| {
        let (mut st, mut m) = motor_mit(reed, 11, Some(form));
        st.senden(Befehl::Klangformung {
            teil: None,
            spur: 11,
            filter: 50.0,
            decay: 30.0,
            hall: 0.0,
        })
        .ok();
        ton(&mut st, 11, 57, None);
        let d = laufen(&mut m, RATE as usize);
        (spitze(&d), m.klingend())
    };
    let (ohne, _) = mit(Form::default());
    let (attack, _) = mit(Form {
        attack_s: 0.5,
        ..Form::default()
    });
    assert!(
        db(attack, ohne) > -6.0,
        "ATTACK + DECAY: {:.1} dB",
        db(attack, ohne)
    );
    // Befund 5: LOCK DECAY 0 eines Steps gilt für alle UNISON-Stimmen; Befund 6: auch für jeden Arp-Ton.
    use motor::sequencer::{Step, Toene};
    let step_mit = |form: Form, toene: &[u8], art: u8, lock: bool| {
        let (mut st, mut m) = motor_mit(reed, 11, Some(form));
        st.senden(Befehl::Step {
            teil: 0,
            spur: 11,
            index: 0,
            step: Some(Step {
                toene: Toene::neu(toene),
                laenge: 16,
                velo: 100,
                chance: 100,
                art,
                arp_tempo: 1,
                bruchteil: 0,
                ohne_ton: false,
                locks: {
                    let mut l = motor::formung::Locks::default();
                    l.decay = lock.then_some(0);
                    l
                },
                ..Default::default()
            }),
        })
        .ok();
        st.senden(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        })
        .ok();
        st.senden(Befehl::Start).ok();
        let d = laufen(&mut m, RATE as usize / 2);
        (effektiv(&d), m.klingend())
    };
    let (_, n) = step_mit(
        Form {
            unison: 3,
            ..Form::default()
        },
        &[57],
        0,
        true,
    );
    assert_eq!(n, 0, "LOCK DECAY 0 beendet alle drei Unison-Stimmen");
    let (ohne_lock, _) = step_mit(Form::default(), &[57, 60, 64], 1, false);
    let (mit_lock, _) = step_mit(Form::default(), &[57, 60, 64], 1, true);
    assert!(
        db(mit_lock, ohne_lock) < -10.0,
        "ARP mit LOCK DECAY 0 deutlich leiser: {:.1} dB",
        db(mit_lock, ohne_lock)
    );
}

/// Lauf 11 (B30): RÜCKWÄRTS ist hörbar, bevor der nächste Schlag kommt — über die ganze Bibliothek, jede Zone
/// (Gegenprüfung Lauf 11, Befunde 1 und 2: vorher nur Zone 0 von drei Klängen, E-Piano blieb 5 s still). Untergrenze:
/// die Spitze bleibt (±0,5 dB, die Einblende trifft sie nie); Obergrenze für den Einsatz: −20 dB nach höchstens 0,31 s.
#[test]
fn rueckwaerts_wird_frueh_laut_in_jeder_zone_der_bibliothek() {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let mut ids: Vec<String> = Vec::new();
    for ins in &bib.verzeichnis.instruments {
        if ins.pieces.is_empty() {
            ids.push(ins.id.clone());
        } else {
            ids.extend(ins.pieces.iter().map(|t| format!("{}/{}", ins.id, t.id)));
        }
    }
    let mut zu_spaet = Vec::new();
    for id in &ids {
        let (Ok(vor), Ok(zur)) = (bib.laden(id), bib.laden(&format!("{id}#rueckwaerts"))) else {
            continue;
        };
        for (zv, zr) in vor.zonen.iter().zip(&zur.zonen) {
            let spitze = |d: &[f32]| d.iter().fold(0.0f32, |a, x| a.max(x.abs()));
            // Spitze außerhalb der Einblende (endet ein Klang laut, liegt seine Spitze rückwärts in den ersten 5 ms).
            let ein = (motor::formen::RUECKWAERTS_EINBLENDE_S * zr.rate as f32) as usize * 2;
            let (dv, dr) = (zv.stereo(), zr.stereo());
            let n = dr.len();
            if n <= ein {
                continue;
            }
            let (sv, sr) = (spitze(&dv[..n - ein]), spitze(&dr[ein..]));
            if sv == 0.0 {
                continue;
            }
            assert!(
                db(sr, sv).abs() < 0.5,
                "{id} (MIDI {}): Spitze {sr} statt {sv}",
                zv.midi
            );
            let laut = dr
                .as_chunks::<2>()
                .0
                .iter()
                .position(|f| f[0].abs().max(f[1].abs()) > sv * 0.1)
                .expect("wird laut") as f32
                / zr.rate as f32;
            if laut > 0.31 {
                zu_spaet.push(format!("{id} MIDI {}: {laut:.2} s", zv.midi));
            }
        }
    }
    assert!(ids.len() > 300, "ganze Bibliothek: {}", ids.len());
    assert!(zu_spaet.is_empty(), "rückwärts zu spät laut: {zu_spaet:?}");
}

/// Lauf 11 (B30, Gegenprüfung Befund 2): Pegel über den Motor gerendert — rückwärts so laut wie vorwärts (±1,5 dB,
/// Ober- und Untergrenze), für einen Schlag und ein E-Piano; ohne RÜCKWÄRTS unverändert (`klang_referenz.rs`).
#[test]
fn rueckwaerts_klingt_im_motor_so_laut_wie_vorwaerts() {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    for (id, ton) in [
        ("fischer-tr808-kit/r808-kick", 60u8),
        ("vcsl-tx81z-epiano", 57),
    ] {
        let mut pegel = Vec::new();
        for k in [id.to_string(), format!("{id}#rueckwaerts")] {
            let klang = Arc::new(bib.laden(&k).expect("ladbar"));
            let (mut st, mut m) = neu(RATE);
            st.senden(Befehl::Klang {
                teil: None,
                spur: 0,
                klang: Some(klang),
            })
            .ok();
            st.senden(Befehl::NoteAn {
                a: Anschlag {
                    spur: 0,
                    ton,
                    velo: 100,
                    dauer: Some(8 * RATE as u64),
                },
                gleiten_s: 0.0,
            })
            .ok();
            pegel.push(spitze(&laufen(&mut m, 9 * RATE as usize)));
        }
        assert!(pegel[1] > 0.05, "{id}: rückwärts zu leise");
        assert!(
            db(pegel[1], pegel[0]).abs() < 1.5,
            "{id}: rückwärts {} gegen {}",
            pegel[1],
            pegel[0]
        );
    }
}
