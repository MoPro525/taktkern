//! Export WAV und Stems (Lauf 7, G6). Gerechnet wird mit einem eigenen Motor über denselben Weg wie in Echtzeit
//! (`Motor::rendern`) — nie im Audio-Thread. Willis Regeln (2026-10-12):
//! - WAV: alle Teile einmal nacheinander (Lauf 9, unabhängig von KETTE), jeder so lang wie seine längste Spur (ganze
//!   Takte); dazu der Ausklang von Hall/Echo, höchstens 4 s. 48 kHz, 24 bit.
//! - STEMS: eine Datei je hörbarer Spur mit ihren eigenen Effekten und ihrem Hall-Anteil; Summen-Teile (Drums kleben,
//!   Punch-in, Limiter) nur im WAV.

use crate::motor::{Befehl, Motor, SPUREN, Steuerung};
use crate::sequencer::Sequencer;

/// Abtastrate des Exports (und des Motors am iPhone).
pub const RATE: u32 = 48_000;
/// Längster Ausklang nach dem letzten Takt.
pub const AUSKLANG_MAX_S: f64 = 4.0;
/// Blockgröße beim Rechnen (wie am iPhone; das Ergebnis hängt seit T1 nicht davon ab).
const BLOCK: usize = 256;
/// Unter einem halben 24-Bit-Schritt ist ein Wert in der Datei 0.
const STILLE: f32 = 0.5 / 8_388_608.0;

/// Gibt einem eigenen Motor Befehle; ist die Warteschlange voll, holt er sie zwischendurch ab (der Export-Motor
/// gehört allein diesem Faden).
pub fn befehle_geben(st: &mut Steuerung, m: &mut Motor, befehle: impl IntoIterator<Item = Befehl>) {
    for b in befehle {
        let mut b = b;
        loop {
            match st.senden(b) {
                Ok(()) => break,
                Err(zurueck) => {
                    m.befehle_abholen();
                    b = zurueck;
                }
            }
        }
    }
    m.befehle_abholen();
}

/// Länge der Musik in Sechzehnteln: alle Teile einmal (ihre Längen in ganzen Takten), mindestens ein Takt.
pub fn laenge(seq: &Sequencer) -> f64 {
    seq.laenge[..seq.anzahl.max(1)]
        .iter()
        .map(|l| l.max(seq.taktart.takt()))
        .sum()
}

/// Spuren, die im Export klingen: in einem Teil hörbar und mit Noten (eine Stem-Datei je Spur).
pub fn hoerbare_spuren(seq: &Sequencer) -> Vec<usize> {
    let teile = &seq.muster[..seq.anzahl.max(1)];
    (0..SPUREN)
        .filter(|&i| {
            teile.iter().any(|t| {
                let m = &t[i];
                // Ein leerer Step mit Locks (L3) ist keine Note.
                m.hoerbar
                    && m.steps[..m.laenge.max(1)]
                        .iter()
                        .any(|s| s.is_some_and(|s| !s.ohne_ton))
            })
        })
        .collect()
}

/// Rechnet den Export und gibt ihn in Stücken an `ziel` (Stereo, verschachtelt). `m` hat den ganzen Stand (alle
/// Befehle gegeben). Spielt ab Position 0 alle Teile ab Teil 1 (KETTE an) genau die Länge der Musik, dann
/// hört der Sequencer auf (die Noten klingen in ihrer Länge aus, keine neuen), und Hall/Echo klingen nach, bis es
/// still ist, höchstens 4 s; wird dort abgeschnitten, blendet das Ende in 20 ms aus (Prüfbefund 13). Die Musik geht
/// Stück für Stück hinaus — nur der Ausklang (≤ 4 s) liegt im Speicher (Prüfbefund 5: ein langer Song lag sonst
/// zweimal ganz im Speicher). Gibt die Zahl der Frames zurück.
pub fn rendern_in(st: &mut Steuerung, m: &mut Motor, ziel: &mut dyn FnMut(&[f32])) -> usize {
    rendern_bereich(st, m, None, ziel)
}

