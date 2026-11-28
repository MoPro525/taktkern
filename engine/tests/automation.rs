//! Automation L1–L3 (Willi 2026-10-25, Vorbild Elektron-Parameter-Locks): FORMEN- und Lautstärke-Locks gelten für den
//! Ton ihres Steps, ein leerer Step mit Locks ändert den Ton, der gerade klingt, und Effekt-Mengen bleiben stehen, bis
//! der nächste Lock kommt — auch wenn der Step selbst nicht spielt, und nach einem Sprung aus dem Muster.

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::formen::Form;
use motor::formung::{LockZiel, Locks};
use motor::motor::{Befehl, neu};
use motor::sequencer::Step;

const RATE: u32 = 48_000;
/// 120 BPM: ein Sechzehntel.
const STEP: usize = 6_000;

fn step(ton: u8, laenge: u8) -> Step {
    Step {
        toene: ton.into(),
        laenge,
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
    }
}

fn mit(s: Step, locks: &[(LockZiel, f32)]) -> Step {
    let mut l = Locks::default();
    for &(z, w) in locks {
        l.setzen(z, w);
    }
    Step { locks: l, ..s }
}

fn klaenge() -> std::collections::HashMap<String, Arc<Klang>> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    let ids: Vec<String> = [
        "fischer-tr808-kit/r808-kick",
        "ms-sh2-acid-bass",
        "ms-jx8p-dark-pad",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    alle_laden(&bib, &ids).expect("ladbar")
}

fn preset(name: &str) -> u8 {
    motor::effekte::presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Preset in assets/effekte.json") as u8
}

/// Rechnet `frames` Frames nach den Befehlen (Teil 1, 16 Steps, 120 BPM).
fn rendern(befehle: Vec<Befehl>, frames: usize) -> Vec<f32> {
    let (mut st, mut m) = neu(RATE);
    let mut b = vec![
        Befehl::Tempo(120.0),
        Befehl::TeilLaenge {
            teil: 0,
            sechzehntel: 16.0,
        },
    ];
    b.extend(befehle);
    for x in b {
        st.senden(x).ok();
    }
    let mut out = vec![0.0f32; frames * 2];
    for teil in out.chunks_mut(512 * 2) {
        m.rendern(teil);
    }
    out
}

fn klang(spur: usize, k: &Arc<Klang>) -> Befehl {
    Befehl::Klang {
        teil: None,
        spur,
        klang: Some(k.clone()),
    }
}

fn setze(spur: usize, index: usize, s: Step) -> Befehl {
    Befehl::Step {
        teil: 0,
        spur,
        index,
        step: Some(s),
    }
}

fn bereich(x: &[f32], von: usize, bis: usize) -> &[f32] {
    &x[von * 2..bis * 2]
}

fn gleich(a: &[f32], b: &[f32]) -> bool {
    a.iter().zip(b).all(|(x, y)| x.to_bits() == y.to_bits())
}

