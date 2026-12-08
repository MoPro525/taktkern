//! Klangformung der Seite KLANG und der LOCKs (Lauf 4, T4): DJ-Filter, Decay und Hall je Spur, pro Step
//! überschreibbar. Willis Regeln (2026-10-11):
//! - FILTER ist ein DJ-Filter: Mitte (50) offen, links Tiefpass (dumpfer), rechts Hochpass (dünner).
//! - DECAY ist die Ausklingzeit des Klangs: rechts (100) natürlich, nach links schneller ausgeblendet.
//! - HALL: ein gemeinsamer Raum, der Regler bestimmt, wie viel einer Spur hineingeht.
//! - Grundstellung (50 / 100 / 0) klingt wie vorher: Dann wird gar nichts gerechnet (bitgleich).
//!
//! Alles läuft im Audio-Thread: Puffer werden in `Hall::neu` angelegt, sonst keine Speicheranforderung.

use std::f32::consts::PI;

/// Grundstellung der Regler (klingt wie ohne Klangformung).
pub const FILTER_OFFEN: f32 = 50.0;
pub const DECAY_NATUERLICH: f32 = 100.0;
pub const HALL_AUS: f32 = 0.0;

/// Eckfrequenzen am Anschlag: ganz links Tiefpass bei 100 Hz, ganz rechts Hochpass bei 6 kHz.
const TIEFPASS_MIN_HZ: f32 = 100.0;
const TIEFPASS_MAX_HZ: f32 = 20_000.0;
const HOCHPASS_MIN_HZ: f32 = 20.0;
const HOCHPASS_MAX_HZ: f32 = 6_000.0;
/// Leichte Betonung an der Eckfrequenz wie bei DJ-Mischpulten, ohne zu pfeifen.
const GUETE: f32 = 0.85;

/// Weitere Lock-Ziele (Automation L1, Willi 2026-10-25): Nummer = Platz in der Liste, die die Oberfläche schickt
/// (`LOCK_ZIELE` in `musik.ts`). Werte in Motor-Einheiten (die Oberfläche rechnet um wie bei `Form`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum LockZiel {
    /// Pegel der Stimme statt der Spur-Lautstärke (0–1, wie `Lautstaerke`).
    Lautst,
    /// Menge der Spur-Effekte auf Platz 1–3 (0–1). Gilt für die ganze Spur und bleibt stehen (L2).
    Fx1,
    Fx2,
    Fx3,
    Start,
    Laenge,
    Attack,
    Sustain,
    /// RELEASE in Sekunden; negativ = Ausklang des Klangs.
    Release,
    Frequenz,
    Resonanz,
    FilterHuelle,
    LfoTiefe,
    Drive,
    Bitcrush,
    Glide,
    KornPos,
    KornGroesse,
    KornDichte,
    KornStreuung,
    TonStart,
    TonZeit,
    TonKurve,
    SchleifeStart,
    SchleifeLaenge,
    SchleifeBlende,
    ZufallTon,
    ZufallLautst,
    ZufallStart,
    ZufallFilter,
    /// B3 (Willi 2026-11-27): MIX · PAN der Spur (−1…+1) und ihr ECHO-Anteil (0–1). Wie die Effekt-Mengen gelten sie
    /// für die ganze Spur und bleiben stehen, bis der nächste Lock kommt. Hinten angehängt: die Nummern davor bleiben.
    Pan,
    Echo,
    /// B4 (Willi 2026-11-27): Bewegungen in MASTER. Nur auf der Summen-Bahn (`sequencer::SUMMEN_BAHN`); sie gehören zum
    /// Teil und bleiben stehen, bis der nächste Lock kommt. Mengen der Summen-Effekte je Platz (0–1), ECHO
    /// RÜCKKOPPLUNG und FILTER, REVERB GRÖSSE, DÄMPFUNG, VORVERZÖGERUNG, PEGEL (Einheiten wie `EchoWerte`,
    /// `RaumWerte`), Menge von GLUE DRUMS (0–1).
    Summe1,
    Summe2,
    Summe3,
    Summe4,
    EchoRueck,
    EchoFilter,
    RaumGroesse,
    RaumDaempfung,
    RaumVor,
    RaumPegel,
    Kleber,
}

/// Stehende Werte je Spur aus Locks: die Mengen der Spur-Effekte (Platz 0–2), PAN, ECHO-Anteil.
pub const STEHEND: usize = STEHEND_PEDAL + PEDAL_REGLER;
pub const STEHEND_PAN: usize = crate::effekte::PLAETZE;
pub const STEHEND_ECHO: usize = crate::effekte::PLAETZE + 1;
/// B3 (Willi 2026-11-27, Rest): die Regler der Stimm-Effekte (TEMPO, KLANG, MISCHUNG) und die drei Regler jedes Pedals
/// der Spur (Pedal × 3 + Regler, Reihenfolge `Pedal::ALLE`).
pub const STEHEND_STIMM: usize = crate::effekte::PLAETZE + 2;
pub const STEHEND_PEDAL: usize = STEHEND_STIMM + 3;
/// Regler aller Pedale an einem Ort.
pub const PEDAL_REGLER: usize = crate::pedale::PEDALE * 3;