/// RESAMPLE (Lauf 15, B33, Regel 10; Vorbild SP-404/MPC „Resample“): genau ein Durchlauf von Teil `teil`, so wie er
/// klingt — derselbe Weg wie der Export (Ausklang, ohne Bediengeräusche, ohne Metronom), nur ohne KETTE und mit der
/// Länge dieses Teils. Ein Projekt, das nur aus diesem Teil besteht, exportiert bitgleich (`tests/export.rs`).
pub fn rendern_teil_in(
    st: &mut Steuerung,
    m: &mut Motor,
    teil: usize,
    ziel: &mut dyn FnMut(&[f32]),
) -> usize {
    rendern_bereich(st, m, Some(teil), ziel)
}

/// Gemeinsamer Weg: `None` = alle Teile nacheinander (Export), `Some(t)` = ein Durchlauf von Teil `t` (RESAMPLE).
fn rendern_bereich(
    st: &mut Steuerung,
    m: &mut Motor,
    teil: Option<usize>,
    ziel: &mut dyn FnMut(&[f32]),
) -> usize {
    // Keine Bediengeräusche im Export (Lauf 13, Regel B12), auch wenn welche ankommen.
    m.ohne_geraeusche();
    // Kein Metronom im Export (es klickt nur beim Aufnehmen).
    let mut vorher = vec![
        Befehl::Halt,
        Befehl::Metronom {
            an: false,
            pegel: 0.0,
            art: 0,
        },
    ];
    m.befehle_abholen();
    let t = teil.map_or(0, |t| t.min(m.seq.anzahl.max(1) - 1));
    vorher.extend([
        Befehl::TeilKette(teil.is_none()),
        Befehl::TeilWahl(t),
        Befehl::Springen(0.0),
        Befehl::Start,
    ]);
    befehle_geben(st, m, vorher);
    let sechzehntel = match teil {
        None => laenge(&m.seq),
        Some(_) => m.seq.laenge[t].max(m.seq.taktart.takt()),
    };
    let musik = (sechzehntel * m.seq.frames_je_step()).round() as usize;
    let mut out = vec![0.0f32; BLOCK * 2];
    let mut fertig = 0;
    while fertig < musik {
        let n = BLOCK.min(musik - fertig);
        m.rendern(&mut out[..n * 2]);
        // Losgelassene Klänge freigeben (Prüfbefund 6: sonst lief die Müll-Warteschlange voll, Klänge blieben für
        // immer im Speicher).
        st.aufraeumen();
        ziel(&out[..n * 2]);
        fertig += n;
    }
    // Ende der Musik: keine neuen Noten, die klingenden laufen aus (kein Abblenden wie bei STOP).
    m.seq.halten();
    let ausklang = (AUSKLANG_MAX_S * RATE as f64) as usize;
    let mut rest = Vec::with_capacity(ausklang * 2);
    let mut letzter_laut = 0;
    while rest.len() < ausklang * 2 {
        let n = BLOCK.min(ausklang - rest.len() / 2);
        m.rendern(&mut out[..n * 2]);
        st.aufraeumen();
        for (k, f) in out[..n * 2].as_chunks::<2>().0.iter().enumerate() {
            if f[0].abs() >= STILLE || f[1].abs() >= STILLE {
                letzter_laut = rest.len() / 2 + k + 1;
            }
        }
        rest.extend_from_slice(&out[..n * 2]);
    }
    rest.truncate(letzter_laut * 2);
    if letzter_laut == ausklang {
        let blende = (0.020 * RATE as f64) as usize;
        let von = ausklang.saturating_sub(blende);
        for (k, f) in rest[von * 2..]
            .as_chunks_mut::<2>()
            .0
            .iter_mut()
            .enumerate()
        {
            let g = 1.0 - (k + 1) as f32 / blende as f32;
            f[0] *= g;
            f[1] *= g;
        }
    }
    ziel(&rest);
    musik + letzter_laut
}

/// Wie `rendern_in`, gesammelt (für Tests und kurze Exporte).
pub fn rendern(st: &mut Steuerung, m: &mut Motor) -> Vec<f32> {
    let mut daten = Vec::new();
    rendern_in(st, m, &mut |x| daten.extend_from_slice(x));
    daten
}

/// Text als ISO-8859-1 für ID3 (die Namenseingabe kennt nur A–Z, ÄÖÜ, Ziffern, „-“; dazu „·“ in Stem-Titeln); was
/// darüber liegt, wird „?“.
fn latin1(s: &str) -> Vec<u8> {
    s.chars()
        .map(|c| u8::try_from(u32::from(c)).unwrap_or(b'?'))
        .collect()
}