#[test]
fn formen_lock_klingt_wie_derselbe_wert_als_grundstellung_und_nur_auf_seinem_step() {
    let k = klaenge();
    let kick = &k["fischer-tr808-kit/r808-kick"];
    let locks = [
        (LockZiel::Attack, 0.04),
        (LockZiel::TonStart, 12.0),
        (LockZiel::Drive, 0.5),
        (LockZiel::Release, 0.2),
    ];
    let gelockt = Form {
        attack_s: 0.04,
        ton_start: 12.0,
        drive: 0.5,
        release_s: Some(0.2),
        ..Form::default()
    };
    // A: Grundstellung, Step 5 gelockt, Step 13 ohne Lock.
    let a = rendern(
        vec![
            klang(0, kick),
            setze(0, 4, mit(step(60, 0), &locks)),
            setze(0, 12, step(60, 0)),
            Befehl::Start,
        ],
        16 * STEP,
    );
    // B: dieselben Werte als FORMEN der Spur, nur Step 5.
    let b = rendern(
        vec![
            klang(0, kick),
            Befehl::Form {
                teil: None,
                spur: 0,
                form: gelockt,
            },
            setze(0, 4, step(60, 0)),
            Befehl::Start,
        ],
        16 * STEP,
    );
    // C: Grundstellung, nur Step 13.
    let c = rendern(
        vec![klang(0, kick), setze(0, 12, step(60, 0)), Befehl::Start],
        16 * STEP,
    );
    assert!(
        bereich(&a, 4 * STEP, 12 * STEP)
            .iter()
            .any(|x| x.abs() > 0.01)
    );
    assert!(
        gleich(bereich(&a, 0, 12 * STEP), bereich(&b, 0, 12 * STEP)),
        "Lock ≠ Grundstellung mit demselben Wert"
    );
    // Nach dem Abschneiden (10 ms) klingt Step 13 ohne Lock wie in der Grundstellung.
    let ab = 12 * STEP + 1_000;
    assert!(
        gleich(bereich(&a, ab, 16 * STEP), bereich(&c, ab, 16 * STEP)),
        "der nächste Step folgt wieder der Spur"
    );
    assert!(!gleich(
        bereich(&a, 4 * STEP, 5 * STEP),
        bereich(&c, 4 * STEP, 5 * STEP)
    ));
}

#[test]
fn leerer_step_mit_lock_aendert_den_klingenden_ton_und_spielt_keinen() {
    let k = klaenge();
    let pad = &k["ms-jx8p-dark-pad"];
    let leer = Step {
        ohne_ton: true,
        ..mit(step(60, 1), &[(LockZiel::Lautst, 0.0)])
    };
    let a = rendern(
        vec![
            klang(8, pad),
            setze(8, 0, step(57, 16)),
            setze(8, 8, leer),
            Befehl::Start,
        ],
        12 * STEP,
    );
    assert!(
        bereich(&a, 6 * STEP, 8 * STEP)
            .iter()
            .any(|x| x.abs() > 0.01)
    );
    let still = bereich(&a, 8 * STEP + 1, 12 * STEP);
    assert!(
        still.iter().all(|x| *x == 0.0),
        "LAUTST. 0 ab dem leeren Step: {}",
        still.iter().fold(0.0f32, |m, x| m.max(x.abs()))
    );
    // Ohne klingenden Ton spielt der leere Step nichts.
    let b = rendern(
        vec![klang(8, pad), setze(8, 8, leer), Befehl::Start],
        12 * STEP,
    );
    assert!(b.iter().all(|x| *x == 0.0));
}

/// Bass auf jedem zweiten Step; Step 5 (spielt nie, CHANCE 0) setzt die Menge von „Dreckiger“ auf 0, Step 13 wieder auf 1.
fn bass_mit_mengen(k: &std::collections::HashMap<String, Arc<Klang>>, kette: bool) -> Vec<Befehl> {
    let mut b = vec![klang(8, &k["ms-sh2-acid-bass"])];
    for i in (0..16).step_by(2) {
        b.push(setze(8, i, step(45, 1)));
    }
    if kette {
        b.push(Befehl::Kette {
            teil: None,
            spur: 8,
            plaetze: [(Some(preset("Dirtier")), 1.0), (None, 1.0), (None, 1.0)],
        });
        b.push(setze(
            8,
            5,
            Step {
                chance: 0,
                ..mit(step(45, 1), &[(LockZiel::Fx1, 0.0)])
            },
        ));
        b.push(setze(
            8,
            13,
            Step {
                ohne_ton: true,
                ..mit(step(45, 1), &[(LockZiel::Fx1, 1.0)])
            },
        ));
    }
    b
}

