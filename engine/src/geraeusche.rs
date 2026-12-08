//! Bediengeräusche (Lauf 13, B40, Regeln B8–B12): Jedes Bedienstück klingt wie ein echtes Bauteil — Tasten, Regler,
//! Rad, Schieber (Raste und Gleiten), SHIFT-Hebel, Motorfader, Pads in Menü-Funktionen. Ausgewählt hat Willi nach zwei
//! Hörproben (CC0-Aufnahmen von Freesound, `assets/klaenge/bediengeraeusche/`).
//!
//! Eigener Bus **hinter** dem Schutz-Limiter, unabhängig vom Master-Regler (Klicken ist Mechanik, nicht Musik). Der
//! Export schaltet den Bus ab (`Motor::ohne_geraeusche`), Pegelanzeige und Punch-in sehen ihn nie (sie liegen davor).
//! Im Audio-Thread: alle Klänge vorab geladen (`Bank`), feste Zahl Stimmen, keine Speicheranforderung.

use std::path::Path;
use std::sync::Arc;

/// Gleichzeitige Einzelgeräusche (Klicks, Rasten); ist keine frei, ersetzt das neue das älteste.
pub const STIMMEN: usize = 8;
/// Einzelgeräusch mit nur einer Aufnahme: leichte Streuung je Wiedergabe (README der Auswahl: Tonhöhe ±3 %,
/// Pegel ±1,5 dB), damit es nicht maschinell klingt.
pub const STREUUNG_TON: f32 = 0.03;
pub const STREUUNG_DB: f32 = 1.5;
/// Schieber-Raste beim Gleiten und Motorfader: wie in der Hörprobe 70 % (sehr leise unter dem Gleiten).
pub const RASTE_PEGEL: f32 = 0.7;
/// F16 (Willi 2026-11-29: „das Klicken vom großen Rad ist zu laut“): Pegel der Rad-Raste. Aus der Hörprobe mit −4, −8
/// und −12 dB (`docs/design/hoerproben/rad-klick/`) hat Willi −8 dB gewählt (2026-11-29): 10^(−8/20) ≈ 0,398.
pub const RAD_PEGEL: f32 = 0.398;
/// Dauerklänge (Gleiten, Motor): Überblende der Schleife als Anteil der Aufnahme, Glättung des Pegels.
const SCHLEIFE_BLENDE: f32 = 0.2;
const GLAETTUNG_S: f32 = 0.03;
/// Notbremse (Gegenprüfung Lauf 13, Befund 3): Kommt so lange keine Gleit-Meldung, steht der Schieber — auch wenn das
/// Loslassen nie ankommt (Systemgeste, App-Wechsel). Die Oberfläche meldet beim Schieben alle 30 ms.
pub const GLEITEN_FRIST_S: f32 = 0.25;
/// Kürzeste Aufnahme (Frames); kürzere gelten als kaputt.
pub const MIN_FRAMES: usize = 64;

/// Die Klangsätze in der Reihenfolge der Ordner unter `assets/klaenge/bediengeraeusche/`.
pub const SAETZE: [&str; 8] = [
    "taste", "regler", "rad", "schieber", "hebel", "pad", "gleiten", "motor",
];

/// Ein kurzes Geräusch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Einzel {
    /// Funktionstaste, PLAY, REC, SET, ◀ ▶.
    Taste,
    /// Drehregler, je Raste.
    Regler,
    /// Auswahlrad, je Raste.
    Rad,
    /// Schieber rastet in eine Stellung (sehr soft; von Hand und als Motorfader).
    Schieber,
    /// SHIFT-Hebel an (Aufnahme 1) bzw. aus (Aufnahme 2).
    HebelAn,
    HebelAus,
    /// Pad in einer Menü-Funktion (Finger-Tipper).
    Pad,
}

/// Was die Bedienung meldet.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Ereignis {
    Einzel(Einzel),
    /// Schieber wird bewegt: Stärke 0–1 nach der Geschwindigkeit (0 = steht/losgelassen).
    Gleiten(f32),
    /// Motorfader fährt (an) bzw. steht (aus).
    Motor(bool),
}

