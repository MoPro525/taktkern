use super::rendern::{Wert, anteil_dazu, gleiten};
use super::*;
use crate::bibliothek::{Bibliothek, alle_laden};
use crate::testhilfe::klaenge;

fn laden(ids: &[&str]) -> std::collections::HashMap<String, Arc<Klang>> {
    let bib = Bibliothek::oeffnen(&klaenge()).expect("Verzeichnis");
    let ids: Vec<String> = ids.iter().map(|s| s.to_string()).collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

fn block(m: &mut Motor, frames: usize) -> Vec<f32> {
    let mut out = vec![0.0; frames * 2];
    m.rendern(&mut out);
    out
}

fn pegel(x: &[f32]) -> f32 {
    x.iter().fold(0.0f32, |a, &b| a.max(b.abs()))
}

/// Ein Dauerton (Sinus, Amplitude `amp`, geschleift) als Klang.
fn dauerton(amp: f32) -> Arc<Klang> {
    let daten: Vec<f32> = (0..4800)
        .flat_map(|i| {
            let x = amp * (i as f32 * 2.0 * std::f32::consts::PI / 48.0).sin();
            [x, x]
        })
        .collect();
    Arc::new(Klang {
        id: "ton".into(),
        zonen: vec![crate::bibliothek::Zone {
            mono: false,
            midi: 60,
            rate: 48_000,
            daten,
            schleife: Some((0, 4800)),
        }],
        ausklang: 0.05,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    })
}

// ---------------------------------------------------------------------------------------------------------------
// Klang-Paket (Willi 2026-11-19): Regler gleiten, statt zu springen (K1), verdrängte Noten blenden aus (K3),
// Bewegungs-Effekte beginnen am Start an der Songposition (K5).

/// Ein Dauerton (1 kHz, Spur 0) klingt 0,1 s, dann kommt `aenderung`, dann 0,2 s. Gerechnet in Blöcken von `block`.
fn um_eine_aenderung(
    aufbau: &dyn Fn(&mut Steuerung),
    aenderung: &dyn Fn(&mut Steuerung),
    block: usize,
) -> (Vec<f32>, Vec<f32>) {
    let (mut st, mut m) = neu(48_000);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(dauerton(0.5)),
    })
    .ok();
    aufbau(&mut st);
    st.senden(Befehl::NoteAn {
        a: Anschlag {
            spur: 0,
            ton: 60,
            velo: 127,
            dauer: None,
        },
        gleiten_s: 0.0,
    })
    .ok();
    let rechnen = |m: &mut Motor, frames: usize| {
        let mut alles = Vec::with_capacity(frames * 2);
        while alles.len() < frames * 2 {
            let n = block.min(frames - alles.len() / 2);
            alles.extend(super::tests::block(m, n));
        }
        alles
    };
    let vor = rechnen(&mut m, 4_800);
    aenderung(&mut st);
    let nach = rechnen(&mut m, 9_600);
    (vor, nach)
}

/// Spitze eines Kanals über die Frames `von..bis`.
fn spitze(x: &[f32], kanal: usize, von: usize, bis: usize) -> f32 {
    x[von * 2..bis * 2]
        .iter()
        .skip(kanal)
        .step_by(2)
        .fold(0.0f32, |a, &b| a.max(b.abs()))
}

fn bitgleich(a: &[f32], b: &[f32]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| x.to_bits() == y.to_bits())
}

/// Prüft eine Reglerbewegung, die den Pegel von Kanal `kanal` auf `faktor` bringt: in der ersten Millisekunde noch
/// nahe am alten Pegel (vorher sprang er sofort), danach fallend, am Ende genau der neue; bei jeder Blockgröße
/// bitgleich; und der eingeschwungene Klang ist bitgleich mit einem Motor, der den Wert von Anfang an hatte.
fn gleitet_zum_pegel(setzen: &dyn Fn(&mut Steuerung, bool), kanal: usize, faktor: f32, was: &str) {
    let (vor, nach) = um_eine_aenderung(&|st| setzen(st, false), &|st| setzen(st, true), 4_800);
    let alt = spitze(&vor, kanal, 4_320, 4_800);
    assert!(alt > 0.05, "{was}: klingt vorher ({alt})");
    let erste = spitze(&nach, kanal, 0, 48);
    assert!(
        erste > alt * (faktor + (1.0 - faktor) * 0.8) && erste <= alt * 1.0001,
        "{was}: erste Millisekunde {erste} bei vorher {alt} — kein Sprung"
    );
    let mut letzte = erste;
    for ms in 1..60 {
        let p = spitze(&nach, kanal, ms * 48, ms * 48 + 48);
        assert!(
            p <= letzte * 1.0001,
            "{was}: fällt stetig (ms {ms}: {p} nach {letzte})"
        );
        letzte = p;
    }
    let ende = spitze(&nach, kanal, 9_120, 9_600);
    assert!(
        (ende - alt * faktor).abs() <= alt * 1e-4,
        "{was}: am Ende {ende} statt {}",
        alt * faktor
    );
    for block in [64, 333] {
        let (_, b) = um_eine_aenderung(&|st| setzen(st, false), &|st| setzen(st, true), block);
        assert!(bitgleich(&nach, &b), "{was}: Blockgröße {block}");
    }
    let (_, fest) = um_eine_aenderung(&|st| setzen(st, true), &|_| (), 4_800);
    let erster = nach[7_200 * 2..]
        .iter()
        .zip(&fest[7_200 * 2..])
        .position(|(x, y)| x.to_bits() != y.to_bits());
    assert!(
        erster.is_none(),
        "{was}: eingeschwungen wie von Anfang an — erster Unterschied bei {:?}: {:?} / {:?}",
        erster,
        erster.map(|i| nach[7_200 * 2 + i]),
        erster.map(|i| fest[7_200 * 2 + i]),
    );
}

#[test]
fn k1_master_gleitet_in_zehn_millisekunden() {
    gleitet_zum_pegel(
        &|st, neu| {
            st.senden(Befehl::Master(if neu { 0.25 } else { 1.0 })).ok();
        },
        0,
        0.25,
        "MASTER 1 → 0,25",
    );
    // Auf 0 und wieder hoch: endet in Stille und kommt ohne Nicht-Zahl zurück.
    let (_, aus) = um_eine_aenderung(&|_| (), &|st| drop(st.senden(Befehl::Master(0.0))), 256);
    assert!(spitze(&aus, 0, 0, 48) > 0.1, "auch auf 0 gleitet er");
    // Bis auf −100 dB braucht die Gleitung gut 0,1 s; danach ist es genau still.
    assert_eq!(spitze(&aus, 0, 9_120, 9_600), 0.0, "bei 0 still");
    let (vor, an) = um_eine_aenderung(
        &|st| drop(st.senden(Befehl::Master(0.0))),
        &|st| drop(st.senden(Befehl::Master(0.8))),
        256,
    );
    assert_eq!(pegel(&vor), 0.0);
    assert!(an.iter().all(|x| x.is_finite()));
    assert!(spitze(&an, 0, 0, 48) < 0.1 && spitze(&an, 0, 9_120, 9_600) > 0.2);
}