#[test]
fn effekt_menge_bleibt_stehen_bis_zum_naechsten_lock_auch_ueber_das_ende_und_nach_dem_sprung() {
    let k = klaenge();
    let mit_start = |kette: bool, vor: Vec<Befehl>| {
        let mut b = bass_mit_mengen(&k, kette);
        b.extend(vor);
        b.push(Befehl::Start);
        rendern(b, 22 * STEP)
    };
    let a = mit_start(true, vec![]);
    let ohne = mit_start(false, vec![]);
    // Grundwert 1 ohne Locks: dieselbe Kette fest.
    let mut fest = bass_mit_mengen(&k, false);
    fest.push(Befehl::Kette {
        teil: None,
        spur: 8,
        plaetze: [(Some(preset("Dirtier")), 1.0), (None, 1.0), (None, 1.0)],
    });
    fest.push(Befehl::Start);
    let fest = rendern(fest, 22 * STEP);
    // Vor Step 6 gilt der Lock von Step 14 aus der vorigen Runde (Menge 1): wie die feste Kette.
    assert!(gleich(
        bereich(&a, 0, 5 * STEP),
        bereich(&fest, 0, 5 * STEP)
    ));
    assert!(!gleich(
        bereich(&a, 0, 5 * STEP),
        bereich(&ohne, 0, 5 * STEP)
    ));
    // Ab Step 6 (spielt selbst nicht) bis Step 14: Menge 0 = wie ohne Effekt.
    assert!(
        gleich(
            bereich(&a, 5 * STEP, 13 * STEP),
            bereich(&ohne, 5 * STEP, 13 * STEP)
        ),
        "Step mit CHANCE 0 setzt die Menge trotzdem"
    );
    // Ab Step 14 wieder an, auch in der nächsten Runde bis Step 6.
    assert!(!gleich(
        bereich(&a, 13 * STEP, 21 * STEP),
        bereich(&ohne, 13 * STEP, 21 * STEP)
    ));
    // Ein Sprung beginnt den Teil an der neuen Stelle von vorn: Es gilt wieder der letzte Lock des Musters (Menge 1).
    let sprung = mit_start(true, vec![Befehl::Springen(8.0)]);
    assert!(gleich(
        bereich(&sprung, 0, 5 * STEP),
        bereich(&fest, 0, 5 * STEP)
    ));
    assert!(gleich(
        bereich(&sprung, 5 * STEP, 13 * STEP),
        bereich(&ohne, 5 * STEP, 13 * STEP)
    ));
}

/// Energie links und rechts im Bereich (Frames).
fn seiten(x: &[f32], von: usize, bis: usize) -> (f32, f32) {
    bereich(x, von, bis)
        .as_chunks::<2>()
        .0
        .iter()
        .fold((0.0, 0.0), |(l, r), f| (l + f[0] * f[0], r + f[1] * f[1]))
}