/// Alle Aufnahmen, mono, vorab geladen. Die App hält die Bank; der Motor bekommt nur einen weiteren Zähler (ein
/// ersetzter Zähler im Audio-Thread gibt nie Speicher frei).
#[derive(Debug, Default)]
pub struct Bank {
    saetze: [Vec<Vec<f32>>; 8],
    rate: u32,
}

impl Bank {
    /// Lädt jeden Satz aus seinem Ordner (alle `.wav`, nach Namen sortiert). WAV: PCM 16 bit, mono, alle mit derselben
    /// Rate. Fehlt ein Ordner oder ist eine Datei unlesbar: Fehler (die App läuft dann ohne Bediengeräusche).
    pub fn laden(ordner: &Path) -> Result<Self, String> {
        let mut bank = Bank::default();
        for (i, satz) in SAETZE.iter().enumerate() {
            let mut dateien: Vec<_> = std::fs::read_dir(ordner.join(satz))
                .map_err(|e| format!("Bediengeräusche {satz}: {e}"))?
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| p.extension().is_some_and(|x| x == "wav"))
                .collect();
            dateien.sort();
            if dateien.is_empty() {
                return Err(format!("Bediengeräusche {satz}: keine Aufnahme"));
            }
            for d in dateien {
                let bytes = std::fs::read(&d).map_err(|e| format!("{}: {e}", d.display()))?;
                let (rate, daten) =
                    wav_lesen(&bytes).map_err(|e| format!("{}: {e}", d.display()))?;
                if daten.len() < MIN_FRAMES {
                    return Err(format!("{}: zu kurz", d.display()));
                }
                if bank.rate != 0 && bank.rate != rate {
                    return Err(format!("{}: andere Abtastrate {rate}", d.display()));
                }
                bank.rate = rate;
                bank.saetze[i].push(daten);
            }
        }
        Ok(bank)
    }

    /// Aufnahmen eines Satzes (Index in `SAETZE`).
    pub fn satz(&self, i: usize) -> &[Vec<f32>] {
        &self.saetze[i]
    }
}

/// Liest WAV mit PCM 16 bit, mono (die Auswahl ist so geschnitten).
pub fn wav_lesen(b: &[u8]) -> Result<(u32, Vec<f32>), String> {
    if b.len() < 12 || &b[0..4] != b"RIFF" || &b[8..12] != b"WAVE" {
        return Err("kein WAV".into());
    }
    let (mut rate, mut kanaele, mut bits, mut daten) = (0u32, 0u16, 0u16, None);
    let mut i = 12;
    while i + 8 <= b.len() {
        let id = &b[i..i + 4];
        let n = u32::from_le_bytes([b[i + 4], b[i + 5], b[i + 6], b[i + 7]]) as usize;
        let inhalt = b.get(i + 8..i + 8 + n).ok_or("abgeschnitten")?;
        match id {
            b"fmt " if n >= 16 => {
                let format = u16::from_le_bytes([inhalt[0], inhalt[1]]);
                if format != 1 {
                    return Err(format!("Format {format} statt PCM"));
                }
                kanaele = u16::from_le_bytes([inhalt[2], inhalt[3]]);
                rate = u32::from_le_bytes([inhalt[4], inhalt[5], inhalt[6], inhalt[7]]);
                bits = u16::from_le_bytes([inhalt[14], inhalt[15]]);
            }
            b"data" => daten = Some(inhalt),
            _ => {}
        }
        i += 8 + n + (n & 1);
    }
    let daten = daten.ok_or("keine Daten")?;
    if kanaele != 1 || bits != 16 || rate == 0 {
        return Err(format!("{kanaele} Kanäle, {bits} bit statt mono 16 bit"));
    }
    Ok((
        rate,
        daten
            .as_chunks::<2>()
            .0
            .iter()
            .map(|s| i16::from_le_bytes(*s) as f32 / 32_768.0)
            .collect(),
    ))
}

