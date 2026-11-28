//! Teile-Umbau (T1, Willi 2026-10-25): Klang, Regler, Effekte und Mix gelten je Teil. Was ein Teil einstellt, wirkt
//! nur, solange dieser Teil klingt; `teil: None` gilt für alle Teile (Befehle aus der Zeit vor dem Umbau).

use std::path::PathBuf;
use std::sync::Arc;

use motor::bibliothek::{Bibliothek, Klang, alle_laden};
use motor::motor::{Befehl, Motor, Steuerung, neu};
use motor::sequencer::Step;

const RATE: u32 = 48_000;
const KICK: &str = "fischer-tr808-kit/r808-kick";

fn kick() -> Arc<Klang> {
    let ordner = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../assets/klaenge/instrumente");
    let bib = Bibliothek::oeffnen(&ordner).expect("Verzeichnis");
    alle_laden(&bib, &[KICK.to_string()]).expect("ladbar")[KICK].clone()
}

fn schlag() -> Step {
    Step {
        toene: 60u8.into(),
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
    }
}

/// Zwei Teile à einen Takt (120 BPM = 2 s), KETTE an, auf Spur 0 je ein Schlag am Taktanfang.
fn zwei_teile(st: &mut Steuerung) {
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
        Befehl::TeilKette(true),
    ] {
        st.senden(b).ok();
    }
    for teil in 0..2 {
        st.senden(Befehl::Hoerbar {
            teil,
            maske: 0xFFFF,
        })
        .ok();
        st.senden(Befehl::Step {
            teil,
            spur: 0,
            index: 0,
            step: Some(schlag()),
        })
        .ok();
    }
}

fn rendern(m: &mut Motor, sekunden: f32) -> Vec<f32> {
    let mut out = vec![0.0f32; (RATE as f32 * sekunden) as usize * 2];
    for b in out.chunks_mut(512 * 2) {
        m.rendern(b);
    }
    out
}

/// Spitze in einem Zeitfenster (Sekunden, Stereo verschränkt).
fn spitze(x: &[f32], von: f32, bis: f32) -> f32 {
    let (a, b) = (
        (von * RATE as f32) as usize * 2,
        (bis * RATE as f32) as usize * 2,
    );
    x[a..b.min(x.len())].iter().fold(0.0, |m, v| m.max(v.abs()))
}

#[test]
fn klang_nur_im_eigenen_teil() {
    let (mut st, mut m) = neu(RATE);
    zwei_teile(&mut st);
    st.senden(Befehl::Klang {
        teil: Some(0),
        spur: 0,
        klang: Some(kick()),
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let x = rendern(&mut m, 6.0);
    // Teil 1 klingt (0–2 s und wieder ab 4 s), Teil 2 hat auf Spur 0 keinen Klang: dort nur das Ausklingen.
    assert!(spitze(&x, 0.0, 0.5) > 0.05, "Teil 1 klingt");
    assert!(
        spitze(&x, 2.9, 3.9) < 1e-4,
        "Teil 2 ohne Klang: {}",
        spitze(&x, 2.9, 3.9)
    );
    assert!(spitze(&x, 4.0, 4.5) > 0.05, "Teil 1 klingt wieder");
}

#[test]
fn lautstaerke_und_pan_je_teil() {
    let (mut st, mut m) = neu(RATE);
    zwei_teile(&mut st);
    for b in [
        Befehl::Klang {
            teil: None,
            spur: 0,
            klang: Some(kick()),
        },
        Befehl::Pan {
            teil: Some(0),
            spur: 0,
            wert: -1.0,
        },
        Befehl::Pan {
            teil: Some(1),
            spur: 0,
            wert: 1.0,
        },
        Befehl::Lautstaerke {
            teil: Some(1),
            spur: 0,
            wert: 0.25,
        },
        Befehl::Start,
    ] {
        st.senden(b).ok();
    }
    let x = rendern(&mut m, 4.0);
    let kanal = |k: usize, von: f32, bis: f32| {
        x.chunks(2)
            .skip((von * RATE as f32) as usize)
            .take(((bis - von) * RATE as f32) as usize)
            .fold(0.0f32, |m, f| m.max(f[k].abs()))
    };
    // Teil 1 ganz links, Teil 2 ganz rechts und leiser.
    assert!(
        kanal(0, 0.0, 0.5) > 0.05 && kanal(1, 0.0, 0.5) < 1e-4,
        "Teil 1 links"
    );
    assert!(
        kanal(1, 2.0, 2.5) > 0.01 && kanal(0, 2.0, 2.5) < 1e-4,
        "Teil 2 rechts"
    );
    assert!(
        kanal(1, 2.0, 2.5) < 0.5 * kanal(0, 0.0, 0.5),
        "Teil 2 leiser: {} gegen {}",
        kanal(1, 2.0, 2.5),
        kanal(0, 0.0, 0.5)
    );
}

#[test]
fn teilwahl_im_stand_uebernimmt_die_einstellungen_sofort() {
    let (mut st, mut m) = neu(RATE);
    zwei_teile(&mut st);
    st.senden(Befehl::Klang {
        teil: Some(1),
        spur: 0,
        klang: Some(kick()),
    })
    .ok();
    let pad = |st: &mut Steuerung| {
        st.senden(Befehl::NoteAn {
            a: motor::stimme::Anschlag {
                spur: 0,
                ton: 60,
                velo: 110,
                dauer: None,
            },
            gleiten_s: 0.0,
        })
        .ok();
    };
    pad(&mut st);
    assert!(
        spitze(&rendern(&mut m, 0.5), 0.0, 0.5) < 1e-4,
        "Teil 1 hat keinen Klang"
    );
    st.senden(Befehl::TeilWahl(1)).ok();
    pad(&mut st);
    assert!(
        spitze(&rendern(&mut m, 0.5), 0.0, 0.5) > 0.05,
        "Teil 2 sofort"
    );
}

#[test]
fn ohne_teil_gilt_fuer_alle_teile() {
    let (mut st, mut m) = neu(RATE);
    zwei_teile(&mut st);
    st.senden(Befehl::Klang {
        teil: None,
        spur: 0,
        klang: Some(kick()),
    })
    .ok();
    st.senden(Befehl::Start).ok();
    let x = rendern(&mut m, 4.0);
    assert!(spitze(&x, 0.0, 0.5) > 0.05 && spitze(&x, 2.0, 2.5) > 0.05);
}