/// B3 (Willi 2026-11-27): PAN und ECHO-Anteil lassen sich wie Effekt-Mengen aufnehmen. Der Lock gilt für die ganze
/// Spur und bleibt stehen, bis der nächste kommt — auch über das Ende hinweg; Stopp bringt den Wert der Spur zurück,
/// und ein neuer Grundwert verdrängt einen stehenden Lock nicht.
#[test]
fn pan_und_echo_locks_bleiben_stehen_bis_zum_naechsten_lock() {
    let k = klaenge();
    let leer = |z: LockZiel, w: f32| Step {
        ohne_ton: true,
        ..mit(step(45, 1), &[(z, w)])
    };
    let bass = || {
        let mut b = vec![klang(8, &k["ms-sh2-acid-bass"])];
        for i in (0..16).step_by(2) {
            b.push(setze(8, i, step(45, 1)));
        }
        b
    };
    // PAN: Step 6 (leer) ganz nach links, Step 14 (leer) ganz nach rechts.
    let mut b = bass();
    b.push(setze(8, 5, leer(LockZiel::Pan, -1.0)));
    b.push(setze(8, 13, leer(LockZiel::Pan, 1.0)));
    b.push(Befehl::Start);
    let a = rendern(b, 30 * STEP);
    // Vor Step 6 gilt der Lock von Step 14 aus dem Muster (rechts), dann links, ab Step 14 wieder rechts, auch in der
    // nächsten Runde bis Step 6. Die erste Sechzehntel nach jedem Wechsel gleitet der Wert (K1) und bleibt außen vor.
    let (l, r) = seiten(&a, 0, 5 * STEP);
    assert!(r > 100.0 * l, "Anfang rechts: links {l}, rechts {r}");
    let (l, r) = seiten(&a, 6 * STEP, 13 * STEP);
    assert!(l > 100.0 * r, "ab Step 6 links: links {l}, rechts {r}");
    let (l, r) = seiten(&a, 14 * STEP, 21 * STEP);
    assert!(
        r > 100.0 * l,
        "ab Step 14 rechts, über das Ende hinweg: links {l}, rechts {r}"
    );
    let (l, r) = seiten(&a, 22 * STEP, 29 * STEP);
    assert!(
        l > 100.0 * r,
        "zweite Runde ab Step 6 wieder links: links {l}, rechts {r}"
    );
    // Ohne Locks klingt die Spur wie vorher (Mitte): bitgleich mit einem Lauf ohne die leeren Steps.
    let mut ohne = bass();
    ohne.push(Befehl::Start);
    let ohne = rendern(ohne, 8 * STEP);
    let (l, r) = seiten(&ohne, 0, 8 * STEP);
    assert!(
        (l - r).abs() < 1e-3 * l,
        "ohne Lock in der Mitte: links {l}, rechts {r}"
    );

    // ECHO: Der Bass spielt nur auf Step 1; Step 1 trägt ECHO 1. Ohne Lock (Anteil 0) kommt nach dem Ton nichts mehr.
    let mit_echo = |lock: bool, grund: Option<f32>| {
        let mut b = vec![klang(8, &k["ms-sh2-acid-bass"])];
        b.push(setze(
            8,
            0,
            if lock {
                mit(step(45, 1), &[(LockZiel::Echo, 1.0)])
            } else {
                step(45, 1)
            },
        ));
        if let Some(g) = grund {
            b.push(Befehl::Echo {
                teil: None,
                spur: 8,
                anteil: g,
            });
        }
        b.push(Befehl::Start);
        rendern(b, 14 * STEP)
    };
    let energie = |x: &[f32]| {
        let (l, r) = seiten(x, 6 * STEP, 14 * STEP);
        l + r
    };
    let (trocken, nass, grund) = (
        energie(&mit_echo(false, None)),
        energie(&mit_echo(true, None)),
        energie(&mit_echo(false, Some(1.0))),
    );
    assert!(
        nass > 50.0 * trocken.max(1e-9),
        "ECHO-Lock bringt Echos: trocken {trocken}, mit Lock {nass}"
    );
    assert!(
        (nass - grund).abs() < 0.05 * grund,
        "ECHO-Lock 1 klingt wie der Grundwert 1: Lock {nass}, Grundwert {grund}"
    );
}

/// Leerer Step der Summen-Bahn mit Locks (B4).
fn summe(index: usize, locks: &[(LockZiel, f32)]) -> Befehl {
    setze(
        motor::sequencer::SUMMEN_BAHN,
        index,
        Step {
            ohne_ton: true,
            ..mit(step(60, 1), locks)
        },
    )
}

fn bahn_laenge(laenge: usize) -> Befehl {
    Befehl::SpurLaenge {
        teil: 0,
        spur: motor::sequencer::SUMMEN_BAHN,
        laenge,
    }
}

fn master_preset(name: &str) -> u8 {
    motor::effekte::master_presets()
        .iter()
        .position(|p| p.name == name)
        .expect("Summen-Preset in assets/effekte.json") as u8
}