#[test]
fn k1_pan_gleitet_in_zehn_millisekunden() {
    let pan = |st: &mut Steuerung, neu: bool| {
        st.senden(Befehl::Pan {
            teil: None,
            spur: 0,
            wert: if neu { -1.0 } else { 0.0 },
        })
        .ok();
    };
    // Ganz nach links: rechts gleitet auf 0, links bleibt.
    gleitet_zum_pegel(&pan, 1, 0.0, "PAN Mitte → links, rechter Kanal");
    let (vor, nach) = um_eine_aenderung(&|st| pan(st, false), &|st| pan(st, true), 4_800);
    assert_eq!(
        spitze(&vor, 0, 4_320, 4_800),
        spitze(&nach, 0, 9_120, 9_600),
        "links unverändert"
    );
}

#[test]
fn k1_resonanz_und_frequenz_des_formen_filters_gleiten() {
    use crate::formen::Form;
    let form = |st: &mut Steuerung, resonanz: f32, frequenz: f32| {
        st.senden(Befehl::Form {
            teil: None,
            spur: 0,
            form: Form {
                frequenz,
                resonanz,
                ..Form::default()
            },
        })
        .ok();
    };
    // RESONANZ auf voll: Ihr Pegelausgleich (seit B4 ×0,49, vorher ×0,24) sprang vorher sofort.
    let (vor, nach) = um_eine_aenderung(&|st| form(st, 0.0, 0.9), &|st| form(st, 1.0, 0.9), 4_800);
    let alt = spitze(&vor, 0, 4_320, 4_800);
    let erste = spitze(&nach, 0, 0, 48);
    let ende = spitze(&nach, 0, 9_120, 9_600);
    assert!(
        alt > 0.05 && erste > alt * 0.8,
        "kein Sprung: {erste} bei vorher {alt}"
    );
    assert!(
        ende < alt * 0.6 && ende > alt * 0.4,
        "am Ende leiser: {ende} bei {alt}"
    );
    // FREQUENZ zu: der Ton (1 kHz) verschwindet allmählich hinter dem Tiefpass.
    let (vor, nach) = um_eine_aenderung(&|st| form(st, 0.0, 0.9), &|st| form(st, 0.0, 0.1), 4_800);
    let alt = spitze(&vor, 0, 4_320, 4_800);
    assert!(spitze(&nach, 0, 0, 48) > alt * 0.8, "kein Sprung");
    assert!(spitze(&nach, 0, 9_120, 9_600) < alt * 0.05, "am Ende zu");
    // Bei jeder Blockgröße gleich; eine Note, die danach beginnt, startet ohne Gleiten beim Regler.
    for block in [64, 333] {
        let (_, b) = um_eine_aenderung(&|st| form(st, 0.0, 0.9), &|st| form(st, 0.0, 0.1), block);
        assert!(bitgleich(&nach, &b), "Blockgröße {block}");
    }
}

#[test]
fn k1_decay_auf_natuerlich_springt_nicht_zurueck() {
    let decay = |st: &mut Steuerung, wert: f32| {
        st.senden(Befehl::Klangformung {
            teil: None,
            spur: 0,
            filter: FILTER_OFFEN,
            decay: wert,
            hall: HALL_AUS,
        })
        .ok();
    };
    let (vor, nach) = um_eine_aenderung(
        &|st| decay(st, 60.0),
        &|st| decay(st, DECAY_NATUERLICH),
        4_800,
    );
    let anfang = spitze(&vor, 0, 0, 48);
    let alt = spitze(&vor, 0, 4_752, 4_800);
    assert!(
        alt < anfang * 0.9 && alt > 0.001,
        "der Ton ist schon abgeklungen: {alt} von {anfang}"
    );
    // Vorher sprang er hier auf die volle Lautstärke zurück.
    let erste = spitze(&nach, 0, 0, 48);
    assert!(
        erste <= alt * 1.01,
        "kein Sprung nach oben: {erste} nach {alt}"
    );
    // Er bleibt auf dem erreichten Pegel (der Dauerton selbst fällt nicht).
    let ende = spitze(&nach, 0, 9_120, 9_600);
    assert!(
        (ende - erste).abs() < erste * 0.02,
        "bleibt: {ende} nach {erste}"
    );
}

fn preset_nr(name: &str) -> u8 {
    crate::effekte::presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Preset") as u8
}

#[test]
fn k1_menge_eines_effekts_gleitet_und_er_blendet_ein_und_aus() {
    let kette = |st: &mut Steuerung, preset: Option<u8>, menge: f32| {
        st.senden(Befehl::Kette {
            teil: None,
            spur: 0,
            plaetze: [(preset, menge), (None, 1.0), (None, 1.0)],
        })
        .ok();
    };
    let an = Some(preset_nr("Dirtier"));
    let (ohne, _) = um_eine_aenderung(&|_| (), &|_| (), 4_800);
    let sauber = spitze(&ohne, 0, 4_320, 4_800);
    let pruefen = |von: (Option<u8>, f32), nach: (Option<u8>, f32), was: &str| {
        let (vor, danach) = um_eine_aenderung(
            &|st| kette(st, von.0, von.1),
            &|st| kette(st, nach.0, nach.1),
            4_800,
        );
        let alt = spitze(&vor, 0, 4_320, 4_800);
        let erste = spitze(&danach, 0, 0, 48);
        let ende = spitze(&danach, 0, 9_120, 9_600);
        assert!(
            (ende - alt).abs() > sauber * 0.05,
            "{was}: der Effekt ändert den Pegel hörbar ({alt} → {ende})"
        );
        assert!(
            (erste - alt).abs() < (ende - alt).abs() * 0.3,
            "{was}: erste Millisekunde {erste} noch nahe an {alt} (Ziel {ende})"
        );
        for block in [64, 333] {
            let (_, b) = um_eine_aenderung(
                &|st| kette(st, von.0, von.1),
                &|st| kette(st, nach.0, nach.1),
                block,
            );
            assert!(bitgleich(&danach, &b), "{was}: Blockgröße {block}");
        }
        ende
    };
    pruefen((an, 1.0), (an, 0.05), "Menge 100 % → 5 %");
    let aus = pruefen((an, 1.0), (None, 1.0), "ausschalten");
    assert!(
        (aus - sauber).abs() < sauber * 1e-4,
        "ausgeschaltet wie ohne Effekt: {aus} / {sauber}"
    );
    pruefen((None, 1.0), (an, 1.0), "einschalten");
    // Ein geladenes Projekt blendet nicht auf: Der Effekt gilt ab dem ersten Frame.
    let (mit, _) = um_eine_aenderung(&|st| kette(st, an, 1.0), &|_| (), 4_800);
    let voll = spitze(&mit, 0, 4_320, 4_800);
    assert!(
        (spitze(&mit, 0, 0, 48) - voll).abs() < voll * 0.02,
        "von Anfang an da"
    );
}

