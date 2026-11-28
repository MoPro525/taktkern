//! Audiodateien dekodieren (symphonia): AAC/MP4 der Bibliothek, seit Lauf 15 auch eigene Samples (WAV). Der Kodier-Vorlauf (Encoder Delay, hier 2112 Frames) und
//! das Auffüllen am Ende werden entfernt, damit Sample 0 der Aufnahme dem ersten echten Sample entspricht —
//! die Schleifenpunkte im Verzeichnis sind so gemessen (Übernahme-Liste, Gegenlese zu L6).
//!
//! Die Dateien tragen Vorlauf und Länge in der MP4-Edit-List (`moov/trak/edts/elst`, geschrieben vom Kodierer
//! ffmpeg). symphonia 0.6 wertet sie für diese Dateien nicht aus (dekodiert 257024 statt 253971 Frames), darum
//! liest `editliste()` sie selbst und schneidet nach dem Dekodieren.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::errors::Error as SymError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;

use crate::Fehler;

/// Eine dekodierte Aufnahme: Stereo, verschachtelt (L R L R …), Abtastrate der Datei.
#[derive(Debug, Clone)]
pub struct Aufnahme {
    pub rate: u32,
    pub daten: Vec<f32>,
}

impl Aufnahme {
    pub fn frames(&self) -> usize {
        self.daten.len() / 2
    }
}

/// Dekodiert eine Audiodatei; die Art erkennt symphonia am Inhalt, die Endung ist nur ein Hinweis. `lueckenlos =
/// false` lässt bei MP4 den Kodier-Vorlauf stehen (nur für den Nachweis). Mono wird zu Stereo, von mehr Kanälen
/// zählen die ersten beiden.
pub fn dekodieren(pfad: &Path, lueckenlos: bool) -> Result<Aufnahme, Fehler> {
    dekodieren_bis(pfad, lueckenlos, None)
}

