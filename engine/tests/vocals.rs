//! Lauf 16 (B34) · Wiedergabe der Takes einer Vocals-Spur (Regeln 2, 11, 14): Der aktive Take des Teils startet mit
//! der Spur, läuft mit ihr im Kreis, wird am Teil-Ende abgeschnitten; ein kürzerer ist danach still, ein längerer wird
//! am nächsten Durchlauf abgeschnitten; bei Tempowechsel wird nichts gedehnt. Takes liegen je Teil; ein Teil ohne Take
//! ist still. Export = Echtzeit (bitgleich bei jeder Blockgröße und nach gestopptem Vorlauf, FEHLER 108/113).
//!
//! Der Take ist eine Rampe (jeder Frame ein anderer Wert): So zeigt der Ausgang, welcher Frame des Takes gerade spielt.

use std::sync::Arc;

use motor::bibliothek::{Klang, Zone};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;

const RATE: u32 = 48_000;
/// 120 BPM: ein Sechzehntel = 6000 Frames.
const D: usize = 6000;

/// Take wie aus `takes::laden`: Einmal-Schlag, Ton 60, Rampe 0,01 … ~0,5 über `frames`.
fn take(frames: usize) -> Arc<Klang> {
    let mut daten = Vec::with_capacity(frames * 2);
    for f in 0..frames {
        let x = 0.01 + 0.49 * f as f32 / frames as f32;
        daten.push(x);
        daten.push(x);
    }
    Arc::new(Klang {
        id: format!("take:p:t-{frames}"),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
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

/// Der Anschlag, den die Oberfläche für eine Vocals-Spur schickt (`musik.ts` `stepBefehl`).
fn vocals_step() -> Step {
    Step {
        toene: 60.into(),
        laenge: 0,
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

/// Vocals-Spur 5 in `teile` Teilen, Spurlänge `len` Steps; Take je Teil aus `takes`.
fn aufbau(teile: usize, len: usize, takes: &[(usize, Arc<Klang>)]) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::Tempo(120.0)).ok();
    st.senden(Befehl::TeilAnzahl(teile)).ok();
    for teil in 0..teile {
        st.senden(Befehl::Step {
            teil,
            spur: 5,
            index: 0,
            step: Some(vocals_step()),
        })
        .ok();
        st.senden(Befehl::SpurLaenge {
            teil,
            spur: 5,
            laenge: len,
        })
        .ok();
        st.senden(Befehl::TeilLaenge {
            teil,
            sechzehntel: len.max(16) as f64,
        })
        .ok();
        st.senden(Befehl::Hoerbar {
            teil,
            maske: 0xFFFF,
        })
        .ok();
    }
    for (teil, k) in takes {
        st.senden(Befehl::Take {
            teil: *teil,
            spur: 5,
            klang: Some(k.clone()),
        })
        .ok();
    }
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

fn l(d: &[f32], f: usize) -> f32 {
    d[f * 2]
}

#[test]
fn take_startet_mit_der_spur_und_laeuft_mit_ihr_im_kreis() {
    // Spur 16 Steps = 96 000 Frames; Take genau so lang.
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(16 * D))]);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 40 * D, 512);
    // Gleiche Stelle im ersten und zweiten Durchlauf, früh und spät im Take.
    for f in [100, 7 * D, 15 * D] {
        assert!(l(&d, f) > 0.0, "klingt bei {f}");
        assert!(
            (l(&d, f) - l(&d, f + 16 * D)).abs() < 1e-6,
            "Frame {f}: {} vs {}",
            l(&d, f),
            l(&d, f + 16 * D)
        );
    }
    // Die Rampe steigt innerhalb eines Durchlaufs (der Take spielt vorwärts in Originalgeschwindigkeit).
    assert!(l(&d, 15 * D) > l(&d, 7 * D) && l(&d, 7 * D) > l(&d, 100));
    // Verhältnis der Pegel = Verhältnis der Rampe an diesen Frames (keine Dehnung, keine Tonhöhenänderung).
    let erwartet = |f: usize| 0.01 + 0.49 * f as f32 / (16 * D) as f32;
    let k = l(&d, 7 * D) / erwartet(7 * D);
    assert!(k > 0.1, "{k}");
    assert!(
        (l(&d, 15 * D) / erwartet(15 * D) - k).abs() < 0.01 * k,
        "gleiche Verstärkung über den ganzen Take"
    );
}