/// Weitere stehende Ziele ohne eigenen Namen (B3, Rest): Nummern hinter `LockZiel::ALLE`, wie die Oberfläche sie schickt
/// (`STIMM_LOCKS`, `pedalLockNr` in `musik.ts`). Stimm-Effekte und Pedale der Spur stehen auf den Steps der Spur; Pedale
/// auf allen Drums zusammen und in MASTER und der MIX der Drum-Pedale auf der Summen-Bahn. Werte 0–1 wie die Befehle.
pub const ZIEL_STIMM: u8 = 43;
pub const ZIEL_PEDAL_SPUR: u8 = ZIEL_STIMM + 3;
pub const ZIEL_PEDAL_DRUMS: u8 = ZIEL_PEDAL_SPUR + PEDAL_REGLER as u8;
pub const ZIEL_PEDAL_SUMME: u8 = ZIEL_PEDAL_DRUMS + PEDAL_REGLER as u8;
pub const ZIEL_DRUM_MIX: u8 = ZIEL_PEDAL_SUMME + PEDAL_REGLER as u8;
/// Anzahl aller Lock-Ziele.
pub const ZIELE: u8 = ZIEL_DRUM_MIX + crate::pedale::PEDALE as u8;

/// Platz eines stehenden Spur-Werts zu einer Ziel-Nummer (`None` = Wert der Stimme oder kein Ziel einer Spur).
pub fn stehend_nr(nr: u8) -> Option<usize> {
    if let Some(z) = LockZiel::aus_zahl(nr) {
        return z.stehend();
    }
    (ZIEL_STIMM..ZIEL_PEDAL_DRUMS)
        .contains(&nr)
        .then(|| STEHEND_STIMM + (nr - ZIEL_STIMM) as usize)
}

/// Platz eines stehenden Summen-Werts zu einer Ziel-Nummer (`None` = kein Ziel der Summen-Bahn).
pub fn summe_nr(nr: u8) -> Option<usize> {
    if let Some(z) = LockZiel::aus_zahl(nr) {
        return z.summe();
    }
    (ZIEL_PEDAL_DRUMS..ZIELE)
        .contains(&nr)
        .then(|| SUMME_PEDAL_DRUMS + (nr - ZIEL_PEDAL_DRUMS) as usize)
}

/// Stehende Werte der Summe aus Locks der Summen-Bahn (B4): Plätze 0–3 Mengen der Summen-Effekte, danach die Werte in
/// der Reihenfolge von `LockZiel::EchoRueck` bis `Kleber`.
pub const SUMME_STEHEND: usize = SUMME_DRUM_MIX + crate::pedale::PEDALE;
/// B3 (Rest): die Regler der Pedale auf allen Drums zusammen und in MASTER (je Pedal × 3 + Regler) und der MIX der
/// Drum-Pedale.
pub const SUMME_PEDAL_DRUMS: usize = crate::effekte::MASTER_PLAETZE + 7;
pub const SUMME_PEDAL_SUMME: usize = SUMME_PEDAL_DRUMS + PEDAL_REGLER;
pub const SUMME_DRUM_MIX: usize = SUMME_PEDAL_SUMME + PEDAL_REGLER;
pub const SUMME_ECHO_RUECK: usize = crate::effekte::MASTER_PLAETZE;
pub const SUMME_ECHO_FILTER: usize = SUMME_ECHO_RUECK + 1;
pub const SUMME_RAUM_GROESSE: usize = SUMME_ECHO_RUECK + 2;
pub const SUMME_RAUM_DAEMPFUNG: usize = SUMME_ECHO_RUECK + 3;
pub const SUMME_RAUM_VOR: usize = SUMME_ECHO_RUECK + 4;
pub const SUMME_RAUM_PEGEL: usize = SUMME_ECHO_RUECK + 5;
pub const SUMME_KLEBER: usize = SUMME_ECHO_RUECK + 6;

impl LockZiel {
    const ALLE: [LockZiel; 43] = {
        use LockZiel::*;
        [
            Lautst,
            Fx1,
            Fx2,
            Fx3,
            Start,
            Laenge,
            Attack,
            Sustain,
            Release,
            Frequenz,
            Resonanz,
            FilterHuelle,
            LfoTiefe,
            Drive,
            Bitcrush,
            Glide,
            KornPos,
            KornGroesse,
            KornDichte,
            KornStreuung,
            TonStart,
            TonZeit,
            TonKurve,
            SchleifeStart,
            SchleifeLaenge,
            SchleifeBlende,
            ZufallTon,
            ZufallLautst,
            ZufallStart,
            ZufallFilter,
            Pan,
            Echo,
            Summe1,
            Summe2,
            Summe3,
            Summe4,
            EchoRueck,
            EchoFilter,
            RaumGroesse,
            RaumDaempfung,
            RaumVor,
            RaumPegel,
            Kleber,
        ]
    };