/// Wie `dekodieren`, hört aber auf, sobald `hoechstens_s` Sekunden (nach dem Vorlauf) da sind — IMPORTIEREN liest von einer
/// langen Datei nur die ersten 30 s (Gegenprüfung Lauf 15, Befund 5: eine Stunde MP3 läge sonst mit 1,3 GB im Speicher).
/// Das Ergebnis kann bis zu einem Paket länger sein.
pub fn dekodieren_bis(
    pfad: &Path,
    lueckenlos: bool,
    hoechstens_s: Option<f64>,
) -> Result<Aufnahme, Fehler> {
    let name = || pfad.display().to_string();
    // Die Datei wird gelesen, wie der Dekoder sie braucht, nie am Stück in den Speicher: Eine Stunde WAV aus der
    // Dateien-App sind 600 MB, gebraucht werden beim Import 30 Sekunden.
    let mut datei = File::open(pfad).map_err(|e| Fehler::Datei(name(), e.to_string()))?;
    let endung = pfad
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("m4a")
        .to_ascii_lowercase();
    // Die Edit-List gibt es nur in MP4-Dateien (AAC der Bibliothek, M4A aus der Dateien-App).
    // Dafür genügt der Kasten `moov` (Verzeichnis der Datei), die Audiodaten in `mdat` bleiben auf der Platte.
    let schnitt = if lueckenlos && matches!(endung.as_str(), "m4a" | "mp4" | "aac") {
        moov_lesen(&mut datei).and_then(|moov| editliste(&moov).or_else(|| itunes_schnitt(&moov)))
    } else {
        None
    };
    datei
        .seek(SeekFrom::Start(0))
        .map_err(|e| Fehler::Datei(name(), e.to_string()))?;
    let mss = MediaSourceStream::new(Box::new(datei), Default::default());
    let mut hint = Hint::new();
    hint.with_extension(&endung);
    let mut format = symphonia::default::get_probe()
        .probe(
            &hint,
            mss,
            FormatOptions::default(),
            MetadataOptions::default(),
        )
        .map_err(|e| Fehler::Dekodieren(name(), e.to_string()))?;
    let spur = format
        .default_track(TrackType::Audio)
        .ok_or_else(|| Fehler::Dekodieren(name(), "keine Tonspur".into()))?;
    let spur_id = spur.id;
    let params = spur
        .codec_params
        .as_ref()
        .and_then(|p| p.audio())
        .ok_or_else(|| Fehler::Dekodieren(name(), "keine Audio-Parameter".into()))?
        .clone();
    let rate = params
        .sample_rate
        .ok_or_else(|| Fehler::Dekodieren(name(), "Abtastrate fehlt".into()))?;
    // MP4: Den Schnitt macht `editliste()`; symphonias eigener Schnitt bleibt aus, damit nichts doppelt wegfällt. Alle
    // anderen (Lauf 15, IMPORTIEREN): symphonia schneidet Vorlauf und Auffüllen selbst (MP3: LAME-/Xing-Kopf) — sonst
    // käme eine MP3 1422 Frames zu lang an (gemessen gegen afinfo, `tests/import.rs`).
    let mp4 = matches!(endung.as_str(), "m4a" | "mp4" | "aac");
    let optionen = AudioDecoderOptions::default().gapless(lueckenlos && !mp4);
    let mut dekoder = symphonia::default::get_codecs()
        .make_audio_decoder(&params, &optionen)
        .map_err(|e| Fehler::Dekodieren(name(), e.to_string()))?;

    let mut daten: Vec<f32> = Vec::new();
    let mut paket_daten: Vec<f32> = Vec::new();
    // Zahlen aus der Datei (Vorlauf, Länge, Kastengrößen) werden nie ungeprüft addiert: Eine beschädigte Datei darf
    // höchstens einen Fehler oder Stille ergeben, keinen Überlauf (im Release beendet jede Panik die App).
    let grenze = hoechstens_s.map(|h| {
        ((h * rate as f64).ceil() as usize)
            .saturating_add(schnitt.map_or(0, |s| s.vorlauf as usize))
    });
    loop {
        if grenze.is_some_and(|g| daten.len() / 2 >= g) {
            break;
        }
        let paket = match format.next_packet() {
            Ok(Some(p)) => p,
            Ok(None) => break,
            Err(SymError::ResetRequired) => break,
            Err(e) => return Err(Fehler::Dekodieren(name(), e.to_string())),
        };
        if paket.track_id != spur_id {
            continue;
        }
        match dekoder.decode(&paket) {
            Ok(puffer) => {
                let kanaele = puffer.spec().channels().count();
                puffer.copy_to_vec_interleaved(&mut paket_daten);
                match kanaele {
                    0 => return Err(Fehler::Dekodieren(name(), "0 Kanäle".into())),
                    1 => paket_daten
                        .iter()
                        .for_each(|&s| daten.extend_from_slice(&[s, s])),
                    2 => daten.extend_from_slice(&paket_daten),
                    n => paket_daten
                        .chunks_exact(n)
                        .for_each(|f| daten.extend_from_slice(&f[..2])),
                }
            }
            Err(SymError::DecodeError(_)) | Err(SymError::IoError(_)) => continue,
            Err(e) => return Err(Fehler::Dekodieren(name(), e.to_string())),
        }
    }
    if let Some(Schnitt { vorlauf, laenge }) = schnitt {
        let gesamt = daten.len() / 2;
        let start = (vorlauf as usize).min(gesamt);
        let ende = laenge.map_or(gesamt, |l| start.saturating_add(l as usize).min(gesamt));
        daten = daten[start * 2..ende * 2].to_vec();
    }
    Ok(Aufnahme { rate, daten })
}

/// Vorlauf und gültige Länge aus der Edit-List, in Frames der Tonspur.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Schnitt {
    pub vorlauf: u64,
    pub laenge: Option<u64>,
}

/// Größter Kasten `moov`, der gelesen wird (zehn Stunden AAC brauchen rund 20 MB); ein größerer ist keiner.
const MOOV_MAX: u64 = 64 * 1024 * 1024;