#[test]
fn kuerzerer_take_ist_danach_still_laengerer_wird_abgeschnitten() {
    // Kürzer: 10 Steps auf einer 16er-Spur → ab Step 10 (plus Ausklang 10 ms) still bis zum nächsten Durchlauf.
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(10 * D))]);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 20 * D, 512);
    assert!(l(&d, 9 * D) > 0.0);
    assert!((11 * D..16 * D).all(|f| l(&d, f) == 0.0), "still");
    assert!(l(&d, 16 * D + 100) > 0.0, "nächster Durchlauf");
    // Länger: 24 Steps auf einer 16er-Spur → am Anfang des nächsten Durchlaufs beginnt er von vorn (kurze Ausblende).
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(24 * D))]);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 20 * D, 512);
    assert!(
        (l(&d, 16 * D + 2000) - l(&d, 2000)).abs() < 1e-6,
        "von vorn: {} vs {}",
        l(&d, 16 * D + 2000),
        l(&d, 2000)
    );
}

#[test]
fn takes_gehoeren_zum_teil_kette_spielt_jeden_teil_mit_seinem_take_und_schneidet_am_teil_ende() {
    // Zwei Teile à 16 Steps, KETTE an. Teil 1 hat einen langen Take (24 Steps), Teil 2 keinen: am Teil-Ende wird der
    // Take abgeschnitten, Teil 2 ist still. Danach Teil 1 wieder mit seinem Take.
    let (mut st, mut m) = aufbau(2, 16, &[(0, take(24 * D))]);
    st.senden(Befehl::TeilKette(true)).ok();
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 34 * D, 256);
    assert!(l(&d, 15 * D) > 0.0);
    // ABSCHNEIDE_S-Ausblende am Teil-Ende, danach still.
    assert!(
        (16 * D + 1000..32 * D).all(|f| l(&d, f) == 0.0),
        "Teil 2 ohne Take still"
    );
    assert!(
        (l(&d, 32 * D + 3000) - l(&d, 3000)).abs() < 1e-6,
        "Teil 1 wieder von vorn"
    );
    // Teil 2 bekommt einen eigenen Take: dann klingt dort dieser.
    let (mut st, mut m) = aufbau(2, 16, &[(0, take(16 * D)), (1, take(8 * D))]);
    st.senden(Befehl::TeilKette(true)).ok();
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 32 * D, 256);
    assert!(l(&d, 16 * D + 4 * D) > 0.0);
    // Die kurze Rampe (8 Steps) steigt doppelt so schnell wie die lange.
    assert!(l(&d, 16 * D + 7 * D) > l(&d, 7 * D) * 1.5);
    assert!(
        (16 * D + 9 * D..32 * D).all(|f| l(&d, f) == 0.0),
        "kurzer Take danach still"
    );
}

#[test]
fn tempowechsel_dehnt_den_take_nicht() {
    // 120 → 60 BPM mitten im ersten Durchlauf: Der Take läuft in seiner Zeit weiter (Frame für Frame gleich), nur der
    // nächste Durchlauf beginnt später.
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(16 * D))]);
    st.senden(Befehl::Start).ok();
    let mut d = laufen(&mut m, 4 * D, 500);
    st.senden(Befehl::Tempo(60.0)).ok();
    d.extend(laufen(&mut m, 26 * D, 500));
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(16 * D))]);
    st.senden(Befehl::Start).ok();
    let gleich = laufen(&mut m, 16 * D, 500);
    for f in [5 * D, 10 * D, 15 * D] {
        assert!((l(&d, f) - l(&gleich, f)).abs() < 1e-6, "Frame {f}");
    }
    // Bei 60 BPM endet die Spur erst nach 4 + (12 Steps × 2) = 28 Step-Längen von 120 BPM; der Take (16) ist vorher aus.
    assert!(
        (17 * D..27 * D).all(|f| l(&d, f) == 0.0),
        "danach still bis zum nächsten Durchlauf"
    );
    // Andersherum (60 → 180): Der Take wird am früheren Durchlauf abgeschnitten (FEHLER 107: beide Richtungen).
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(16 * D))]);
    st.senden(Befehl::Tempo(60.0)).ok();
    st.senden(Befehl::Start).ok();
    let mut d = laufen(&mut m, 4 * D, 500);
    st.senden(Befehl::Tempo(180.0)).ok();
    d.extend(laufen(&mut m, 20 * D, 500));
    assert!(d.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
}