    pub fn aus_zahl(n: u8) -> Option<Self> {
        Self::ALLE.get(n as usize).copied()
    }

    /// Platz eines stehenden Spur-Werts (L2, B3): Effekt-Menge 0–2, PAN, ECHO-Anteil; `None` = Wert der Stimme.
    pub fn stehend(self) -> Option<usize> {
        match self {
            LockZiel::Fx1 => Some(0),
            LockZiel::Fx2 => Some(1),
            LockZiel::Fx3 => Some(2),
            LockZiel::Pan => Some(STEHEND_PAN),
            LockZiel::Echo => Some(STEHEND_ECHO),
            _ => None,
        }
    }

    /// Platz eines stehenden Summen-Werts (B4); `None` = kein Ziel der Summen-Bahn.
    pub fn summe(self) -> Option<usize> {
        match self {
            LockZiel::Summe1 => Some(0),
            LockZiel::Summe2 => Some(1),
            LockZiel::Summe3 => Some(2),
            LockZiel::Summe4 => Some(3),
            LockZiel::EchoRueck => Some(SUMME_ECHO_RUECK),
            LockZiel::EchoFilter => Some(SUMME_ECHO_FILTER),
            LockZiel::RaumGroesse => Some(SUMME_RAUM_GROESSE),
            LockZiel::RaumDaempfung => Some(SUMME_RAUM_DAEMPFUNG),
            LockZiel::RaumVor => Some(SUMME_RAUM_VOR),
            LockZiel::RaumPegel => Some(SUMME_RAUM_PEGEL),
            LockZiel::Kleber => Some(SUMME_KLEBER),
            _ => None,
        }
    }
}

/// Höchstens so viele weitere Locks je Step (die Oberfläche lässt nicht mehr zu); vorab angelegt, ohne Speicheranforderung.
pub const ZUSATZ_LOCKS: usize = 12;

/// Werte je Step (LOCK), `None` = folgt der Spur. Dazu bis zu `ZUSATZ_LOCKS` weitere Ziele (L1).
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Locks {
    pub filter: Option<u8>,
    pub decay: Option<u8>,
    pub hall: Option<u8>,
    ziele: [u8; ZUSATZ_LOCKS],
    werte: [f32; ZUSATZ_LOCKS],
    anzahl: u8,
}

impl Locks {
    /// Setzt einen weiteren Lock (ersetzt einen vorhandenen desselben Ziels); ist die Liste voll oder der Wert keine
    /// Zahl, bleibt er weg.
    pub fn setzen(&mut self, ziel: LockZiel, wert: f32) {
        self.setzen_nr(ziel as u8, wert);
    }

    /// Dasselbe mit der Nummer des Ziels (auch die Ziele ohne eigenen Namen, `ZIEL_STIMM` …); eine unbekannte Nummer
    /// bleibt weg.
    pub fn setzen_nr(&mut self, nr: u8, wert: f32) {
        if !wert.is_finite() || nr >= ZIELE {
            return;
        }
        let n = self.anzahl as usize;
        if let Some(i) = self.ziele[..n].iter().position(|&z| z == nr) {
            self.werte[i] = wert;
        } else if n < ZUSATZ_LOCKS {
            self.ziele[n] = nr;
            self.werte[n] = wert;
            self.anzahl += 1;
        }
    }

    /// Alle weiteren Locks mit ihrer Nummer, der Reihe nach.
    pub fn roh(&self) -> impl Iterator<Item = (u8, f32)> + '_ {
        let n = self.anzahl as usize;
        self.ziele[..n]
            .iter()
            .copied()
            .zip(self.werte[..n].iter().copied())
    }

    /// Die weiteren Locks der Reihe nach.
    pub fn zusatz(&self) -> impl Iterator<Item = (LockZiel, f32)> + '_ {
        let n = self.anzahl as usize;
        self.ziele[..n]
            .iter()
            .zip(&self.werte[..n])
            .filter_map(|(&z, &w)| LockZiel::aus_zahl(z).map(|z| (z, w)))
    }

    pub fn wert(&self, ziel: LockZiel) -> Option<f32> {
        self.zusatz().find(|&(z, _)| z == ziel).map(|(_, w)| w)
    }

    pub fn hat_zusatz(&self) -> bool {
        self.anzahl > 0
    }

    /// Trägt der Step einen stehenden Spur-Wert (Effekt-Menge, PAN, ECHO-Anteil)?
    pub fn hat_stehend(&self) -> bool {
        self.roh().any(|(n, _)| stehend_nr(n).is_some())
    }

    /// Ein leerer Step mit Locks (L3) auf den Ton, der gerade klingt: seine Werte ersetzen die der Stimme, die übrigen
    /// bleiben.
    pub fn ueberschreiben(&mut self, neu: &Locks) {
        self.filter = neu.filter.or(self.filter);
        self.decay = neu.decay.or(self.decay);
        self.hall = neu.hall.or(self.hall);
        for (z, w) in neu.zusatz() {
            self.setzen(z, w);
        }
    }
}