#[test]
fn summen_bahn_lock_klingt_wie_derselbe_grundwert() {
    let k = klaenge();
    let grund = || {
        let mut b = vec![
            klang(8, &k["ms-sh2-acid-bass"]),
            klang(0, &k["fischer-tr808-kit/r808-kick"]),
            Befehl::Klangformung {
                teil: None,
                spur: 8,
                filter: 50.0,
                decay: 100.0,
                hall: 80.0,
            },
            Befehl::Echo {
                teil: None,
                spur: 8,
                anteil: 0.6,
            },
            bahn_laenge(16),
        ];
        for i in (0..16).step_by(4) {
            b.push(setze(8, i, step(45, 1)));
            b.push(setze(0, i + 2, step(60, 1)));
        }
        b
    };
    let lauf = |mehr: Vec<Befehl>| {
        let mut b = grund();
        b.extend(mehr);
        b.push(Befehl::Start);
        rendern(b, 24 * STEP)
    };
    let ohne = lauf(vec![]);
    // REVERB und ECHO: Die Locks stehen auf Step 1 der Bahn und gelten damit vom Start an, über das Ende hinweg.
    let raum = motor::formung::RaumWerte {
        groesse: 85.0,
        daempfung: 10.0,
        vor: 20.0,
        pegel: 90.0,
    };
    let echo = motor::effekte::EchoWerte {
        rueck: 70.0,
        filter: 5.0,
        ..Default::default()
    };
    let lock = lauf(vec![summe(
        0,
        &[
            (LockZiel::RaumGroesse, raum.groesse),
            (LockZiel::RaumDaempfung, raum.daempfung),
            (LockZiel::RaumVor, raum.vor),
            (LockZiel::RaumPegel, raum.pegel),
            (LockZiel::EchoRueck, echo.rueck),
            (LockZiel::EchoFilter, echo.filter),
        ],
    )]);
    let wert = lauf(vec![Befehl::Raum(raum), Befehl::EchoWerte(echo)]);
    assert!(
        gleich(&lock, &wert),
        "REVERB- und ECHO-Locks klingen wie dieselben Grundwerte"
    );
    assert!(!gleich(&lock, &ohne), "die Locks ändern den Klang");
    // GLUE DRUMS und die Menge eines Summen-Effekts ebenso.
    let lauter = master_preset("LOUDER");
    let plaetze =
        |menge: f32| Befehl::Summe([(Some(lauter), menge), (None, 1.0), (None, 1.0), (None, 1.0)]);
    let lock = lauf(vec![
        plaetze(0.1),
        summe(0, &[(LockZiel::Summe1, 0.9), (LockZiel::Kleber, 0.8)]),
    ]);
    let wert = lauf(vec![plaetze(0.9), Befehl::DrumKleber(0.8)]);
    assert!(
        gleich(&lock, &wert),
        "Mengen-Lock und GLUE-Lock klingen wie dieselben Grundwerte"
    );
    assert!(
        !gleich(&lock, &lauf(vec![plaetze(0.1)])),
        "die Locks ändern den Klang"
    );
    // Ein neuer Grundwert verdrängt den stehenden Lock nicht.
    let spaeter = lauf(vec![
        plaetze(0.1),
        summe(0, &[(LockZiel::Summe1, 0.9), (LockZiel::Kleber, 0.8)]),
        plaetze(0.5),
        Befehl::DrumKleber(0.2),
    ]);
    assert!(
        gleich(&spaeter, &lock),
        "der Lock bleibt stehen, auch wenn der Grundwert sich ändert"
    );
}