/// Ein RIFF-Block mit Kennung, Länge und Inhalt, auf gerade Länge aufgefüllt.
fn riff_block(id: &[u8; 4], inhalt: &[u8], ziel: &mut Vec<u8>) {
    ziel.extend_from_slice(id);
    ziel.extend_from_slice(&(inhalt.len() as u32).to_le_bytes());
    ziel.extend_from_slice(inhalt);
    if inhalt.len() % 2 == 1 {
        ziel.push(0);
    }
}

/// B60 (Regel P2, Willi 2026-10-25): Titel und Interpret für den WAV-Kopf — `LIST/INFO` (`INAM`, `IART`; lesen DAWs und
/// Tag-Programme, Text in UTF-8, weil ffmpeg & Co. ihn so lesen) und ein `id3 `-Block (ID3v2.3, `TIT2`, `TPE1`,
/// ISO-8859-1; lesen Apple-Programme, geprüft mit AVFoundation). Ein leerer Wert fehlt in der Datei; sind beide leer,
/// gibt es keine Blöcke.
pub fn wav_angaben(titel: &str, interpret: &str) -> Vec<u8> {
    let felder: Vec<(&[u8; 4], &[u8; 4], &str)> = [
        (b"INAM", b"TIT2", titel.trim()),
        (b"IART", b"TPE1", interpret.trim()),
    ]
    .into_iter()
    .filter(|(_, _, t)| !t.is_empty())
    .collect();
    if felder.is_empty() {
        return Vec::new();
    }
    let mut info = b"INFO".to_vec();
    for (id, _, t) in &felder {
        let mut z = t.as_bytes().to_vec();
        z.push(0);
        riff_block(id, &z, &mut info);
    }
    let mut rahmen = Vec::new();
    for (_, id, t) in &felder {
        let t = latin1(t);
        rahmen.extend_from_slice(*id);
        rahmen.extend_from_slice(&(t.len() as u32 + 1).to_be_bytes());
        rahmen.extend_from_slice(&[0, 0, 0]); // Flags, Kodierung ISO-8859-1
        rahmen.extend_from_slice(&t);
    }
    let n = rahmen.len() as u32; // Synchsafe: je 7 Bit
    let mut id3 = b"ID3\x03\x00\x00".to_vec();
    id3.extend_from_slice(&[
        (n >> 21) as u8 & 0x7f,
        (n >> 14) as u8 & 0x7f,
        (n >> 7) as u8 & 0x7f,
        n as u8 & 0x7f,
    ]);
    id3.extend_from_slice(&rahmen);
    let mut w = Vec::new();
    riff_block(b"LIST", &info, &mut w);
    riff_block(b"id3 ", &id3, &mut w);
    w
}

/// Kopf einer 24-bit-PCM-WAV-Datei (stereo) für `frames` Frames; `angaben` (aus `wav_angaben`) stehen zwischen `fmt ` und
/// `data`.
pub fn wav24_kopf(frames: usize, rate: u32, angaben: &[u8]) -> Vec<u8> {
    let bytes = (frames * 6) as u32;
    let mut w = Vec::with_capacity(44 + angaben.len());
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + angaben.len() as u32 + bytes).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes()); // PCM
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&rate.to_le_bytes());
    w.extend_from_slice(&(rate * 6).to_le_bytes());
    w.extend_from_slice(&6u16.to_le_bytes());
    w.extend_from_slice(&24u16.to_le_bytes());
    w.extend_from_slice(angaben);
    w.extend_from_slice(b"data");
    w.extend_from_slice(&bytes.to_le_bytes());
    w
}

/// Samples als 24-bit PCM (Werte auf ±1 begrenzt — ein Stem über 0 dBFS wird hier hart begrenzt, wie ein
/// Ganzzahl-Export aus einer DAW).
pub fn pcm24(daten: &[f32], ziel: &mut Vec<u8>) {
    for x in daten {
        let v = (x.clamp(-1.0, 1.0) * 8_388_607.0).round() as i32;
        ziel.extend_from_slice(&v.to_le_bytes()[..3]);
    }
}