#[test]
fn k3_eine_verdraengte_note_blendet_aus_statt_abzubrechen() {
    let stille = Arc::new(Klang {
        id: "stille".into(),
        zonen: vec![crate::bibliothek::Zone {
            mono: false,
            midi: 60,
            rate: 48_000,
            daten: vec![0.0; 9_600],
            schleife: Some((0, 4_800)),
        }],
        ausklang: 0.05,
        einstimmig: false,
        perkussiv: false,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    });
    let (mut st, mut m) = neu(48_000);
    for (spur, klang) in [(0, dauerton(0.5)), (1, stille)] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(klang),
        })
        .ok();
    }
    let an = |st: &mut Steuerung, spur: usize, ton: u8, velo: u8| {
        st.senden(Befehl::NoteAn {
            a: Anschlag {
                spur,
                ton,
                velo,
                dauer: None,
            },
            gleiten_s: 0.0,
        })
        .ok();
    };
    // Die älteste Note laut (2 kHz), 63 weitere so leise, dass sie daneben nicht zählen: alle 64 Stimmen belegt.
    an(&mut st, 0, 72, 127);
    for i in 0..STIMMEN as u8 - 1 {
        an(&mut st, 0, 36 + i % 30, 1);
    }
    let vor = block(&mut m, 4_800);
    assert_eq!(m.klingend(), STIMMEN);
    let laut = spitze(&vor, 0, 4_320, 4_800);
    let leise = {
        // Dieselbe Szene ohne die laute Note: was die 63 leisen allein ergeben.
        let (mut st2, mut m2) = neu(48_000);
        st2.senden(Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(dauerton(0.5)),
        })
        .ok();
        for i in 0..STIMMEN as u8 - 1 {
            an(&mut st2, 0, 36 + i % 30, 1);
        }
        pegel(&block(&mut m2, 4_800))
    };
    assert!(
        laut > 0.1 && leise < laut * 0.2,
        "die laute Note bestimmt den Pegel ({laut} / {leise})"
    );
    // Der 65. Anschlag (stumm) verdrängt die älteste, also die laute Note.
    an(&mut st, 1, 60, 100);
    let nach = block(&mut m, 960);
    let erste = spitze(&nach, 0, 0, 48);
    assert!(
        erste > laut * 0.6,
        "erste Millisekunde {erste} bei vorher {laut}: sie blendet aus (vorher brach sie sofort ab)"
    );
    assert!(
        spitze(&nach, 0, 480, 960) < laut * 0.25,
        "nach 10 ms ist sie weg"
    );
    assert_eq!(
        m.klingend(),
        STIMMEN,
        "63 leise und die neue; die verdrängte ist frei"
    );
    // Mehr Anschläge auf einmal, als Plätze zum Ausblenden da sind: nichts bricht, keine Stimme zu viel.
    for i in 0..(BLENDE_STIMMEN as u8 + 6) {
        an(&mut st, 1, 40 + i, 100);
    }
    let viele = block(&mut m, 960);
    assert!(viele.iter().all(|x| x.is_finite()));
    assert!(m.klingend() <= STIMMEN + BLENDE_STIMMEN);
    let _ = block(&mut m, 960);
    assert_eq!(m.klingend(), STIMMEN);
}

#[test]
fn k5_bewegungs_effekte_beginnen_am_start_an_der_songposition() {
    // Derselbe Beat mit Flanger, Phaser und Chorus: einmal sofort gestartet (wie der Export, frischer Motor), einmal
    // nachdem der Motor schon eine Sekunde im Stand lief (wie live). Vorher liefen die Effekte im Stand weiter,
    // und der Anfang klang live anders als im Export.
    let rendern = |warten: usize| {
        let (mut st, mut m) = neu(48_000);
        for (spur, name) in [(0, "Jet"), (1, "Float"), (2, "Double")] {
            st.senden(Befehl::Klang {
                teil: None,
                spur,
                klang: Some(dauerton(0.3)),
            })
            .ok();
            st.senden(Befehl::Kette {
                teil: None,
                spur,
                plaetze: [(Some(preset_nr(name)), 1.0), (None, 1.0), (None, 1.0)],
            })
            .ok();
            st.senden(Befehl::Step {
                teil: 0,
                spur,
                index: spur,
                step: Some(Step {
                    toene: (57 + spur as u8 * 4).into(),
                    laenge: 6,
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
                }),
            })
            .ok();
        }
        st.senden(Befehl::Hoerbar {
            teil: 0,
            maske: 0xFFFF,
        })
        .ok();
        if warten > 0 {
            let stand = block(&mut m, warten);
            assert_eq!(pegel(&stand), 0.0, "im Stand still");
        }
        st.senden(Befehl::Start).ok();
        block(&mut m, 48_000)
    };
    let export = rendern(0);
    assert!(pegel(&export) > 0.05, "klingt");
    // 48 000 und 4 800 Frames: Vielfache des 16er-Rasters der Phaser-Koeffizienten.
    for warten in [48_000, 4_800] {
        assert!(
            bitgleich(&export, &rendern(warten)),
            "nach {warten} Frames im Stand"
        );
    }
}

#[test]
fn k1_gleiten_und_anteil_dazu() {
    // Steht der Wert, wird nichts gerechnet; der erste Abschnitt nach `NAN` beginnt beim Ziel.
    let mut lauf = [9.0f32; 480];
    let mut ist = f32::NAN;
    assert!(!gleiten(&mut ist, 0.7, 0.002, &mut lauf));
    assert_eq!((ist, lauf[0]), (0.7, 9.0));
    assert!(!gleiten(&mut ist, 0.7, 0.002, &mut lauf));
    // Wandert er, läuft er je Frame stetig zum Ziel und kommt genau an.
    let glaettung = 1.0 - (-1.0f32 / 480.0).exp();
    assert!(gleiten(&mut ist, 0.2, glaettung, &mut lauf));
    assert!(
        lauf[0] < 0.7 && lauf[0] > 0.69,
        "erster Frame nahe am alten Wert: {}",
        lauf[0]
    );
    assert!(lauf.windows(2).all(|w| w[1] <= w[0]), "fällt stetig");
    assert!(
        (lauf[479] - (0.2 + 0.5 * (-1.0f32).exp())).abs() < 0.01,
        "nach 10 ms ein e-tel Rest"
    );
    let mut frames = 480;
    while gleiten(&mut ist, 0.2, glaettung, &mut lauf) {
        frames += 480;
        assert!(frames < 48_000, "kommt an");
    }
    assert_eq!(ist, 0.2);
    // `anteil_dazu`: fest × fest wie ein Produkt; mit Verlauf je Frame.
    let quelle = [1.0f32, -1.0, 0.5, 0.25];
    let mut ziel = [0.0f32; 4];
    anteil_dazu(&mut ziel, &quelle, Wert::Fest(0.5), Wert::Fest(0.5));
    assert_eq!(ziel, [0.25, -0.25, 0.125, 0.0625]);
    let mut ziel = [1.0f32; 4];
    anteil_dazu(&mut ziel, &quelle, Wert::Lauf(&[1.0, 0.0]), Wert::Fest(2.0));
    assert_eq!(ziel, [3.0, -1.0, 1.0, 1.0]);
}

