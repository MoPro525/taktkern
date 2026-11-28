//! Lauf 13 (B35) · FORMEN Reihe 3 im Motor: GRANULAR, TONHÖHE, SCHLEIFE, ZUFALL. Gemessen mit echten Klängen der
//! Bibliothek; je Baustein Pegel, Dauerbetrieb, still bei Stopp/Master 0 (FEHLER.md Nr. 59, Regel K1), Wirkung je Wert
//! und „1 % ≈ unverändert“ (FEHLER Nr. 110).

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::formen::Form;
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::stimme::Anschlag;

const RATE: u32 = 48_000;

fn laden(ids: &[&str]) -> HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = ids.iter().map(|s| s.to_string()).collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

const KICK: &str = "fischer-tr808-kit/r808-kick";
const SNARE: &str = "fischer-tr808-kit/r808-snare";
const HAT: &str = "fischer-tr808-kit/r808-hat-closed";
const PAD: &str = "ms-jx8p-dark-pad";
const BASS: &str = "fp-lately-bass";
const REED: &str = "ta-pianet-t";
const ACID: &str = "ms-sh2-acid-bass";

fn klaenge() -> HashMap<String, Arc<Klang>> {
    laden(&[KICK, SNARE, HAT, PAD, BASS, REED, ACID])
}

fn motor_mit(k: &Arc<Klang>, spur: usize, form: Option<Form>) -> (Steuerung, Motor) {
    let (mut st, m) = neu(RATE);
    st.senden(Befehl::Klang {
        teil: None,
        spur,
        klang: Some(k.clone()),
    })
    .ok();
    if let Some(f) = form {
        st.senden(Befehl::Form {
            teil: None,
            spur,
            form: f,
        })
        .ok();
    }
    (st, m)
}