#[derive(Debug, Clone, Copy, Default)]
struct Stimme {
    satz: usize,
    aufnahme: usize,
    pos: f64,
    schritt: f64,
    pegel: f32,
    aktiv: bool,
    alter: u64,
}

/// Ein Dauerklang (Gleiten, Motor): Schleife mit Überblende, Pegel gleitet zum Soll.
#[derive(Debug, Clone, Copy, Default)]
struct Dauer {
    pos: f64,
    soll: f32,
    ist: f32,
    /// Frames seit der letzten Meldung (Notbremse beim Gleiten).
    still: u32,
}

#[derive(Debug)]
pub struct Geraeusche {
    bank: Option<Arc<Bank>>,
    stimmen: [Stimme; STIMMEN],
    gleiten: Dauer,
    motor: Dauer,
    /// Gesamtpegel aus SETUP (0 = aus).
    pegel: f32,
    /// Ausgaberate, Zähler für „älteste Stimme“, nächste Aufnahme je Satz (rundum), Zufall der Streuung.
    rate: u32,
    zaehler: u64,
    naechste: [usize; 8],
    zufall: u32,
}

impl Geraeusche {
    pub fn neu(rate: u32) -> Self {
        Self {
            bank: None,
            stimmen: [Stimme::default(); STIMMEN],
            gleiten: Dauer::default(),
            motor: Dauer::default(),
            pegel: PEGEL_GRUND,
            rate,
            zaehler: 0,
            naechste: [0; 8],
            zufall: 0x2545_f491,
        }
    }

    /// Neue Bank: alles, was noch klingt, endet (Lesestellen gehören zur alten Bank; Befund 10).
    pub fn bank(&mut self, b: Arc<Bank>) {
        self.bank = Some(b);
        self.leeren();
    }

    fn leeren(&mut self) {
        self.stimmen = [Stimme::default(); STIMMEN];
        self.gleiten = Dauer::default();
        self.motor = Dauer::default();
    }

    /// Gesamtpegel (SETUP BEDIENGERÄUSCHE): 0 = aus.
    pub fn pegel(&mut self, p: f32) {
        self.pegel = if p.is_finite() {
            p.clamp(0.0, 1.0)
        } else {
            0.0
        };
        // AUS beendet auch, was gerade klingt (FEHLER 109: beim Wiedereinschalten kein altes Gleiten).
        if self.pegel == 0.0 {
            self.leeren();
        }
    }

    fn wuerfeln(&mut self) -> f32 {
        let mut x = self.zufall;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.zufall = x;
        x as f32 / u32::MAX as f32 * 2.0 - 1.0
    }

    pub fn ereignis(&mut self, e: Ereignis) {
        match e {
            Ereignis::Gleiten(s) => {
                self.gleiten.soll = if s.is_finite() {
                    s.clamp(0.0, 1.0)
                } else {
                    0.0
                };
                self.gleiten.still = 0;
            }
            Ereignis::Motor(an) => self.motor.soll = if an { 1.0 } else { 0.0 },
            Ereignis::Einzel(art) => self.einzel(art),
        }
    }