#[test]
fn pegel_je_spur_vor_master_summe_vor_dem_limiter_und_sein_eingriff() {
    let (mut st, mut m) = neu(48_000);
    for spur in [0, 1] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(dauerton(0.5)),
        })
        .ok();
        let a = Anschlag {
            spur,
            ton: 60,
            velo: 127,
            dauer: None,
        };
        st.senden(Befehl::NoteAn { a, gleiten_s: 0.0 }).ok();
    }
    st.senden(Befehl::Lautstaerke {
        teil: None,
        spur: 1,
        wert: 0.5,
    })
    .ok();
    st.senden(Befehl::Master(0.5)).ok();
    block(&mut m, 4800);
    let p = st.status.pegel_abholen();
    // Spur 1: Fader zählt mit, Master nicht (wie an einem Mischpult: Kanalanzeige vor der Summe).
    assert!((p.spuren[0] - 0.5).abs() < 0.01, "{}", p.spuren[0]);
    assert!((p.spuren[1] - 0.25).abs() < 0.01, "{}", p.spuren[1]);
    assert_eq!(p.spuren[2], 0.0);
    // Summe nach Master: (0,5 + 0,25) × 0,5
    assert!(
        (p.links - 0.375).abs() < 0.01 && (p.rechts - 0.375).abs() < 0.01,
        "{p:?}"
    );
    assert_eq!(p.eingriff_db, 0.0);
    // Abholen setzt zurück.
    assert_eq!(st.status.pegel_abholen(), Pegel::default());
    // Master voll und beide Spuren laut: Summe 1,5 → der Limiter greift mit rund 20·log10(1,5/0,966) ≈ 3,8 dB.
    st.senden(Befehl::Master(1.0)).ok();
    st.senden(Befehl::Lautstaerke {
        teil: None,
        spur: 1,
        wert: 1.0,
    })
    .ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 2,
        klang: Some(dauerton(0.5)),
    })
    .ok();
    let a = Anschlag {
        spur: 2,
        ton: 60,
        velo: 127,
        dauer: None,
    };
    st.senden(Befehl::NoteAn { a, gleiten_s: 0.0 }).ok();
    block(&mut m, 4800);
    let p = st.status.pegel_abholen();
    assert!(p.links > 1.4, "{p:?}");
    assert!(
        (p.eingriff_db - 20.0 * (1.5f32 / LIMIT).log10()).abs() < 0.3,
        "{p:?}"
    );
    // Mit Spur-Effekt (Bus): die Spur misst nach ihrer Kette, weiter vor Master.
    st.senden(Befehl::Kette {
        teil: None,
        spur: 0,
        plaetze: [(Some(10), 1.0), (None, 1.0), (None, 1.0)],
    })
    .ok();
    st.senden(Befehl::Master(0.25)).ok();
    block(&mut m, 4800);
    let p = st.status.pegel_abholen();
    assert!(p.spuren[0] > 0.3 && p.spuren[0] < 0.6, "{p:?}");
}

#[test]
fn rueckwaerts_hall_beginnt_nach_wiedereinschalten_leer() {
    // Gegenprüfung Lauf 12, Befund 2: alter Hall im Puffer klang nach dem Wiedereinschalten ohne neuen Ton.
    let nr = presets()
        .iter()
        .position(|p| p.name == "Reverse Reverb")
        .expect("Preset") as u8;
    let (mut st, mut m) = neu(48_000);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 1,
        klang: Some(dauerton(0.5)),
    })
    .ok();
    let an = [(Some(nr), 1.0), (None, 1.0), (None, 1.0)];
    st.senden(Befehl::Kette {
        teil: None,
        spur: 1,
        plaetze: an,
    })
    .ok();
    let a = Anschlag {
        spur: 1,
        ton: 60,
        velo: 127,
        dauer: Some(2400),
    };
    st.senden(Befehl::NoteAn { a, gleiten_s: 0.0 }).ok();
    for _ in 0..20 {
        block(&mut m, 4800);
    }
    st.senden(Befehl::Kette {
        teil: None,
        spur: 1,
        plaetze: [(None, 1.0); 3],
    })
    .ok();
    block(&mut m, 4800);
    st.senden(Befehl::Kette {
        teil: None,
        spur: 1,
        plaetze: an,
    })
    .ok();
    let mut spitze = 0f32;
    for _ in 0..40 {
        spitze = spitze.max(pegel(&block(&mut m, 4800)));
    }
    assert_eq!(spitze, 0.0);
}

#[test]
fn stopp_beendet_alle_stimmen_nach_10_ms_auch_geschleifte() {
    let k = laden(&["ms-jx8p-dark-pad", "fischer-tr808-kit/r808-cymbal"]);
    let (mut st, mut m) = neu(48_000);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(k["ms-jx8p-dark-pad"].clone()),
    })
    .ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 1,
        klang: Some(k["fischer-tr808-kit/r808-cymbal"].clone()),
    })
    .ok();
    for ton in [57, 60, 64] {
        let a = Anschlag {
            spur: 0,
            ton,
            velo: 100,
            dauer: None,
        };
        st.senden(Befehl::NoteAn { a, gleiten_s: 0.0 }).ok();
    }
    let a = Anschlag {
        spur: 1,
        ton: 60,
        velo: 100,
        dauer: None,
    };
    st.senden(Befehl::NoteAn { a, gleiten_s: 0.0 }).ok();
    block(&mut m, 4800);
    assert_eq!(m.klingend(), 4);
    st.senden(Befehl::Stopp).ok();
    let nach = block(&mut m, 480);
    assert!(pegel(&nach[..20]) > 0.0, "blendet aus, kein harter Schnitt");
    assert_eq!(m.klingend(), 0, "nach 10 ms ist jede Stimme beendet (L7)");
    assert_eq!(pegel(&block(&mut m, 4800)), 0.0, "danach Stille");
    drop(k);
    st.aufraeumen();
}

#[test]
fn vorhoeren_spielt_die_note_genau_in_ihrer_laenge() {
    // 120 BPM bei 48 kHz: ein Step = 6000 Frames. Zwei Steps vorhören, Fläche mit Ausklang 1,5 s.
    let k = laden(&["ms-jx8p-dark-pad"]);
    let (mut st, mut m) = neu(48_000);
    st.senden(Befehl::Tempo(120.0)).ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 11,
        klang: Some(k["ms-jx8p-dark-pad"].clone()),
    })
    .ok();
    st.senden(Befehl::Vorhoeren {
        spur: 11,
        ton: 57,
        velo: 100,
        steps: 2.0,
    })
    .ok();
    block(&mut m, 11_900);
    assert!(
        m.stimmen.iter().any(|s| s.haelt()),
        "nach 11 900 Frames hält die Note noch"
    );
    block(&mut m, 200);
    assert!(
        !m.stimmen.iter().any(|s| s.haelt()),
        "nach 12 000 Frames (2 Steps) beginnt der Ausklang"
    );
    assert_eq!(m.klingend(), 1);
}

