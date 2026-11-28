//! Takes der Vocals-Spuren (Lauf 16, B34, Regeln 2, 4, 11, 15): eine Aufnahme je Durchlauf der Spur, höchstens 8 je
//! Teil und Spur. Das Audio liegt je Take als Datei im Projekt — `takes/<projekt-id>/<take-id>.wav` (24 bit wie der
//! Export) —, nie im Projekt-JSON; das Projekt verweist nur auf die IDs. Ein Projekt löschen löscht seinen Ordner.
//!
//! Kennung im Motor: `take:<projekt-id>:<take-id>`. Ein Take spielt wie ein Einmal-Schlag in Originalhöhe (Ton 60, voll
//! ausklingend): Der Sequencer schlägt ihn am Anfang jedes Durchlaufs der Spur an, der nächste Anschlag und das
//! Teil-Ende schneiden ihn ab, ein kürzerer Take ist danach still. Bei Tempowechsel wird nichts gedehnt (Regel 14).

use std::path::{Path, PathBuf};

use crate::Fehler;
use crate::bibliothek::{Klang, Zone};
use crate::dekoder::dekodieren;

/// Höchstens so viele Takes je Teil und Spur (Regel 4).
pub const MAX_TAKES: usize = 8;

/// Kurze Ausblende am Ende, wenn ein Take abgeschnitten wird (s), wie ein Kit-Teil.
const AUSKLANG_S: f32 = 0.01;

/// IDs (Projekt wie Take): Kleinbuchstaben, Ziffern, `-`, `_`, 1–64 Zeichen — wie die Namen der Ablage, können nie aus
/// dem Ordner zeigen.
pub fn id_gueltig(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

/// Kennung eines Takes im Motor (Gegenstück zu `kennung_lesen`, gleiche Form wie `takeKennung` in `musik.ts`).
pub fn kennung(projekt: &str, take: &str) -> String {
    format!("take:{projekt}:{take}")
}

/// Liest eine Take-Kennung; `None` für jede andere Kennung.
pub fn kennung_lesen(k: &str) -> Option<(&str, &str)> {
    let (projekt, take) = k.strip_prefix("take:")?.split_once(':')?;
    (id_gueltig(projekt) && id_gueltig(take)).then_some((projekt, take))
}

/// Ordner der Takes eines Projekts.
pub fn ordner(basis: &Path, projekt: &str) -> PathBuf {
    basis.join(projekt)
}

/// Pfad der Audiodatei eines Takes.
pub fn datei(basis: &Path, projekt: &str, take: &str) -> PathBuf {
    ordner(basis, projekt).join(format!("{take}.wav"))
}

/// Schreibt einen Take atomar (temporäre Datei, dann umbenennen), Stereo-Daten.
pub fn schreiben(
    basis: &Path,
    projekt: &str,
    take: &str,
    rate: u32,
    daten: &[f32],
) -> Result<PathBuf, String> {
    if !id_gueltig(projekt) || !id_gueltig(take) {
        return Err(format!("ungültige Take-ID: {projekt}/{take}"));
    }
    let o = ordner(basis, projekt);
    std::fs::create_dir_all(&o).map_err(|e| e.to_string())?;
    let ziel = datei(basis, projekt, take);
    let tmp = o.join(format!("{take}.wav.tmp"));
    std::fs::write(&tmp, crate::export::wav24(daten, rate)).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &ziel).map_err(|e| e.to_string())?;
    Ok(ziel)
}

/// Lädt einen Take als Klang (auf dem Lade-Faden, nie im Audio-Callback).
pub fn laden(basis: &Path, projekt: &str, take: &str) -> Result<Klang, Fehler> {
    if !id_gueltig(projekt) || !id_gueltig(take) {
        return Err(Fehler::Unbekannt(kennung(projekt, take)));
    }
    let (rate, daten) = lesen(basis, projekt, take)?;
    Ok(als_klang(kennung(projekt, take), rate, daten))
}

/// Nur die Audiodaten eines Takes (Rate, Stereo) — für die Wellenform, ohne Tonhöhenverlauf.
pub fn lesen(basis: &Path, projekt: &str, take: &str) -> Result<(u32, Vec<f32>), Fehler> {
    if !id_gueltig(projekt) || !id_gueltig(take) {
        return Err(Fehler::Unbekannt(kennung(projekt, take)));
    }
    let a = dekodieren(&datei(basis, projekt, take), false)?;
    Ok((a.rate, a.daten))
}