    fn einzel(&mut self, art: Einzel) {
        let Some(bank) = self.bank.as_ref() else {
            return;
        };
        let (satz, fest, pegel) = match art {
            Einzel::Taste => (0, None, 1.0),
            Einzel::Regler => (1, None, 1.0),
            Einzel::Rad => (2, None, RAD_PEGEL),
            Einzel::Schieber => (3, None, RASTE_PEGEL),
            Einzel::HebelAn => (4, Some(0), 1.0),
            Einzel::HebelAus => (4, Some(1), 1.0),
            Einzel::Pad => (5, None, 1.0),
        };
        let anzahl = bank.satz(satz).len();
        let bank_rate = bank.rate;
        let aufnahme = match fest {
            Some(a) => a.min(anzahl - 1),
            None => {
                let a = self.naechste[satz] % anzahl;
                self.naechste[satz] = (a + 1) % anzahl;
                a
            }
        };
        // Nur eine Aufnahme (Taste, Gleiten): Streuung, damit es nicht maschinell klingt; mehrere wechseln sich ab.
        let (mut schritt, mut g) = (bank_rate as f64 / self.rate.max(1) as f64, pegel);
        if anzahl == 1 {
            schritt *= 1.0 + (STREUUNG_TON * self.wuerfeln()) as f64;
            g *= 10f32.powf(STREUUNG_DB * self.wuerfeln() / 20.0);
        }
        self.zaehler += 1;
        let frei = self
            .stimmen
            .iter()
            .position(|s| !s.aktiv)
            .unwrap_or_else(|| {
                (0..STIMMEN)
                    .min_by_key(|&i| self.stimmen[i].alter)
                    .unwrap_or(0)
            });
        self.stimmen[frei] = Stimme {
            satz,
            aufnahme,
            pos: 0.0,
            schritt,
            pegel: g,
            aktiv: true,
            alter: self.zaehler,
        };
    }

    /// Klingt gerade etwas (für Tests)?
    pub fn klingt(&self) -> bool {
        self.stimmen.iter().any(|s| s.aktiv) || self.gleiten.ist > 1e-4 || self.motor.ist > 1e-4
    }

    /// Addiert die Geräusche auf `out` (Stereo, verschachtelt). Ohne Bank oder bei Pegel 0 nichts (Einzelgeräusche, die
    /// noch klingen, laufen trotzdem weiter, damit nichts hängt).
    pub fn rendern(&mut self, out: &mut [f32]) {
        let Some(bank) = self.bank.as_ref() else {
            return;
        };
        let pegel = self.pegel;
        let glaettung = 1.0 - (-1.0 / (GLAETTUNG_S * self.rate.max(1) as f32)).exp();
        let frist = (GLEITEN_FRIST_S * self.rate.max(1) as f32) as u32;
        let schritt = bank.rate as f64 / self.rate.max(1) as f64;
        for frame in out.as_chunks_mut::<2>().0 {
            let mut y = 0.0f32;
            for s in self.stimmen.iter_mut().filter(|s| s.aktiv) {
                let d = &bank.satz(s.satz)[s.aufnahme];
                let i = s.pos as usize;
                if i + 1 >= d.len() {
                    s.aktiv = false;
                    continue;
                }
                let t = (s.pos - i as f64) as f32;
                y += (d[i] + (d[i + 1] - d[i]) * t) * s.pegel;
                s.pos += s.schritt;
            }
            if self.gleiten.soll > 0.0 {
                self.gleiten.still += 1;
                if self.gleiten.still > frist {
                    self.gleiten.soll = 0.0;
                }
            }
            for (dauer, satz) in [(&mut self.gleiten, 6usize), (&mut self.motor, 7usize)] {
                dauer.ist += (dauer.soll - dauer.ist) * glaettung;
                if dauer.ist < 1e-4 && dauer.soll == 0.0 {
                    dauer.ist = 0.0;
                    continue;
                }
                // Schleife mit Überblende: in den letzten `blende` Frames den Anfang einblenden, dann dort weiter. In der
                // Rate der Aufnahme gelesen (bei 44,1 kHz Ausgabe nicht tiefer; Befund 10).
                let d = &bank.satz(satz)[0];
                let n = (d.len() - 1) as f64;
                let blende = (n * SCHLEIFE_BLENDE as f64).clamp(1.0, n / 2.0);
                let lesen = |p: f64| {
                    let i = (p as usize).min(d.len() - 2);
                    let t = (p - i as f64) as f32;
                    d[i] + (d[i + 1] - d[i]) * t
                };
                let mut x = lesen(dauer.pos);
                if dauer.pos >= n - blende {
                    let w = ((dauer.pos - (n - blende)) / blende) as f32;
                    x += (lesen(dauer.pos - (n - blende)) - x) * w;
                }
                y += x * dauer.ist;
                dauer.pos += schritt;
                if dauer.pos >= n {
                    dauer.pos -= n - blende;
                }
            }
            frame[0] += y * pegel;
            frame[1] += y * pegel;
        }
    }
}