/// Art und Eckfrequenz des DJ-Filters bei Reglerwert `wert` (0–100); `None` = offen.
pub fn filter_ecke(wert: f32) -> Option<(bool, f32)> {
    let x = wert.clamp(0.0, 100.0) - FILTER_OFFEN;
    if x == 0.0 {
        return None;
    }
    let a = x.abs() / 50.0;
    Some(if x < 0.0 {
        (
            false,
            TIEFPASS_MAX_HZ * (TIEFPASS_MIN_HZ / TIEFPASS_MAX_HZ).powf(a),
        )
    } else {
        (
            true,
            HOCHPASS_MIN_HZ * (HOCHPASS_MAX_HZ / HOCHPASS_MIN_HZ).powf(a),
        )
    })
}

/// Ausklingzeit bis −60 dB in Sekunden bei Reglerwert `wert`; `None` = natürlich (100).
pub fn decay_t60(wert: f32) -> Option<f32> {
    let w = wert.clamp(0.0, 100.0);
    if w >= DECAY_NATUERLICH {
        return None;
    }
    // 0 → 50 ms (nur der Anschlag), 99 → knapp 6 s; dazwischen gleichmäßig auf der Zeit-Log-Skala.
    Some(0.05 * (6.0f32 / 0.05).powf(w / 100.0))
}

/// Anteil, mit dem eine Spur in den Hall geht (0–1), bei Reglerwert `wert`. Quadratisch, damit die kleinen
/// Werte fein bleiben.
pub fn hall_anteil(wert: f32) -> f32 {
    let x = wert.clamp(0.0, 100.0) / 100.0;
    x * x
}

/// Zustandsvariablen-Filter (TPT/„trapezförmig“), stereo. Stabil auch bei schnellen Reglerbewegungen.
#[derive(Debug, Clone, Copy, Default)]
pub struct Filter {
    ic1: [f32; 2],
    ic2: [f32; 2],
}

impl Filter {
    pub fn leeren(&mut self) {
        *self = Self::default();
    }

    /// Filtert verschachtelte Stereo-Frames an Ort und Stelle.
    pub fn rechnen(&mut self, daten: &mut [f32], hochpass: bool, hz: f32, rate: f32) {
        let k = Koef::neu(hz, rate);
        for frame in daten.as_chunks_mut::<2>().0 {
            *frame = self.frame(*frame, &k, hochpass);
        }
    }

    /// Ein Stereo-Frame mit vorab gerechneten Koeffizienten (für Effekte, die je Sample filtern).
    #[inline]
    pub fn frame(&mut self, x: [f32; 2], k: &Koef, hochpass: bool) -> [f32; 2] {
        let mut y = [0.0; 2];
        for kanal in 0..2 {
            let v0 = x[kanal];
            let v3 = v0 - self.ic2[kanal];
            let v1 = k.a1 * self.ic1[kanal] + k.a2 * v3;
            let v2 = self.ic2[kanal] + k.a2 * self.ic1[kanal] + k.a3 * v3;
            self.ic1[kanal] = 2.0 * v1 - self.ic1[kanal];
            self.ic2[kanal] = 2.0 * v2 - self.ic2[kanal];
            y[kanal] = if hochpass { v0 - k.k * v1 - v2 } else { v2 };
        }
        y
    }

    /// Ein Stereo-Frame des FORMEN-Filters (Lauf 9, T10): Tiefpass, Hochpass oder Bandpass mit eigener Güte.
    #[inline]
    pub fn frame_typ(&mut self, x: [f32; 2], k: &Koef, typ: crate::formen::FilterTyp) -> [f32; 2] {
        let mut y = [0.0; 2];
        for kanal in 0..2 {
            let v0 = x[kanal];
            let v3 = v0 - self.ic2[kanal];
            let v1 = k.a1 * self.ic1[kanal] + k.a2 * v3;
            let v2 = self.ic2[kanal] + k.a2 * self.ic1[kanal] + k.a3 * v3;
            self.ic1[kanal] = 2.0 * v1 - self.ic1[kanal];
            self.ic2[kanal] = 2.0 * v2 - self.ic2[kanal];
            y[kanal] = match typ {
                crate::formen::FilterTyp::Tiefpass => v2,
                crate::formen::FilterTyp::Hochpass => v0 - k.k * v1 - v2,
                // Bandpass mit gleicher Spitze (k·v1): bei jeder Güte 0 dB in der Mitte.
                crate::formen::FilterTyp::Bandpass => k.k * v1,
            };
        }
        y
    }
}