/// Ein Take als Klang: Einmal-Schlag in Originalhöhe, dazu sein Tonhöhenverlauf (Lauf 17, B46: Grundlage von
/// KORRIGIEREN und HARMONIE; einmal hier gerechnet, nie im Audio-Callback).
pub fn als_klang(id: String, rate: u32, daten: Vec<f32>) -> Klang {
    // Ein Take kommt aus einem Mikro: links und rechts sind gleich, also einfach gehalten (ein langer Take ist der
    // größte einzelne Klang im Speicher).
    let zone = Zone {
        mono: false,
        midi: 60,
        rate,
        daten,
        schleife: None,
    }
    .sparsam();
    let tonspur = Some(std::sync::Arc::new(crate::tonhoehe::Tonspur::analysieren(
        &zone,
    )));
    Klang {
        id,
        zonen: vec![zone],
        ausklang: AUSKLANG_S,
        einstimmig: false,
        perkussiv: true,
        schlag_808: false,
        oberster_ton: None,
        tonspur,
    }
}

/// Löscht einen Take (TAKE LÖSCHEN nach der Nachfrage; nur, wenn kein anderer Teil auf ihn verweist — das prüft die
/// Oberfläche). Fehlt die Datei, ist das kein Fehler.
pub fn loeschen(basis: &Path, projekt: &str, take: &str) -> Result<(), String> {
    if !id_gueltig(projekt) || !id_gueltig(take) {
        return Err(format!("ungültige Take-ID: {projekt}/{take}"));
    }
    match std::fs::remove_file(datei(basis, projekt, take)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// Löscht alle Takes eines Projekts (Regel 15: Projekt löschen → seine Takes weg).
pub fn projekt_loeschen(basis: &Path, projekt: &str) -> Result<(), String> {
    if !id_gueltig(projekt) {
        return Err(format!("ungültige Projekt-ID: {projekt}"));
    }
    match std::fs::remove_dir_all(ordner(basis, projekt)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// B59 (P1, SPEICHERN ALS): Die Takes eines Projekts gehören auch seiner Kopie — kopiert, nicht verlinkt, damit Löschen
/// des Originals (oder eines Takes darin) die Kopie nicht stumm macht. Hat das Original keine Takes, passiert nichts.
pub fn projekt_kopieren(basis: &Path, von: &str, nach: &str) -> Result<(), String> {
    if !id_gueltig(von) || !id_gueltig(nach) {
        return Err(format!("ungültige Projekt-ID: {von} → {nach}"));
    }
    let quelle = match std::fs::read_dir(ordner(basis, von)) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        x => x.map_err(|e| e.to_string())?,
    };
    let ziel = ordner(basis, nach);
    std::fs::create_dir_all(&ziel).map_err(|e| e.to_string())?;
    for e in quelle {
        let p = e.map_err(|e| e.to_string())?.path();
        // Nur fertige Takes (`<id>.wav`), keine halb geschriebenen Zwischendateien.
        let take = p.file_stem().and_then(|n| n.to_str()).unwrap_or("");
        if p.extension().is_some_and(|x| x == "wav") && id_gueltig(take) {
            std::fs::copy(&p, datei(basis, nach, take)).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Marke des Mikro-Stroms (Lauf 16, Regel 7): Index des ersten Werts eines Eingangs-Callbacks und wann der Callback ihn
/// lieferte, in ns der App-Uhr (Callback-Zeit minus Länge des Blocks; die Eingangslatenz steckt im Ausgleich).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Marke {
    pub index: u64,
    pub ns: f64,
}

/// Ein- und Ausblende an den Schnitten des Takes (s), damit Anfang und Ende nicht knacken; am Anfang kürzer, damit eine
/// Silbe auf der Eins ihren Einsatz behält.
const EINBLENDE_S: f64 = 0.001;
const AUSBLENDE_S: f64 = 0.003;

/// Schneidet einen Take aus dem Mikro-Strom (Lauf 16, Regeln 3, 7). Take-Frame `k` (Ausgangsrate) ist der Eingangswert,
/// der zur Zeit `t0_ns + k / rate_aus` an der Marke ankam. `t0_ns` = wann der Anfang der Spur aus Kopfhörer oder
/// Lautsprecher kam, plus Ausgleich (Eingangslatenz und LATENZ-Feinkorrektur) — so sitzt eine Silbe, die genau auf
/// Zählzeit 1 gesungen wurde, auf Frame 0. Zwischen zwei Eingangswerten linear (andere Mikro-Rate wird umgerechnet);
/// was vor dem Strom oder nach seinem Ende liegt, ist still. `ein[0]` ist Index 0 des Stroms. Mono rein, Stereo raus.
pub fn ausschneiden(
    ein: &[f32],
    marken: &[Marke],
    rate_ein: f64,
    t0_ns: f64,
    frames: usize,
    rate_aus: f64,
) -> Vec<f32> {
    let mut aus = ausrichten(ein, marken, rate_ein, t0_ns, frames, rate_aus);
    let ein_n = ((EINBLENDE_S * rate_aus) as usize).min(frames / 2);
    let aus_n = ((AUSBLENDE_S * rate_aus) as usize).min(frames / 2);
    for k in 0..ein_n.max(aus_n) {
        for kanal in 0..2 {
            if k < ein_n {
                aus[k * 2 + kanal] *= k as f32 / ein_n as f32;
            }
            if k < aus_n {
                aus[(frames - 1 - k) * 2 + kanal] *= k as f32 / aus_n as f32;
            }
        }
    }
    aus
}

/// Wie `ausschneiden`, ohne die Blenden an den Schnitten.
pub fn ausrichten(
    ein: &[f32],
    marken: &[Marke],
    rate_ein: f64,
    t0_ns: f64,
    frames: usize,
    rate_aus: f64,
) -> Vec<f32> {
    let mut aus = vec![0.0f32; frames * 2];
    if marken.is_empty() || rate_ein <= 0.0 || rate_aus <= 0.0 {
        return aus;
    }
    let mut m = 0;
    for k in 0..frames {
        let t = t0_ns + k as f64 * 1e9 / rate_aus;
        // Letzte Marke vor t (die Marken steigen, `t` auch: der Zeiger läuft nur vorwärts).
        while m + 1 < marken.len() && marken[m + 1].ns <= t {
            m += 1;
        }
        let pos = marken[m].index as f64 + (t - marken[m].ns) * rate_ein / 1e9;
        if pos < 0.0 {
            continue;
        }
        let i = pos.floor() as usize;
        if i + 1 >= ein.len() {
            if i < ein.len() && pos == i as f64 {
                aus[k * 2] = ein[i];
                aus[k * 2 + 1] = ein[i];
            }
            continue;
        }
        let w = (pos - i as f64) as f32;
        let x = ein[i] * (1.0 - w) + ein[i + 1] * w;
        aus[k * 2] = x;
        aus[k * 2 + 1] = x;
    }
    aus
}

/// Spitzen für die Wellenform im Display (Regel 10): `n` Werte 0–1 über die ganze Länge (Stereo-Daten).
pub fn spitzen(daten: &[f32], n: usize) -> Vec<f32> {
    let frames = daten.len() / 2;
    if n == 0 || frames == 0 {
        return vec![0.0; n];
    }
    (0..n)
        .map(|i| {
            let von = i * frames / n;
            let bis = ((i + 1) * frames / n).max(von + 1).min(frames);
            daten[von * 2..bis * 2]
                .iter()
                .fold(0.0f32, |m, x| m.max(x.abs()))
                .min(1.0)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kennung_hin_und_zurueck_und_nur_gueltige_ids() {
        let k = kennung("groovebox-projekt-1", "t-abc12");
        assert_eq!(k, "take:groovebox-projekt-1:t-abc12");
        assert_eq!(kennung_lesen(&k), Some(("groovebox-projekt-1", "t-abc12")));
        assert_eq!(kennung_lesen("take:../x:t"), None);
        assert_eq!(kennung_lesen("take:p:T"), None);
        assert_eq!(kennung_lesen("sample:x:60"), None);
        assert_eq!(kennung_lesen("take:p"), None);
    }

    #[test]
    fn schreiben_laden_loeschen_und_projekt_weg() {
        let basis = std::env::temp_dir().join(format!("groovebox-takes-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&basis);
        let daten: Vec<f32> = (0..9_600)
            .map(|i| ((i / 2) as f32 / 4800.0) - 0.5)
            .collect();
        schreiben(&basis, "p-1", "t-1", 48_000, &daten).expect("geschrieben");
        schreiben(&basis, "p-1", "t-2", 48_000, &daten).expect("geschrieben");
        schreiben(&basis, "p-2", "t-1", 48_000, &daten).expect("geschrieben");
        let k = laden(&basis, "p-1", "t-1").expect("ladbar");
        assert!(k.perkussiv);
        assert_eq!(k.zonen[0].midi, 60);
        assert_eq!(k.zonen[0].rate, 48_000);
        // Ein Take ist Mono: einfach gehalten, als Stereo gelesen dieselben Werte.
        assert!(k.zonen[0].mono);
        assert_eq!(k.zonen[0].stereo().len(), daten.len());
        assert!(
            k.zonen[0]
                .stereo()
                .iter()
                .zip(&daten)
                .all(|(a, b)| (a - b).abs() < 1e-6),
            "24 bit"
        );
        loeschen(&basis, "p-1", "t-1").expect("gelöscht");
        assert!(laden(&basis, "p-1", "t-1").is_err());
        assert!(laden(&basis, "p-1", "t-2").is_ok(), "der andere bleibt");
        loeschen(&basis, "p-1", "t-1").expect("fehlende Datei ist kein Fehler");
        projekt_loeschen(&basis, "p-1").expect("Projekt weg");
        assert!(!ordner(&basis, "p-1").exists());
        assert!(
            laden(&basis, "p-2", "t-1").is_ok(),
            "anderes Projekt bleibt"
        );
        // B59: Kopie mit eigenen Dateien — das Original löschen lässt sie klingen.
        projekt_kopieren(&basis, "p-2", "p-3").expect("kopiert");
        projekt_kopieren(&basis, "p-ohne", "p-4").expect("ohne Takes nichts zu tun");
        assert!(!ordner(&basis, "p-4").exists());
        projekt_loeschen(&basis, "p-2").expect("Original weg");
        assert_eq!(
            laden(&basis, "p-3", "t-1").expect("Kopie klingt").zonen[0]
                .stereo()
                .len(),
            daten.len()
        );
        assert!(projekt_kopieren(&basis, "p-3", "..").is_err());
        assert!(projekt_loeschen(&basis, "..").is_err());
        assert!(loeschen(&basis, "p-2", "../t").is_err());
        let _ = std::fs::remove_dir_all(&basis);
    }

    /// Ein Klick, der genau auf Zählzeit 1 ins Mikro kommt, liegt nach dem Ausgleich auf Frame 0 — auch mit anderer
    /// Mikro-Rate und Marken alle 128 Werte.
    #[test]
    fn klick_auf_der_eins_landet_auf_frame_null() {
        for rate_ein in [48_000.0f64, 44_100.0] {
            let t_eins: f64 = 5.123e9; // Zeit (ns), zu der der Klick am Mikro ankommt
            let start = 4.0e9; // Mikro-Strom beginnt hier
            let n = (3.0 * rate_ein) as usize;
            let mut ein = vec![0.0f32; n];
            let klick = ((t_eins - start) * rate_ein / 1e9).round() as usize;
            ein[klick] = 1.0;
            let marken: Vec<Marke> = (0..n)
                .step_by(128)
                .map(|i| Marke {
                    index: i as u64,
                    ns: start + i as f64 * 1e9 / rate_ein,
                })
                .collect();
            let take = ausrichten(&ein, &marken, rate_ein, t_eins, 48_000, 48_000.0);
            let spitze = (0..48_000)
                .max_by(|a, b| take[a * 2].total_cmp(&take[b * 2]))
                .unwrap_or(usize::MAX);
            assert!(spitze <= 1, "Rate {rate_ein}: Klick bei Frame {spitze}");
            assert!(take[spitze * 2] > 0.4);
        }
    }

    #[test]
    fn schnitte_blenden_kurz_ein_und_aus() {
        let ein = vec![0.5f32; 48_000];
        let marken = [Marke { index: 0, ns: 0.0 }];
        let take = ausschneiden(&ein, &marken, 48_000.0, 0.0, 9_600, 48_000.0);
        assert_eq!(take[0], 0.0);
        assert!((take[48 * 2] - 0.5).abs() < 1e-6, "nach 1 ms voll");
        assert!(
            (take[(9_600 - 145) * 2] - 0.5).abs() < 1e-6,
            "bis 3 ms vor dem Ende voll"
        );
        assert_eq!(take[(9_600 - 1) * 2], 0.0);
    }

    #[test]
    fn vor_und_nach_dem_strom_still_und_ohne_marken_still() {
        let ein = vec![0.5f32; 4800];
        let marken = [Marke {
            index: 0,
            ns: 1.0e9,
        }];
        // t0 eine halbe Sekunde vor dem Strom: die ersten 24 000 Frames still, dann 0,1 s Signal, dann still.
        let take = ausschneiden(&ein, &marken, 48_000.0, 0.5e9, 48_000, 48_000.0);
        assert!((0..24_000).all(|k| take[k * 2] == 0.0));
        assert!((take[(24_000 + 2400) * 2] - 0.5).abs() < 1e-6);
        assert!((24_000 + 4800..48_000).all(|k| take[k * 2] == 0.0));
        assert!(
            ausschneiden(&ein, &[], 48_000.0, 0.0, 100, 48_000.0)
                .iter()
                .all(|x| *x == 0.0)
        );
    }

    #[test]
    fn spitzen_ueber_die_ganze_laenge() {
        let mut d = vec![0.0f32; 2000];
        d[0] = 0.5;
        d[1999] = -0.9;
        let s = spitzen(&d, 10);
        assert_eq!(s.len(), 10);
        assert_eq!(s[0], 0.5);
        assert_eq!(s[9], 0.9);
        assert!(s[1..9].iter().all(|x| *x == 0.0));
        assert_eq!(spitzen(&[], 4), vec![0.0; 4]);
    }
}