#[test]
fn ohne_take_still_take_weg_und_leeren_raeumen_und_geben_frei() {
    let t = take(16 * D);
    let (mut st, mut m) = aufbau(1, 16, &[(0, t.clone())]);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 2 * D, 512);
    assert!(l(&d, D) > 0.0);
    st.senden(Befehl::Take {
        teil: 0,
        spur: 5,
        klang: None,
    })
    .ok();
    let d = laufen(&mut m, 20 * D, 512);
    assert!((15 * D..20 * D).all(|f| l(&d, f) == 0.0), "ohne Take still");
    // Freigabe aus dem Audio-Thread über den Aufräumer (FEHLER K5): nach Stimmen-Ende hält nur noch der Test ihn.
    st.aufraeumen();
    assert_eq!(Arc::strong_count(&t), 1);
    // Leeren gibt alle Takes frei.
    let t2 = take(4 * D);
    st.senden(Befehl::Take {
        teil: 3,
        spur: 9,
        klang: Some(t2.clone()),
    })
    .ok();
    let _ = laufen(&mut m, 512, 512);
    assert_eq!(Arc::strong_count(&t2), 2);
    st.senden(Befehl::Leeren).ok();
    let _ = laufen(&mut m, 512, 512);
    st.aufraeumen();
    assert_eq!(Arc::strong_count(&t2), 1);
}

#[test]
fn take_wiedergabe_bitgleich_bei_jeder_blockgroesse_und_nach_gestopptem_vorlauf() {
    let render = |block: usize, vorlauf: usize| {
        let (mut st, mut m) = aufbau(2, 16, &[(0, take(20 * D)), (1, take(7 * D))]);
        st.senden(Befehl::TeilKette(true)).ok();
        let _ = laufen(&mut m, vorlauf.max(1), 97);
        st.senden(Befehl::Start).ok();
        laufen(&mut m, 40 * D, block)
    };
    let a = render(512, 1);
    for (block, vorlauf) in [(37, 1), (4096, 1), (512, 62_417)] {
        assert_eq!(
            render(block, vorlauf),
            a,
            "Block {block}, Vorlauf {vorlauf}"
        );
    }
}

// ---------- T4 · Anfang und Ende der Take-Aufnahme an der Songposition (Regeln 3, 5; FEHLER 113, 107) ----------

fn aufnahme(st: &mut Steuerung, nr: u32, teil: usize) {
    st.senden(Befehl::TakeAufnahme {
        nr,
        ziel: Some((teil, 5)),
    })
    .ok();
}

#[test]
fn aufnahme_im_stand_mit_vorzaehler_beginnt_nach_dem_vorzaehler_und_dauert_genau_einen_durchlauf() {
    let (mut st, mut m) = aufbau(1, 32, &[]);
    aufnahme(&mut st, 7, 0);
    st.senden(Befehl::StartMitVorzaehler(1)).ok();
    let _ = laufen(&mut m, 60 * D, 333);
    // Vorzähler 1 Takt = 16 Steps; danach 32 Steps Spur.
    assert_eq!(
        st.status.take_stand(),
        (7, Some(16 * D as u64), Some(48 * D as u64))
    );
}

/// Gegenprüfung B11: Das Ende einer Aufnahme trifft nur sie — ein spätes Ende von Aufnahme 1 (REC, REC, REC schnell
/// hintereinander; Zeitüberschreitung beim Start) lässt die schon vorgemerkte Aufnahme 3 stehen.
#[test]
fn ende_einer_alten_aufnahme_laesst_die_neue_stehen() {
    let (mut st, mut m) = aufbau(1, 16, &[]);
    aufnahme(&mut st, 3, 0);
    st.senden(Befehl::TakeAufnahme { nr: 1, ziel: None }).ok();
    st.senden(Befehl::Start).ok();
    let _ = laufen(&mut m, 20 * D, 256);
    assert_eq!(st.status.take_stand(), (3, Some(0), Some(16 * D as u64)));
    st.senden(Befehl::TakeAufnahme { nr: 3, ziel: None }).ok();
    let _ = laufen(&mut m, D, 256);
    assert_eq!(st.status.take_stand().0, 0);
}