#[test]
fn einstimmige_spur_schneidet_die_vorige_note_ab() {
    let k = laden(&["ms-sh2-acid-bass", "ta-pianet-t"]);
    let (mut st, mut m) = neu(48_000);
    assert!(k["ms-sh2-acid-bass"].einstimmig && !k["ta-pianet-t"].einstimmig);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 8,
        klang: Some(k["ms-sh2-acid-bass"].clone()),
    })
    .ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 9,
        klang: Some(k["ta-pianet-t"].clone()),
    })
    .ok();
    for (spur, ton) in [(8, 33), (8, 36), (9, 57), (9, 60)] {
        let a = Anschlag {
            spur,
            ton,
            velo: 100,
            dauer: None,
        };
        st.senden(Befehl::NoteAn { a, gleiten_s: 0.0 }).ok();
    }
    block(&mut m, 960);
    assert_eq!(
        m.klingend(),
        3,
        "Bass einstimmig (1), E-Piano mehrstimmig (2)"
    );
}

#[test]
fn gleiten_schliesst_ohne_neuen_anschlag_an() {
    let k = laden(&["ms-sh2-acid-bass"]);
    let (mut st, mut m) = neu(48_000);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 8,
        klang: Some(k["ms-sh2-acid-bass"].clone()),
    })
    .ok();
    let a = Anschlag {
        spur: 8,
        ton: 33,
        velo: 100,
        dauer: None,
    };
    st.senden(Befehl::NoteAn { a, gleiten_s: 0.0 }).ok();
    block(&mut m, 960);
    st.senden(Befehl::NoteAn {
        a: Anschlag { ton: 45, ..a },
        gleiten_s: 0.2,
    })
    .ok();
    block(&mut m, 960);
    assert_eq!(m.klingend(), 1);
    assert_eq!(
        m.stimmen.iter().find(|s| s.aktiv()).map(|s| s.ton),
        Some(45)
    );
}

#[test]
fn gleicher_stand_ergibt_bitgleiche_wav_datei() {
    let k = laden(&[
        "ms-jx8p-dark-pad",
        "fischer-tr808-kit/r808-kick",
        "ss-808-bass-punch",
    ]);
    let lauf = || {
        let (mut st, mut m) = neu(48_000);
        st.senden(Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(k["fischer-tr808-kit/r808-kick"].clone()),
        })
        .ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 8,
            klang: Some(k["ss-808-bass-punch"].clone()),
        })
        .ok();
        st.senden(Befehl::Klang {
            teil: None,
            spur: 11,
            klang: Some(k["ms-jx8p-dark-pad"].clone()),
        })
        .ok();
        let mut daten = Vec::new();
        for takt in 0..8u64 {
            for (spur, ton) in [(0, 60), (8, 33 + takt as u8), (11, 57)] {
                let a = Anschlag {
                    spur,
                    ton,
                    velo: 90 + takt as u8,
                    dauer: Some(12_000),
                };
                st.senden(Befehl::NoteAn { a, gleiten_s: 0.0 }).ok();
            }
            for _ in 0..47 {
                daten.extend(block(&mut m, 512));
            }
        }
        wav(&daten, 48_000)
    };
    let (a, b) = (lauf(), lauf());
    assert!(a.len() > 1_000_000);
    assert_eq!(&a[..4], b"RIFF");
    assert!(a == b, "zweimal derselbe Stand → dieselben Bytes (L18)");
    assert!(a[58..].iter().any(|&x| x != 0), "nicht stumm");
}

/// Töne der klingenden Stimmen einer Spur, aufsteigend.
fn toene(m: &Motor, spur: usize) -> Vec<u8> {
    let mut t: Vec<u8> = m
        .stimmen
        .iter()
        .filter(|s| s.aktiv() && s.haelt() && s.spur == spur)
        .map(|s| s.ton)
        .collect();
    t.sort_unstable();
    t
}