/// SETUP BEDIENGERÄUSCHE ab Werk: LEISE (Regel B11).
pub const PEGEL_GRUND: f32 = 0.3;

#[cfg(test)]
mod tests {
    use super::*;

    fn test_bank() -> Arc<Bank> {
        let mut b = Bank {
            rate: 48_000,
            ..Default::default()
        };
        for (i, s) in b.saetze.iter_mut().enumerate() {
            // Satz i: Aufnahmen mit Wert (i + 1) / 10 und Länge 100 (hebel: zwei verschiedene).
            s.push(vec![(i + 1) as f32 / 10.0; 100]);
            if i == 4 {
                s.push(vec![-0.5; 100]);
            }
        }
        Arc::new(b)
    }

    fn rechnen(g: &mut Geraeusche, frames: usize) -> Vec<f32> {
        let mut out = vec![0.0; frames * 2];
        g.rendern(&mut out);
        out
    }

    #[test]
    fn ohne_bank_still_einzelgeraeusch_endet_hebel_an_und_aus_verschieden() {
        let mut g = Geraeusche::neu(48_000);
        g.ereignis(Ereignis::Einzel(Einzel::Taste));
        assert!(
            rechnen(&mut g, 10).iter().all(|&x| x == 0.0),
            "ohne Bank still"
        );
        g.bank(test_bank());
        g.pegel(1.0);
        g.ereignis(Ereignis::Einzel(Einzel::HebelAn));
        let an = rechnen(&mut g, 200);
        assert!((an[0] - 0.5).abs() < 1e-6, "Hebel an = Aufnahme 1");
        assert!(an[2 * 150] == 0.0 && !g.klingt(), "nach der Aufnahme still");
        g.ereignis(Ereignis::Einzel(Einzel::HebelAus));
        assert!(
            (rechnen(&mut g, 1)[0] + 0.5).abs() < 1e-6,
            "Hebel aus = Aufnahme 2"
        );
    }

    #[test]
    fn rad_klickt_8_db_leiser_als_seine_aufnahme() {
        // F16 (Willi 2026-11-29: −8 dB): die Raste des Rads mit RAD_PEGEL, die Taste unverändert (Streuung ±1,5 dB).
        let mut g = Geraeusche::neu(48_000);
        g.bank(test_bank());
        g.pegel(1.0);
        g.ereignis(Ereignis::Einzel(Einzel::Rad));
        let rad = rechnen(&mut g, 1)[0] / 0.3;
        let streu = 10f32.powf(STREUUNG_DB / 20.0);
        assert!(
            rad > RAD_PEGEL / streu - 1e-4 && rad < RAD_PEGEL * streu + 1e-4,
            "{rad}"
        );
        assert!((RAD_PEGEL - 10f32.powf(-8.0 / 20.0)).abs() < 1e-3);
        g.ereignis(Ereignis::Einzel(Einzel::Taste));
        rechnen(&mut g, 200);
        g.ereignis(Ereignis::Einzel(Einzel::Taste));
        let taste = rechnen(&mut g, 1)[0] / 0.1;
        assert!(taste > 1.0 / streu - 1e-4, "{taste}");
    }

    #[test]
    fn eine_aufnahme_streut_pegel_aus_ist_still() {
        let mut g = Geraeusche::neu(48_000);
        g.bank(test_bank());
        g.pegel(1.0);
        let mut werte = Vec::new();
        for _ in 0..5 {
            g.ereignis(Ereignis::Einzel(Einzel::Taste));
            werte.push(rechnen(&mut g, 120)[0]);
        }
        assert!(
            werte.iter().all(|w| (w / 0.1 - 1.0).abs() < 0.2),
            "um den Pegel der Aufnahme: {werte:?}"
        );
        assert!(werte.windows(2).any(|w| w[0] != w[1]), "streut");
        g.pegel(0.0);
        g.ereignis(Ereignis::Einzel(Einzel::Taste));
        assert!(
            rechnen(&mut g, 50).iter().all(|&x| x == 0.0),
            "Pegel 0 = aus"
        );
    }