#[test]
fn laeuft_schon_alles_beginnt_die_aufnahme_am_naechsten_anfang_der_spur() {
    let (mut st, mut m) = aufbau(1, 16, &[]);
    st.senden(Befehl::Start).ok();
    let _ = laufen(&mut m, 5 * D, 256);
    aufnahme(&mut st, 1, 0);
    let _ = laufen(&mut m, 40 * D, 256);
    assert_eq!(
        st.status.take_stand(),
        (1, Some(16 * D as u64), Some(32 * D as u64))
    );
}

#[test]
fn tempo_rauf_und_runter_mitten_in_der_aufnahme_das_ende_haengt_an_der_songposition() {
    // 120 BPM, nach 4 Steps der Aufnahme auf 60 (langsamer) bzw. 180: das Ende liegt nach den restlichen 12 Steps im
    // neuen Tempo (FEHLER 107: beide Richtungen; FEHLER 113: nicht nach einer festen Frame-Zahl).
    for (bpm, d_neu) in [(60.0, 2 * D), (180.0, 2 * D / 3)] {
        let (mut st, mut m) = aufbau(1, 16, &[]);
        aufnahme(&mut st, 2, 0);
        st.senden(Befehl::Start).ok();
        let _ = laufen(&mut m, 4 * D, 200);
        st.senden(Befehl::Tempo(bpm)).ok();
        let _ = laufen(&mut m, 40 * D, 200);
        let (nr, start, ende) = st.status.take_stand();
        assert_eq!((nr, start), (2, Some(0)));
        let soll = (4 * D + 12 * d_neu) as u64;
        let ende = ende.expect("Ende");
        assert!(
            ende.abs_diff(soll) <= 1,
            "{bpm} BPM: Ende {ende}, soll {soll}"
        );
    }
}

#[test]
fn teilwechsel_beendet_die_aufnahme_und_sie_beginnt_nur_in_ihrem_teil() {
    // Zwei Teile à 16 Steps, KETTE an. Aufnahme für Teil 2 vorgemerkt, während Teil 1 läuft: beginnt erst am Anfang von
    // Teil 2 und endet nach einem Durchlauf.
    let (mut st, mut m) = aufbau(2, 16, &[]);
    st.senden(Befehl::TeilKette(true)).ok();
    aufnahme(&mut st, 3, 1);
    st.senden(Befehl::Start).ok();
    let _ = laufen(&mut m, 40 * D, 256);
    assert_eq!(
        st.status.take_stand(),
        (3, Some(16 * D as u64), Some(32 * D as u64))
    );
    // Ein Teilwechsel mitten im Durchlauf (Spur 32 Steps, Wechsel am Ende von Takt 1) beendet die Aufnahme dort.
    let (mut st, mut m) = aufbau(2, 32, &[]);
    aufnahme(&mut st, 5, 0);
    st.senden(Befehl::Start).ok();
    let _ = laufen(&mut m, 4 * D, 256);
    st.senden(Befehl::TeilWahl(1)).ok();
    let _ = laufen(&mut m, 40 * D, 256);
    assert_eq!(st.status.take_stand(), (5, Some(0), Some(16 * D as u64)));
}

#[test]
fn stopp_bricht_ab_und_waehrend_der_aufnahme_spielt_die_spur_ihren_alten_take_nicht() {
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(16 * D))]);
    aufnahme(&mut st, 4, 0);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 8 * D, 256);
    assert!(
        d.iter().all(|x| *x == 0.0),
        "kein Mithören des alten Takes (Regel 6)"
    );
    assert_eq!(st.status.take_stand().1, Some(0));
    st.senden(Befehl::Halt).ok();
    let _ = laufen(&mut m, 512, 512);
    assert_eq!(st.status.take_stand().0, 0, "Nummer 0: keine Aufnahme mehr");
    // Ohne Aufnahme spielt der Take wieder.
    st.senden(Befehl::Start).ok();
    let _ = laufen(&mut m, 16 * D, 256);
    let d = laufen(&mut m, 2 * D, 256);
    assert!(d.iter().any(|x| *x != 0.0));
}