/// Koeffizienten des Zustandsvariablen-Filters für eine Eckfrequenz.
#[derive(Debug, Clone, Copy)]
pub struct Koef {
    a1: f32,
    a2: f32,
    a3: f32,
    k: f32,
}

impl Koef {
    pub fn neu(hz: f32, rate: f32) -> Self {
        Self::mit_guete(hz, rate, GUETE)
    }

    /// Mit eigener Güte (FORMEN-Filter, RESONANZ).
    pub fn mit_guete(hz: f32, rate: f32, guete: f32) -> Self {
        let hz = hz.clamp(10.0, rate * 0.45);
        let g = (PI * hz / rate).tan();
        let k = 1.0 / guete.max(0.1);
        let a1 = 1.0 / (1.0 + g * (g + k));
        let a2 = g * a1;
        Self {
            a1,
            a2,
            a3: g * a2,
            k,
        }
    }
}

// --- Hall: Schroeder/Moorer-Bauweise in der bekannten „Freeverb“-Abstimmung (gemeinfrei, Jezar 2000). ---------------

const KAMM_44K: [usize; 8] = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASS_44K: [usize; 4] = [556, 441, 341, 225];
const STEREO_VERSATZ: usize = 23;
/// Raumgröße (Rückkopplung der Kämme) und Dämpfung der Höhen in Grundstellung: ein mittelgroßer, eher warmer Raum.
const RUECKKOPPLUNG: f32 = 0.84;
const DAEMPFUNG: f32 = 0.25;
const EINGANG: f32 = 0.015;
// B6 (Effekt-Prüfung, Willi 2026-11-30): 6 dB mehr Raum (vorher 3,0) — REVERB 100 liegt jetzt etwa 6 dB unter dem
// Klang statt 12; wie bei B5/B7 gilt das auch für alte Projekte.
const AUSGANG: f32 = 6.0;
/// Längste VORVERZÖGERUNG (Regler 100).
pub const VOR_MAX_S: f32 = 0.2;
/// Mittlere Kammlänge der Freeverb-Abstimmung in Sekunden (1378 Frames bei 44,1 kHz) — für die Nachhallzeit.
const KAMM_MITTEL_S: f32 = 1378.0 / 44_100.0;

/// HALL in MASTER (Lauf 12, T5, Regel D12; Vorbild Hall-Seite der Elektron-Geräte: SIZE, DAMP, PRE, LEVEL), je 0–100.
/// Grundstellung = der Raum vor Lauf 12, bitgleich (`tests/raum_referenz.rs`): Jede Abbildung ist so gebaut, dass der
/// Grundwert genau die alte Konstante ergibt (Versatz 0 bzw. Faktor 1).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RaumWerte {
    pub groesse: f32,
    pub daempfung: f32,
    pub vor: f32,
    pub pegel: f32,
}

impl Default for RaumWerte {
    fn default() -> Self {
        Self {
            groesse: 50.0,
            daempfung: 30.0,
            vor: 0.0,
            pegel: 50.0,
        }
    }
}

impl RaumWerte {
    /// Rückkopplung der Kämme: 0,71 (GRÖSSE 0) … 0,84 (50) … 0,97 (100).
    pub fn rueckkopplung(&self) -> f32 {
        RUECKKOPPLUNG + (self.groesse.clamp(0.0, 100.0) - 50.0) * 0.0026
    }
    /// Dämpfung der Höhen im Kamm: 0 (hell) … 0,25 (30) … 0,83 (100).
    pub fn daempfung(&self) -> f32 {
        DAEMPFUNG * (self.daempfung.clamp(0.0, 100.0) / 30.0)
    }
    /// Ausgangspegel: stumm (0) … wie bisher (50) … doppelt (+6 dB, 100).
    pub fn ausgang(&self) -> f32 {
        AUSGANG * (self.pegel.clamp(0.0, 100.0) / 50.0)
    }
    /// VORVERZÖGERUNG in Sekunden (0 … 0,2 s).
    pub fn vor_s(&self) -> f32 {
        self.vor.clamp(0.0, 100.0) / 100.0 * VOR_MAX_S
    }
    /// Nachhallzeit bis −60 dB in Sekunden (tiefe Frequenzen; Höhen klingen mit DÄMPFUNG kürzer).
    pub fn nachhall_s(&self) -> f32 {
        3.0 * KAMM_MITTEL_S / -self.rueckkopplung().log10()
    }
}

#[derive(Debug)]
struct Kamm {
    puffer: Vec<f32>,
    i: usize,
    tief: f32,
}