#[test]
fn step_mit_mehreren_toenen_klingt_zugleich_einstimmig_nur_der_grundton() {
    // Lauf 9, T5: Ein Step hält mehrere absolute Töne. Auf der Reed-Piano-Spur klingen alle, auf der einstimmigen
    // Bass-Spur nur der Grundton (der erste).
    let k = laden(&["ta-pianet-t", "fp-lately-bass"]);
    let (mut st, mut m) = neu(48_000);
    st.senden(Befehl::Tempo(120.0)).ok();
    for (spur, id) in [(9, "ta-pianet-t"), (8, "fp-lately-bass")] {
        st.senden(Befehl::Klang {
            teil: None,
            spur,
            klang: Some(k[id].clone()),
        })
        .ok();
        st.senden(Befehl::Step {
            teil: 0,
            spur,
            index: 0,
            step: Some(Step {
                toene: crate::sequencer::Toene::neu(&[48, 52, 55, 59]),
                laenge: 4,
                velo: 100,
                chance: 100,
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
    st.senden(Befehl::Start).ok();
    block(&mut m, 1_000);
    assert_eq!(toene(&m, 9), vec![48, 52, 55, 59]);
    assert_eq!(toene(&m, 8), vec![48]);
    st.aufraeumen();
}

#[test]
fn toene_eines_steps_hoechstens_acht_keiner_zaehlt_wie_ton_0() {
    use crate::sequencer::{STEP_TOENE, Toene};
    let viele: Vec<u8> = (40..60).collect();
    assert_eq!(Toene::neu(&viele).alle(), &viele[..STEP_TOENE]);
    assert_eq!(Toene::neu(&[]).alle(), &[0]);
    assert_eq!(Toene::neu(&[200]).grundton(), 127);
}

/// Spur 9 (Reed Piano, mehrstimmig) mit einem Step auf 0: Töne, Länge in Steps, Spielart, ARP-TEMPO.
fn arp_aufbau(toene: &[u8], laenge: u8, art: u8, arp_tempo: u8) -> (Steuerung, Motor) {
    let k = laden(&["ta-pianet-t"]);
    let (mut st, m) = neu(48_000);
    st.senden(Befehl::Tempo(120.0)).ok();
    st.senden(Befehl::Klang {
        teil: None,
        spur: 9,
        klang: Some(k["ta-pianet-t"].clone()),
    })
    .ok();
    st.senden(Befehl::Step {
        teil: 0,
        spur: 9,
        index: 0,
        step: Some(Step {
            toene: crate::sequencer::Toene::neu(toene),
            laenge,
            velo: 100,
            chance: 100,
            art,
            arp_tempo,
            ..Default::default()
        }),
    })
    .ok();
    st.senden(Befehl::SpurLaenge {
        teil: 0,
        spur: 9,
        laenge: 128,
    })
    .ok();
    st.senden(Befehl::Hoerbar {
        teil: 0,
        maske: 0xFFFF,
    })
    .ok();
    st.senden(Befehl::Start).ok();
    (st, m)
}

#[test]
fn arp_spielt_die_toene_des_steps_nacheinander_ueber_seine_laenge() {
    // Lauf 9, T8: Step mit drei Tönen (unsortiert geschickt), 4 Steps lang (24 000 Frames bei 120 BPM). ARP-TEMPO
    // 1/16 = 6000 Frames, GATE 50 → je Schritt 3000 Frames Ton. Je Schritt: welcher Ton klingt 100 Frames danach,
    // und nach einem halben Schritt + 500 Frames klingt nichts mehr.
    let folge = |art: u8, tempo: u8, schritte: usize, abstand: usize| -> Vec<Vec<u8>> {
        let (_st, mut m) = arp_aufbau(&[64, 57, 60], 4, art, tempo);
        let mut aus = Vec::new();
        for _ in 0..schritte {
            block(&mut m, 100);
            aus.push(toene(&m, 9));
            block(&mut m, abstand / 2 + 400);
            assert!(
                toene(&m, 9).is_empty(),
                "GATE 50: nach einem halben Schritt aus"
            );
            block(&mut m, abstand / 2 - 500);
        }
        aus
    };
    assert_eq!(
        folge(1, 1, 5, 6_000),
        vec![vec![57], vec![60], vec![64], vec![57], vec![]],
        "ARP ↑, endet mit der Note"
    );
    assert_eq!(
        folge(2, 1, 4, 6_000),
        vec![vec![64], vec![60], vec![57], vec![64]]
    );
    assert_eq!(
        folge(3, 1, 4, 6_000),
        vec![vec![57], vec![60], vec![64], vec![60]]
    );
    assert_eq!(
        folge(1, 0, 3, 12_000),
        vec![vec![57], vec![60], vec![]],
        "1/8"
    );
    // 1/32 = 3000 Frames je Schritt.
    let (_st, mut m) = arp_aufbau(&[64, 57, 60], 4, 1, 2);
    let mut t32 = Vec::new();
    for _ in 0..4 {
        block(&mut m, 100);
        t32.push(toene(&m, 9));
        block(&mut m, 2_900);
    }
    assert_eq!(t32, vec![vec![57], vec![60], vec![64], vec![57]]);
    // ZUSAMMEN: alle drei klingen die ganze Note.
    let (_st, mut m) = arp_aufbau(&[64, 57, 60], 4, 0, 1);
    block(&mut m, 20_000);
    assert_eq!(toene(&m, 9), vec![57, 60, 64]);
    // Ein Ton mit Spielart ARP spielt normal (durchgehend).
    let (_st, mut m) = arp_aufbau(&[57], 4, 1, 1);
    block(&mut m, 20_000);
    assert_eq!(toene(&m, 9), vec![57]);
}
#[test]
fn arp_tempo_drehen_waehrend_des_laufs_ohne_notenschwall() {
    // Prüfbefund 1 (Lauf 7), seit T8 mit dem Projekt-Tempo: Step 128 Steps lang, ARP ↑ 1/8 bei 60 BPM (24 000 Frames
    // je Arp-Schritt), nach 4 s auf 240 BPM (6000 Frames). Vorher holte der Arp alle „verpassten“ Töne nach; jetzt
    // geht es vom nächsten geplanten Ton im neuen Schritt weiter. Langsamer gedreht verstummt er nicht.
    let (mut st, mut m) = arp_aufbau(&[50, 53], 128, 1, 0);
    st.senden(Befehl::Tempo(60.0)).ok();
    block(&mut m, 192_000 + 1_000);
    let stimmen = |m: &Motor| {
        m.stimmen
            .iter()
            .filter(|s| s.aktiv() && s.spur == 9)
            .count()
    };
    st.senden(Befehl::Tempo(240.0)).ok();
    let (mut hoechst, mut anschlaege, mut gehalten) = (0, 0, 0);
    let mut vorher = toene(&m, 9);
    for _ in 0..(48_000 / 100) {
        block(&mut m, 100);
        hoechst = hoechst.max(stimmen(&m));
        let jetzt = toene(&m, 9);
        gehalten = gehalten.max(jetzt.len());
        if !jetzt.is_empty() && jetzt != vorher {
            anschlaege += 1;
        }
        vorher = jetzt;
    }
    assert!(
        gehalten <= 1 && hoechst <= 8,
        "kein Notenschwall: {gehalten} gehalten, {hoechst} Stimmen"
    );
    assert!(
        (5..=9).contains(&anschlaege),
        "höchstens ein Schritt alt, dann alle 6000 Frames: {anschlaege}"
    );
    st.senden(Befehl::Tempo(30.0)).ok();
    let mut gehoert = false;
    for _ in 0..(110_000 / 100) {
        block(&mut m, 100);
        gehoert |= !toene(&m, 9).is_empty();
    }
    assert!(gehoert, "Arp verstummt nicht nach dem Verlangsamen");
}

#[test]
fn pan_balance_je_spur_mitte_unveraendert() {
    // Lauf 7, T15 · FEHLER 59: (1) Pegel links/rechts, (2) Dauerton bleibt stabil, (3) Master 0 still.
    let k = laden(&["ms-jx8p-dark-pad"]);
    let messen = |pan: f32, master: f32| {
        let (mut st, mut m) = neu(48_000);
        st.senden(Befehl::Klang {
            teil: None,
            spur: 11,
            klang: Some(k["ms-jx8p-dark-pad"].clone()),
        })
        .ok();
        st.senden(Befehl::Pan {
            teil: None,
            spur: 11,
            wert: pan,
        })
        .ok();
        st.senden(Befehl::Master(master)).ok();
        st.senden(Befehl::NoteAn {
            a: Anschlag {
                spur: 11,
                ton: 57,
                velo: 100,
                dauer: None,
            },
            gleiten_s: 0.0,
        })
        .ok();
        let d = block(&mut m, 48_000);
        let seite = |k: usize| {
            d.iter()
                .skip(k)
                .step_by(2)
                .fold(0.0f32, |a, &b| a.max(b.abs()))
        };
        (seite(0), seite(1), d)
    };
    let (l0, r0, mitte) = messen(0.0, 1.0);
    let (ll, rl, _) = messen(-1.0, 1.0);
    let (lh, rh, _) = messen(0.5, 1.0);
    assert!(
        l0 > 0.05 && (l0 - ll).abs() < 1e-6 && rl == 0.0,
        "ganz links: rechts still"
    );
    assert!(
        (rh - r0).abs() < 1e-6 && (lh - 0.5 * l0).abs() < 1e-3,
        "halb rechts: links halb"
    );
    // Mitte bitgleich wie ohne Pan-Befehl.
    let (mut st, mut m) = neu(48_000);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 11,
        klang: Some(k["ms-jx8p-dark-pad"].clone()),
    })
    .ok();
    st.senden(Befehl::NoteAn {
        a: Anschlag {
            spur: 11,
            ton: 57,
            velo: 100,
            dauer: None,
        },
        gleiten_s: 0.0,
    })
    .ok();
    assert!(block(&mut m, 48_000) == mitte);
    let (_, _, still) = messen(0.7, 0.0);
    assert!(still.iter().all(|&x| x == 0.0), "Master 0");
}

#[test]
fn speicherbedarf_der_demo_klaenge() {
    let ids = [
        "fischer-tr808-kit/r808-kick",
        "fischer-tr808-kit/r808-snare",
        "fischer-tr808-kit/r808-clap",
        "fischer-tr808-kit/r808-hat-closed",
        "fischer-tr808-kit/r808-hat-open",
        "fischer-tr808-kit/r808-tom-lo",
        "fischer-tr808-kit/r808-rim",
        "fischer-tr808-kit/r808-maracas",
        "ms-sh2-acid-bass",
        "ta-pianet-t",
        "ms-z1-bell",
        "ms-jx8p-dark-pad",
        "ms-juno6-pluck",
    ];
    let k = laden(&ids);
    let mb: usize = k.values().map(|k| k.bytes()).sum::<usize>() / 1_000_000;
    println!("Demo-Klänge dekodiert: {mb} MB");
    // Gemessen 2026-11-18: 118 MB, seit Mono-Klänge einfach gehalten werden (vorher 183 MB, Grenze 400).
    assert!(mb < 150, "{mb} MB");
}
#[test]
fn zeit_punch_in_haelt_den_beat_an_und_er_laeuft_an_der_stoppstelle_weiter() {
    // Band-Modell (Willi 2026-10-30): 120 BPM, ein Sechzehntel = 6000 Frames; eingeschaltet bei Position 2.
    use crate::punchin::{RUECKWAERTS, STOTTERN_16, TAPE_STOP};
    // (Effekt, Position nach zwei Sekunden Halten)
    for (j, steht) in [(RUECKWAERTS, 2.0), (STOTTERN_16, 2.0), (TAPE_STOP, 4.0)] {
        let (mut st, mut m) = neu(48_000);
        st.senden(Befehl::Tempo(120.0)).ok();
        st.senden(Befehl::Start).ok();
        for _ in 0..(12_000 / 400) {
            block(&mut m, 400);
        }
        assert!((m.seq.position() - 2.0).abs() < 1e-9);
        st.senden(Befehl::PunchIn(1 << j)).ok();
        for _ in 0..(96_000 / 400) {
            block(&mut m, 400);
        }
        // Tape-Stop: das Band kommt nach einem Schlag zum Stehen und hat dabei zwei Sechzehntel zurückgelegt.
        let pos = m.seq.position();
        assert!(
            (pos - steht).abs() < 0.001,
            "Effekt {j}: steht bei {pos} statt {steht}"
        );
        st.senden(Befehl::PunchIn(0)).ok();
        for _ in 0..(6000 / 400) {
            block(&mut m, 400);
        }
        let weiter = m.seq.position();
        assert!(
            (weiter - (steht + 1.0)).abs() < 0.001,
            "Effekt {j}: läuft bei {weiter} statt {} weiter",
            steht + 1.0
        );
        st.aufraeumen();
    }
}

/// B4: Stopp, Leeren, Sprung und Teilwechsel bringen bei der Summen-Bahn zurück, was an der Songposition gilt
/// (Lehre Nr. 109, 127, 133: Zustand neben einem Baustein endet auf jedem Weg).
#[test]
fn summen_bahn_stopp_sprung_teilwechsel_und_leeren_setzen_die_stehenden_werte() {
    use crate::formung::{LockZiel, RaumWerte, SUMME_KLEBER, SUMME_RAUM_PEGEL};
    use crate::sequencer::{SUMMEN_BAHN, Step};
    let (mut st, mut m) = neu(48_000);
    let leer = |z: &[(LockZiel, f32)]| {
        let mut l = Locks::default();
        for &(z, w) in z {
            l.setzen(z, w);
        }
        Step {
            ohne_ton: true,
            chance: 100,
            locks: l,
            ..Step::default()
        }
    };
    let setze = |teil: usize, index: usize, s: Step| Befehl::Step {
        teil,
        spur: SUMMEN_BAHN,
        index,
        step: Some(s),
    };
    for b in [
        Befehl::Tempo(120.0),
        Befehl::TeilAnzahl(2),
        Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 16.0,
        },
        Befehl::TeilLaenge {
            teil: 1,
            sechzehntel: 16.0,
        },
        Befehl::SpurLaenge {
            teil: 0,
            spur: SUMMEN_BAHN,
            laenge: 16,
        },
        Befehl::SpurLaenge {
            teil: 1,
            spur: SUMMEN_BAHN,
            laenge: 16,
        },
        Befehl::Summe([(Some(0), 0.4), (None, 1.0), (None, 1.0), (None, 1.0)]),
        Befehl::DrumKleber(0.3),
        // Teil 1: Step 3 Menge 0,9 und GLUE 0,7; Step 9 REVERB PEGEL 10. Teil 2: Step 1 Menge 0,1.
        setze(
            0,
            2,
            leer(&[(LockZiel::Summe1, 0.9), (LockZiel::Kleber, 0.7)]),
        ),
        setze(0, 8, leer(&[(LockZiel::RaumPegel, 10.0)])),
        setze(1, 0, leer(&[(LockZiel::Summe1, 0.1)])),
        Befehl::Start,
    ] {
        st.senden(b).ok();
    }
    // Am Start gilt, was im Muster zuletzt kam (über das Ende hinweg).
    block(&mut m, 512);
    assert_eq!(m.summe_lock[0], Some(0.9));
    assert_eq!(m.summe_lock[SUMME_KLEBER], Some(0.7));
    assert_eq!(m.summe_lock[SUMME_RAUM_PEGEL], Some(10.0));
    assert_eq!(m.drum_kleber, 0.7);
    assert_eq!(m.hall.werte().pegel, 10.0);
    // Ein neuer Grundwert verdrängt den Lock nicht.
    st.senden(Befehl::DrumKleber(0.5)).ok();
    st.senden(Befehl::Raum(RaumWerte {
        pegel: 60.0,
        ..RaumWerte::default()
    }))
    .ok();
    block(&mut m, 512);
    assert_eq!(m.drum_kleber, 0.7);
    assert_eq!(m.hall.werte().pegel, 10.0);
    // Teilwechsel im Stand und wieder Start: Teil 2 kennt nur die Menge.
    st.senden(Befehl::Halt).ok();
    block(&mut m, 512);
    assert_eq!(m.summe_lock, [None; SUMME_STEHEND], "Stopp: Grundwerte");
    assert_eq!(m.drum_kleber, 0.5);
    assert_eq!(m.hall.werte().pegel, 60.0);
    st.senden(Befehl::TeilWahl(1)).ok();
    st.senden(Befehl::Start).ok();
    block(&mut m, 512);
    assert_eq!(m.summe_lock[0], Some(0.1));
    assert_eq!(m.summe_lock[SUMME_KLEBER], None);
    assert_eq!(m.drum_kleber, 0.5);
    // Leeren: nichts überlebt.
    st.senden(Befehl::Leeren).ok();
    block(&mut m, 512);
    assert_eq!(m.summe_lock, [None; SUMME_STEHEND]);
    assert_eq!(m.kleber_grund, 0.0);
}

/// B3 (Rest): Regler der Pedale (Spur, alle Drums, MASTER), MIX der Drum-Pedale und Regler der Stimm-Effekte als
/// stehende Locks — am Start, gegen neue Grundwerte, nach Stopp, Teilwechsel und Leeren (Lehre Nr. 109, 127, 133).
#[test]
fn regler_der_pedale_und_stimm_effekte_stehen_und_enden_auf_jedem_weg() {
    use crate::formung::{
        ZIEL_DRUM_MIX, ZIEL_PEDAL_DRUMS, ZIEL_PEDAL_SPUR, ZIEL_PEDAL_SUMME, ZIEL_STIMM,
    };
    use crate::pedale::{Pedal, PedalSatz};
    use crate::sequencer::{SUMMEN_BAHN, Step};
    use crate::stimmfx::StimmWerte;
    let (mut st, mut m) = neu(48_000);
    let leer = |z: &[(u8, f32)]| {
        let mut l = Locks::default();
        for &(n, w) in z {
            l.setzen_nr(n, w);
        }
        Step {
            ohne_ton: true,
            chance: 100,
            locks: l,
            ..Step::default()
        }
    };
    let setze = |teil: usize, spur: usize, index: usize, s: Step| Befehl::Step {
        teil,
        spur,
        index,
        step: Some(s),
    };
    let ring = |werte: [f32; 3]| Befehl::Pedal {
        ort: PedalOrt::Spur {
            teil: None,
            spur: 8,
        },
        pedal: Pedal::Ring,
        werte,
    };
    let stimme = |klang: f32| Befehl::Stimme {
        teil: None,
        spur: 8,
        werte: StimmWerte {
            klang,
            ..StimmWerte::default()
        },
    };
    let mut b = vec![Befehl::Tempo(120.0), Befehl::TeilAnzahl(2)];
    for teil in 0..2 {
        b.push(Befehl::TeilLaenge {
            teil,
            sechzehntel: 16.0,
        });
        b.push(Befehl::SpurLaenge {
            teil,
            spur: SUMMEN_BAHN,
            laenge: 16,
        });
    }
    b.extend([
        ring([0.1, 0.2, 0.3]),
        stimme(0.25),
        // Teil 1, Spur 9: Step 3 RING MOD Regler 1 = 0,9 und KLANG (VOCODER) = 0,8. Bahn, Step 5: Regler 1 des OCTAVE
        // FUZZ auf den Drums 0,7, sein MIX 0,5, Regler 2 von SWELL in MASTER 0,6. Teil 2, Spur 9: Step 1 TEMPO 0,3.
        setze(
            0,
            8,
            2,
            leer(&[(ZIEL_PEDAL_SPUR + 3, 0.9), (ZIEL_STIMM + 1, 0.8)]),
        ),
        setze(
            0,
            SUMMEN_BAHN,
            4,
            leer(&[
                (ZIEL_PEDAL_DRUMS, 0.7),
                (ZIEL_DRUM_MIX, 0.5),
                (ZIEL_PEDAL_SUMME + 4 * 3 + 1, 0.6),
            ]),
        ),
        setze(1, 8, 0, leer(&[(ZIEL_STIMM, 0.3)])),
        Befehl::Start,
    ]);
    for x in b {
        st.senden(x).ok();
    }
    // Am Start gilt, was im Muster zuletzt kam (über das Ende hinweg); was kein Lock trägt, bleibt der Grundwert.
    block(&mut m, 512);
    assert_eq!(m.plaetze[8][0].pedale.von(Pedal::Ring), [0.9, 0.2, 0.3]);
    assert_eq!(m.stimm_werte[8].klang, 0.8);
    assert_eq!(m.drum_pedale[0].pedale.von(Pedal::Fuzz)[0], 0.7);
    assert_eq!(m.drum_pedale[0].menge, 0.5);
    assert_eq!(m.drum_pedale[0].preset, m.drum_presets[0]);
    assert!(m.drum_presets[0].is_some());
    assert_eq!(m.master_plaetze[0].pedale.von(Pedal::Schwell)[1], 0.6);
    // Ein neuer Grundwert verdrängt den Lock nicht, gilt aber für die Regler ohne Lock.
    st.senden(ring([0.4, 0.5, 0.6])).ok();
    st.senden(stimme(0.1)).ok();
    st.senden(Befehl::DrumPedal {
        pedal: Pedal::Fuzz,
        menge: 0.2,
    })
    .ok();
    block(&mut m, 512);
    assert_eq!(m.plaetze[8][0].pedale.von(Pedal::Ring), [0.9, 0.5, 0.6]);
    assert_eq!(m.stimm_werte[8].klang, 0.8);
    assert_eq!(m.drum_pedale[0].menge, 0.5);
    // Stopp: Grundwerte.
    st.senden(Befehl::Halt).ok();
    block(&mut m, 512);
    assert_eq!(m.plaetze[8][0].pedale.von(Pedal::Ring), [0.4, 0.5, 0.6]);
    assert_eq!(m.stimm_werte[8].klang, 0.1);
    assert_eq!(m.drum_pedale[0].menge, 0.2);
    assert_eq!(
        m.drum_pedale[0].pedale.von(Pedal::Fuzz),
        PedalSatz::default().von(Pedal::Fuzz)
    );
    assert_eq!(
        m.master_plaetze[0].pedale.von(Pedal::Schwell),
        PedalSatz::default().von(Pedal::Schwell)
    );
    // Teilwechsel und wieder Start: Teil 2 kennt nur TEMPO.
    st.senden(Befehl::TeilWahl(1)).ok();
    st.senden(Befehl::Start).ok();
    block(&mut m, 512);
    assert_eq!(m.stimm_werte[8].tempo, 0.3);
    assert_eq!(m.stimm_werte[8].klang, 0.1);
    assert_eq!(m.plaetze[8][0].pedale.von(Pedal::Ring), [0.4, 0.5, 0.6]);
    assert_eq!(m.drum_pedale[0].menge, 0.2);
    // Leeren: nichts überlebt.
    st.senden(Befehl::Leeren).ok();
    block(&mut m, 512);
    assert_eq!(m.fx_lock, [[None; STEHEND]; SPUREN]);
    assert_eq!(m.summe_lock, [None; SUMME_STEHEND]);
    assert_eq!(m.stimm_werte[8], StimmWerte::default());
    assert_eq!(
        m.plaetze[8][0].pedale.von(Pedal::Ring),
        PedalSatz::default().von(Pedal::Ring)
    );
    assert_eq!(m.drum_pedale[0].preset, None);
    assert_eq!(m.drum_mix_grund, [0.0; crate::pedale::PEDALE]);
}