// ---------- T5 · Take wählen: ab sofort, an derselben Stelle (Regel 8) ----------

/// Zweiter Take, fallende Rampe (0,5 … ~0,01), damit man ihn vom ersten unterscheidet.
fn take_b(frames: usize) -> Arc<Klang> {
    let mut daten = Vec::with_capacity(frames * 2);
    for f in 0..frames {
        let x = 0.5 - 0.49 * f as f32 / frames as f32;
        daten.push(x);
        daten.push(x);
    }
    Arc::new(Klang {
        id: "take:p:b".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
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

#[test]
fn take_wechsel_waehrend_der_wiedergabe_spielt_ab_sofort_an_derselben_stelle() {
    let a = take(16 * D);
    let b = take_b(16 * D);
    let (mut st, mut m) = aufbau(1, 16, &[(0, a.clone())]);
    st.senden(Befehl::Start).ok();
    let vorher = laufen(&mut m, 6 * D, 500);
    let k = vorher[(5 * D) * 2] / (0.01 + 0.49 * (5 * D) as f32 / (16 * D) as f32); // Verstärkung der Spur
    st.senden(Befehl::Take {
        teil: 0,
        spur: 5,
        klang: Some(b.clone()),
    })
    .ok();
    let d = laufen(&mut m, 4 * D, 500);
    // 10 ms nach dem Wechsel (Überblendung vorbei): Take B an der Stelle 6 Steps + 10 ms, nicht von vorn.
    let f = 6 * D + 480 + 500;
    let soll = (0.5 - 0.49 * f as f32 / (16 * D) as f32) * k;
    assert!(
        (d[(480 + 500) * 2] - soll).abs() < 1e-3,
        "{} statt {soll}",
        d[(480 + 500) * 2]
    );
    // Kein Take mehr: die Spur verstummt sofort (kurze Ausblende).
    st.senden(Befehl::Take {
        teil: 0,
        spur: 5,
        klang: None,
    })
    .ok();
    let d = laufen(&mut m, D, 500);
    assert!(d[(D - 1) * 2] == 0.0);
    // Gestoppt (keine Stimme): der Wechsel schlägt nichts an.
    let (mut st, mut m) = aufbau(1, 16, &[(0, a)]);
    st.senden(Befehl::Take {
        teil: 0,
        spur: 5,
        klang: Some(b),
    })
    .ok();
    assert!(laufen(&mut m, D, 500).iter().all(|x| *x == 0.0));
}

/// Gegenprüfung B12 (Regel 8 „ab sofort“): Auch wenn vorher kein Take spielte (keiner gewählt, gerade aufgenommen) oder
/// der alte an dieser Stelle schon zu Ende ist, spielt der gewählte sofort an der Stelle der Spur — wie einer, der seit
/// dem Anfang der Spur läuft.
#[test]
fn take_wechsel_ohne_klingenden_alten_take_spielt_ab_sofort_an_der_stelle_der_spur() {
    let b = take_b(16 * D);
    let (mut st, mut m) = aufbau(1, 16, &[(0, b.clone())]);
    st.senden(Befehl::Start).ok();
    let _ = laufen(&mut m, 6 * D, 500);
    let soll = laufen(&mut m, 4 * D, 500);
    for vorher in [None, Some(take(4 * D))] {
        let takes: Vec<(usize, Arc<Klang>)> = vorher.iter().map(|k| (0, k.clone())).collect();
        let (mut st, mut m) = aufbau(1, 16, &takes);
        st.senden(Befehl::Start).ok();
        let _ = laufen(&mut m, 6 * D, 500);
        st.senden(Befehl::Take {
            teil: 0,
            spur: 5,
            klang: Some(b.clone()),
        })
        .ok();
        let d = laufen(&mut m, 4 * D, 500);
        for f in [980, 2 * D, 4 * D - 1] {
            assert!(
                (d[f * 2] - soll[f * 2]).abs() < 1e-3,
                "vorher {:?}, Frame {f}: {} statt {}",
                vorher.as_ref().map(|k| k.id.clone()),
                d[f * 2],
                soll[f * 2]
            );
        }
    }
}

/// Fixes nach Build 21 (F1, B48): 13 Spuren mit vollen Akkorden (acht Töne, lang gehalten, jeden Step neu) und 3
/// Vocals-Spuren — jeder Take läuft über mehrere Durchläufe ohne Lücke bis zu seinem Ende, Frame für Frame wie ohne die
/// Akkorde. Die Akkorde spielen einen stillen Dauerton: Was am Ausgang ankommt, sind nur die Takes.
#[test]
fn takes_bleiben_hoerbar_auch_wenn_16_spuren_alle_stimmen_brauchen() {
    let still = Arc::new(Klang {
        id: "still".into(),
        zonen: vec![Zone {
            mono: false,
            midi: 60,
            rate: RATE,
            daten: vec![0.0; 2 * 4800],
            schleife: Some((0, 4800)),
        }],
        ausklang: 0.05,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let akkord = Step {
        toene: motor::sequencer::Toene::neu(&[48, 52, 55, 59, 62, 65, 69, 72]),
        laenge: 8,
        ..vocals_step()
    };
    let lauf = |mit_akkorden: bool| {
        let (mut st, mut m) = neu(RATE);
        st.senden(Befehl::Tempo(120.0)).ok();
        st.senden(Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 16.0,
        })
        .ok();
        st.senden(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        })
        .ok();
        for spur in 0..16 {
            st.senden(Befehl::SpurLaenge {
                teil: 0,
                spur,
                laenge: 16,
            })
            .ok();
        }
        // Drei Takes, verschieden lang (der kürzeste endet vor dem Spur-Ende, der längste wird am Anfang abgeschnitten).
        for (spur, steps) in [(13, 16), (14, 12), (15, 20)] {
            st.senden(Befehl::Step {
                teil: 0,
                spur,
                index: 0,
                step: Some(vocals_step()),
            })
            .ok();
            st.senden(Befehl::Take {
                teil: 0,
                spur,
                klang: Some(take(steps * D)),
            })
            .ok();
        }
        if mit_akkorden {
            for spur in 0..13 {
                st.senden(Befehl::Klang {
                    teil: None,
                    spur,
                    klang: Some(still.clone()),
                })
                .ok();
                for index in 0..16 {
                    st.senden(Befehl::Step {
                        teil: 0,
                        spur,
                        index,
                        step: Some(akkord),
                    })
                    .ok();
                }
            }
        }
        st.senden(Befehl::Start).ok();
        laufen(&mut m, 4 * 16 * D, 512)
    };
    let ohne = lauf(false);
    let mit = lauf(true);
    assert!(l(&ohne, 5 * D) > 0.0, "die Takes klingen");
    for f in 0..4 * 16 * D {
        assert!(
            (l(&mit, f) - l(&ohne, f)).abs() < 1e-6,
            "Frame {f} (Durchlauf {}, Step {}): mit Akkorden {} statt {}",
            f / (16 * D) + 1,
            f % (16 * D) / D,
            l(&mit, f),
            l(&ohne, f)
        );
    }
}

// ---------- V2 (Willi 2026-11-16): OFFSET und FINE verschieben den aktiven Take ----------

fn versatz(st: &mut Steuerung, sechzehntel: f32, ms: f32) {
    st.senden(Befehl::TakeVersatz {
        teil: 0,
        spur: 5,
        sechzehntel,
        ms,
    })
    .ok();
}

/// Verstärkung der Spur: Ausgang durch Rampe am gelesenen Frame (wie in `take_wechsel_…`).
fn rampe(f: usize, frames: usize) -> f32 {
    0.01 + 0.49 * f as f32 / frames as f32
}

/// Später (+2 Sechzehntel): erst Stille, dann der Take von vorn; was über das Spurende ginge, schneidet der nächste
/// Durchlauf ab (er beginnt wieder mit der Stille). Früher (−1 Sechzehntel): der Take setzt eine Sechzehntel später im
/// Take ein, danach ist die Spur still. FINE verschiebt in ms (+10 ms = 480 Frames).
#[test]
fn offset_und_fine_verschieben_den_take_in_jedem_durchlauf() {
    let n = 16 * D;
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(n))]);
    let (mut st0, mut m0) = aufbau(1, 16, &[(0, take(n))]);
    st0.senden(Befehl::Start).ok();
    let k = l(&laufen(&mut m0, 8 * D, 512), 7 * D) / rampe(7 * D, n);
    versatz(&mut st, 2.0, 0.0);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 34 * D, 512);
    for durchlauf in [0, 16 * D] {
        // Still vor dem Einsatz (am Durchlauf-Anfang blendet der abgeschnittene Rest 5 ms aus, die Interpolation
        // berührt die zwei Frames vor dem Einsatz).
        assert!(
            (durchlauf + 500..durchlauf + 2 * D - 2).all(|f| l(&d, f) == 0.0),
            "still vor dem Einsatz ab {durchlauf}"
        );
        for f in [100, 5 * D, 13 * D] {
            let soll = rampe(f, n) * k;
            assert!(
                (l(&d, durchlauf + 2 * D + f) - soll).abs() < 1e-4,
                "Durchlauf ab {durchlauf}, Take-Frame {f}: {} statt {soll}",
                l(&d, durchlauf + 2 * D + f)
            );
        }
    }
    // Früher.
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(n))]);
    versatz(&mut st, -1.0, 0.0);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 17 * D, 512);
    for f in [1000, 6 * D, 14 * D] {
        let soll = rampe(f + D, n) * k;
        assert!(
            (l(&d, f) - soll).abs() < 1e-4,
            "Frame {f}: {} statt {soll}",
            l(&d, f)
        );
    }
    assert!(
        (15 * D + 1000..16 * D).all(|f| l(&d, f) == 0.0),
        "danach still"
    );
    assert!(
        (l(&d, 16 * D + 1000) - rampe(D + 1000, n) * k).abs() < 1e-4,
        "nächster Durchlauf"
    );
    // FINE.
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(n))]);
    versatz(&mut st, 0.0, 10.0);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 2 * D, 512);
    assert!((0..478).all(|f| l(&d, f) == 0.0));
    assert!((l(&d, 480 + 1000) - rampe(1000, n) * k).abs() < 1e-4);
}

