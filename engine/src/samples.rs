//! Eigene Samples (Lauf 15, B33): aufgenommen, importiert oder per RESAMPLE gerechnet. Sie liegen gerätweit in einem
//! eigenen Ordner, je Sample `<id>.wav` (24 bit, Stereo, Abtastrate der Quelle) und `<id>.json` (Name, Art,
//! Grundton, Länge; schreibt die App). Projekte und Kits verweisen auf die feste ID, nie auf den Namen (Regel 14):
//! Umbenennen ändert keinen Klang.
//!
//! Kennung im Motor (eine Frage, eine Antwort wie bei der Bibliothek — Regel 12, FEHLER K4):
//! - `sample/<id>` = Art SCHLAG: Einmal-Schlag wie ein Kit-Teil (mit `/`, also in Oberfläche und Motor ein Schlag),
//! - `sample:<id>:<grundton>` = Art MELODIE: spielbar, der Grundton (MIDI) ist die Tonhöhe der Aufnahme.

use std::path::{Path, PathBuf};

use crate::Fehler;
use crate::bibliothek::{KIT_AUSKLANG, Klang, Zone};
use crate::dekoder::dekodieren;
use crate::tonhoehe::{midi, yin};

/// Längste Aufnahme und längster Import in Sekunden (Regeln 4 und 9).
pub const MAX_S: f64 = 30.0;

/// Art eines Samples und, bei MELODIE, sein Grundton (MIDI).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Art {
    Schlag,
    Melodie(u8),
}

/// IDs: Kleinbuchstaben, Ziffern, `-`, 1–64 Zeichen — können nie aus dem Ordner zeigen.
pub fn id_gueltig(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Liest eine Sample-Kennung; `None` für jede andere Kennung.
pub fn kennung_lesen(k: &str) -> Option<(&str, Art)> {
    if let Some(id) = k.strip_prefix("sample/") {
        return id_gueltig(id).then_some((id, Art::Schlag));
    }
    let rest = k.strip_prefix("sample:")?;
    let (id, ton) = rest.split_once(':')?;
    let ton: u8 = ton.parse().ok()?;
    (id_gueltig(id) && ton <= 127).then_some((id, Art::Melodie(ton)))
}

/// Kennung zu ID und Art (Gegenstück zu `kennung_lesen`, gleiche Form wie `sampleKennung` in `musik.ts`).
pub fn kennung(id: &str, art: Art) -> String {
    match art {
        Art::Schlag => format!("sample/{id}"),
        Art::Melodie(t) => format!("sample:{id}:{t}"),
    }
}

/// Pfad der Audiodatei eines Samples.
pub fn datei(ordner: &Path, id: &str) -> PathBuf {
    ordner.join(format!("{id}.wav"))
}

/// Lädt ein Sample als Klang (auf dem Lade-Faden, nie im Audio-Callback).
pub fn laden(ordner: &Path, id: &str, art: Art) -> Result<Klang, Fehler> {
    if !id_gueltig(id) {
        return Err(Fehler::Unbekannt(id.to_string()));
    }
    let a = dekodieren(&datei(ordner, id), false)?;
    let (midi, perkussiv, ausklang) = match art {
        Art::Schlag => (60, true, KIT_AUSKLANG),
        Art::Melodie(t) => (t, false, 0.3),
    };
    Ok(Klang {
        id: kennung(id, art),
        zonen: vec![
            Zone {
                mono: false,
                midi,
                rate: a.rate,
                daten: a.daten,
                schleife: None,
            }
            .sparsam(),
        ],
        ausklang,
        einstimmig: false,
        perkussiv,
        schlag_808: false,
        oberster_ton: None,
        tonspur: None,
    })
}

/// Schreibt die Audiodatei atomar (temporäre Datei, dann umbenennen): 24 bit wie der Export.
pub fn schreiben(ordner: &Path, id: &str, rate: u32, daten: &[f32]) -> Result<PathBuf, String> {
    if !id_gueltig(id) {
        return Err(format!("ungültige Sample-ID: {id}"));
    }
    std::fs::create_dir_all(ordner).map_err(|e| e.to_string())?;
    let ziel = datei(ordner, id);
    let tmp = ordner.join(format!("{id}.wav.tmp"));
    std::fs::write(&tmp, crate::export::wav24(daten, rate)).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &ziel).map_err(|e| e.to_string())?;
    Ok(ziel)
}