impl Kamm {
    fn neu(n: usize) -> Self {
        Self {
            puffer: vec![0.0; n.max(1)],
            i: 0,
            tief: 0.0,
        }
    }
    #[inline]
    fn rechnen(&mut self, x: f32, rueck: f32, daempfung: f32) -> f32 {
        let y = self.puffer[self.i];
        self.tief = y * (1.0 - daempfung) + self.tief * daempfung;
        let neu = x + self.tief * rueck;
        // Sehr kleine Werte auf 0: verhindert subnormale Zahlen (langsam auf manchen Prozessoren).
        self.puffer[self.i] = if neu.abs() < 1e-20 { 0.0 } else { neu };
        self.i = (self.i + 1) % self.puffer.len();
        y
    }
}

#[derive(Debug)]
struct Allpass {
    puffer: Vec<f32>,
    i: usize,
}

impl Allpass {
    fn neu(n: usize) -> Self {
        Self {
            puffer: vec![0.0; n.max(1)],
            i: 0,
        }
    }
    #[inline]
    fn rechnen(&mut self, x: f32) -> f32 {
        let b = self.puffer[self.i];
        let neu = x + b * 0.5;
        self.puffer[self.i] = if neu.abs() < 1e-20 { 0.0 } else { neu };
        self.i = (self.i + 1) % self.puffer.len();
        b - x
    }
}

/// Der gemeinsame Hallraum. Bekommt die Summe der Hall-Anteile und addiert seinen Nachhall in den Ausgang.
#[derive(Debug)]
pub struct Hall {
    kaemme: [Vec<Kamm>; 2],
    allpaesse: [Vec<Allpass>; 2],
    /// Frames ohne Eingang; nach genug Stille wird der Raum nicht mehr gerechnet (er ist dann leer).
    stille: u64,
    stille_grenze: u64,
    /// Lauf 12, T5: Werte und was daraus folgt (Rückkopplung, Dämpfung, Ausgang, Vorverzögerung in Frames).
    werte: RaumWerte,
    rueck: f32,
    daempfung: f32,
    ausgang: f32,
    vor_frames: usize,
    /// VORVERZÖGERUNG: Ringpuffer für den (Mono-)Eingang, vorab in voller Länge (0,2 s) angelegt.
    vor_puffer: Vec<f32>,
    vor_i: usize,
}

impl Hall {
    pub fn neu(rate: u32) -> Self {
        let s = rate as f32 / 44_100.0;
        let n = |x: usize| ((x as f32 * s).round() as usize).max(1);
        let kaemme =
            [0, STEREO_VERSATZ].map(|v| KAMM_44K.iter().map(|&k| Kamm::neu(n(k + v))).collect());
        let allpaesse = [0, STEREO_VERSATZ].map(|v| {
            ALLPASS_44K
                .iter()
                .map(|&a| Allpass::neu(n(a + v)))
                .collect()
        });
        let w = RaumWerte::default();
        Self {
            kaemme,
            allpaesse,
            // Nach 12 s ohne Eingang ist der Nachhall längst unter jeder Hörbarkeit; die Grenze wächst mit GRÖSSE
            // (`einstellen`).
            stille: u64::MAX / 2,
            stille_grenze: 12 * rate as u64,
            werte: w,
            rueck: w.rueckkopplung(),
            daempfung: w.daempfung(),
            ausgang: w.ausgang(),
            vor_frames: 0,
            vor_puffer: vec![0.0; (VOR_MAX_S * rate as f32) as usize + 2],
            vor_i: 0,
        }
    }

    /// HALL-Werte setzen (Lauf 12, T5). Im Audio-Thread erlaubt: rechnet nur Zahlen, fordert nichts an. Die Stille-Grenze
    /// folgt der Nachhallzeit (mindestens 12 s wie bisher, sonst 6 × bis −60 dB, damit ein langer Raum nicht abreißt).
    pub fn einstellen(&mut self, w: RaumWerte, rate: u32) {
        let war_leer = self.leer();
        self.werte = w;
        self.rueck = w.rueckkopplung();
        self.daempfung = w.daempfung();
        self.ausgang = w.ausgang();
        self.vor_frames = ((w.vor_s() * rate as f32) as usize).min(self.vor_puffer.len() - 1);
        let grenze = (6.0 * w.nachhall_s() + w.vor_s()).max(12.0);
        self.stille_grenze = (grenze * rate as f32) as u64;
        // Kürzere Grenze, schon überschritten: jetzt leeren (Gegenprüfung Lauf 12, Befund 6).
        if !war_leer && self.leer() {
            self.leeren();
        }
    }

    pub fn werte(&self) -> RaumWerte {
        self.werte
    }

    /// Ist der Raum leer (seit langem kein Eingang)? Dann ändert `rechnen` nichts am Ausgang.
    pub fn leer(&self) -> bool {
        self.stille >= self.stille_grenze
    }

    pub fn leeren(&mut self) {
        for k in self.kaemme.iter_mut().flatten() {
            k.puffer.fill(0.0);
            k.tief = 0.0;
        }
        for a in self.allpaesse.iter_mut().flatten() {
            a.puffer.fill(0.0);
        }
        self.vor_puffer.fill(0.0);
        self.vor_i = 0;
        self.stille = self.stille_grenze;
    }