/// OFFSET zählt Sechzehntel im Tempo von jetzt (bei 60 BPM ist eine doppelt so lang); der Take selbst wird nicht gedehnt.
#[test]
fn offset_folgt_dem_tempo() {
    let n = 16 * D;
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(n))]);
    st.senden(Befehl::Tempo(60.0)).ok();
    versatz(&mut st, 1.0, 0.0);
    st.senden(Befehl::Start).ok();
    let d = laufen(&mut m, 3 * D, 512);
    assert!(
        (0..2 * D).all(|f| l(&d, f) == 0.0),
        "eine Sechzehntel bei 60 BPM = 12 000 Frames"
    );
    assert!(l(&d, 2 * D + 100) > 0.0);
}

/// Während der Wiedergabe gedreht: ab sofort an der neuen Stelle (wie ein Take-Wechsel, kurz überblendet). Gestoppt
/// schlägt der Versatz nichts an.
#[test]
fn offset_waehrend_der_wiedergabe_gilt_ab_sofort() {
    let n = 16 * D;
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(n))]);
    st.senden(Befehl::Start).ok();
    let vorher = laufen(&mut m, 6 * D, 500);
    let k = l(&vorher, 5 * D) / rampe(5 * D, n);
    versatz(&mut st, 1.0, 0.0);
    let d = laufen(&mut m, 2 * D, 500);
    // 10 ms nach dem Dreh: die Stelle, die eine Sechzehntel später im Take liegt — also 5 Steps + 10 ms.
    let soll = rampe(5 * D + 980, n) * k;
    assert!(
        (l(&d, 980) - soll).abs() < 1e-3,
        "{} statt {soll}",
        l(&d, 980)
    );
    // Gleicher Wert noch einmal: keine neue Stimme, kein Sprung.
    versatz(&mut st, 1.0, 0.0);
    let e = laufen(&mut m, 100, 100);
    assert!((l(&e, 50) - rampe(5 * D + 2 * D + 50, n) * k).abs() < 1e-3);
    let (mut st, mut m) = aufbau(1, 16, &[(0, take(n))]);
    versatz(&mut st, 3.0, 0.0);
    assert!(
        laufen(&mut m, D, 500).iter().all(|x| *x == 0.0),
        "gestoppt still"
    );
}