#[test]
fn summen_bahn_menge_bleibt_stehen_bis_zum_naechsten_lock() {
    let k = klaenge();
    let lauter = master_preset("LOUDER");
    let lauf = |menge: f32, locks: bool| {
        let mut b = vec![
            klang(8, &k["ms-sh2-acid-bass"]),
            Befehl::Lautstaerke {
                teil: None,
                spur: 8,
                wert: 0.25,
            },
            Befehl::Summe([(Some(lauter), menge), (None, 1.0), (None, 1.0), (None, 1.0)]),
            bahn_laenge(16),
        ];
        for i in 0..16 {
            b.push(setze(8, i, step(45, 1)));
        }
        if locks {
            // Step 5 der Bahn: Menge 1, Step 13: Menge 0.
            b.push(summe(4, &[(LockZiel::Summe1, 1.0)]));
            b.push(summe(12, &[(LockZiel::Summe1, 0.0)]));
        }
        b.push(Befehl::Start);
        rendern(b, 32 * STEP)
    };
    let (aus, an, bahn) = (lauf(0.0, false), lauf(1.0, false), lauf(0.5, true));
    let pegel = |x: &[f32], von: usize, bis: usize| {
        let (l, r) = seiten(x, von * STEP, bis * STEP);
        l + r
    };
    assert!(
        pegel(&an, 5, 12) > 1.5 * pegel(&aus, 5, 12),
        "LOUDER macht lauter"
    );
    let nah = |a: f32, b: f32| (a - b).abs() < 0.08 * b;
    // Vor Step 5 gilt der Lock von Step 13 aus dem Muster (0), ab Step 5 die volle Menge, ab Step 13 wieder 0 — auch
    // über das Ende der Bahn hinweg bis Step 5 der nächsten Runde.
    for (von, bis, voll) in [
        (1, 4, false),
        (6, 12, true),
        (14, 20, false),
        (22, 28, true),
    ] {
        let (ist, soll) = (
            pegel(&bahn, von, bis),
            pegel(if voll { &an } else { &aus }, von, bis),
        );
        assert!(
            nah(ist, soll),
            "Steps {von}–{bis}: {ist} statt {soll} (voll: {voll})"
        );
    }
}

/// Step mit Locks nach Nummer — die Ziele ohne eigenen Namen (B3, Rest): Regler der Pedale und der Stimm-Effekte.
fn mit_nr(s: Step, locks: &[(u8, f32)]) -> Step {
    let mut l = s.locks;
    for &(n, w) in locks {
        l.setzen_nr(n, w);
    }
    Step { locks: l, ..s }
}

fn drei(ab: u8, werte: [f32; 3]) -> [(u8, f32); 3] {
    [(ab, werte[0]), (ab + 1, werte[1]), (ab + 2, werte[2])]
}