fn note(st: &mut Steuerung, spur: usize, ton: u8, dauer: Option<u64>) {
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

/// Ein Schlag (Ton 60, ohne Länge) bzw. ein Melodie-Ton (A3, `dauer`) mit `form`, `frames` lang.
fn hoeren(
    k: &Arc<Klang>,
    form: Option<Form>,
    ton: u8,
    dauer: Option<u64>,
    frames: usize,
) -> Vec<f32> {
    let (mut st, mut m) = motor_mit(k, 0, form);
    note(&mut st, 0, ton, dauer);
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

fn granular(pos: f32, groesse_s: f32, dichte: f32, streuung: f32) -> Form {
    Form {
        korn_pos: pos,
        korn_groesse_s: groesse_s,
        korn_dichte: dichte,
        korn_streuung: streuung,
        ..Form::default()
    }
}

// ---------- GRANULAR (A3) ----------

#[test]
fn granular_dichte_0_ist_aus_und_bitgleich() {
    let k = klaenge();
    for id in [KICK, PAD] {
        let roh = hoeren(&k[id], None, 57, Some(24_000), 48_000);
        // Alle anderen GRANULAR-Werte gestellt, DICHTE 0: der Klang spielt wie bisher.
        let aus = hoeren(
            &k[id],
            Some(granular(0.7, 0.2, 0.0, 1.0)),
            57,
            Some(24_000),
            48_000,
        );
        assert_eq!(roh, aus, "{id}: DICHTE 0 = Granular aus");
    }
}

#[test]
fn granular_spielt_koerner_pegel_im_rahmen_und_endet_wie_der_klang() {
    let k = klaenge();
    // Melodie: Pad, 1 s Note — mit Körnern weiter hörbar, ähnlich laut, endet nach Notenende + Ausklang.
    let roh = hoeren(&k[PAD], None, 57, Some(48_000), 4 * 48_000);
    let korn = hoeren(
        &k[PAD],
        Some(granular(0.3, 0.06, 40.0, 0.2)),
        57,
        Some(48_000),
        4 * 48_000,
    );
    assert_ne!(roh, korn, "Körner klingen anders");
    // Pegel: Körner aus 30 % (≈ 3,6 s ins Sample) gegen den Klang selbst an dieser Stelle (lange Note, 3,4–3,9 s) —
    // das Pad schwillt langsam an, darum nicht gegen seinen Anfang.
    let lang = hoeren(&k[PAD], None, 57, Some(8 * 48_000), 7 * 48_000);
    let stelle = 0.3 * k[PAD].zonen[0].frames() as f32 / k[PAD].zonen[0].rate as f32;
    let a = ((stelle - 0.2) * RATE as f32) as usize * 2;
    let (er, ek) = (
        effektiv(&lang[a..a + 48_000]),
        effektiv(&korn[24_000..72_000]),
    );
    let d = db(ek, er);
    assert!(
        (-4.0..4.0).contains(&d),
        "Pad: Körner {d:.1} dB gegenüber dem Klang an derselben Stelle"
    );
    assert!(spitze(&korn) < 1.0, "übersteuert nicht: {}", spitze(&korn));
    let ende_roh = letzter_ton(&roh);
    let ende_korn = letzter_ton(&korn);
    assert!(
        (ende_korn as i64 - ende_roh as i64).abs() < (0.3 * RATE as f64) as i64,
        "Pad endet mit Körnern ({ende_korn}) etwa wie ohne ({ende_roh})"
    );
    // Einmal-Schlag ohne Länge: endet nach seiner natürlichen Länge, klingt nicht ewig als Wolke.
    let kick_roh = hoeren(&k[KICK], None, 60, None, 6 * 48_000);
    let kick_korn = hoeren(
        &k[KICK],
        Some(granular(0.1, 0.05, 60.0, 0.0)),
        60,
        None,
        6 * 48_000,
    );
    assert!(effektiv(&kick_korn) > 0.0);
    let (a, b) = (letzter_ton(&kick_roh), letzter_ton(&kick_korn));
    assert!(
        b <= a + (0.3 * RATE as f64) as usize,
        "Kick-Körner enden ({b}) mit dem Klang ({a})"
    );
}

#[test]
fn granular_position_waehlt_die_stelle_im_sample() {
    let k = klaenge();
    // Kick: der Anfang ist laut, das Ende fast still — Körner aus 5 % sind deutlich lauter als aus 90 %.
    let vorne = hoeren(
        &k[KICK],
        Some(granular(0.05, 0.03, 50.0, 0.0)),
        60,
        None,
        24_000,
    );
    let hinten = hoeren(
        &k[KICK],
        Some(granular(0.9, 0.03, 50.0, 0.0)),
        60,
        None,
        24_000,
    );
    let d = db(effektiv(&vorne), effektiv(&hinten).max(1e-9));
    assert!(d > 12.0, "POSITION vorne {d:.1} dB lauter als hinten");
}

#[test]
fn granular_streuung_und_zufall_sind_deterministisch() {
    let k = klaenge();
    let f = granular(0.4, 0.05, 50.0, 0.8);
    let a = hoeren(&k[PAD], Some(f), 57, Some(24_000), 48_000);
    let b = hoeren(&k[PAD], Some(f), 57, Some(24_000), 48_000);
    assert_eq!(a, b, "gleicher Seed, gleiche Note = gleiche Körner");
    // Anderer Seed des Projekts: andere Streuung.
    let (mut st, mut m) = motor_mit(&k[PAD], 0, Some(f));
    st.senden(Befehl::Seed(12_345)).ok();
    note(&mut st, 0, 57, Some(24_000));
    let c = laufen(&mut m, 48_000);
    assert_ne!(a, c, "anderer Seed = andere Streuung");
    // Gegenprüfung Lauf 13, Befund 1: auch ohne STREUUNG schwankt der Kornabstand aus der Saat (gegen Auslöschung);
    // gleicher Seed bleibt gleich.
    let g = granular(0.4, 0.05, 50.0, 0.0);
    assert_eq!(
        hoeren(&k[PAD], Some(g), 57, Some(24_000), 48_000),
        hoeren(&k[PAD], Some(g), 57, Some(24_000), 48_000)
    );
}

#[test]
fn granular_koerner_sind_je_stimme_begrenzt() {
    use motor::stimme::{KOERNER_JE_STIMME, Stimme};
    let k = klaenge();
    // Größte Körner bei höchster Dichte: 25-fache Überlappung gewünscht, höchstens 8 klingen.
    let mut s = Stimme::default();
    s.anschlagen(
        k[PAD].clone(),
        Anschlag {
            spur: 0,
            ton: 57,
            velo: 100,
            dauer: Some(48_000),
        },
        RATE,
        1,
    );
    s.form(&granular(0.5, 0.25, 100.0, 1.0), 7);
    let mut out = vec![0.0f32; 2];
    let mut hoechstens = 0;
    for _ in 0..24_000 {
        s.rendern(&mut out, 1.0);
        hoechstens = hoechstens.max(s.koerner_klingend());
    }
    assert_eq!(hoechstens, KOERNER_JE_STIMME);
}

#[test]
fn granular_pegel_bei_master_100_25_10_dauerbetrieb_und_stille() {
    let k = klaenge();
    for id in [SNARE, HAT, BASS, REED] {
        let mut pegel = Vec::new();
        for master in [1.0f32, 0.25, 0.1] {
            let (mut st, mut m) = motor_mit(&k[id], 0, Some(granular(0.2, 0.04, 30.0, 0.3)));
            st.senden(Befehl::Master(master)).ok();
            note(&mut st, 0, 57, Some(24_000));
            pegel.push(effektiv(&laufen(&mut m, 24_000)));
        }
        assert!(pegel[0] > 0.0, "{id}: klingt");
        let d25 = db(pegel[1], pegel[0]);
        let d10 = db(pegel[2], pegel[0]);
        assert!(
            (d25 + 12.0).abs() < 1.0 && (d10 + 20.0).abs() < 1.0,
            "{id}: folgt dem Master ({d25:.1}/{d10:.1} dB)"
        );
    }
    // Dauerbetrieb: 20 s Noten im Wechsel mit Körnern — keine Übersteuerung, nach Stopp still.
    let (mut st, mut m) = motor_mit(&k[PAD], 0, Some(granular(0.5, 0.25, 100.0, 1.0)));
    let mut hoechste = 0.0f32;
    for _ in 0..20 {
        note(&mut st, 0, 57, Some(40_000));
        hoechste = hoechste.max(spitze(&laufen(&mut m, 48_000)));
    }
    assert!(hoechste < 1.0, "Dauerbetrieb: Spitze {hoechste}");
    note(&mut st, 0, 57, None);
    laufen(&mut m, 4_800);
    st.senden(Befehl::Halt).ok();
    let nach = laufen(&mut m, 48_000);
    assert!(spitze(&nach[48_000..]) < 1e-6, "nach dem Stopp still");
    // Master 0: still.
    let (mut st, mut m) = motor_mit(&k[PAD], 0, Some(granular(0.5, 0.05, 50.0, 0.5)));
    st.senden(Befehl::Master(0.0)).ok();
    note(&mut st, 0, 57, Some(24_000));
    assert_eq!(spitze(&laufen(&mut m, 24_000)), 0.0);
}

// ---------- TONHÖHE (A4) und SCHLEIFE (A5) ----------

#[test]
fn tonhoehe_start_0_und_schleife_wie_klang_sind_bitgleich() {
    use motor::formen::SchleifeArt;
    let k = klaenge();
    for id in [KICK, PAD, REED] {
        let roh = hoeren(&k[id], None, 57, Some(24_000), 48_000);
        let f = Form {
            ton_zeit_s: 1.3,
            ton_kurve: 0.9,
            schleife: SchleifeArt::WieKlang,
            schleife_start: 0.4,
            schleife_laenge: 0.2,
            schleife_blende: 1.0,
            ..Form::default()
        };
        assert_eq!(
            roh,
            hoeren(&k[id], Some(f), 57, Some(24_000), 48_000),
            "{id}"
        );
    }
}

/// Grundfrequenz grob über Nulldurchgänge (aufwärts) im linken Kanal.
fn hz(d: &[f32]) -> f32 {
    let n = d
        .as_chunks::<2>()
        .0
        .windows(2)
        .filter(|w| w[0][0] <= 0.0 && w[1][0] > 0.0)
        .count();
    n as f32 / (d.len() / 2) as f32 * RATE as f32
}

#[test]
fn tonhoehe_kick_beginnt_hoeher_und_faellt_auf_den_ton() {
    let k = klaenge();
    let roh = hoeren(&k[KICK], None, 60, None, 24_000);
    let f = Form {
        ton_start: 24.0,
        ton_zeit_s: 0.15,
        ton_kurve: 0.5,
        ..Form::default()
    };
    let hoch = hoeren(&k[KICK], Some(f), 60, None, 24_000);
    // Erste 10 ms deutlich höher, nach der ZEIT wieder wie der Klang (gleiche Schwingungszahl ±10 %).
    assert!(
        hz(&hoch[..1920]) > 1.4 * hz(&roh[..1920]).max(1.0),
        "{} gegen {}",
        hz(&hoch[..1920]),
        hz(&roh[..1920])
    );
    // Nach der ZEIT läuft sie wie der Klang, nur um die gleitende Strecke versetzt: gleiche Schwingungszahl ±15 %.
    let (a, b) = (hz(&roh[14_400..19_200]), hz(&hoch[14_400..19_200]));
    assert!((b / a.max(1.0) - 1.0).abs() < 0.15, "danach {b} gegen {a}");
    assert!(spitze(&hoch) < 1.0);
    // Klang-Gate: Pegel folgt dem Master, nach Stopp still.
    for master in [0.25f32, 0.1] {
        let (mut st, mut m) = motor_mit(&k[KICK], 0, Some(f));
        st.senden(Befehl::Master(master)).ok();
        note(&mut st, 0, 60, None);
        let d = db(effektiv(&laufen(&mut m, 24_000)), effektiv(&hoch));
        assert!(
            (d - 20.0 * master.log10()).abs() < 1.0,
            "Master {master}: {d:.1} dB"
        );
    }
}

#[test]
fn schleife_an_haelt_einen_schlag_bis_zum_notenende_und_ist_still_nach_stopp() {
    use motor::formen::SchleifeArt;
    let k = klaenge();
    let f = Form {
        schleife: SchleifeArt::An,
        schleife_start: 0.1,
        schleife_laenge: 0.1,
        schleife_blende: 0.5,
        ..Form::default()
    };
    for id in [SNARE, HAT] {
        let roh = hoeren(&k[id], None, 60, Some(72_000), 96_000);
        let lang = hoeren(&k[id], Some(f), 60, Some(72_000), 96_000);
        let (a, b) = (letzter_ton(&roh), letzter_ton(&lang));
        assert!(b > a + 24_000, "{id}: mit Schleife länger ({b} gegen {a})");
        assert!(b < 72_000 + 12_000, "{id}: endet nach der Note ({b})");
        assert!(spitze(&lang) < 1.0, "{id}: übersteuert nicht");
        // Ohne Länge (gehaltenes Pad, Einmal-Schlag): höchstens 10 s.
        let (mut st, mut m) = motor_mit(&k[id], 0, Some(f));
        note(&mut st, 0, 60, None);
        let d = laufen(&mut m, 11 * 48_000);
        assert!(
            letzter_ton(&d) < (10.2 * RATE as f32) as usize,
            "{id}: Schleife ohne Länge endet nach 10 s"
        );
        // Stopp: still.
        let (mut st, mut m) = motor_mit(&k[id], 0, Some(f));
        note(&mut st, 0, 60, None);
        laufen(&mut m, 9_600);
        st.senden(Befehl::Halt).ok();
        let nach = laufen(&mut m, 9_600);
        assert!(spitze(&nach[4_800..]) < 1e-6, "{id}: nach Stopp still");
    }
}

#[test]
fn schleife_aus_beendet_einen_schleifenden_bass_am_dateiende() {
    use motor::formen::SchleifeArt;
    let k = klaenge();
    // Acid-Bass (Datei 1,86 s mit Schleife) als gehaltenes Pad: WIE KLANG schleift bis zur Haltegrenze (10 s), AUS endet
    // mit der Datei.
    let f = Form {
        schleife: SchleifeArt::Aus,
        ..Form::default()
    };
    let (mut st, mut m) = motor_mit(&k[ACID], 0, Some(f));
    note(&mut st, 0, 36, None);
    let aus = laufen(&mut m, 11 * 48_000);
    let (mut st, mut m) = motor_mit(&k[ACID], 0, None);
    note(&mut st, 0, 36, None);
    let wie = laufen(&mut m, 11 * 48_000);
    let (ea, ew) = (
        letzter_ton(&aus) as f32 / RATE as f32,
        letzter_ton(&wie) as f32 / RATE as f32,
    );
    assert!(
        ew > 9.5,
        "WIE KLANG schleift bis zur Haltegrenze ({ew:.2} s)"
    );
    assert!(ea < 2.5, "AUS endet mit der Datei ({ea:.2} s)");
}

// ---------- ZUFALL (A6) ----------

use motor::sequencer::Step;
use motor::stimme::{ZUFALL_DB, ZUFALL_HALBTOENE, ZUFALL_OKTAVEN, ZUFALL_START_ANTEIL, Zufall};

fn zufall(ton: f32, lautst: f32, start: f32, filter: f32) -> Form {
    Form {
        zufall_ton: ton,
        zufall_lautst: lautst,
        zufall_start: start,
        zufall_filter: filter,
        ..Form::default()
    }
}

#[test]
fn zufall_bereiche_bei_100_und_1_prozent_und_aus() {
    assert_eq!(Zufall::wuerfeln(&Form::default(), 123), Zufall::default());
    let voll = zufall(1.0, 1.0, 1.0, 1.0);
    let wenig = zufall(0.01, 0.01, 0.01, 0.01);
    let (mut ht, mut db_min, mut start_max, mut okt_min) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
    for saat in 0..2_000u32 {
        let z = Zufall::wuerfeln(&voll, saat.wrapping_mul(2_654_435_761));
        assert!(
            z.halbtoene.abs() <= ZUFALL_HALBTOENE && z.pegel_db <= 0.0 && z.pegel_db >= -ZUFALL_DB
        );
        assert!(
            (0.0..=ZUFALL_START_ANTEIL).contains(&z.start)
                && z.filter_okt <= 0.0
                && z.filter_okt >= -ZUFALL_OKTAVEN
        );
        ht = ht.max(z.halbtoene.abs());
        db_min = db_min.min(z.pegel_db);
        start_max = start_max.max(z.start);
        okt_min = okt_min.min(z.filter_okt);
        // 1 % = fast unverändert (FEHLER 110).
        let w = Zufall::wuerfeln(&wenig, saat.wrapping_mul(2_654_435_761));
        assert!(
            w.halbtoene.abs() <= 0.12
                && w.pegel_db >= -0.24
                && w.start <= 0.005
                && w.filter_okt >= -0.05
        );
    }
    // Der Bereich wird auch ausgeschöpft (gleichverteilt).
    assert!(
        ht > 11.0 && db_min < -22.0 && start_max > 0.45 && okt_min < -4.5,
        "{ht} {db_min} {start_max} {okt_min}"
    );
}

/// Hat jedes Sechzehntel, `frames` lang; `vorlauf` Frames gestoppt, bevor PLAY kommt (Motor lief schon, wie in der App).
fn hats(k: &Arc<Klang>, form: Form, vorlauf: usize, frames: usize) -> Vec<f32> {
    let (mut st, mut m) = motor_mit(k, 2, Some(form));
    st.senden(Befehl::Tempo(120.0)).ok();
    st.senden(Befehl::Seed(99)).ok();
    for i in 0..16 {
        st.senden(Befehl::Step {
            teil: 0,
            spur: 2,
            index: i,
            step: Some(Step {
                toene: 60.into(),
                laenge: 0,
                velo: 110,
                chance: 100,
                ratchet: 1,
                ..Default::default()
            }),
        })
        .ok();
    }
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    laufen(&mut m, vorlauf);
    st.senden(Befehl::Start).ok();
    laufen(&mut m, frames)
}

/// Spitzen der Schläge (je Sechzehntel bei 120 BPM = 6000 Frames).
fn schlag_spitzen(d: &[f32]) -> Vec<f32> {
    d.chunks(12_000).map(spitze).collect()
}

#[test]
fn zufall_jeder_schlag_anders_jedes_abspielen_gleich_export_wie_echtzeit() {
    let k = klaenge();
    let f = Form {
        korn_pos: 0.1,
        korn_groesse_s: 0.02,
        korn_dichte: 60.0,
        korn_streuung: 0.7,
        ..zufall(0.3, 0.8, 0.2, 0.6)
    };
    let a = hats(&k[HAT], f, 0, 96_000);
    let sp = schlag_spitzen(&a);
    let verschieden = sp.windows(2).filter(|w| (w[0] - w[1]).abs() > 1e-3).count();
    assert!(verschieden >= 10, "Schläge weichen voneinander ab: {sp:?}");
    assert_eq!(a, hats(&k[HAT], f, 0, 96_000), "zweites Abspielen gleich");
    // Export = Echtzeit: Der Export beginnt mit einem neuen Motor bei Frame 0, die App spielt in einem Motor, der schon
    // lange läuft (hier 1,3 s gestoppt vorher). Gleiches Lied = gleicher Zufall (Saat aus der Songposition, nicht dem Frame).
    let spaet = hats(&k[HAT], f, 62_417, 96_000);
    assert_eq!(
        a, spaet,
        "Zufall hängt nicht davon ab, wie lange der Motor schon lief"
    );
}

#[test]
fn zufall_gestoppt_klingt_jeder_pad_schlag_anders() {
    let k = klaenge();
    let (mut st, mut m) = motor_mit(&k[SNARE], 0, Some(zufall(0.0, 1.0, 0.0, 0.0)));
    let mut spitzen = Vec::new();
    for _ in 0..6 {
        note(&mut st, 0, 60, None);
        spitzen.push(spitze(&laufen(&mut m, 12_000)));
    }
    let verschieden = spitzen
        .windows(2)
        .filter(|w| (w[0] - w[1]).abs() > 1e-3)
        .count();
    assert!(verschieden >= 4, "{spitzen:?}");
}

#[test]
fn zufall_filter_macht_dunkler_lautst_nur_leiser_pegel_und_stille() {
    let k = klaenge();
    // Ohne Zufall gegen FILTER 100 %: im Mittel weniger Höhen (Differenz aufeinanderfolgender Samples als Höhen-Maß).
    let hoehen = |d: &[f32]| {
        d.as_chunks::<2>()
            .0
            .windows(2)
            .map(|w| (w[1][0] - w[0][0]).abs())
            .sum::<f32>()
    };
    let roh = hats(&k[HAT], Form::default(), 0, 96_000);
    let dunkel = hats(&k[HAT], zufall(0.0, 0.0, 0.0, 1.0), 0, 96_000);
    assert!(
        hoehen(&dunkel) < 0.6 * hoehen(&roh),
        "{} gegen {}",
        hoehen(&dunkel),
        hoehen(&roh)
    );
    // LAUTST. macht nie lauter.
    let leiser = hats(&k[HAT], zufall(0.0, 1.0, 0.0, 0.0), 0, 96_000);
    for (a, b) in schlag_spitzen(&roh).iter().zip(schlag_spitzen(&leiser)) {
        assert!(b <= a + 1e-6, "lauter geworden: {b} > {a}");
    }
    // Klang-Gate: alles auf 100 % mit Bibliotheksklängen bei Master 100/25/10 %, nach Stopp still.
    for id in [KICK, SNARE, BASS] {
        let mut pegel = Vec::new();
        for master in [1.0f32, 0.25, 0.1] {
            let (mut st, mut m) = motor_mit(&k[id], 0, Some(zufall(1.0, 1.0, 1.0, 1.0)));
            st.senden(Befehl::Master(master)).ok();
            note(&mut st, 0, 57, Some(24_000));
            let d = laufen(&mut m, 24_000);
            assert!(spitze(&d) < 1.0, "{id}");
            pegel.push(effektiv(&d));
        }
        assert!(pegel[0] > 0.0, "{id}: klingt");
        assert!(
            (db(pegel[1], pegel[0]) + 12.0).abs() < 1.0
                && (db(pegel[2], pegel[0]) + 20.0).abs() < 1.0,
            "{id}: folgt dem Master"
        );
        let (mut st, mut m) = motor_mit(&k[id], 0, Some(zufall(1.0, 1.0, 1.0, 1.0)));
        note(&mut st, 0, 57, None);
        laufen(&mut m, 4_800);
        st.senden(Befehl::Halt).ok();
        assert!(
            spitze(&laufen(&mut m, 9_600)[4_800..]) < 1e-6,
            "{id}: nach Stopp still"
        );
    }
}

// ---------- Gegenprüfung Lauf 13 ----------

/// Befund 1: Mehr DICHTE darf nicht leiser machen oder pumpen. Je Klang (Pad, Reed Piano) und Größe × Dichte: Pegel ±3 dB
/// gegen 250 ms × 32/s, und höchstens 8 % der 10-ms-Fenster (0,5–2,5 s) mehr als 10 dB unter ihrem Median (vorher bei
/// 100 ms × 100/s: −8 dB und 10–20 % Löcher, weil sich die Körner bündelten). Gleiche Körner liegen phasenverschieden
/// übereinander — ein leichtes Flirren gehört zum Granular-Klang, Löcher nicht.
#[test]
fn gegenpruefung_granular_dichte_pumpt_nicht_und_macht_nicht_leiser() {
    let k = klaenge();
    for id in [PAD, REED] {
        let messen = |groesse: f32, dichte: f32| {
            let d = hoeren(
                &k[id],
                Some(granular(0.4, groesse, dichte, 0.0)),
                57,
                Some(3 * 48_000),
                3 * 48_000,
            );
            let f: Vec<f32> = d[48_000..5 * 48_000].chunks(960).map(effektiv).collect();
            let mut s = f.clone();
            s.sort_by(|a, b| a.total_cmp(b));
            let median = s[s.len() / 2];
            let loecher = f.iter().filter(|&&x| x < median * 0.316).count() as f32 / f.len() as f32;
            (effektiv(&d[48_000..5 * 48_000]), loecher)
        };
        let (bezug, _) = messen(0.25, 32.0);
        for (g, n) in [
            (0.1, 30.0),
            (0.1, 100.0),
            (0.25, 100.0),
            (0.06, 40.0),
            (0.25, 8.0),
            (0.03, 100.0),
        ] {
            let (pegel, loecher) = messen(g, n);
            let d = db(pegel, bezug);
            assert!(
                d.abs() < 3.0,
                "{id} {g} s × {n}/s: {d:.1} dB gegen 250 ms × 32/s"
            );
            assert!(
                loecher < 0.08,
                "{id} {g} s × {n}/s: {:.0} % Löcher",
                loecher * 100.0
            );
        }
    }
}

/// Befund 2: Ein Schlag mit SCHLEIFE AN endet mit dem Loslassen des Pads; ein Drum-Step ohne Länge nach der Länge des
/// Klangs (nicht erst nach 10 s).
#[test]
fn gegenpruefung_schlag_mit_schleife_endet_beim_loslassen_und_nach_seiner_laenge() {
    use motor::formen::SchleifeArt;
    let k = klaenge();
    let f = Form {
        schleife: SchleifeArt::An,
        schleife_start: 0.1,
        schleife_laenge: 0.3,
        ..Form::default()
    };
    // Kick (klingt ohne Schleife über eine Sekunde): Pad nach 100 ms los → 0,4–0,6 s danach still; gehalten klingt sie dort.
    let pad = |los: bool| {
        let (mut st, mut m) = motor_mit(&k[KICK], 0, Some(f));
        note(&mut st, 0, 60, None);
        laufen(&mut m, 4_800);
        if los {
            st.senden(Befehl::NoteAus { spur: 0, ton: 60 }).ok();
        }
        let nach = laufen(&mut m, 28_800);
        spitze(&nach[2 * 19_200..])
    };
    assert!(pad(false) > 1e-3, "gehalten klingt die Schleife noch");
    assert!(pad(true) < 1e-4, "losgelassen endet sie mit dem Ausklang");
    // Ohne Loslassen (Drum-Step LÄNGE 0): so lange wie der Klang ohne Schleife, dann der Ausklang.
    let roh = hoeren(&k[HAT], None, 60, None, 6 * 48_000);
    let lang = hoeren(&k[HAT], Some(f), 60, None, 6 * 48_000);
    assert!(
        letzter_ton(&lang) < letzter_ton(&roh) + 24_000,
        "{} gegen {}",
        letzter_ton(&lang),
        letzter_ton(&roh)
    );
}

/// Befund 8: Die App schickt in Grundstellung KORNGRÖSSE und ZEIT als Umrechnung (36,239 ms, 30,171 ms), nicht genau die
/// Grundwerte des Motors. Das zählt als neutral, und der Klang ist bitgleich wie ohne FORMEN-Befehl.
#[test]
fn gegenpruefung_app_grundstellung_ist_neutral_und_bitgleich() {
    let k = klaenge();
    let app = Form {
        korn_groesse_s: 0.036_239,
        ton_zeit_s: 0.030_171,
        ton_kurve: 0.5,
        ..Form::default()
    };
    assert!(app.neutral());
    assert!(
        !Form {
            korn_dichte: 1.0,
            ..app
        }
        .neutral()
    );
    assert!(
        !Form {
            ton_start: 1.0,
            ..app
        }
        .neutral()
    );
    for id in [KICK, PAD, ACID] {
        assert_eq!(
            hoeren(&k[id], None, 57, Some(24_000), 48_000),
            hoeren(&k[id], Some(app), 57, Some(24_000), 48_000),
            "{id}"
        );
    }
}