/// Ausblende am Schnitt nach `MAX_S` (s), damit das abgeschnittene Ende nicht knackt.
const SCHNITT_BLENDE_S: f64 = 0.010;

/// IMPORTIEREN (Regel 9): eine Datei dekodieren (WAV, AIFF, MP3, M4A, FLAC; Abtastrate der Datei) und nach `MAX_S`
/// abschneiden (mit kurzer Ausblende). Gibt Rate, Stereo-Daten und `true` zurück, wenn abgeschnitten wurde. Kein
/// Normalisieren: eine Datei klingt, wie sie ist (Vorbild MPC/SP-404: Import ohne Pegeländerung).
pub fn importieren(pfad: &Path) -> Result<(u32, Vec<f32>, bool), Fehler> {
    // Nur so viel lesen, wie gebraucht wird; das Paket über 30 s hinaus zeigt, dass abgeschnitten wird.
    let a = crate::dekoder::dekodieren_bis(pfad, true, Some(MAX_S))?;
    if a.frames() == 0 {
        return Err(Fehler::Dekodieren(
            pfad.display().to_string(),
            "keine Audiodaten".into(),
        ));
    }
    let max = (MAX_S * a.rate as f64) as usize;
    let mut daten = a.daten;
    let abgeschnitten = daten.len() / 2 > max;
    if abgeschnitten {
        daten.truncate(max * 2);
        let blende = ((SCHNITT_BLENDE_S * a.rate as f64) as usize).min(max);
        for k in 0..blende {
            let f = max - blende + k;
            let w = 1.0 - (k + 1) as f32 / blende as f32;
            daten[f * 2] *= w;
            daten[f * 2 + 1] *= w;
        }
    }
    Ok((a.rate, daten, abgeschnitten))
}

/// Unter diesem Abstand zur Spitze gilt ein Wert am Anfang als Stille (dB); am Ende großzügiger, damit der Ausklang
/// bleibt.
const STILLE_ANFANG_DB: f32 = -40.0;
const STILLE_ENDE_DB: f32 = -50.0;
/// Vorlauf vor dem ersten lauten Wert und Nachlauf mit Ausblende (s), damit kein Anschlag und kein Ausklang knackt.
const VORLAUF_S: f64 = 0.005;
const NACHLAUF_S: f64 = 0.010;
/// Zielspitze beim Normalisieren: −1 dBFS (Luft für die Zwischenwerte beim Umrechnen der Tonhöhe).
pub const ZIEL_SPITZE: f32 = 0.891_250_9;
/// Leiser als das ist keine Aufnahme (−80 dBFS).
const ZU_LEISE: f32 = 1e-4;

/// Nach der Aufnahme (Regel 5; Vorbild SP-404 „Auto Trim“ und MPC „Normalize“): Stille am Anfang und Ende
/// abschneiden, Spitze auf −1 dBFS. `daten` = Stereo, verschachtelt. `None`, wenn nichts zu hören war.
pub fn nachbearbeiten(daten: &[f32], rate: u32) -> Option<Vec<f32>> {
    let frames = daten.len() / 2;
    let laut = |f: usize| daten[f * 2].abs().max(daten[f * 2 + 1].abs());
    let spitze = (0..frames).map(laut).fold(0.0f32, f32::max);
    if spitze < ZU_LEISE {
        return None;
    }
    let grenze = |db: f32| spitze * 10f32.powf(db / 20.0);
    let erst = (0..frames).find(|&f| laut(f) >= grenze(STILLE_ANFANG_DB))?;
    let letzt = (0..frames)
        .rev()
        .find(|&f| laut(f) >= grenze(STILLE_ENDE_DB))?;
    let von = erst.saturating_sub((VORLAUF_S * rate as f64) as usize);
    let nach = (NACHLAUF_S * rate as f64) as usize;
    let bis = (letzt + 1 + nach).min(frames);
    let g = ZIEL_SPITZE / spitze;
    let mut aus: Vec<f32> = daten[von * 2..bis * 2].iter().map(|x| x * g).collect();
    // Ausblende über den Nachlauf, damit das Ende nicht knackt.
    let n = aus.len() / 2;
    let blende = nach.min(n);
    for k in 0..blende {
        let f = n - blende + k;
        let w = 1.0 - (k + 1) as f32 / blende as f32;
        aus[f * 2] *= w;
        aus[f * 2 + 1] *= w;
    }
    Some(aus)
}