/// B3 (Willi 2026-11-27, Rest): Die drei Regler eines Pedals lassen sich aufnehmen — auf der Spur, auf allen Drums
/// zusammen (samt MIX) und in MASTER. Der Lock klingt wie derselbe Grundwert, bleibt stehen, bis der nächste kommt (auch
/// über das Ende hinweg), und ein neuer Grundwert verdrängt ihn nicht.
#[test]
fn pedal_regler_als_lock_klingen_wie_der_grundwert_und_bleiben_stehen() {
    use motor::formung::{ZIEL_DRUM_MIX, ZIEL_PEDAL_DRUMS, ZIEL_PEDAL_SPUR, ZIEL_PEDAL_SUMME};
    use motor::motor::PedalOrt;
    use motor::pedale::Pedal;
    let k = klaenge();
    let (a, b) = ([0.9, 0.2, 0.7], [0.2, 0.8, 0.3]);
    let leer = |locks: &[(u8, f32)]| Step {
        ohne_ton: true,
        ..mit_nr(step(45, 1), locks)
    };
    let lauf = |mehr: Vec<Befehl>| {
        let mut x = vec![
            klang(8, &k["ms-sh2-acid-bass"]),
            klang(0, &k["fischer-tr808-kit/r808-kick"]),
            Befehl::Kette {
                teil: None,
                spur: 8,
                plaetze: [(Some(preset("Octave Fuzz")), 0.8), (None, 1.0), (None, 1.0)],
            },
            bahn_laenge(16),
        ];
        for i in (0..16).step_by(2) {
            x.push(setze(8, i, step(45, 1)));
        }
        for i in (0..16).step_by(4) {
            x.push(setze(0, i, step(60, 1)));
        }
        x.extend(mehr);
        x.push(Befehl::Start);
        rendern(x, 24 * STEP)
    };
    let spur = |werte: [f32; 3]| Befehl::Pedal {
        ort: PedalOrt::Spur {
            teil: None,
            spur: 8,
        },
        pedal: Pedal::Fuzz,
        werte,
    };
    let ohne = lauf(vec![]);

    // Spur: ein einzelner Lock (auf einem leeren Step mitten im Muster) gilt die ganze Runde und klingt wie der Grundwert.
    let lock = lauf(vec![setze(8, 11, leer(&drei(ZIEL_PEDAL_SPUR, a)))]);
    assert!(
        gleich(&lock, &lauf(vec![spur(a)])),
        "Pedal-Lock der Spur klingt wie derselbe Grundwert"
    );
    assert!(!gleich(&lock, &ohne), "der Lock ändert den Klang");
    assert!(
        gleich(
            &lock,
            &lauf(vec![setze(8, 11, leer(&drei(ZIEL_PEDAL_SPUR, a))), spur(b)])
        ),
        "der Lock bleibt stehen, auch wenn der Grundwert sich ändert"
    );
    // Zwei Locks: bis Step 5 gilt der von Step 13 (über das Ende hinweg), danach der von Step 5.
    let zwei = lauf(vec![
        setze(8, 5, leer(&drei(ZIEL_PEDAL_SPUR, a))),
        setze(8, 13, leer(&drei(ZIEL_PEDAL_SPUR, b))),
    ]);
    let nur_b = lauf(vec![spur(b)]);
    assert!(
        gleich(bereich(&zwei, 0, 5 * STEP), bereich(&nur_b, 0, 5 * STEP)),
        "vor Step 6 gilt der Lock von Step 14"
    );
    assert!(
        !gleich(
            bereich(&zwei, 6 * STEP, 12 * STEP),
            bereich(&nur_b, 6 * STEP, 12 * STEP)
        ),
        "ab Step 6 gilt der neue Lock"
    );

    // Alle Drums zusammen: MIX und Regler von der Summen-Bahn.
    let drums = |menge: f32, werte: [f32; 3]| {
        vec![
            Befehl::DrumPedal {
                pedal: Pedal::Fuzz,
                menge,
            },
            Befehl::Pedal {
                ort: PedalOrt::Drums,
                pedal: Pedal::Fuzz,
                werte,
            },
        ]
    };
    let mut locks = drei(ZIEL_PEDAL_DRUMS, a).to_vec();
    locks.push((ZIEL_DRUM_MIX, 0.7));
    let lock = lauf(vec![summe_nr(9, &locks)]);
    assert!(
        gleich(&lock, &lauf(drums(0.7, a))),
        "MIX und Regler des Drum-Pedals als Lock klingen wie die Grundwerte"
    );
    assert!(!gleich(&lock, &ohne), "das Drum-Pedal ändert den Klang");
    let mut spaeter = vec![summe_nr(9, &locks)];
    spaeter.extend(drums(0.2, b));
    assert!(
        gleich(&lock, &lauf(spaeter)),
        "die Locks der Bahn bleiben stehen, auch wenn die Grundwerte sich ändern"
    );

    // MASTER: die Regler des Pedals auf der Summe.
    let master = |werte: Option<[f32; 3]>| {
        let mut x = vec![Befehl::Summe([
            (Some(master_preset("OCTAVE FUZZ")), 0.7),
            (None, 1.0),
            (None, 1.0),
            (None, 1.0),
        ])];
        x.extend(werte.map(|werte| Befehl::Pedal {
            ort: PedalOrt::Summe,
            pedal: Pedal::Fuzz,
            werte,
        }));
        x
    };
    let mut mit_lock = master(None);
    mit_lock.push(summe_nr(9, &drei(ZIEL_PEDAL_SUMME, a)));
    let lock = lauf(mit_lock);
    assert!(
        gleich(&lock, &lauf(master(Some(a)))),
        "Pedal-Lock in MASTER klingt wie derselbe Grundwert"
    );
    assert!(
        !gleich(&lock, &lauf(master(None))),
        "der Lock ändert den Klang"
    );
}

/// Leerer Step der Summen-Bahn mit Locks nach Nummer.
fn summe_nr(index: usize, locks: &[(u8, f32)]) -> Befehl {
    setze(
        motor::sequencer::SUMMEN_BAHN,
        index,
        Step {
            ohne_ton: true,
            ..mit_nr(step(60, 1), locks)
        },
    )
}