/// Liest aus einer MP4-Datei nur den Kasten `moov` (samt Kopf, wie `editliste` und `itunes_schnitt` ihn erwarten): von
/// Kasten zu Kasten springen, ohne die Audiodaten anzufassen. `None`, wenn es keinen gibt oder die Größen nicht stimmen.
fn moov_lesen(datei: &mut File) -> Option<Vec<u8>> {
    let laenge = datei.metadata().ok()?.len();
    let mut o: u64 = 0;
    while o.checked_add(8)? <= laenge {
        let mut kopf = [0u8; 16];
        datei.seek(SeekFrom::Start(o)).ok()?;
        datei.read_exact(&mut kopf[..8]).ok()?;
        let groesse = match u32::from_be_bytes(kopf[..4].try_into().ok()?) {
            1 => {
                datei.read_exact(&mut kopf[8..]).ok()?;
                u64::from_be_bytes(kopf[8..].try_into().ok()?)
            }
            0 => laenge - o,
            g => g as u64,
        };
        let ende = o.checked_add(groesse)?;
        if groesse < 8 || ende > laenge {
            return None;
        }
        if &kopf[4..8] == b"moov" {
            if groesse > MOOV_MAX {
                return None;
            }
            let mut moov = vec![0u8; groesse as usize];
            datei.seek(SeekFrom::Start(o)).ok()?;
            datei.read_exact(&mut moov).ok()?;
            return Some(moov);
        }
        o = ende;
    }
    None
}

fn box_kopf(d: &[u8], o: usize) -> Option<(usize, [u8; 4], usize)> {
    let groesse = u32::from_be_bytes(d.get(o..o + 4)?.try_into().ok()?) as usize;
    let typ: [u8; 4] = d.get(o + 4..o + 8)?.try_into().ok()?;
    let (groesse, kopf) = match groesse {
        1 => (
            u64::from_be_bytes(d.get(o + 8..o + 16)?.try_into().ok()?) as usize,
            16,
        ),
        0 => (d.len() - o, 8),
        g => (g, 8),
    };
    (groesse >= kopf && o.checked_add(groesse).is_some_and(|ende| ende <= d.len()))
        .then_some((groesse, typ, kopf))
}

fn finde<'a>(d: &'a [u8], pfad: &[&[u8; 4]]) -> Option<&'a [u8]> {
    let (erstes, rest) = pfad.split_first()?;
    let mut o = 0;
    while o + 8 <= d.len() {
        let (groesse, typ, kopf) = box_kopf(d, o)?;
        if &typ == *erstes {
            let inhalt = &d[o + kopf..o + groesse];
            return if rest.is_empty() {
                Some(inhalt)
            } else {
                finde(inhalt, rest)
            };
        }
        o += groesse;
    }
    None
}

fn zahl(d: &[u8], o: usize, breite: usize) -> Option<u64> {
    let b = d.get(o..o + breite)?;
    Some(b.iter().fold(0u64, |a, &x| (a << 8) | x as u64))
}

/// Liest Vorlauf (`media_time`) und Länge (`segment_duration`, auf die Zeitbasis der Tonspur umgerechnet) aus der
/// ersten Edit-List der ersten Spur. `None`, wenn die Datei keine hat.
pub fn editliste(d: &[u8]) -> Option<Schnitt> {
    let mvhd = finde(d, &[b"moov", b"mvhd"])?;
    let film_takt = if mvhd.first()? == &1 {
        zahl(mvhd, 20, 4)?
    } else {
        zahl(mvhd, 12, 4)?
    };
    let mdhd = finde(d, &[b"moov", b"trak", b"mdia", b"mdhd"])?;
    let spur_takt = if mdhd.first()? == &1 {
        zahl(mdhd, 20, 4)?
    } else {
        zahl(mdhd, 12, 4)?
    };
    let elst = finde(d, &[b"moov", b"trak", b"edts", b"elst"])?;
    let version = *elst.first()?;
    if zahl(elst, 4, 4)? == 0 || film_takt == 0 {
        return None;
    }
    let (dauer, beginn) = if version == 1 {
        (zahl(elst, 8, 8)?, zahl(elst, 16, 8)?)
    } else {
        (zahl(elst, 8, 4)?, zahl(elst, 12, 4)?)
    };
    // Eine Dauer, die mit dem Takt der Spur nicht mehr in 64 Bit passt, ist keine: dann ohne Schnitt.
    let laenge = match dauer {
        0 => None,
        d => Some(d.checked_mul(spur_takt)?.checked_add(film_takt / 2)? / film_takt),
    };
    Some(Schnitt {
        vorlauf: beginn,
        laenge,
    })
}