    #[test]
    fn gleiten_folgt_der_staerke_und_verstummt_beim_loslassen() {
        let mut g = Geraeusche::neu(48_000);
        g.bank(test_bank());
        g.pegel(1.0);
        g.ereignis(Ereignis::Gleiten(1.0));
        let schnell = rechnen(&mut g, 9_600);
        g.ereignis(Ereignis::Gleiten(0.3));
        let langsam = rechnen(&mut g, 9_600);
        let spitze = |d: &[f32]| d[d.len() - 2].abs();
        assert!(
            (spitze(&schnell) - 0.7).abs() < 0.01,
            "volle Stärke = Pegel der Aufnahme"
        );
        assert!((spitze(&langsam) - 0.21).abs() < 0.01, "30 % Stärke");
        g.ereignis(Ereignis::Gleiten(0.0));
        rechnen(&mut g, 24_000); // 0,5 s: Glättung 30 ms
        assert!(!g.klingt(), "steht = still");
    }

    #[test]
    fn gleiten_ohne_neue_meldung_verstummt_und_aus_beendet_alles() {
        let mut g = Geraeusche::neu(48_000);
        g.bank(test_bank());
        g.pegel(1.0);
        g.ereignis(Ereignis::Gleiten(1.0));
        g.ereignis(Ereignis::Motor(true));
        rechnen(&mut g, 4_800);
        assert!(g.gleiten.ist > 0.5, "klingt, solange gemeldet wird");
        // Das Loslassen kommt nie an: nach der Frist (0,25 s) und der Glättung still.
        rechnen(&mut g, 48_000);
        assert_eq!(g.gleiten.ist, 0.0, "Notbremse");
        assert!(
            g.motor.ist > 0.5,
            "der Motor hat keine Frist (er wird an- und abgemeldet)"
        );
        // SETUP AUS: auch der Motor endet; wieder an = nichts Altes.
        g.pegel(0.0);
        g.pegel(1.0);
        assert!(!g.klingt());
        assert!(rechnen(&mut g, 100).iter().all(|&x| x == 0.0));
    }

    #[test]
    fn mehr_einzelgeraeusche_als_stimmen_ersetzen_die_aeltesten() {
        let mut g = Geraeusche::neu(48_000);
        g.bank(test_bank());
        for _ in 0..(STIMMEN * 3) {
            g.ereignis(Ereignis::Einzel(Einzel::Rad));
        }
        assert_eq!(g.stimmen.iter().filter(|s| s.aktiv).count(), STIMMEN);
    }

    #[test]
    fn wav_lesen_pcm16_mono() {
        let mut b = Vec::new();
        b.extend_from_slice(b"RIFF");
        b.extend_from_slice(&40u32.to_le_bytes());
        b.extend_from_slice(b"WAVEfmt ");
        b.extend_from_slice(&16u32.to_le_bytes());
        b.extend_from_slice(&1u16.to_le_bytes());
        b.extend_from_slice(&1u16.to_le_bytes());
        b.extend_from_slice(&48_000u32.to_le_bytes());
        b.extend_from_slice(&96_000u32.to_le_bytes());
        b.extend_from_slice(&2u16.to_le_bytes());
        b.extend_from_slice(&16u16.to_le_bytes());
        b.extend_from_slice(b"data");
        b.extend_from_slice(&4u32.to_le_bytes());
        b.extend_from_slice(&16_384i16.to_le_bytes());
        b.extend_from_slice(&(-32_768i16).to_le_bytes());
        assert_eq!(wav_lesen(&b).unwrap(), (48_000, vec![0.5, -1.0]));
        assert!(wav_lesen(b"RIFF....WAVX").is_err());
    }
}