    /// `eingang`: Stereo-Frames (verschachtelt) der Hall-Anteile; der Nachhall wird zu `out` addiert.
    /// Die Stille wird je Frame gezählt und der Raum genau am Grenz-Frame geleert (Lauf 7, T1: vorher je Block —
    /// dann hing der Klang davon ab, wo ein Block endet).
    pub fn rechnen(&mut self, eingang: &[f32], out: &mut [f32]) {
        let frames = eingang.len().min(out.len()) / 2;
        if self.leer() && eingang[..frames * 2].iter().all(|&x| x == 0.0) {
            return;
        }
        for f in 0..frames {
            if eingang[f * 2] != 0.0 || eingang[f * 2 + 1] != 0.0 {
                self.stille = 0;
            } else if self.leer() {
                continue;
            } else {
                self.stille += 1;
                if self.leer() {
                    self.leeren();
                    continue;
                }
            }
            let mut x = (eingang[f * 2] + eingang[f * 2 + 1]) * EINGANG;
            // VORVERZÖGERUNG: immer mitschreiben (sonst lag nach AUS → wieder an alter Eingang im Puffer, Gegenprüfung
            // Befund 7), gelesen nur bei > 0 — in Grundstellung bleibt `x` unverändert (bitgleich).
            let n = self.vor_puffer.len();
            self.vor_puffer[self.vor_i] = x;
            if self.vor_frames > 0 {
                x = self.vor_puffer[(self.vor_i + n - self.vor_frames) % n];
            }
            self.vor_i = (self.vor_i + 1) % n;
            for kanal in 0..2 {
                let mut y = 0.0;
                for k in self.kaemme[kanal].iter_mut() {
                    y += k.rechnen(x, self.rueck, self.daempfung);
                }
                for a in self.allpaesse[kanal].iter_mut() {
                    y = a.rechnen(y);
                }
                out[f * 2 + kanal] += y * self.ausgang / 8.0;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f32 = 48_000.0;

    fn sinus(hz: f32, frames: usize) -> Vec<f32> {
        (0..frames)
            .flat_map(|i| {
                let s = (i as f32 * hz * 2.0 * PI / RATE).sin();
                [s, s]
            })
            .collect()
    }

    fn pegel_nach_filter(wert: f32, hz: f32) -> f32 {
        let mut d = sinus(hz, 9600);
        if let Some((hoch, ecke)) = filter_ecke(wert) {
            Filter::default().rechnen(&mut d, hoch, ecke, RATE);
        }
        // Einschwingen überspringen.
        d[4800..].iter().fold(0.0f32, |a, &b| a.max(b.abs()))
    }

    #[test]
    fn dj_filter_mitte_offen_links_dumpf_rechts_duenn() {
        assert_eq!(filter_ecke(50.0), None);
        // Tiefpass: tiefe Töne bleiben, hohe verschwinden, je weiter links desto stärker.
        assert!(pegel_nach_filter(10.0, 100.0) > 0.7);
        assert!(pegel_nach_filter(10.0, 5000.0) < 0.05);
        assert!(pegel_nach_filter(30.0, 5000.0) > pegel_nach_filter(10.0, 5000.0));
        // Hochpass: umgekehrt.
        assert!(pegel_nach_filter(90.0, 8000.0) > 0.7);
        assert!(pegel_nach_filter(90.0, 100.0) < 0.05);
        // Knapp neben der Mitte hört man kaum etwas.
        assert!(pegel_nach_filter(49.0, 1000.0) > 0.95);
        assert!(pegel_nach_filter(51.0, 1000.0) > 0.95);
    }

    #[test]
    fn decay_von_50_ms_bis_fast_6_s_und_100_ist_natuerlich() {
        assert_eq!(decay_t60(100.0), None);
        assert!((decay_t60(0.0).unwrap() - 0.05).abs() < 1e-6);
        assert!(decay_t60(99.0).unwrap() > 5.0);
        assert!(decay_t60(40.0).unwrap() < decay_t60(60.0).unwrap());
    }

    #[test]
    fn hall_klingt_nach_und_wird_wieder_leer() {
        let mut h = Hall::neu(48_000);
        assert!(h.leer());
        let mut ein = vec![0.0f32; 512 * 2];
        ein[0] = 1.0;
        ein[1] = 1.0;
        let mut out = vec![0.0f32; 512 * 2];
        h.rechnen(&ein, &mut out);
        // Nach 0,5 s klingt der Raum noch.
        let still = vec![0.0f32; 512 * 2];
        let mut spaeter = vec![0.0f32; 512 * 2];
        for _ in 0..47 {
            spaeter.fill(0.0);
            h.rechnen(&still, &mut spaeter);
        }
        assert!(
            spaeter.iter().any(|x| x.abs() > 1e-5),
            "Nachhall nach 0,5 s"
        );
        assert!(!h.leer());
        for _ in 0..(13 * 48_000 / 512) {
            spaeter.fill(0.0);
            h.rechnen(&still, &mut spaeter);
        }
        assert!(h.leer());
        assert!(spaeter.iter().all(|&x| x == 0.0));
    }

    /// Energie des Nachhalls eines Impulses in `[von, bis)` Sekunden.
    fn nachhall(w: RaumWerte, von: f32, bis: f32) -> f32 {
        let mut h = Hall::neu(48_000);
        h.einstellen(w, 48_000);
        let mut ein = vec![0.0f32; 480 * 2];
        ein[0] = 1.0;
        ein[1] = 1.0;
        let still = vec![0.0f32; 480 * 2];
        let mut e = 0.0;
        for b in 0..(bis * 100.0) as usize {
            let mut out = vec![0.0f32; 480 * 2];
            h.rechnen(if b == 0 { &ein } else { &still }, &mut out);
            if b as f32 / 100.0 >= von {
                e += out.iter().map(|x| x * x).sum::<f32>();
            }
        }
        e
    }

    #[test]
    fn hall_groesse_daempfung_vorverzoegerung_und_pegel_wirken() {
        let g = RaumWerte::default();
        assert_eq!(g.rueckkopplung(), RUECKKOPPLUNG);
        assert_eq!(g.daempfung(), DAEMPFUNG);
        assert_eq!(g.ausgang(), AUSGANG);
        assert!((g.nachhall_s() - 1.24).abs() < 0.02, "{}", g.nachhall_s());
        // GRÖSSE: mehr Nachhall nach 1 s
        let gross = RaumWerte { groesse: 90.0, ..g };
        let klein = RaumWerte { groesse: 10.0, ..g };
        assert!(nachhall(gross, 1.0, 2.0) > 10.0 * nachhall(g, 1.0, 2.0));
        assert!(nachhall(klein, 1.0, 2.0) < 0.1 * nachhall(g, 1.0, 2.0));
        // DÄMPFUNG: mehr Dämpfung = weniger Energie (die Höhen klingen schneller ab)
        assert!(
            nachhall(
                RaumWerte {
                    daempfung: 90.0,
                    ..g
                },
                0.2,
                1.0
            ) < nachhall(g, 0.2, 1.0)
        );
        // VORVERZÖGERUNG 100 = 0,2 s: in den ersten 0,15 s still
        assert_eq!(nachhall(RaumWerte { vor: 100.0, ..g }, 0.0, 0.15), 0.0);
        assert!(nachhall(g, 0.0, 0.15) > 0.0);
        // PEGEL: 0 stumm, 100 = +6 dB (vierfache Energie)
        assert_eq!(nachhall(RaumWerte { pegel: 0.0, ..g }, 0.0, 1.0), 0.0);
        let laut = nachhall(RaumWerte { pegel: 100.0, ..g }, 0.0, 1.0) / nachhall(g, 0.0, 1.0);
        assert!((laut - 4.0).abs() < 0.01, "{laut}");
    }

    #[test]
    fn grundstellung_haelt_die_alte_stille_grenze_und_kuerzere_grenze_leert() {
        // Gegenprüfung Befund 12: Grundstellung = 12 s wie vor Lauf 12
        let mut h = Hall::neu(48_000);
        h.einstellen(RaumWerte::default(), 48_000);
        assert_eq!(h.stille_grenze, 12 * 48_000);
        // Befund 6: großer Raum klingt, nach 13 s Stille kleiner Raum → sofort leer und wirklich geleert
        h.einstellen(
            RaumWerte {
                groesse: 100.0,
                ..Default::default()
            },
            48_000,
        );
        let mut ein = vec![0.0f32; 480 * 2];
        ein[0] = 1.0;
        let mut out = vec![0.0f32; 480 * 2];
        h.rechnen(&ein, &mut out);
        let still = vec![0.0f32; 480 * 2];
        for _ in 0..1300 {
            out.fill(0.0);
            h.rechnen(&still, &mut out);
        }
        assert!(!h.leer());
        h.einstellen(RaumWerte::default(), 48_000);
        assert!(h.leer());
        assert!(
            h.kaemme
                .iter()
                .flatten()
                .all(|k| k.puffer.iter().all(|&x| x == 0.0))
        );
    }

    #[test]
    fn grosser_hall_reisst_nicht_ab_und_wird_trotzdem_leer() {
        let mut h = Hall::neu(48_000);
        h.einstellen(
            RaumWerte {
                groesse: 100.0,
                ..Default::default()
            },
            48_000,
        );
        assert!(h.werte().nachhall_s() > 6.0);
        assert!(h.stille_grenze > 12 * 48_000);
    }

    #[test]
    fn hall_anteil_ist_null_bei_null() {
        assert_eq!(hall_anteil(0.0), 0.0);
        assert_eq!(hall_anteil(100.0), 1.0);
        assert!(hall_anteil(25.0) < 0.1);
    }
}