/// Fenster der Art-Erkennung: Breite, Schritt (s); gemessen wird höchstens `ANALYSE_S` ab dem ersten lauten Fenster.
const FENSTER_S: f32 = 0.1;
const SCHRITT_S: f32 = 0.02;
const ANALYSE_S: f32 = 3.0;
/// Tonhöhenbereich (Hz): A0 (27,5 Hz, tiefster Flügelton) bis C8 (4186 Hz).
const MIN_HZ: f32 = 25.0;
const MAX_HZ: f32 = 4200.0;
/// Ein Ton gilt als erkennbar, wenn er mindestens so lange steht und so viele der lauten Fenster ihn tragen.
const TON_MIN_S: f32 = 0.25;
const TON_ANTEIL: f32 = 0.6;
/// Abweichung vom Median, die noch derselbe Ton ist (Halbtöne).
const TON_BREITE: f32 = 0.7;

/// Art-Vorschlag (Regel 11, Vorbild: Auto-Root der MPC „Pitch Detect“): mit erkennbarer, stehender Tonhöhe MELODIE
/// und Grundton (Median), sonst SCHLAG. Gemessen wie bei den 808ern: Mono, Fenster höchstens 30 dB unter dem
/// lautesten, Tonhöhe je Fenster nach YIN. Ein kurzer Kick (Ton fällt, steht nicht), Snare, Rauschen und Sprache (Ton
/// wandert) werden SCHLAG; Bass, Piano, Gesang auf einem Ton MELODIE.
pub fn art_vorschlagen(daten: &[f32], rate: u32) -> Art {
    // Auf rund 24 kHz halbieren (Mittel zweier Werte): YIN braucht dort ein Viertel der Rechenzeit, der Bereich bis
    // 1,5 kHz bleibt.
    let teiler = if rate >= 44_100 { 2 } else { 1 };
    let mono: Vec<f32> = daten
        .chunks_exact(2 * teiler)
        .map(|f| f.iter().sum::<f32>() / f.len() as f32)
        .collect();
    let r = rate as f32 / teiler as f32;
    let (breite, schritt) = ((FENSTER_S * r) as usize, (SCHRITT_S * r) as usize);
    if mono.len() < breite || schritt == 0 {
        return Art::Schlag;
    }
    let pegel: Vec<f32> = (0..=mono.len() - breite)
        .step_by(schritt)
        .map(|i| {
            let f = &mono[i..i + breite];
            let rms = (f.iter().map(|x| x * x).sum::<f32>() / breite as f32).sqrt();
            20.0 * rms.max(1e-9).log10()
        })
        .collect();
    let lautest = pegel.iter().copied().fold(f32::MIN, f32::max);
    let erstes = pegel.iter().position(|&p| p >= lautest - 30.0).unwrap_or(0);
    let bis = (erstes + (ANALYSE_S / SCHRITT_S) as usize).min(pegel.len());
    let laute: Vec<usize> = (erstes..bis)
        .filter(|&k| pegel[k] >= lautest - 30.0)
        .collect();
    let mut toene: Vec<f32> = laute
        .iter()
        .filter_map(|&k| yin(&mono[k * schritt..k * schritt + breite], r, MIN_HZ, MAX_HZ))
        .map(midi)
        .collect();
    if toene.is_empty() {
        return Art::Schlag;
    }
    toene.sort_by(f32::total_cmp);
    let median = toene[toene.len() / 2];
    let tragen = toene
        .iter()
        .filter(|&&t| (t - median).abs() <= TON_BREITE)
        .count();
    let steht = tragen as f32 * SCHRITT_S >= TON_MIN_S;
    if steht && tragen as f32 >= TON_ANTEIL * laute.len() as f32 {
        Art::Melodie(median.round().clamp(21.0, 108.0) as u8) // A0–C8 wie Regler 1 (`GRUNDTON_MIN/MAX`)
    } else {
        Art::Schlag
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kennungen_lesen_und_schreiben() {
        assert_eq!(
            kennung_lesen("sample/s-ab12"),
            Some(("s-ab12", Art::Schlag))
        );
        assert_eq!(
            kennung_lesen("sample:s-ab12:57"),
            Some(("s-ab12", Art::Melodie(57)))
        );
        for k in [
            "sample/../x",
            "sample/A",
            "sample:s-1",
            "sample:s-1:200",
            "sample:s/1:60",
            "fischer-tr808-kit/r808-kick",
            "",
        ] {
            assert_eq!(kennung_lesen(k), None, "{k}");
        }
        for (id, art) in [("s-1", Art::Schlag), ("s-2", Art::Melodie(40))] {
            assert_eq!(kennung_lesen(&kennung(id, art)), Some((id, art)));
        }
    }

    #[test]
    fn nachbearbeiten_schneidet_stille_und_normalisiert() {
        let rate = 48_000;
        // 0,5 s Stille, 0,2 s Ton bei −20 dBFS, 0,5 s Stille.
        let mut d = vec![0.0f32; 24_000 * 2];
        for i in 0..9_600 {
            let x = 0.1 * (std::f32::consts::TAU * 220.0 * i as f32 / rate as f32).sin();
            d.extend_from_slice(&[x, x]);
        }
        d.extend(std::iter::repeat_n(0.0, 24_000 * 2));
        let a = nachbearbeiten(&d, rate).expect("Ton");
        let frames = a.len() / 2;
        // Vorlauf 5 ms + 0,2 s + Nachlauf 10 ms (± ein Nulldurchgang am Anfang).
        assert!(
            (9_600..=9_600 + 240 + 480 + 120).contains(&frames),
            "{frames}"
        );
        let spitze = a.iter().fold(0.0f32, |m, x| m.max(x.abs()));
        assert!((spitze - ZIEL_SPITZE).abs() < 1e-3, "{spitze}");
        assert!(a[a.len() - 1].abs() < 1e-6, "Ende ausgeblendet");
        assert_eq!(nachbearbeiten(&[0.0; 960], rate), None);
        assert_eq!(nachbearbeiten(&[1e-5; 960], rate), None);
    }

    #[test]
    fn art_reiner_ton_ist_melodie_rauschen_ist_schlag() {
        let rate = 48_000;
        let ton: Vec<f32> = (0..rate)
            .flat_map(|i| {
                let x = 0.5 * (std::f32::consts::TAU * 220.0 * i as f32 / rate as f32).sin();
                [x, x]
            })
            .collect();
        assert_eq!(art_vorschlagen(&ton, rate), Art::Melodie(57));
        let mut z = 7u32;
        let rauschen: Vec<f32> = (0..rate * 2)
            .map(|_| {
                z = z.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                ((z >> 8) as f32 / 8_388_608.0 - 1.0) * 0.5
            })
            .collect();
        assert_eq!(art_vorschlagen(&rauschen, rate), Art::Schlag);
        assert_eq!(art_vorschlagen(&[], rate), Art::Schlag);
        // Gegenprüfung Befund 13: unter A0 (MIDI 21) erkannte Töne landen im Bereich von Regler 1.
        let tief: Vec<f32> = (0..rate * 2)
            .flat_map(|i| {
                let x = 0.5 * (std::f32::consts::TAU * 26.0 * i as f32 / rate as f32).sin();
                [x, x]
            })
            .collect();
        assert_eq!(art_vorschlagen(&tief, rate), Art::Melodie(21));
    }

    #[test]
    fn schreiben_und_laden_beide_arten() {
        let o = std::env::temp_dir().join(format!("groovebox-samples-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&o);
        let daten: Vec<f32> = (0..4_800).map(|i| (i as f32 / 4_800.0) - 0.5).collect();
        schreiben(&o, "s-test", 48_000, &daten).expect("geschrieben");
        assert!(schreiben(&o, "../boese", 48_000, &daten).is_err());
        let s = laden(&o, "s-test", Art::Schlag).expect("Schlag");
        assert!(s.perkussiv && s.zonen[0].midi == 60 && s.zonen[0].rate == 48_000);
        assert_eq!(s.zonen[0].frames(), 2_400);
        // 24 bit: ein halber Schritt Rundung, dazu liest symphonia mit 2^23 statt 2^23 − 1 (höchstens ein Schritt).
        for (a, b) in s.zonen[0].stereo().iter().zip(&daten) {
            assert!((a - b).abs() <= 1.5 / 8_388_607.0, "{a} {b}");
        }
        let m = laden(&o, "s-test", Art::Melodie(45)).expect("Melodie");
        assert!(!m.perkussiv && m.zonen[0].midi == 45);
        assert!(laden(&o, "s-fehlt", Art::Schlag).is_err());
        let _ = std::fs::remove_dir_all(&o);
    }
}