/// Lauf 15 (IMPORTIEREN): Apples Kodierer (Sprachmemos, afconvert, iTunes) schreiben statt einer Edit-List den Eintrag
/// `iTunSMPB` (`moov/udta/meta/ilst/----`): Text aus Hex-Feldern „0 Vorlauf Rest Länge …“. `None` ohne Eintrag.
pub fn itunes_schnitt(d: &[u8]) -> Option<Schnitt> {
    let name = d.windows(8).position(|w| w == b"iTunSMPB")?;
    let rest = &d[name..];
    let data = rest.windows(4).position(|w| w == b"data")?;
    // Kasten `data`: Größe (4) vor dem Namen, danach Art (4) und Sprache (4), dann der Text.
    let groesse = zahl(rest, data.checked_sub(4)?, 4)? as usize;
    let text = rest.get(data.checked_add(12)?..(data - 4).checked_add(groesse)?)?;
    let felder: Vec<u64> = std::str::from_utf8(text)
        .ok()?
        .split_whitespace()
        .map(|f| u64::from_str_radix(f, 16))
        .collect::<Result<_, _>>()
        .ok()?;
    let (vorlauf, laenge) = (*felder.get(1)?, *felder.get(3)?);
    Some(Schnitt {
        vorlauf,
        laenge: (laenge > 0).then_some(laenge),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn kasten(typ: &[u8; 4], inhalt: &[u8]) -> Vec<u8> {
        let mut k = ((inhalt.len() + 8) as u32).to_be_bytes().to_vec();
        k.extend_from_slice(typ);
        k.extend_from_slice(inhalt);
        k
    }

    fn datei(name: &str, bytes: &[u8]) -> (std::path::PathBuf, File) {
        let pfad =
            std::env::temp_dir().join(format!("groovebox-dekoder-{name}-{}", std::process::id()));
        std::fs::File::create(&pfad)
            .and_then(|mut f| f.write_all(bytes))
            .expect("Testdatei");
        let f = File::open(&pfad).expect("lesbar");
        (pfad, f)
    }

    #[test]
    fn moov_wird_gefunden_wo_er_steht_und_nur_er_gelesen() {
        let moov = kasten(b"moov", &kasten(b"mvhd", &[7u8; 24]));
        let mdat = kasten(b"mdat", &[1u8; 5000]);
        let ftyp = kasten(b"ftyp", b"M4A \0\0\0\0");
        // Vorn (für das Streamen geschrieben) und hinten (wie Aufnahme-Apps schreiben).
        for (name, teile) in [
            ("vorn", [&ftyp, &moov, &mdat]),
            ("hinten", [&ftyp, &mdat, &moov]),
        ] {
            let (pfad, mut f) = datei(name, &teile.map(|t| t.as_slice()).concat());
            assert_eq!(
                moov_lesen(&mut f).as_deref(),
                Some(moov.as_slice()),
                "{name}"
            );
            let _ = std::fs::remove_file(pfad);
        }
        // Kasten mit 64-Bit-Größe davor: wird übersprungen.
        let mut gross = 1u32.to_be_bytes().to_vec();
        gross.extend_from_slice(b"mdat");
        gross.extend_from_slice(&(16u64 + 300).to_be_bytes());
        gross.extend_from_slice(&[2u8; 300]);
        let (pfad, mut f) = datei("gross", &[gross.as_slice(), moov.as_slice()].concat());
        assert_eq!(moov_lesen(&mut f).as_deref(), Some(moov.as_slice()));
        let _ = std::fs::remove_file(pfad);
    }

    #[test]
    fn moov_lesen_gibt_bei_unsinn_auf() {
        // Kein moov, Größe über das Dateiende hinaus, Größe kleiner als der Kopf, 64-Bit-Größe am Maximum, leere Datei.
        let ohne = kasten(b"ftyp", b"M4A ");
        let mut zu_lang = 9999u32.to_be_bytes().to_vec();
        zu_lang.extend_from_slice(b"moov");
        let mut zu_kurz = 4u32.to_be_bytes().to_vec();
        zu_kurz.extend_from_slice(b"moov");
        let mut riesig = 1u32.to_be_bytes().to_vec();
        riesig.extend_from_slice(b"free");
        riesig.extend_from_slice(&u64::MAX.to_be_bytes());
        for (name, bytes) in [
            ("ohne", &ohne),
            ("zulang", &zu_lang),
            ("zukurz", &zu_kurz),
            ("riesig", &riesig),
            ("leer", &vec![]),
        ] {
            let (pfad, mut f) = datei(name, bytes);
            assert_eq!(moov_lesen(&mut f), None, "{name}");
            let _ = std::fs::remove_file(pfad);
        }
    }

    /// IMPORTIEREN liest nur, was es braucht: eine WAV-Datei, die 16 GB groß ist (als Lücke angelegt, sie belegt keine
    /// Platte), liefert ihre erste Sekunde, ohne die Datei in den Speicher zu holen. Vorher las `std::fs::read` sie ganz;
    /// bei dieser Größe wäre das am Speicher gescheitert.
    #[test]
    fn eine_riesige_datei_wird_nur_so_weit_gelesen_wie_noetig() {
        const GROESSE: u64 = 16 * 1024 * 1024 * 1024;
        let mut kopf = Vec::new();
        kopf.extend_from_slice(b"RIFF");
        kopf.extend_from_slice(&u32::MAX.to_le_bytes()); // RIFF kennt nur 32 Bit
        kopf.extend_from_slice(b"WAVEfmt ");
        kopf.extend_from_slice(&16u32.to_le_bytes());
        kopf.extend_from_slice(&1u16.to_le_bytes()); // PCM
        kopf.extend_from_slice(&2u16.to_le_bytes()); // Stereo
        kopf.extend_from_slice(&48_000u32.to_le_bytes());
        kopf.extend_from_slice(&(48_000u32 * 4).to_le_bytes());
        kopf.extend_from_slice(&4u16.to_le_bytes());
        kopf.extend_from_slice(&16u16.to_le_bytes());
        kopf.extend_from_slice(b"data");
        kopf.extend_from_slice(&(u32::MAX - 44).to_le_bytes());
        let pfad = std::env::temp_dir().join(format!(
            "groovebox-dekoder-riesig-{}.wav",
            std::process::id()
        ));
        let f = std::fs::File::create(&pfad).expect("Testdatei");
        (&f).write_all(&kopf).expect("Kopf");
        f.set_len(GROESSE).expect("Lücke");
        drop(f);
        let t = std::time::Instant::now();
        let a = dekodieren_bis(&pfad, true, Some(1.0)).expect("lesbar");
        let dauer = t.elapsed();
        let _ = std::fs::remove_file(&pfad);
        assert_eq!(a.rate, 48_000);
        // Eine Sekunde, höchstens ein Paket mehr; nicht die Stunden, die in der Datei stehen.
        assert!(
            (48_000..60_000).contains(&a.frames()),
            "{} Frames",
            a.frames()
        );
        assert!(dauer.as_secs() < 5, "{dauer:?}");
    }
}