/// WAV-Datei, 24 bit PCM stereo (Werte auf ±1 begrenzt, gerundet).
pub fn wav24(daten: &[f32], rate: u32) -> Vec<u8> {
    let frames = daten.len() / 2;
    let mut w = wav24_kopf(frames, rate, &[]);
    pcm24(&daten[..frames * 2], &mut w);
    w
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wav24_kopf_und_werte() {
        let w = wav24(&[0.0, 1.0, -1.0, 0.5, 2.0, -0.25], RATE);
        assert_eq!(&w[..4], b"RIFF");
        assert_eq!(&w[8..16], b"WAVEfmt ");
        assert_eq!(u16::from_le_bytes([w[34], w[35]]), 24);
        assert_eq!(u32::from_le_bytes([w[24], w[25], w[26], w[27]]), RATE);
        assert_eq!(u32::from_le_bytes([w[40], w[41], w[42], w[43]]), 18);
        let s = |i: usize| {
            let b = &w[44 + i * 3..47 + i * 3];
            (i32::from_le_bytes([b[0], b[1], b[2], 0]) << 8) >> 8
        };
        assert_eq!(
            [s(0), s(1), s(2), s(3), s(4), s(5)],
            [0, 8_388_607, -8_388_607, 4_194_304, 8_388_607, -2_097_152]
        );
    }

    /// Blöcke einer RIFF-Liste ab `ab`: (Kennung, Inhalt).
    fn bloecke(w: &[u8], mut ab: usize) -> Vec<(String, Vec<u8>)> {
        let mut aus = Vec::new();
        while ab + 8 <= w.len() {
            let n = u32::from_le_bytes([w[ab + 4], w[ab + 5], w[ab + 6], w[ab + 7]]) as usize;
            aus.push((
                String::from_utf8_lossy(&w[ab..ab + 4]).into(),
                w[ab + 8..(ab + 8 + n).min(w.len())].to_vec(), // `data` im reinen Kopf: ohne Inhalt
            ));
            ab += 8 + n + n % 2;
        }
        aus
    }

    #[test]
    fn titel_und_interpret_im_kopf() {
        let a = wav_angaben("NACHTBUS", "MÖCKER");
        let w = wav24_kopf(3, RATE, &a);
        // RIFF-Länge = Datei ohne die ersten 8 Bytes (hier nur Kopf, die 18 Datenbytes fehlen).
        let riff = u32::from_le_bytes([w[4], w[5], w[6], w[7]]) as usize;
        assert_eq!(riff, w.len() - 8 + 18);
        let b = bloecke(&w, 12);
        let namen: Vec<&str> = b.iter().map(|(n, _)| n.as_str()).collect();
        assert_eq!(namen, ["fmt ", "LIST", "id3 ", "data"]);
        let info = &b[1].1;
        assert_eq!(&info[..4], b"INFO");
        let felder = bloecke(info, 4);
        assert_eq!(felder[0], ("INAM".into(), b"NACHTBUS\0".to_vec()));
        assert_eq!(felder[1], ("IART".into(), b"M\xc3\x96CKER\0".to_vec())); // UTF-8
        let id3 = &b[2].1;
        assert_eq!(&id3[..5], b"ID3\x03\x00");
        let groesse = id3[6..10]
            .iter()
            .fold(0usize, |s, x| (s << 7) | usize::from(*x));
        assert_eq!(groesse, id3.len() - 10);
        assert_eq!(&id3[10..14], b"TIT2");
        assert_eq!(&id3[21..29], b"NACHTBUS");
        assert_eq!(&id3[29..33], b"TPE1");
        assert_eq!(&id3[40..46], b"M\xd6CKER"); // ID3: ISO-8859-1
        // Leerer Interpret fehlt, beide leer = keine Blöcke.
        assert_eq!(
            bloecke(&bloecke(&wav_angaben("A", " "), 0)[0].1, 4).len(),
            1
        );
        assert!(wav_angaben("", "").is_empty());
        // Ungerade Länge: aufgefüllt, die Blöcke danach stehen richtig.
        let w = wav24_kopf(0, RATE, &wav_angaben("AB", "C"));
        assert_eq!(
            bloecke(&w, 12).last().map(|(n, _)| n.as_str()),
            Some("data")
        );
    }
}
