//! Spur-Effekte (Lauf 5, K1): Presets nach Ergebnis aus `assets/effekte.json` (eine Quelle für Motor und
//! Oberfläche), je Spur bis zu drei Plätze mit eigener Menge (0–1). Bausteine: EQ (3 Bänder), Kompressor, Chorus,
//! Bitcrusher, Verzerrung, Vinyl, Pumpen; Hall und Echo sind Anteile an den gemeinsamen Räumen (Sends wie bei
//! Elektron). Menge 0 = wirkt nicht, 1 = Werte aus 019.
//!
//! Läuft im Audio-Thread: Jeder Platz hat seinen Zustand vorab angelegt (Verzögerungsleitungen in fester Länge).

use std::f32::consts::PI;

use serde::Deserialize;

use crate::formung::{Filter, Koef};
use crate::pedale::{self, Pedal};

const JSON: &str = include_str!("../../assets/effekte.json");

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(tag = "art", rename_all = "lowercase")]
pub enum Baustein {
    /// Gewinne in dB: Bässe (Kuhschwanz ~250 Hz), Mitten (Glocke 1 kHz), Höhen (Kuhschwanz ~3 kHz).
    Eq {
        bass: f32,
        mitte: f32,
        hoehe: f32,
    },
    /// Stärke 0–1 → Schwelle −3 dB − Stärke × 30 dB, Verhältnis 1,5 + Stärke × 8,5 (019).
    Kompressor {
        staerke: f32,
        zupacken_ms: f32,
        loslassen_ms: f32,
    },
    Chorus {
        anteil: f32,
        hz: f32,
        tiefe: f32,
    },
    Crush {
        anteil: f32,
        bits: f32,
    },
    Zerren {
        staerke: f32,
        mischung: f32,
        tiefpass_hz: f32,
    },
    Vinyl {
        anteil: f32,
        knistern: f32,
        tiefpass_hz: f32,
        leiern: f32,
    },
    /// Pumpen ohne Sidechain auf dem Zählzeit-Raster (019, Fall „ohne Kick“): Absenken in 18 ms, Erholen über
    /// `erholung` × Lücke bis zum nächsten Schlag, beide Hälften als angehobene Kosinuskurve.
    Pumpen {
        tiefe: f32,
        erholung: f32,
    },
    Hall {
        anteil: f32,
    },
    Echo {
        anteil: f32,
    },
    /// MASTER · LAUTER (Lauf 9, T12): Anheben um `gewinn_db`, weich begrenzt unter Vollaussteuerung (−0,4 dBFS).
    Lauter {
        gewinn_db: f32,
    },
    /// MASTER · MAXIMIZER (Willi 2026-10-26, Vorbild Mastering-Limiter wie Waves L2 / Ozone Maximizer): hebt um
    /// `gewinn_db` × Menge an und hält die Spitzen mit 1,5 ms Vorausschau unter `decke_db` — die Verstärkung sinkt, bevor
    /// eine Spitze kommt, statt sie abzuschneiden; danach steigt sie in `loslassen_ms` wieder. Verzögert die Summe um
    /// die Vorausschau.
    Maximizer {
        gewinn_db: f32,
        decke_db: f32,
        loslassen_ms: f32,
    },
    /// Lauf 12, T7 (B37, Regel F18/F19): Mitte/Seite — die Seite über `bass_hz` wird um `breite` (× Menge) lauter, die
    /// Seite darunter mit der Menge in die Mitte geholt (Bass und Kick bleiben mittig). BREITER = beides, BASS MONO =
    /// nur das Zweite (`breite` 0). Ein Mono-Signal bleibt unverändert.
    Stereo {
        breite: f32,
        bass_hz: f32,
    },
    /// Lauf 12, T7/T8: Bandsättigung (TAPE) — weiche Sättigung mit Pegelausgleich wie FORMEN · DRIVE, Vorverstärkung
    /// 1 … 1 + 2 × `antrieb` × Menge, dazu mit der Menge die Höhenabsenkung des Bands (Tiefpass `tiefpass_hz`).
    Band {
        antrieb: f32,
        tiefpass_hz: f32,
    },
    /// Lauf 12, T7: LUFT — Höhenregal bei `hz` um `db` × Menge.
    Luft {
        db: f32,
        hz: f32,
    },
    /// Lauf 12, T8 (B36, Regel G20) — SCHWEBEN: Phaser, sechs Allpass-Stufen, Ecke wandert mit `hz` zwischen 300 Hz
    /// und 300 Hz × 2^(3,3 × `tiefe`), Rückkopplung `rueck`; Menge = Mischung (bis halb nass).
    Phaser {
        hz: f32,
        tiefe: f32,
        rueck: f32,
    },
    /// JET: Flanger, Verzögerung 1 … 1 + `tiefe_ms` ms im Takt von `hz`, Rückkopplung `rueck`.
    Flanger {
        hz: f32,
        tiefe_ms: f32,
        rueck: f32,
    },
    /// ZERHACKT: Gate im Sechzehntel-Takt — an in der ersten Hälfte jedes Sechzehntels, sonst um `tiefe` × Menge leiser
    /// (Flanken 1,5 ms). Folgt dem Tempo; gestoppt offen.
    Gate {
        tiefe: f32,
    },
    /// WANDERN: Auto-Pan im Takt, ein Durchlauf links → rechts → links in `takte` Takten der TAKTART; Menge =
    /// Ausschlag. Gestoppt Mitte (wie ZERHACKT gestoppt offen ist).
    Wandern {
        takte: f32,
    },
    /// TELEFON: Bandpass um `hz` (Güte `guete`) und etwas Zerren; Menge = Mischung.
    Bandpass {
        hz: f32,
        guete: f32,
        zerren: f32,
    },
    /// RÜCKWÄRTS-HALL: Hall der Spur, abschnittweise umgedreht und einen halben Takt (8 Sechzehntel) später gespielt —
    /// er schwillt bis zum Schlag einen halben Takt danach an (bei Snare auf 2 und 4: bis zur nächsten Snare). Braucht
    /// den Puffer der Spur (`RueckHall`); `anteil` × Menge = Pegel.
    Rueckhall {
        anteil: f32,
    },
    /// Lauf 16 (B34, Regel 12) — ENTZISCHEN (De-Esser): teilt bei `hz` in tief und hoch (Ein-Pol, tief + hoch = Eingang)
    /// und senkt nur den hohen Teil, solange sein Anteil am Gesamtpegel über `anteil_db` liegt (Zischlaut; Hüllkurven
    /// 1 ms / 60 ms) — unabhängig davon, wie laut aufgenommen wurde —, um bis zu `tiefe_db` × Menge.
    Entzischen {
        anteil_db: f32,
        hz: f32,
        tiefe_db: f32,
    },
    /// Lauf 17 (B46, Regeln 1–10) — KORRIGIEREN, HARMONIE, VOCODER: Stimm-Effekte der Vocals-Spur. Sie rechnen nicht im
    /// Bus der Spur, sondern in der Stimme des Takes (`stimmfx.rs`), die den Take dort vorauslesen kann — so verschieben
    /// sie die Stimme nicht in der Zeit (Regel 12). Der Platz liefert nur seine Menge.
    Korrigieren {},
    Harmonie {},
    Vocoder {},
    /// Die Pedale (F11, Willi 2026-11-27; `pedale.rs`, `fuzz.rs`): OCTAVE FUZZ, Ringmodulator, Hüllkurven-Filter, harte
    /// Verzerrung, Einblenden. Menge = MIX; die drei Regler jedes Pedals stehen am Platz (`Platz::pedale`), weil jede
    /// Spur, die Drums zusammen und die Summe eigene haben.
    Fuzz {},
    Ring {},
    Huellfilter {},
    Hart {},
    Schwell {},
}

/// Lauf 12, T8: Puffer für RÜCKWÄRTS-HALL je Spur — ein kleiner Mono-Hall (vier Kämme, zwei Allpässe) und zwei Hälften
/// von höchstens `RUECK_MAX_S` zum Umdrehen. Vorab angelegt (Motor `neu`), nie im Audio-Thread.
pub const RUECK_MAX_S: f32 = 1.5;
#[derive(Debug)]
pub struct RueckHall {
    kaemme: [(Vec<f32>, usize, f32); 4],
    allpaesse: [(Vec<f32>, usize); 2],
    /// Die gerade beschriebene Hälfte (0/1), Schreibstelle, Länge eines Abschnitts in Frames.
    puffer: [Vec<f32>; 2],
    schreib: usize,
    i: usize,
    laenge: usize,
    /// Abschnitt im Takt (Nummer), gestoppt eigener Zähler.
    abschnitt: i64,
    still: u64,
    rate: u32,
}

impl RueckHall {
    pub fn neu(rate: u32) -> Self {
        let s = rate as f32 / 44_100.0;
        let n = |x: f32| ((x * s) as usize).max(1);
        let kap = (RUECK_MAX_S * rate as f32) as usize + 1;
        Self {
            kaemme: [1116.0, 1277.0, 1422.0, 1557.0].map(|k| (vec![0.0; n(k)], 0, 0.0)),
            allpaesse: [556.0, 341.0].map(|a| (vec![0.0; n(a)], 0)),
            puffer: [vec![0.0; kap], vec![0.0; kap]],
            schreib: 0,
            i: 0,
            laenge: 1,
            abschnitt: i64::MIN,
            still: u64::MAX / 2,
            rate,
        }
    }

    pub fn leeren(&mut self) {
        for k in self.kaemme.iter_mut() {
            k.0.fill(0.0);
            k.2 = 0.0;
        }
        for a in self.allpaesse.iter_mut() {
            a.0.fill(0.0);
        }
        for p in self.puffer.iter_mut() {
            p.fill(0.0);
        }
        self.i = 0;
        self.abschnitt = i64::MIN;
        self.still = u64::MAX / 2;
    }

    #[inline]
    fn hall(&mut self, x: f32) -> f32 {
        let mut y = 0.0;
        for (p, i, tief) in self.kaemme.iter_mut() {
            let v = p[*i];
            *tief = v * 0.7 + *tief * 0.3;
            let neu = x + *tief * 0.86;
            p[*i] = if neu.abs() < 1e-20 { 0.0 } else { neu };
            *i = (*i + 1) % p.len();
            y += v;
        }
        for (p, i) in self.allpaesse.iter_mut() {
            let b = p[*i];
            let neu = y + b * 0.5;
            p[*i] = if neu.abs() < 1e-20 { 0.0 } else { neu };
            *i = (*i + 1) % p.len();
            y = b - y;
        }
        // Dauerton: vier Kämme mit Rückkopplung 0,86 verstärken ~7-fach — 0,12 bringt das auf ~0,85 (Klang-Gate:
        // ein gehaltener Ton übersteuert nicht), ein Schlag hallt dann rund −18 dB unter seiner Spitze.
        y * 0.12
    }

    /// Rechnet einen Abschnitt: Eingang in den Hall, Hall in die beschriebene Hälfte, die andere rückwärts dazu.
    fn rechnen(&mut self, d: &mut [f32], pegel: f32, takt: Takt) {
        let fjs = takt.frames_je_step.max(1.0);
        let kap = self.puffer[0].len() - 1;
        // Halber Takt der TAKTART (4/4: 8, 3/4 und 6/8: 6 Sechzehntel), so lange der Puffer reicht (bei sehr langsamem
        // Tempo ein Viertel davon).
        let mut steps = (takt.takt_steps / 2.0).max(1.0);
        while steps > 1.0 && steps * fjs > kap as f64 {
            steps /= 2.0;
        }
        let laenge = ((steps * fjs) as usize).clamp(1, kap);
        for (f, frame) in d.as_chunks_mut::<2>().0.iter_mut().enumerate() {
            // Abschnitt aus der Lage im Takt (läuft) bzw. aus dem eigenen Zähler (gestoppt).
            let (nr, stelle) = if takt.laeuft {
                let pos = takt.pos_bei(f as u64) / steps;
                (
                    pos.floor() as i64,
                    ((pos.fract() * laenge as f64) as usize).min(laenge - 1),
                )
            } else {
                let i = self.i + 1;
                if i >= self.laenge || laenge != self.laenge {
                    (self.abschnitt.wrapping_add(1), 0)
                } else {
                    (self.abschnitt, i)
                }
            };
            // Neuer Abschnitt auch, wenn sich seine Länge ändert (Tempo mitten im Abschnitt; Gegenprüfung, Befund 1:
            // langsamer → `stelle` hinter dem Ende der gelesenen Hälfte → Absturz im Audio-Thread).
            if nr != self.abschnitt || laenge != self.laenge {
                // Neuer Abschnitt: die beschriebene Hälfte wird zur gelesenen, die andere neu beschrieben.
                self.schreib ^= 1;
                let alte = self.laenge;
                self.puffer[self.schreib][..alte.max(laenge).min(kap)].fill(0.0);
                self.abschnitt = nr;
                self.laenge = laenge;
            }
            self.i = stelle;
            let x = 0.5 * (frame[0] + frame[1]);
            if x != 0.0 {
                self.still = 0;
            } else {
                self.still = self.still.saturating_add(1);
            }
            let h = if self.still < 8 * self.rate as u64 {
                self.hall(x)
            } else {
                0.0
            };
            self.puffer[self.schreib][stelle] = h;
            let lesen = self.puffer[self.schreib ^ 1]
                [self.laenge - 1 - stelle.min(self.laenge - 1)]
                * pegel;
            frame[0] += lesen;
            frame[1] += lesen;
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Preset {
    pub name: String,
    pub ziel: Vec<String>,
    pub kette: Vec<Baustein>,
}

#[derive(Deserialize)]
struct Datei {
    presets: Vec<Preset>,
    /// MASTER (Lauf 9, T12): Summen-Effekte nach Ergebnis.
    #[serde(default)]
    master: Vec<Preset>,
}

/// Alle Spur-Presets. Die Datei ist eingebettet; ist sie kaputt, ist das ein Programmierfehler (Test
/// `presets_sind_lesbar` fängt ihn vor jedem Bau).
pub fn presets() -> Vec<Preset> {
    serde_json::from_str::<Datei>(JSON)
        .map(|d| d.presets)
        .unwrap_or_default()
}

/// Je Pedal die Nummer des Presets, das nur aus seinem Baustein besteht (für die Pedale auf allen Drums zusammen);
/// `None`, wenn die Datei keins hat.
pub fn pedal_presets(liste: &[Preset]) -> [Option<usize>; pedale::PEDALE] {
    let baustein = |p: Pedal| match p {
        Pedal::Fuzz => Baustein::Fuzz {},
        Pedal::Ring => Baustein::Ring {},
        Pedal::Huellfilter => Baustein::Huellfilter {},
        Pedal::Hart => Baustein::Hart {},
        Pedal::Schwell => Baustein::Schwell {},
    };
    Pedal::ALLE.map(|p| liste.iter().position(|x| x.kette == [baustein(p)]))
}

/// Die MASTER-Presets (Summen-Effekte, Lauf 9, T12) aus derselben Datei.
pub fn master_presets() -> Vec<Preset> {
    serde_json::from_str::<Datei>(JSON)
        .map(|d| d.master)
        .unwrap_or_default()
}

/// MASTER: höchstens so viele Summen-Effekte zugleich.
pub const MASTER_PLAETZE: usize = 4;
/// Grenze des LAUTER-Begrenzers (−0,4 dBFS).
pub const LAUTER_GRENZE: f32 = 0.955;

/// Höchstens so viele Bausteine je Preset (die Datei hat höchstens drei).
pub const BAUSTEINE: usize = 3;
pub const PLAETZE: usize = 3;

// --- Biquad (RBJ-Kochbuch) für den EQ --------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, Default)]
struct Biquad {
    b: [f32; 3],
    a: [f32; 2],
    z: [[f32; 2]; 2],
}

impl Biquad {
    fn setzen(&mut self, art: u8, hz: f32, db: f32, rate: f32) {
        let a_ = 10f32.powf(db / 40.0);
        let w = 2.0 * PI * hz / rate;
        let (sw, cw) = w.sin_cos();
        let (b0, b1, b2, a0, a1, a2);
        if art == 1 {
            // Glocke, Q 0,7
            let alpha = sw / (2.0 * 0.7);
            b0 = 1.0 + alpha * a_;
            b1 = -2.0 * cw;
            b2 = 1.0 - alpha * a_;
            a0 = 1.0 + alpha / a_;
            a1 = -2.0 * cw;
            a2 = 1.0 - alpha / a_;
        } else {
            // Kuhschwanz (0 tief, 2 hoch), Steilheit 1
            let alpha = sw / 2.0 * std::f32::consts::SQRT_2;
            let s = 2.0 * a_.sqrt() * alpha;
            let k = if art == 0 { 1.0 } else { -1.0 };
            b0 = a_ * ((a_ + 1.0) - k * (a_ - 1.0) * cw + s);
            b1 = 2.0 * k * a_ * ((a_ - 1.0) - k * (a_ + 1.0) * cw);
            b2 = a_ * ((a_ + 1.0) - k * (a_ - 1.0) * cw - s);
            a0 = (a_ + 1.0) + k * (a_ - 1.0) * cw + s;
            a1 = -2.0 * k * ((a_ - 1.0) + k * (a_ + 1.0) * cw);
            a2 = (a_ + 1.0) + k * (a_ - 1.0) * cw - s;
        }
        self.b = [b0 / a0, b1 / a0, b2 / a0];
        self.a = [a1 / a0, a2 / a0];
    }

    #[inline]
    fn rechnen(&mut self, x: f32, k: usize) -> f32 {
        let z = &mut self.z[k];
        let y = self.b[0] * x + z[0];
        z[0] = self.b[1] * x - self.a[0] * y + z[1];
        z[1] = self.b[2] * x - self.a[1] * y;
        // Ausklingende Zustände auf 0 (Prüfbefund 8: sonst subnormale Zahlen für immer, Hall/Echo nie „leer“).
        for v in z.iter_mut() {
            if v.abs() < 1e-20 {
                *v = 0.0;
            }
        }
        y
    }
}

/// Verzögerungsleitung in fester Länge (stereo, verschachtelt).
#[derive(Debug)]
struct Leitung {
    puffer: Vec<f32>,
    i: usize,
}

impl Leitung {
    fn neu(frames: usize) -> Self {
        Self {
            puffer: vec![0.0; frames.max(4) * 2],
            i: 0,
        }
    }
    fn laenge(&self) -> usize {
        self.puffer.len() / 2
    }
    fn schreiben(&mut self, l: f32, r: f32) {
        self.puffer[self.i * 2] = l;
        self.puffer[self.i * 2 + 1] = r;
        self.i = (self.i + 1) % self.laenge();
    }
    /// Wert vor `d` Frames (gebrochen, linear), Kanal `k`.
    fn lesen(&self, d: f32, k: usize) -> f32 {
        let n = self.laenge();
        let d = d.clamp(1.0, (n - 2) as f32);
        let ganz = d.floor() as usize;
        let t = d - ganz as f32;
        let a = (self.i + n - ganz) % n;
        let b = (self.i + n - ganz - 1) % n;
        self.puffer[a * 2 + k] * (1.0 - t) + self.puffer[b * 2 + k] * t
    }
    fn leeren(&mut self) {
        self.puffer.fill(0.0);
        self.i = 0;
    }
}

/// Zustand eines Bausteins (alle Arten vorab angelegt, damit ein Presetwechsel nichts anfordert).
#[derive(Debug)]
pub(crate) struct BausteinZustand {
    eq: [Biquad; 3],
    eq_gesetzt: [f32; 3],
    huelle: f32,
    leitung: Leitung,
    phase: f32,
    filter: Filter,
    zufall: u32,
    knack: f32,
    /// Lauf 12, T7: Zustände der zwei Ein-Pol-Hochpässe der Seite (Mitte/Seite, 12 dB/Oktave).
    seite_tief: [f32; 2],
    /// Lauf 12, T8: Phaser (sechs Allpass-Stufen je Kanal), Rückkopplung von Phaser/Flanger, Verstärkung des Gates.
    allpass: [[f32; 2]; 6],
    rueck: [f32; 2],
    gate: f32,
    /// Phaser-Koeffizienten, neu alle 16 Frames ab Frame 0 (absolut — Export = Echtzeit, Gegenprüfung Befund 3).
    phaser_a: [f32; 2],
    /// MAXIMIZER: Soll-Verstärkung (mit Loslassen) und deren Minimum über die Vorausschau, je die letzten
    /// `vorausschau` Frames (Ring, Platz `fenster_i`).
    soll: Vec<f32>,
    minimum: Vec<f32>,
    fenster_i: usize,
    /// Pedale: OCTAVE FUZZ (Filter, Überabtastung, Hüllkurven) und die übrigen.
    fuzz: crate::fuzz::FuzzZustand,
    pedal: crate::pedale::PedalZustand,
    /// A1: Übergang nach dem Leeren (MAXIMIZER, Chorus).
    einlauf: Einlauf,
}

/// Leiern von VINYL in Hz.
pub(crate) const VINYL_LEIERN_HZ: f32 = 0.55;

/// A1 (Effekt-Prüfung 2026-11-30, Willi freigegeben): Bausteine, die das Signal verzögern (MAXIMIZER, OCTAVE FUZZ,
/// HARD DRIVE) und der Chorus beginnen nach dem Leeren mit einer leeren Leitung. Damit sie beim Ein- und Ausschalten
/// nicht knacken, blenden sie vom unverzögerten Eingang auf ihren Ausgang über: erst, wenn die Leitung voll ist, dann
/// über `EINLAUF_S`; beim Ausschalten, sobald die Menge unter `MENGE_ZU` fällt, wieder zurück. Danach rechnen sie wie
/// vorher (bitgleich). Vorbild: Mastering-Limiter halten ihre Verzögerung dauernd im Signalweg.
#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct Einlauf {
    seit: u32,
}

const EINLAUF_S: f32 = 0.005;
const MENGE_ZU: f32 = 0.01;

impl Einlauf {
    /// Gewicht 0–1 des eigenen Ausgangs gegen den unverzögerten Eingang für den nächsten Frame.
    #[inline]
    pub(crate) fn gewicht(&mut self, verzoegerung: u32, rate: f32, menge: f32) -> f32 {
        let blende = (EINLAUF_S * rate).max(1.0);
        let ein = ((self.seit as f32 - verzoegerung as f32) / blende).clamp(0.0, 1.0);
        self.seit = self.seit.saturating_add(1);
        ein * (menge / MENGE_ZU).clamp(0.0, 1.0)
    }
}

impl BausteinZustand {
    /// K5 (Willi 2026-11-19): Phase der Bewegung (Phaser, Flanger, Chorus, Leiern), wie sie `sekunden` nach dem
    /// Songanfang steht. Der Motor setzt sie bei jedem Start; so beginnt die Bewegung live an derselben Stelle wie im
    /// Export, der immer mit einem frischen Motor rechnet. Vorher lief sie seit dem Einschalten des Effekts frei durch.
    pub(crate) fn phase_bei(&mut self, hz: f32, sekunden: f64) {
        self.phase = ((hz as f64 * sekunden).rem_euclid(1.0) * 2.0 * std::f64::consts::PI) as f32;
    }

    pub(crate) fn neu(rate: u32) -> Self {
        Self {
            eq: [Biquad::default(); 3],
            eq_gesetzt: [f32::NAN; 3],
            huelle: 0.0,
            // 60 ms reichen für Chorus (bis ~28 ms) und Leiern (±1,5 ms um 5 ms).
            leitung: Leitung::neu((rate as f32 * 0.06) as usize),
            phase: 0.0,
            filter: Filter::default(),
            zufall: 0x1234_5678,
            knack: 0.0,
            seite_tief: [0.0; 2],
            allpass: [[0.0; 2]; 6],
            rueck: [0.0; 2],
            gate: 1.0,
            phaser_a: [f32::NAN; 2],
            soll: vec![1.0; vorausschau(rate)],
            minimum: vec![1.0; vorausschau(rate)],
            fenster_i: 0,
            fuzz: crate::fuzz::FuzzZustand::neu(rate),
            pedal: crate::pedale::PedalZustand::neu(rate),
            einlauf: Einlauf::default(),
        }
    }
    pub(crate) fn leeren(&mut self) {
        for q in self.eq.iter_mut() {
            q.z = [[0.0; 2]; 2];
        }
        self.eq_gesetzt = [f32::NAN; 3];
        self.huelle = 0.0;
        self.leitung.leeren();
        self.phase = 0.0;
        self.filter.leeren();
        self.zufall = 0x1234_5678;
        self.knack = 0.0;
        self.seite_tief = [0.0; 2];
        self.allpass = [[0.0; 2]; 6];
        self.rueck = [0.0; 2];
        self.gate = 1.0;
        self.phaser_a = [f32::NAN; 2];
        self.soll.fill(1.0);
        self.minimum.fill(1.0);
        self.fenster_i = 0;
        self.fuzz.leeren();
        self.pedal.leeren();
        self.einlauf = Einlauf::default();
    }
}

/// Vorausschau des MAXIMIZER in Frames (1,5 ms, mindestens 2).
pub(crate) fn vorausschau(rate: u32) -> usize {
    ((rate as f32 * 0.0015).round() as usize).max(2)
}

/// Lage im Takt für Pumpen: Anker des Sequencers (Frame, Position in Sechzehnteln), Frames je Sechzehntel, läuft?
/// Die Position eines Frames wird immer aus dem Anker gerechnet, nie aufaddiert — so ist sie unabhängig davon, wo
/// ein Block oder Abschnitt beginnt (Lauf 7, T1: Export = Echtzeit).
#[derive(Debug, Clone, Copy)]
pub struct Takt {
    pub anker_frame: u64,
    pub anker_pos: f64,
    pub frames_je_step: f64,
    pub laeuft: bool,
    /// Absoluter Frame am Anfang des Abschnitts (Frame 0 für `pos_bei`).
    pub frame: u64,
    /// Kick-Anschläge (K7): `Some`, sobald eine Spur einen Kick-Klang hat — dann duckt Pumpen auf die Kicks.
    pub kick: Option<Kicks>,
    /// Lauf 12 (Gegenprüfung, Befund 10): Sechzehntel je Takt der TAKTART (16 bzw. 12) — WANDERN und RÜCKWÄRTS-HALL
    /// laufen im Takt.
    pub takt_steps: f64,
}

/// So viele Kick-Anschläge merkt sich der Motor. Punch-in rechnet nach dem ganzen Block und sieht alle Kicks dieses
/// Blocks auf einmal (Lauf 7, T2: mit nur drei gemerkten Kicks sprang PUMPEN bei zwei Kicks im selben Block vor dem
/// ersten auf 1 — Klick). Acht reichen für Ratchet-Kicks bei 4096er-Blöcken.
pub const KICKS: usize = 8;

/// Die letzten Kick-Anschläge (absolute Frames, neuester zuerst), für Pumpen wie mit Sidechain.
#[derive(Debug, Clone, Copy, Default)]
pub struct Kicks {
    pub frames: [Option<u64>; KICKS],
}

impl Kicks {
    pub fn anschlag(&mut self, frame: u64) {
        self.frames.copy_within(..KICKS - 1, 1);
        self.frames[0] = Some(frame);
    }
}

impl Takt {
    /// Position (Sechzehntel) beim Frame `f` des Abschnitts.
    pub fn pos_bei(&self, f: u64) -> f64 {
        if !self.laeuft || self.frames_je_step <= 0.0 {
            return self.anker_pos;
        }
        self.anker_pos + ((self.frame + f) as f64 - self.anker_frame as f64) / self.frames_je_step
    }

    /// Position am Anfang des Abschnitts.
    pub fn pos(&self) -> f64 {
        self.pos_bei(0)
    }

    /// Verstärkung des Pumpens beim Frame `f` des Abschnitts (1 = kein Ducken). Mit Kick-Spur: Ducken ab jedem
    /// Kick; ein Kick, der kommt, während die vorige Kurve noch geduckt ist, duckt vom aktuellen Pegel aus weiter
    /// (Prüfbefund 2, Lauf 6: sonst sprang die Verstärkung auf 1 — Klick). Erholung über die letzte Lücke.
    /// Ohne Kick-Spur: auf der Zählzeit, solange die Wiedergabe läuft (019).
    pub fn pump_gain(&self, f: usize, rate: f32, tiefe: f32, erholung: f32) -> f32 {
        let schlag = (self.frames_je_step * 4.0) as f32 / rate;
        let Some(k) = self.kick else {
            if !self.laeuft || self.frames_je_step <= 0.0 {
                return 1.0;
            }
            let pos = self.pos_bei(f as u64);
            return pump_kurve((pos / 4.0).fract() as f32 * schlag, schlag, tiefe, erholung);
        };
        let jetzt = self.frame + f as u64;
        // Der Kick, dessen Kurve gerade läuft (der neueste bis jetzt), und seine zwei Vorgänger.
        let Some(i) = k.frames.iter().position(|x| x.is_some_and(|x| x <= jetzt)) else {
            return 1.0;
        };
        let nr = |j: usize| k.frames.get(j).copied().flatten();
        let (Some(aktiv), vor, vorvor) = (nr(i), nr(i + 1), nr(i + 2)) else {
            return 1.0;
        };
        let luecke = |a: u64, b: Option<u64>| match b {
            Some(b) if a > b => ((a - b) as f32 / rate).clamp(0.05, 4.0),
            _ => schlag,
        };
        // Pegel der vorigen Kurve im Moment dieses Kicks (dort setzt die neue an).
        let start = match vor {
            Some(v) if aktiv > v => pump_kurve(
                (aktiv - v) as f32 / rate,
                luecke(v, vorvor),
                tiefe,
                erholung,
            ),
            _ => 1.0,
        };
        pump_kurve_ab(
            start,
            (jetzt - aktiv) as f32 / rate,
            luecke(aktiv, vor),
            tiefe,
            erholung,
        )
    }
}

/// Wie `pump_kurve`, aber das Absenken beginnt beim Pegel `start` statt bei 1 (stetig an jedem Kick).
pub fn pump_kurve_ab(start: f32, t: f32, luecke: f32, tiefe: f32, erholung: f32) -> f32 {
    const AB: f32 = 0.018;
    let boden = 1.0 - tiefe;
    if t < AB {
        start - (start - boden) * 0.5 * (1.0 - (PI * t / AB).cos())
    } else {
        pump_kurve(t, luecke, tiefe, erholung)
    }
}

/// Raster, an dem eine wandernde Menge weiterrückt (`Platz::naeher`), in Frames ab Frame 0 des Motors.
pub const MENGEN_RASTER: u64 = 16;

/// Ein Platz der Spur-Kette.
///
/// K1 (Willi 2026-11-19, „auch die Mengen der Effekte“): `preset` und `menge` sind, was eingestellt ist. Gerechnet wird
/// mit `klingt` und `ist`: Die Menge gleitet in ~10 ms zum eingestellten Wert, ein Effekt blendet beim Einschalten von
/// 0 auf und beim Ausschalten auf 0 ab, bevor er verschwindet (vorher sprang beides). Der Motor ruft dafür `anfangen`
/// je Abschnitt und, solange `wandert`, `naeher` an jedem Rasterpunkt.
#[derive(Debug)]
pub struct Platz {
    pub preset: Option<usize>,
    pub menge: f32,
    /// Das Preset, das gerade rechnet (beim Ausblenden noch das alte).
    klingt: Option<usize>,
    /// Die Menge, mit der gerade gerechnet wird; `NAN` = seit dem Leeren noch nichts gerechnet, der erste Abschnitt
    /// beginnt bei der eingestellten Menge (ein geladenes Projekt blendet nicht erst auf).
    ist: f32,
    zustand: [BausteinZustand; BAUSTEINE],
    /// Die drei Regler jedes Pedals auf diesem Platz (die Bausteine gleiten selbst zu neuen Werten).
    pub pedale: crate::pedale::PedalSatz,
}

impl Platz {
    pub fn neu(rate: u32) -> Self {
        Self {
            preset: None,
            menge: 1.0,
            klingt: None,
            ist: f32::NAN,
            zustand: std::array::from_fn(|_| BausteinZustand::neu(rate)),
            pedale: crate::pedale::PedalSatz::default(),
        }
    }

    fn zustand_leeren(&mut self) {
        for z in self.zustand.iter_mut() {
            z.leeren();
        }
    }

    /// Preset und Menge setzen; ein anderes Preset beginnt mit leerem Zustand.
    pub fn setzen(&mut self, preset: Option<usize>, menge: f32) {
        if preset != self.preset {
            self.preset = preset;
            if self.ist.is_nan() {
                // Noch nichts gerechnet (Laden, Teilwechsel): gilt sofort.
                self.klingt = preset;
                self.zustand_leeren();
            } else if preset.is_some() && self.klingt != preset {
                // Einschalten oder ein anderer Effekt auf dem Platz: beginnt leer und blendet von 0 auf. Wird derselbe
                // Effekt während seines Ausblendens wieder eingeschaltet, läuft er einfach weiter.
                self.klingt = preset;
                self.zustand_leeren();
                self.ist = 0.0;
            }
            // Ausschalten: `klingt` bleibt, bis `naeher` bei 0 angekommen ist.
        }
        self.menge = menge.clamp(0.0, 1.0);
    }

    /// Wie `setzen`, aber ohne Gleiten: der nächste Abschnitt beginnt beim eingestellten Stand (Leeren, Teilwechsel).
    pub fn sofort(&mut self, preset: Option<usize>, menge: f32) {
        if preset != self.klingt {
            self.zustand_leeren();
        }
        self.preset = preset;
        self.klingt = preset;
        self.menge = menge.clamp(0.0, 1.0);
        self.ist = f32::NAN;
    }

    /// Menge aus einem Lock des Musters (Automation L2): gilt ab ihrem Step sofort, ohne Gleiten — wie jeder Lock (an
    /// Elektron-Geräten gehört ein Lock genau zu seinem Schlag). Ein Effekt, der gerade ausblendet, blendet weiter aus.
    pub fn menge_sofort(&mut self, menge: f32) {
        self.menge = menge.clamp(0.0, 1.0);
        if !self.ist.is_nan() && self.preset.is_some() && self.preset == self.klingt {
            self.ist = self.menge;
        }
    }

    /// K5: Phasen der Bewegungs-Effekte dieses Platzes auf den Stand `sekunden` nach dem Songanfang (`phase_bei`).
    pub fn phasen_setzen(&mut self, presets: &[Preset], sekunden: f64) {
        let Some(p) = self.klingt.or(self.preset).and_then(|i| presets.get(i)) else {
            return;
        };
        let ring = self.pedale.von(Pedal::Ring);
        for (b, z) in p.kette.iter().zip(self.zustand.iter_mut()) {
            let hz = match *b {
                Baustein::Chorus { hz, .. }
                | Baustein::Phaser { hz, .. }
                | Baustein::Flanger { hz, .. } => hz,
                Baustein::Vinyl { .. } => VINYL_LEIERN_HZ,
                Baustein::Ring {} => {
                    z.pedal.phase_bei(ring, sekunden);
                    continue;
                }
                _ => continue,
            };
            z.phase_bei(hz, sekunden);
        }
    }

    /// Die Menge, auf die `ist` zuläuft: die eingestellte, ausgeschaltet 0.
    fn ziel(&self) -> f32 {
        if self.preset.is_some() {
            self.menge
        } else {
            0.0
        }
    }

    /// Vor dem Rechnen eines Abschnitts: der erste nach dem Leeren beginnt beim Ziel.
    pub fn anfangen(&mut self) {
        if self.ist.is_nan() {
            self.klingt = self.preset;
            self.ist = self.ziel();
        }
    }

    pub fn aktiv(&self) -> bool {
        self.klingt.is_some()
            && if self.ist.is_nan() {
                self.preset.is_some() && self.menge > 0.0
            } else {
                self.ist > 0.0 || self.ziel() > 0.0
            }
    }

    /// Ist die Menge noch unterwegs?
    pub fn wandert(&self) -> bool {
        self.klingt.is_some() && !self.ist.is_nan() && self.ist != self.ziel()
    }

    /// Ein Rasterschritt (`MENGEN_RASTER` Frames) näher ans Ziel; `schritt` = Anteil des Rests je Schritt. Ist ein
    /// ausgeschalteter Effekt bei 0 angekommen, verschwindet er mit seinem Zustand.
    pub fn naeher(&mut self, schritt: f32) {
        if !self.wandert() {
            return;
        }
        let ziel = self.ziel();
        let rest = ziel - self.ist;
        let neu = self.ist + rest * schritt;
        self.ist = if rest.abs() < 1e-3 || neu == self.ist {
            ziel
        } else {
            neu
        };
        if self.ist == 0.0 && self.preset.is_none() {
            self.klingt = None;
            self.zustand_leeren();
        }
    }

    /// Rechnet die Kette dieses Platzes an Ort und Stelle; gibt die Anteile für Hall und Echo zurück. `rueck` = Puffer
    /// der Spur für RÜCKWÄRTS-HALL (Summe: keiner, dann wirkt der Baustein nicht).
    pub fn rechnen(
        &mut self,
        presets: &[Preset],
        daten: &mut [f32],
        rate: f32,
        takt: Takt,
        mut rueck: Option<&mut RueckHall>,
    ) -> (f32, f32) {
        let (mut hall, mut echo) = (0.0, 0.0);
        let Some(p) = self.klingt.and_then(|i| presets.get(i)) else {
            return (0.0, 0.0);
        };
        // Vor dem ersten `anfangen` (nur in Tests ohne Motor) gilt die eingestellte Menge.
        let m = if self.ist.is_nan() {
            self.menge
        } else {
            self.ist
        };
        if m <= 0.0 {
            return (0.0, 0.0);
        }
        for (b, z) in p.kette.iter().zip(self.zustand.iter_mut()) {
            match *b {
                Baustein::Eq { bass, mitte, hoehe } => {
                    eq(z, daten, [bass * m, mitte * m, hoehe * m], rate)
                }
                Baustein::Kompressor {
                    staerke,
                    zupacken_ms,
                    loslassen_ms,
                } => kompressor(z, daten, staerke * m, zupacken_ms, loslassen_ms, rate),
                Baustein::Chorus { anteil, hz, tiefe } => {
                    chorus(z, daten, anteil * m, hz, tiefe, rate)
                }
                Baustein::Crush { anteil, bits } => crush(daten, anteil * m, bits),
                Baustein::Zerren {
                    staerke,
                    mischung,
                    tiefpass_hz,
                } => zerren(z, daten, staerke, mischung * m, tiefpass_hz, rate),
                Baustein::Vinyl {
                    anteil,
                    knistern,
                    tiefpass_hz,
                    leiern,
                } => vinyl(z, daten, anteil * m, knistern, tiefpass_hz, leiern, rate),
                Baustein::Pumpen { tiefe, erholung } => {
                    pumpen(daten, tiefe * m, erholung, rate, takt)
                }
                Baustein::Hall { anteil } => hall += anteil * m,
                Baustein::Echo { anteil } => echo += anteil * m,
                Baustein::Lauter { gewinn_db } => lauter(daten, gewinn_db, m),
                Baustein::Maximizer {
                    gewinn_db,
                    decke_db,
                    loslassen_ms,
                } => maximizer(z, daten, gewinn_db * m, m, decke_db, loslassen_ms, rate),
                Baustein::Stereo { breite, bass_hz } => {
                    stereo(z, daten, breite * m, m, bass_hz, rate)
                }
                Baustein::Band {
                    antrieb,
                    tiefpass_hz,
                } => band(z, daten, antrieb, m, tiefpass_hz, rate),
                Baustein::Luft { db, hz } => luft(z, daten, db * m, hz, rate),
                Baustein::Phaser { hz, tiefe, rueck } => {
                    phaser(z, daten, m, (hz, tiefe, rueck), rate, takt.frame)
                }
                Baustein::Flanger {
                    hz,
                    tiefe_ms,
                    rueck,
                } => flanger(z, daten, m, hz, tiefe_ms, rueck, rate),
                Baustein::Gate { tiefe } => gate(z, daten, tiefe * m, rate, takt),
                Baustein::Wandern { takte } => {
                    wandern(daten, m, takte * takt.takt_steps as f32, takt)
                }
                Baustein::Bandpass { hz, guete, zerren } => {
                    bandpass(z, daten, m, hz, guete, zerren, rate)
                }
                Baustein::Rueckhall { anteil } => {
                    if let Some(r) = rueck.as_deref_mut() {
                        r.rechnen(daten, anteil * m, takt);
                    }
                }
                Baustein::Entzischen {
                    anteil_db,
                    hz,
                    tiefe_db,
                } => entzischen(z, daten, anteil_db, hz, tiefe_db * m, rate),
                Baustein::Korrigieren {} | Baustein::Harmonie {} | Baustein::Vocoder {} => {}
                Baustein::Fuzz {} => {
                    let [gain, ton, oktave] = self.pedale.von(Pedal::Fuzz);
                    let w = crate::fuzz::FuzzWerte { gain, ton, oktave };
                    crate::fuzz::fuzz(&mut z.fuzz, daten, m.min(1.0), w)
                }
                Baustein::Ring {} => pedale::ring(
                    &mut z.pedal,
                    daten,
                    m.min(1.0),
                    self.pedale.von(Pedal::Ring),
                ),
                Baustein::Huellfilter {} => pedale::huellfilter(
                    &mut z.pedal,
                    daten,
                    m.min(1.0),
                    self.pedale.von(Pedal::Huellfilter),
                ),
                Baustein::Hart {} => pedale::hart(
                    &mut z.pedal,
                    daten,
                    m.min(1.0),
                    self.pedale.von(Pedal::Hart),
                ),
                Baustein::Schwell {} => pedale::schwell(
                    &mut z.pedal,
                    daten,
                    m.min(1.0),
                    self.pedale.von(Pedal::Schwell),
                ),
            }
        }
        (hall, echo)
    }
}

/// LAUTER: um `db` anheben, dann weich begrenzen (tanh) — leise Stellen werden lauter, Spitzen bleiben unter der
/// Grenze. Die Menge mischt das Ergebnis zum unbearbeiteten Signal (wie ZERREN), damit kleine Mengen auch Spitzen nur
/// wenig ändern (Abschluss-Prüfung Lauf 9: vorher drückte schon 1 % eine Spitze von 0,9 um 2 dB). Menge 0: unverändert.
fn lauter(d: &mut [f32], db: f32, menge: f32) {
    if db <= 0.0 || menge <= 0.0 {
        return;
    }
    let g = 10f32.powf(db / 20.0) / LAUTER_GRENZE;
    for x in d.iter_mut() {
        let begrenzt = (*x * g).tanh() * LAUTER_GRENZE;
        *x += (begrenzt - *x) * menge;
    }
}

/// MAXIMIZER: Vorausschau-Limiter. Je Frame die Verstärkung, die die angehobene Spitze unter die Decke bringt (`soll`,
/// sinkt sofort, steigt mit `los_ms`); das Minimum davon über die letzten L Frames, gemittelt über L Frames, wirkt auf
/// das um L − 1 Frames verzögerte Signal. So liegt jede Spitze beim Austritt unter der Decke (alle L Werte des Mittels
/// sind ≤ ihrem Soll), und die Verstärkung ändert sich nie sprunghaft (Rampe über L Frames statt Knick).
fn maximizer(
    z: &mut BausteinZustand,
    d: &mut [f32],
    db: f32,
    menge: f32,
    decke_db: f32,
    los_ms: f32,
    rate: f32,
) {
    if db <= 0.0 {
        return;
    }
    let l = z.soll.len();
    let g = 10f32.powf(db / 20.0);
    let decke = 10f32.powf(decke_db.min(0.0) / 20.0);
    let los = (-1.0 / (los_ms.max(1.0) * 0.001 * rate)).exp();
    // Letzter Soll-Wert (mit Loslassen), vor dem Schreiben des neuen.
    let mut vorher = z.soll[(z.fenster_i + l - 1) % l];
    for frame in d.as_chunks_mut::<2>().0 {
        let (a, b) = (frame[0] * g, frame[1] * g);
        let spitze = a.abs().max(b.abs());
        let ziel = if spitze.is_finite() && spitze > decke {
            decke / spitze
        } else {
            1.0
        };
        let soll = if ziel < vorher {
            ziel
        } else {
            ziel + los * (vorher - ziel)
        };
        vorher = soll;
        let i = z.fenster_i;
        z.soll[i] = soll;
        z.minimum[i] = z.soll.iter().copied().fold(1.0, f32::min);
        z.fenster_i = (i + 1) % l;
        let v = z.minimum.iter().sum::<f32>() / l as f32;
        z.leitung.schreiben(a, b);
        let k = z.einlauf.gewicht(l as u32, rate, menge);
        let (va, vb) = (
            z.leitung.lesen(l as f32, 0) * v,
            z.leitung.lesen(l as f32, 1) * v,
        );
        // A1: bis die Vorausschau voll ist und beim Ausschalten der unverzögerte Eingang (mit derselben Verstärkung).
        frame[0] = a * v + k * (va - a * v);
        frame[1] = b * v + k * (vb - b * v);
    }
}

/// Mitte/Seite (Lauf 12, T7): `mono` (0–1) blendet die Seite in ihren Hochpass über `bass_hz` über (der Bass der Seite
/// geht in die Mitte), `breite` hebt die Seite an. Ein Mono-Signal (Seite 0) bleibt genau mono.
fn stereo(z: &mut BausteinZustand, d: &mut [f32], breite: f32, mono: f32, bass_hz: f32, rate: f32) {
    if breite <= 0.0 && mono <= 0.0 {
        return;
    }
    let a = 1.0 - (-2.0 * PI * bass_hz / rate).exp();
    for frame in d.as_chunks_mut::<2>().0 {
        let mitte = 0.5 * (frame[0] + frame[1]);
        let seite = 0.5 * (frame[0] - frame[1]);
        // Hochpass der Seite: zwei Ein-Pol-Hochpässe hintereinander (12 dB/Oktave unter `bass_hz`).
        z.seite_tief[0] += a * (seite - z.seite_tief[0]);
        let hp1 = seite - z.seite_tief[0];
        z.seite_tief[1] += a * (hp1 - z.seite_tief[1]);
        let hp2 = hp1 - z.seite_tief[1];
        for t in z.seite_tief.iter_mut() {
            if t.abs() < 1e-20 {
                *t = 0.0;
            }
        }
        let neu = (1.0 + breite) * (mono * hp2 + (1.0 - mono) * seite);
        frame[0] = mitte + neu;
        frame[1] = mitte - neu;
    }
}

/// Bandsättigung (Lauf 12, T7/T8): `antrieb` 0–1 wie FORMEN · DRIVE gerechnet (Vorverstärkung 1 … 3, Ausgleich durch
/// Vorverstärkung hoch 0,7 — leise Anteile höchstens +2,9 dB) mit dem Höhenverlust des Bands; `menge` mischt das zum
/// trockenen Signal (Gegenprüfung, Befund 5: vorher sättigte schon 1 % die Spitzen um −2 dB, wie bei LAUTER regelt die
/// Menge jetzt stufenlos ab „aus“).
fn band(z: &mut BausteinZustand, d: &mut [f32], antrieb: f32, menge: f32, tp_hz: f32, rate: f32) {
    if menge <= 0.0 {
        return;
    }
    let vor = 1.0 + 2.0 * antrieb;
    let nach = 1.0 / vor.powf(0.7);
    let koef = Koef::neu(tp_hz, rate);
    for frame in d.as_chunks_mut::<2>().0 {
        let warm = [
            (frame[0] * vor).tanh() * nach,
            (frame[1] * vor).tanh() * nach,
        ];
        let dumpf = z.filter.frame(warm, &koef, false);
        for k in 0..2 {
            frame[k] += menge * (dumpf[k] - frame[k]);
        }
    }
}

/// SCHWEBEN (Lauf 12, T8; Vorbild Phaser wie Small Stone/Phase 90): sechs Allpass-Stufen erster Ordnung je Kanal,
/// gemeinsame Ecke mit Sinus-LFO, rechter Kanal 90° versetzt (Breite). Ecke alle 16 Frames neu, gezählt ab dem
/// absoluten Frame `ab` des Abschnitts (wie der FORMEN-Filter), damit es bei jeder Blockgröße gleich klingt.
fn phaser(
    z: &mut BausteinZustand,
    d: &mut [f32],
    menge: f32,
    (hz, tiefe, rueck): (f32, f32, f32),
    rate: f32,
    ab: u64,
) {
    let schritt = 2.0 * PI * hz / rate;
    for (k, frame) in d.as_chunks_mut::<2>().0.iter_mut().enumerate() {
        if (ab + k as u64).is_multiple_of(16) || z.phaser_a[0].is_nan() {
            for (kanal, ak) in z.phaser_a.iter_mut().enumerate() {
                let lfo = 0.5 + 0.5 * (z.phase + kanal as f32 * PI / 2.0).sin();
                let ecke = 300.0 * 2f32.powf(3.3 * tiefe * lfo);
                let t = (PI * ecke / rate).tan();
                *ak = (t - 1.0) / (t + 1.0);
            }
        }
        for kanal in 0..2 {
            let x = frame[kanal];
            let a = z.phaser_a[kanal];
            let mut y = x + z.rueck[kanal] * rueck;
            for st in z.allpass.iter_mut() {
                let v = a * y + st[kanal];
                st[kanal] = y - a * v;
                if st[kanal].abs() < 1e-20 {
                    st[kanal] = 0.0;
                }
                y = v;
            }
            z.rueck[kanal] = if y.abs() < 1e-20 { 0.0 } else { y };
            frame[kanal] = x + 0.5 * menge * (y - x);
        }
        z.phase = (z.phase + schritt) % (2.0 * PI);
    }
}

/// JET (Lauf 12, T8; Vorbild Flanger wie Electric Mistress): kurze Verzögerung mit Sinus-LFO und Rückkopplung,
/// gemischt mit dem trockenen Signal (Kammfilter, der wandert).
fn flanger(
    z: &mut BausteinZustand,
    d: &mut [f32],
    menge: f32,
    hz: f32,
    tiefe_ms: f32,
    rueck: f32,
    rate: f32,
) {
    let schritt = 2.0 * PI * hz / rate;
    for frame in d.as_chunks_mut::<2>().0 {
        let lfo = 0.5 + 0.5 * z.phase.sin();
        let verz = (0.001 + 0.001 * tiefe_ms * lfo) * rate;
        let nass = [z.leitung.lesen(verz, 0), z.leitung.lesen(verz, 1)];
        let l = frame[0] + nass[0] * rueck;
        let r = frame[1] + nass[1] * rueck;
        z.leitung.schreiben(
            if l.abs() < 1e-20 { 0.0 } else { l },
            if r.abs() < 1e-20 { 0.0 } else { r },
        );
        for k in 0..2 {
            frame[k] += 0.5 * menge * (nass[k] - frame[k]);
        }
        z.phase = (z.phase + schritt) % (2.0 * PI);
    }
}

/// ZERHACKT (Lauf 12, T8; Vorbild Trance-Gate): an in der ersten Hälfte jedes Sechzehntels, sonst um `tiefe`
/// leiser; Flanken 1,5 ms. Lage aus dem Takt (Export = Echtzeit); gestoppt offen.
fn gate(z: &mut BausteinZustand, d: &mut [f32], tiefe: f32, rate: f32, takt: Takt) {
    if tiefe <= 0.0 {
        return;
    }
    let glatt = 1.0 - (-1.0 / (0.0015 * rate)).exp();
    for (f, frame) in d.as_chunks_mut::<2>().0.iter_mut().enumerate() {
        let ziel = if takt.laeuft && takt.pos_bei(f as u64).fract() >= 0.5 {
            1.0 - tiefe
        } else {
            1.0
        };
        z.gate += (ziel - z.gate) * glatt;
        frame[0] *= z.gate;
        frame[1] *= z.gate;
    }
}

/// WANDERN (Lauf 12, T8; Vorbild Auto-Pan im Takt): Balance mit Sinus über `sechzehntel`, Ausschlag = `menge`; die
/// Mitte bleibt unverändert (wie PAN). Gestoppt in der Mitte (Gegenprüfung, Befund 4: sonst stand der Klang nach Stopp
/// bei Step 5 ganz rechts; ZERHACKT ist gestoppt ebenso offen).
fn wandern(d: &mut [f32], menge: f32, sechzehntel: f32, takt: Takt) {
    if menge <= 0.0 || sechzehntel <= 0.0 || !takt.laeuft {
        return;
    }
    for (f, frame) in d.as_chunks_mut::<2>().0.iter_mut().enumerate() {
        let pos = takt.pos_bei(f as u64) as f32 / sechzehntel;
        let pan = menge * (2.0 * PI * pos).sin();
        frame[0] *= (1.0 - pan).min(1.0);
        frame[1] *= (1.0 + pan).min(1.0);
    }
}

/// TELEFON (Lauf 12, T8): Bandpass (Zustandsvariablen-Filter, auf 0 dB in der Mitte normiert) mit etwas Zerren.
fn bandpass(
    z: &mut BausteinZustand,
    d: &mut [f32],
    menge: f32,
    hz: f32,
    guete: f32,
    zerren: f32,
    rate: f32,
) {
    if menge <= 0.0 {
        return;
    }
    let koef = Koef::mit_guete(hz, rate, guete);
    let antrieb = 1.0 + 4.0 * zerren;
    let norm = 1.0 / antrieb.tanh();
    for frame in d.as_chunks_mut::<2>().0 {
        let b = z
            .filter
            .frame_typ(*frame, &koef, crate::formen::FilterTyp::Bandpass);
        for k in 0..2 {
            let nass = (b[k] * antrieb).tanh() * norm;
            frame[k] += menge * (nass - frame[k]);
        }
    }
}

/// ENTZISCHEN (Lauf 16): Zweiband-De-Esser. Zustand: `seite_tief` und `rueck` = zwei Tiefpass-Stufen je Kanal (12 dB je
/// Oktave; hoch = Eingang − tief, zusammen also genau der Eingang), `huelle` = Hüllkurve des hohen Teils, `knack` = des
/// ganzen Signals (beide Mitte der Kanäle). Rechnet je Frame ohne Raster — gleich bei
/// jeder Blockgröße (FEHLER 108). Unter −70 dBFS greift er nicht (Rauschen in Pausen bleibt unberührt).
fn entzischen(
    z: &mut BausteinZustand,
    d: &mut [f32],
    anteil_db: f32,
    hz: f32,
    tiefe_db: f32,
    rate: f32,
) {
    if tiefe_db <= 0.0 {
        return;
    }
    let a = (-2.0 * PI * hz / rate).exp();
    let zu = (-1.0 / (0.001 * rate)).exp();
    let los = (-1.0 / (0.060 * rate)).exp();
    let folgen = |h: &mut f32, x: f32| {
        let c = if x > *h { zu } else { los };
        *h = x + c * (*h - x);
    };
    for frame in d.as_chunks_mut::<2>().0 {
        let mut hoch = [0.0f32; 2];
        for k in 0..2 {
            z.seite_tief[k] = frame[k] + a * (z.seite_tief[k] - frame[k]);
            z.rueck[k] = z.seite_tief[k] + a * (z.rueck[k] - z.seite_tief[k]);
            hoch[k] = frame[k] - z.rueck[k];
        }
        folgen(&mut z.huelle, 0.5 * (hoch[0].abs() + hoch[1].abs()));
        folgen(&mut z.knack, 0.5 * (frame[0].abs() + frame[1].abs()));
        if z.knack < 3e-4 {
            continue;
        }
        let ueber = 20.0 * (z.huelle.max(1e-9) / z.knack).log10() - anteil_db;
        if ueber > 0.0 {
            // Der hohe Teil wird auf den Anteil zurückgeholt (Begrenzer auf das Verhältnis), höchstens `tiefe_db`.
            let g = 10f32.powf(-ueber.min(tiefe_db) / 20.0);
            for k in 0..2 {
                frame[k] = z.rueck[k] + hoch[k] * g;
            }
        }
    }
}

/// LUFT (Lauf 12, T7): Höhenregal (RBJ, Steilheit 1) bei `hz` um `db`.
fn luft(z: &mut BausteinZustand, d: &mut [f32], db: f32, hz: f32, rate: f32) {
    if db == 0.0 {
        return;
    }
    if z.eq_gesetzt[0] != db {
        z.eq[0].setzen(2, hz, db, rate);
        z.eq_gesetzt[0] = db;
    }
    for frame in d.as_chunks_mut::<2>().0 {
        for (k, x) in frame.iter_mut().enumerate() {
            *x = z.eq[0].rechnen(*x, k);
        }
    }
}

fn eq(z: &mut BausteinZustand, d: &mut [f32], db: [f32; 3], rate: f32) {
    const HZ: [f32; 3] = [250.0, 1000.0, 3000.0];
    for k in 0..3 {
        if z.eq_gesetzt[k] != db[k] {
            z.eq[k].setzen(k as u8, HZ[k], db[k], rate);
            z.eq_gesetzt[k] = db[k];
        }
    }
    for frame in d.as_chunks_mut::<2>().0 {
        for (k, x) in frame.iter_mut().enumerate() {
            let mut y = *x;
            for q in z.eq.iter_mut() {
                y = q.rechnen(y, k);
            }
            *x = y;
        }
    }
}

pub(crate) fn kompressor(
    z: &mut BausteinZustand,
    d: &mut [f32],
    staerke: f32,
    zu_ms: f32,
    los_ms: f32,
    rate: f32,
) {
    if staerke <= 0.0 {
        return;
    }
    let schwelle = -3.0 - staerke * 30.0;
    let verh = 1.5 + staerke * 8.5;
    // Kein Pegelausgleich, wie in 019 (Prüfbefund 2, gemessen: jeder Ausgleich hob leise Klänge um 8–10 dB, ohne
    // bleiben die Presets bei leisen und lauten Kicks innerhalb von etwa ±6 dB — der Rest ist der gewollte EQ).
    let zu = (-1.0 / (zu_ms.max(0.1) * 0.001 * rate)).exp();
    let los = (-1.0 / (los_ms.max(1.0) * 0.001 * rate)).exp();
    for frame in d.as_chunks_mut::<2>().0 {
        let spitze = frame[0].abs().max(frame[1].abs());
        let c = if spitze > z.huelle { zu } else { los };
        z.huelle = spitze + c * (z.huelle - spitze);
        let pegel_db = 20.0 * z.huelle.max(1e-6).log10();
        let ab = if pegel_db > schwelle {
            (schwelle + (pegel_db - schwelle) / verh) - pegel_db
        } else {
            0.0
        };
        let g = 10f32.powf(ab / 20.0);
        frame[0] *= g;
        frame[1] *= g;
    }
}

fn chorus(z: &mut BausteinZustand, d: &mut [f32], anteil: f32, hz: f32, tiefe: f32, rate: f32) {
    let schritt = 2.0 * PI * hz / rate;
    // A1: der verzögerte Anteil setzt ein, wenn die Leitung bis zur größten Verzögerung gefüllt ist (sonst knackt er).
    let voll = ((0.012 + 0.008 * tiefe.abs()) * rate).ceil() as u32 + 2;
    for frame in d.as_chunks_mut::<2>().0 {
        let anteil = anteil * z.einlauf.gewicht(voll, rate, 1.0);
        z.leitung.schreiben(frame[0], frame[1]);
        for (k, x) in frame.iter_mut().enumerate() {
            // Zwei Kanäle um 90° versetzt: Breite.
            let lfo = (z.phase + k as f32 * PI / 2.0).sin();
            let verz = (0.012 + 0.008 * tiefe * lfo) * rate;
            let nass = z.leitung.lesen(verz, k);
            *x = *x * (1.0 - 0.5 * anteil) + nass * 0.5 * anteil;
        }
        z.phase = (z.phase + schritt) % (2.0 * PI);
    }
}

pub(crate) fn crush(d: &mut [f32], anteil: f32, bits: f32) {
    if anteil <= 0.0 {
        return;
    }
    let q = 2f32.powf(bits.clamp(1.0, 16.0) - 1.0);
    for x in d.iter_mut() {
        let y = (*x * q).round() / q;
        *x += anteil * (y - *x);
    }
}

pub(crate) fn zerren(
    z: &mut BausteinZustand,
    d: &mut [f32],
    staerke: f32,
    mischung: f32,
    tp_hz: f32,
    rate: f32,
) {
    if mischung <= 0.0 {
        return;
    }
    let antrieb = 1.0 + staerke * 20.0;
    // A2 (Effekt-Prüfung 2026-11-30, Willi freigegeben): Pegelausgleich wie DRIVE in SHAPE (`drive_werte`). Vorher
    // `1 / tanh(Antrieb)`: das hielt nur Vollaussteuerung gleich und hob alles darunter um bis zum Antrieb an (Dirtier
    // +12 bis +14 dB, PUNCH-IN DISTORT +15,6 dB).
    let norm = 1.0 / antrieb.powf(0.7);
    let koef = Koef::neu(tp_hz, rate);
    for frame in d.as_chunks_mut::<2>().0 {
        let nass = [
            (frame[0] * antrieb).tanh() * norm,
            (frame[1] * antrieb).tanh() * norm,
        ];
        let f = z.filter.frame(nass, &koef, false);
        for k in 0..2 {
            frame[k] += mischung * (f[k] - frame[k]);
        }
    }
}

pub(crate) fn vinyl(
    z: &mut BausteinZustand,
    d: &mut [f32],
    anteil: f32,
    knistern: f32,
    tp_hz: f32,
    leiern: f32,
    rate: f32,
) {
    if anteil <= 0.0 {
        return;
    }
    let schritt = 2.0 * PI * VINYL_LEIERN_HZ / rate;
    let koef = Koef::neu(tp_hz, rate);
    // Hüllkurve des Eingangs: Knistern nur, solange etwas läuft (Prüfbefund 3, Übernahme-Liste L7: kein Dauerläufer;
    // Stopp, stumme Spur oder Master 0 sind still). Schnell an, 300 ms aus.
    let los = (-1.0 / (0.3 * rate)).exp();
    // Leiern auf dem ganzen Signal (Prüfbefund 5: nass verzögert gegen trocken ergab einen Kammfilter, −16 dB bei
    // 100 Hz). Verzögerung 1 Sample bis 1 + 1,5 ms × Leiern.
    // B10 (Effekt-Prüfung, Willi 2026-11-30): achtfach, damit das Leiern zu hören ist (Off the Record etwa ±6 Cent,
    // VINYL in MASTER etwa ±3 Cent; vorher ±0,7 bzw. ±0,4).
    let tiefe = 0.012 * leiern * anteil.min(1.0) * rate;
    // N3 (Effekt-Prüfung, 2026-12-01): nach dem Leeren ist die Leitung leer; erst wenn sie bis zur größten Verzögerung
    // gefüllt ist, blendet der geleierte Weg über (A1) — vorher fiel direkt nach dem Einschalten ein Wert auf 0.
    let voll = (1.0 + tiefe).ceil() as u32 + 1;
    for frame in d.as_chunks_mut::<2>().0 {
        let ein = *frame;
        let gew = z.einlauf.gewicht(voll, rate, 1.0);
        z.leitung.schreiben(frame[0], frame[1]);
        let spitze = frame[0].abs().max(frame[1].abs());
        z.huelle = if spitze > z.huelle {
            spitze
        } else {
            spitze + los * (z.huelle - spitze)
        };
        // Unter −80 dB ist die Hüllkurve aus: sonst knisterte es nach Stopp noch Sekunden lang ganz leise (Lauf 9, T12,
        // gemessen auf der Summe).
        if z.huelle < 1e-4 {
            z.huelle = 0.0;
        }
        // Knistern: seltene kurze Knackser aus einem festen Zufallsstrom (deterministisch).
        z.zufall ^= z.zufall << 13;
        z.zufall ^= z.zufall >> 17;
        z.zufall ^= z.zufall << 5;
        let w = (z.zufall >> 8) as f32 / (1u32 << 24) as f32;
        if w < knistern * 0.0006 {
            z.knack = 0.08 + 0.22 * ((z.zufall & 0xff) as f32 / 255.0);
        }
        let laut = (z.huelle * 4.0).min(1.0);
        let k_wert = z.knack * laut * if z.zufall & 1 == 0 { 1.0 } else { -1.0 };
        z.knack *= 0.6;
        let verz = 1.0 + tiefe * (0.5 + 0.5 * z.phase.sin());
        z.phase = (z.phase + schritt) % (2.0 * PI);
        let geleiert = [
            ein[0] + gew * (z.leitung.lesen(verz, 0) - ein[0]),
            ein[1] + gew * (z.leitung.lesen(verz, 1) - ein[1]),
        ];
        let nass = z
            .filter
            .frame([geleiert[0] + k_wert, geleiert[1] + k_wert], &koef, false);
        for k in 0..2 {
            frame[k] = geleiert[k] + anteil * (nass[k] - geleiert[k]);
        }
    }
}

/// Verstärkung des Pumpens bei Lage `t` (Sekunden seit dem Schlag) und Schlaglänge `luecke` (Sekunden).
pub fn pump_kurve(t: f32, luecke: f32, tiefe: f32, erholung: f32) -> f32 {
    const AB: f32 = 0.018;
    if t < AB {
        1.0 - tiefe * 0.5 * (1.0 - (PI * t / AB).cos())
    } else {
        let dauer = (erholung * luecke).max(0.001);
        let u = (t - AB) / dauer;
        if u >= 1.0 {
            1.0
        } else {
            1.0 - tiefe * 0.5 * (1.0 + (PI * u).cos())
        }
    }
}

/// Pumpen (019, K7): duckt auf die Kick-Anschläge (wie Sidechain an Grooveboxen); ohne Kick-Schläge auf der
/// Zählzeit, und dann nur, solange die Wiedergabe läuft.
pub(crate) fn pumpen(d: &mut [f32], tiefe: f32, erholung: f32, rate: f32, takt: Takt) {
    if tiefe <= 0.0 {
        return;
    }
    for (f, frame) in d.as_chunks_mut::<2>().0.iter_mut().enumerate() {
        let g = takt.pump_gain(f, rate, tiefe, erholung);
        if g != 1.0 {
            frame[0] *= g;
            frame[1] *= g;
        }
    }
}

/// ECHO in MASTER (Lauf 12, T5, Regel D13; Vorbild Delay-Seite der Elektron-Geräte: TIME immer im Tempo, FEEDBACK,
/// FILTER, PING-PONG). ZEIT 0–4 = 1/16, 1/8, 1/8 punktiert, 1/4, 1/4 punktiert; RÜCKKOPPLUNG und FILTER 0–90 (%).
/// Grundstellung = das Echo vor Lauf 12 (Achtel, 0,3, 0,3, kein Ping-Pong), bitgleich (`tests/raum_referenz.rs`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EchoWerte {
    pub zeit: u8,
    pub rueck: f32,
    pub filter: f32,
    pub ping_pong: bool,
}

impl Default for EchoWerte {
    fn default() -> Self {
        Self {
            zeit: 1,
            rueck: 30.0,
            filter: 30.0,
            ping_pong: false,
        }
    }
}

/// Echo-Zeiten in Sechzehnteln (Regel D13).
pub const ECHO_ZEITEN: [f64; 5] = [1.0, 2.0, 3.0, 4.0, 6.0];
/// Höchste RÜCKKOPPLUNG bzw. FILTER (90 %): darüber hörte das Echo nie auf bzw. bliebe stehen.
pub const ECHO_MAX: f32 = 90.0;

impl EchoWerte {
    pub fn sechzehntel(&self) -> f64 {
        ECHO_ZEITEN[(self.zeit as usize).min(ECHO_ZEITEN.len() - 1)]
    }
    fn rueckkopplung(&self) -> f32 {
        self.rueck.clamp(0.0, ECHO_MAX) / 100.0
    }
    fn daempfung(&self) -> f32 {
        self.filter.clamp(0.0, ECHO_MAX) / 100.0
    }
}

/// Das gemeinsame Echo (seit Lauf 12 einstellbar, Grundstellung wie 019 „Perc mit Echo“: Achtel im Takt,
/// Rückkopplung 0,3, leicht gedämpft). Bekommt die Echo-Anteile aller Spuren und addiert die Wiederholungen in den
/// Ausgang.
#[derive(Debug)]
pub struct Echo {
    leitung: Leitung,
    tief: [f32; 2],
    stille: u64,
    grenze: u64,
    werte: EchoWerte,
    /// K2 (Willi 2026-11-19): die Echo-Zeit, bei der gerade gelesen wird, in Frames. Ändert sich das Tempo oder ZEIT,
    /// gleitet sie je Frame zur neuen Zeit wie bei einem Bandecho (die Tonhöhe der Wiederholungen zieht kurz mit;
    /// Vorbild Elektron, Roland Space Echo). Vorher sprang die Lesestelle und es knackte. `NAN` = noch keine.
    verz_ist: f64,
    /// Anteil je Frame, mit dem `verz_ist` zum Ziel läuft (`ECHO_GLEIT_S`).
    gleit: f64,
}

/// Zeitkonstante, mit der die Echo-Zeit zu einem neuen Wert gleitet (K2).
pub const ECHO_GLEIT_S: f32 = 0.1;

impl Echo {
    pub fn neu(rate: u32) -> Self {
        Self {
            // 2,5 s: eine punktierte Viertel bei 36 BPM (TAP TEMPO erlaubt bis etwa 41; Gegenprüfung, Befund 9).
            leitung: Leitung::neu(5 * rate as usize / 2),
            tief: [0.0; 2],
            stille: u64::MAX / 2,
            grenze: 8 * rate as u64,
            werte: EchoWerte::default(),
            verz_ist: f64::NAN,
            gleit: 1.0 - (-1.0 / (ECHO_GLEIT_S as f64 * rate as f64)).exp(),
        }
    }

    /// ECHO-Werte setzen (Lauf 12, T5); im Audio-Thread erlaubt. Längere Zeit und mehr Rückkopplung klingen länger:
    /// Die Stille-Grenze (8 s in Grundstellung, wie bisher — bitgleich) wächst im selben Verhältnis wie die Zahl der
    /// Wiederholungen bis zu einem festen Pegel und mit der Zeit je Wiederholung; höchstens 120 s.
    pub fn einstellen(&mut self, w: EchoWerte, rate: u32) {
        let war_leer = self.leer();
        self.werte = w;
        let grund = EchoWerte::default();
        let fb = w.rueckkopplung();
        let verhaeltnis = if fb > 0.0 {
            (grund.rueckkopplung().ln() / fb.ln()) * (w.sechzehntel() / grund.sechzehntel()) as f32
        } else {
            0.0
        };
        let s = 8.0 * verhaeltnis.clamp(1.0, 15.0);
        self.grenze = (s * rate as f32) as u64;
        // Kürzere Grenze, schon überschritten: jetzt leeren (Gegenprüfung, Befund 6 — sonst kam alter Nachklang zurück).
        if !war_leer && self.leer() {
            self.leeren();
        }
    }

    pub fn werte(&self) -> EchoWerte {
        self.werte
    }

    pub fn leer(&self) -> bool {
        self.stille >= self.grenze
    }

    pub fn leeren(&mut self) {
        self.leitung.leeren();
        self.tief = [0.0; 2];
        self.stille = self.grenze;
        self.verz_ist = f64::NAN;
    }

    /// Stille je Frame gezählt, geleert genau am Grenz-Frame (Lauf 7, T1, wie beim Hall).
    pub fn rechnen(&mut self, ein: &[f32], out: &mut [f32], frames_je_step: f64) {
        let frames = ein.len().min(out.len()) / 2;
        if self.leer() && ein[..frames * 2].iter().all(|&x| x == 0.0) {
            return;
        }
        // Ziel in der Genauigkeit, mit der zuvor gelesen wurde (f32): steht die Zeit, bleibt es bitgleich.
        let ziel = ((frames_je_step * self.werte.sechzehntel()) as f32) as f64;
        let (fb, c) = (self.werte.rueckkopplung(), self.werte.daempfung());
        let pp = self.werte.ping_pong;
        for f in 0..frames {
            // K2: Ein leeres Echo hat nichts zu gleiten und beginnt bei der neuen Zeit. Sonst läuft die Lesestelle je
            // Frame zum Ziel (unabhängig von Blockgrenzen); steht sie, wird mit genau `verz` gelesen (bitgleich).
            // In 64 Bit, weil ein Schritt von 1/5000 des Rests bei einigen Tausend Frames in 32 Bit untergeht.
            if self.leer() || self.verz_ist.is_nan() {
                self.verz_ist = ziel;
            } else if self.verz_ist != ziel {
                let rest = ziel - self.verz_ist;
                self.verz_ist = if rest.abs() < 0.01 {
                    ziel
                } else {
                    self.verz_ist + rest * self.gleit
                };
            }
            let verz = self.verz_ist as f32;
            if ein[f * 2] != 0.0 || ein[f * 2 + 1] != 0.0 {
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
            let mut w = [0.0f32; 2];
            for (k, wk) in w.iter_mut().enumerate() {
                let y = self.leitung.lesen(verz, k);
                self.tief[k] = y * (1.0 - c) + self.tief[k] * c;
                *wk = self.tief[k];
                out[f * 2 + k] += y;
            }
            // PING-PONG: der Eingang (Mitte) geht nach links, jede Wiederholung wechselt die Seite.
            let (l, r) = if pp {
                ((ein[f * 2] + ein[f * 2 + 1]) * 0.5 + w[1] * fb, w[0] * fb)
            } else {
                (ein[f * 2] + w[0] * fb, ein[f * 2 + 1] + w[1] * fb)
            };
            let l = if l.abs() < 1e-20 { 0.0 } else { l };
            let r = if r.abs() < 1e-20 { 0.0 } else { r };
            self.leitung.schreiben(l, r);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f32 = 48_000.0;

    // Klang-Paket (Willi 2026-11-19): K2 Echo-Zeit gleitet, K1 Mengen der Effekte gleiten, K5 Phasen am Start.

    /// Größter Sprung zwischen zwei aufeinanderfolgenden Frames (linker Kanal).
    fn groesster_sprung(x: &[f32]) -> f32 {
        x.chunks(2)
            .zip(x.chunks(2).skip(1))
            .fold(0.0f32, |a, (v, n)| a.max((n[0] - v[0]).abs()))
    }

    /// Ein Echo mit einem klingenden Sinus (220 Hz) als Eingang; nach `vor` Frames ändert sich die Step-Länge.
    fn echo_ueber_einen_tempowechsel(fjs_vor: f64, fjs_nach: f64, block: usize) -> Vec<f32> {
        let mut e = Echo::neu(48_000);
        let ein: Vec<f32> = (0..96_000)
            .flat_map(|i| [0.5 * (i as f32 * 2.0 * PI * 220.0 / RATE).sin(); 2])
            .collect();
        let mut out = vec![0.0f32; ein.len()];
        let mut f = 0;
        while f < 96_000 {
            // Der Wechsel kommt in jedem Lauf am selben Frame an.
            let bis = if f < 48_000 { 48_000 } else { 96_000 };
            let n = block.min(bis - f);
            let fjs = if f < 48_000 { fjs_vor } else { fjs_nach };
            e.rechnen(&ein[f * 2..(f + n) * 2], &mut out[f * 2..(f + n) * 2], fjs);
            f += n;
        }
        out
    }

    #[test]
    fn k2_echo_zeit_gleitet_statt_zu_springen() {
        // Gleiche Step-Länge: der größte Schritt zwischen zwei Frames, den das Echo von sich aus macht.
        let ruhig = groesster_sprung(&echo_ueber_einen_tempowechsel(6_000.0, 6_000.0, 480));
        for (vor, nach) in [(6_000.0, 9_000.0), (9_000.0, 5_000.0), (6_000.0, 6_100.0)] {
            let out = echo_ueber_einen_tempowechsel(vor, nach, 480);
            let sprung = groesster_sprung(&out[47_000 * 2..]);
            // Beim Gleiten liest das Echo kurz schneller oder langsamer (Tonhöhe zieht mit): höchstens die doppelte
            // Steigung, aber kein Sprung von der Größe des Signals (vorher bis 0,5 und mehr).
            assert!(
                sprung < ruhig * 2.5 && sprung < 0.05,
                "{vor} → {nach}: größter Sprung {sprung} (ruhig {ruhig})"
            );
            // Bei jeder Blockgröße dasselbe.
            for block in [37, 333, 4_096] {
                let b = echo_ueber_einen_tempowechsel(vor, nach, block);
                assert!(
                    out.iter().zip(&b).all(|(x, y)| x.to_bits() == y.to_bits()),
                    "{vor} → {nach}: Blockgröße {block}"
                );
            }
        }
    }

    #[test]
    fn k2_echo_kommt_bei_der_neuen_zeit_an_und_ein_leeres_beginnt_dort() {
        // Nach dem Gleiten (0,1 s Zeitkonstante, hier 2 s) liest es genau bei der neuen Zeit: ein Klick kommt nach
        // 2 Sechzehnteln × 9000 Frames zurück.
        let mut e = Echo::neu(48_000);
        let mut still = vec![0.0f32; 2 * 48_000];
        let mut ein = vec![0.0f32; 2 * 48_000];
        ein[0] = 1.0;
        ein[1] = 1.0;
        let mut out = vec![0.0f32; 2 * 48_000];
        e.rechnen(&ein, &mut out, 6_000.0);
        // Tempo wechselt, während die Wiederholungen klingen; lange genug, bis die Zeit steht.
        let mut out = vec![0.0f32; 4 * 48_000];
        e.rechnen(&vec![0.0f32; 4 * 48_000], &mut out, 9_000.0);
        assert_eq!(e.verz_ist, 18_000.0, "angekommen");
        ein[0] = 1.0;
        let mut out = vec![0.0f32; 2 * 48_000];
        e.rechnen(&ein, &mut out, 9_000.0);
        let spitze = out
            .chunks(2)
            .enumerate()
            .skip(100)
            .max_by(|a, b| a.1[0].abs().total_cmp(&b.1[0].abs()))
            .map(|(i, _)| i);
        assert_eq!(
            spitze,
            Some(18_000),
            "erste Wiederholung nach 2 Sechzehnteln im neuen Tempo"
        );
        // Ein leeres Echo gleitet nicht: Es beginnt bei der Zeit, die gerade gilt.
        let mut e = Echo::neu(48_000);
        e.rechnen(&still, &mut vec![0.0f32; 2 * 48_000], 6_000.0);
        still[0] = 1.0;
        still[1] = 1.0;
        let mut out = vec![0.0f32; 2 * 48_000];
        e.rechnen(&still, &mut out, 4_000.0);
        let spitze = out
            .chunks(2)
            .enumerate()
            .skip(100)
            .max_by(|a, b| a.1[0].abs().total_cmp(&b.1[0].abs()))
            .map(|(i, _)| i);
        assert_eq!(spitze, Some(8_000));
    }

    #[test]
    fn k1_platz_menge_gleitet_ein_effekt_blendet_ein_und_aus() {
        let schritt = 0.03;
        let bis_es_steht = |p: &mut Platz| {
            let mut n = 0;
            let mut verlauf = Vec::new();
            while p.wandert() {
                p.naeher(schritt);
                verlauf.push(p.ist);
                n += 1;
                assert!(n < 2_000, "kommt an");
            }
            verlauf
        };
        // Frisch (Laden): gilt sofort, nichts wandert.
        let mut p = Platz::neu(48_000);
        p.setzen(Some(3), 0.8);
        assert!(p.aktiv() && !p.wandert());
        p.anfangen();
        assert_eq!((p.klingt, p.ist), (Some(3), 0.8));
        // Menge drehen: gleitet stetig zum Ziel und kommt genau an.
        p.setzen(Some(3), 0.2);
        assert!(p.wandert());
        let v = bis_es_steht(&mut p);
        assert!(v[0] < 0.8 && v[0] > 0.75, "erster Schritt klein: {}", v[0]);
        assert!(v.windows(2).all(|w| w[1] <= w[0]));
        assert_eq!(p.ist, 0.2);
        // Ausschalten: blendet auf 0 ab, erst dann verschwindet der Effekt.
        p.setzen(None, 1.0);
        assert!(
            p.aktiv() && p.wandert() && p.klingt == Some(3),
            "klingt noch aus"
        );
        bis_es_steht(&mut p);
        assert!(!p.aktiv() && p.klingt.is_none() && p.ist == 0.0);
        // Einschalten: von 0 auf die Menge.
        p.setzen(Some(5), 0.6);
        assert_eq!((p.klingt, p.ist), (Some(5), 0.0));
        assert!(p.aktiv() && p.wandert());
        let v = bis_es_steht(&mut p);
        assert!(v.windows(2).all(|w| w[1] >= w[0]));
        assert_eq!(p.ist, 0.6);
        // Während des Ausblendens wieder ein: derselbe Effekt läuft weiter, ohne bei 0 neu zu beginnen.
        p.setzen(None, 1.0);
        p.naeher(schritt);
        let mitten = p.ist;
        p.setzen(Some(5), 0.6);
        assert_eq!((p.klingt, p.ist), (Some(5), mitten));
        // Ein Lock gilt sofort; `sofort` (Teilwechsel, Leeren) ebenso.
        bis_es_steht(&mut p);
        p.menge_sofort(0.1);
        assert!(!p.wandert() && p.ist == 0.1);
        p.sofort(Some(7), 0.9);
        assert!(!p.wandert() && p.aktiv());
        p.anfangen();
        assert_eq!((p.klingt, p.ist), (Some(7), 0.9));
        p.sofort(None, 1.0);
        p.anfangen();
        assert!(!p.aktiv() && !p.wandert());
    }

    #[test]
    fn k5_phase_bei_steht_wo_ein_frischer_effekt_nach_der_zeit_stuende() {
        let mut z = BausteinZustand::neu(48_000);
        z.phase_bei(0.5, 0.0);
        assert_eq!(z.phase, 0.0, "Songanfang = Phase 0 (wie der Export)");
        z.phase_bei(0.5, 1.0);
        assert!(
            (z.phase - PI).abs() < 1e-5,
            "halbe Umdrehung nach 1 s bei 0,5 Hz"
        );
        z.phase_bei(0.5, 2.0);
        assert!(z.phase.abs() < 1e-5 || (z.phase - 2.0 * PI).abs() < 1e-5);
        // Im Vorzähler ist die Zeit negativ: am Einsatz steht die Phase wieder bei 0.
        z.phase_bei(0.5, -1.0);
        assert!((z.phase - PI).abs() < 1e-5);
        // Gegen das Hochzählen je Frame wie im Effekt (1 s).
        let schritt = 2.0 * PI * 0.37 / RATE;
        let mut gezaehlt = 0.0f32;
        for _ in 0..48_000 {
            gezaehlt = (gezaehlt + schritt) % (2.0 * PI);
        }
        z.phase_bei(0.37, 1.0);
        assert!(
            (z.phase - gezaehlt).abs() < 0.01,
            "{} / {gezaehlt}",
            z.phase
        );
    }

    #[test]
    fn presets_sind_lesbar_und_passen_in_die_plaetze() {
        let p = presets();
        assert_eq!(p.len(), 40); // Lauf 12, T8: sieben neue; Lauf 16: sechs für Vocals; Lauf 17: drei Stimm-Effekte; F11: fünf Pedale
        assert!(
            p.iter()
                .all(|x| !x.kette.is_empty() && x.kette.len() <= BAUSTEINE)
        );
        assert!(p.iter().any(|x| x.name == "Fatter Kick"));
    }

    fn sinus(hz: f32, n: usize, amp: f32) -> Vec<f32> {
        (0..n)
            .flat_map(|i| {
                let s = amp * (i as f32 * hz * 2.0 * PI / RATE).sin();
                [s, s]
            })
            .collect()
    }
    fn spitze(d: &[f32]) -> f32 {
        d.iter().fold(0.0f32, |a, &b| a.max(b.abs()))
    }

    #[test]
    fn eq_hebt_und_senkt_die_baender() {
        let mut z = BausteinZustand::neu(48_000);
        let mut tief = sinus(60.0, 9600, 0.1);
        eq(&mut z, &mut tief, [12.0, 0.0, 0.0], RATE);
        assert!(
            spitze(&tief[9600..]) > 0.3,
            "Bässe +12 dB: {}",
            spitze(&tief[9600..])
        );
        let mut z = BausteinZustand::neu(48_000);
        let mut hoch = sinus(8000.0, 9600, 0.5);
        eq(&mut z, &mut hoch, [0.0, 0.0, -12.0], RATE);
        assert!(spitze(&hoch[9600..]) < 0.15);
    }

    #[test]
    fn kompressor_drueckt_laute_stellen_staerker_als_leise() {
        let mut z = BausteinZustand::neu(48_000);
        let mut laut = sinus(200.0, 9600, 0.9);
        kompressor(&mut z, &mut laut, 0.6, 5.0, 100.0, RATE);
        let mut z = BausteinZustand::neu(48_000);
        let mut leise = sinus(200.0, 9600, 0.05);
        kompressor(&mut z, &mut leise, 0.6, 5.0, 100.0, RATE);
        let g_laut = spitze(&laut[9600..]) / 0.9;
        let g_leise = spitze(&leise[9600..]) / 0.05;
        assert!(g_laut < g_leise * 0.5, "laut {g_laut}, leise {g_leise}");
    }

    #[test]
    fn crush_und_zerren_veraendern_menge_null_nicht() {
        let original = sinus(440.0, 4800, 0.5);
        let mut a = original.clone();
        crush(&mut a, 0.0, 6.0);
        assert_eq!(a, original);
        let mut b = original.clone();
        crush(&mut b, 1.0, 3.0);
        assert_ne!(b, original);
        let mut z = BausteinZustand::neu(48_000);
        let mut c = original.clone();
        zerren(&mut z, &mut c, 0.4, 0.0, 6000.0, RATE);
        assert_eq!(c, original);
    }

    #[test]
    fn pumpen_duckt_auf_dem_schlag_und_erholt_sich() {
        let luecke = 0.5;
        assert!((pump_kurve(0.0, luecke, 0.6, 0.8) - 1.0).abs() < 1e-6);
        assert!((pump_kurve(0.018, luecke, 0.6, 0.8) - 0.4).abs() < 1e-3);
        assert!(pump_kurve(0.2, luecke, 0.6, 0.8) > 0.4 && pump_kurve(0.2, luecke, 0.6, 0.8) < 1.0);
        assert!((pump_kurve(0.45, luecke, 0.6, 0.8) - 1.0).abs() < 1e-6);
    }

    #[test]
    fn echo_wiederholt_nach_einer_achtel() {
        let mut e = Echo::neu(48_000);
        let fjs = 6000.0; // 120 BPM
        let mut ein = vec![0.0f32; 512 * 2];
        ein[0] = 1.0;
        ein[1] = 1.0;
        let mut alles = Vec::new();
        let still = vec![0.0f32; 512 * 2];
        for b in 0..60 {
            let mut out = vec![0.0f32; 512 * 2];
            e.rechnen(if b == 0 { &ein } else { &still }, &mut out, fjs);
            alles.extend_from_slice(&out);
        }
        let erstes = (0..alles.len() / 2).find(|&f| alles[f * 2].abs() > 0.5);
        assert_eq!(erstes, Some(12_000));
        let zweites = (12_001..alles.len() / 2).find(|&f| alles[f * 2].abs() > 0.05);
        assert!(
            zweites.is_some_and(|f| (23_990..24_010).contains(&f)),
            "{zweites:?}"
        );
    }

    /// Impuls ins Echo, Ausgang über `n` Frames (links, rechts); 1 Sechzehntel = 1000 Frames.
    fn echo_antwort(w: EchoWerte, n: usize) -> (Vec<f32>, Vec<f32>) {
        let mut e = Echo::neu(48_000);
        e.einstellen(w, 48_000);
        let mut ein = vec![0.0f32; n * 2];
        ein[0] = 1.0;
        ein[1] = 1.0;
        let mut out = vec![0.0f32; n * 2];
        e.rechnen(&ein, &mut out, 1000.0);
        (
            out.iter().step_by(2).copied().collect(),
            out.iter().skip(1).step_by(2).copied().collect(),
        )
    }

    #[test]
    fn echo_zeit_rueckkopplung_filter_und_ping_pong() {
        let spitze_bei = |x: &[f32]| {
            x.iter()
                .enumerate()
                .max_by(|a, b| a.1.abs().total_cmp(&b.1.abs()))
                .map(|(i, _)| i)
                .unwrap_or(0)
        };
        // ZEIT: 1/16, 1/8, 1/8 punktiert, 1/4, 1/4 punktiert — erste Wiederholung nach 1, 2, 3, 4, 6 Sechzehnteln.
        for (zeit, frames) in [(0u8, 1000), (1, 2000), (2, 3000), (3, 4000), (4, 6000)] {
            let (l, _) = echo_antwort(
                EchoWerte {
                    zeit,
                    ..Default::default()
                },
                7000,
            );
            assert!(
                (spitze_bei(&l[..frames + 500]) as i64 - frames as i64).abs() <= 2,
                "Zeit {zeit}"
            );
        }
        // RÜCKKOPPLUNG: die zweite Wiederholung ist um diesen Faktor leiser (gefiltert, darum ≤)
        let (l, _) = echo_antwort(
            EchoWerte {
                rueck: 60.0,
                filter: 0.0,
                ..Default::default()
            },
            4500,
        );
        let (w1, w2) = (
            l[1990..2010].iter().fold(0f32, |a, b| a.max(b.abs())),
            l[3990..4010].iter().fold(0f32, |a, b| a.max(b.abs())),
        );
        assert!((w2 / w1 - 0.6).abs() < 0.02, "{}", w2 / w1);
        // FILTER: mehr Filter = dumpfer = leisere Wiederholungen
        let (stark, _) = echo_antwort(
            EchoWerte {
                filter: 90.0,
                ..Default::default()
            },
            4500,
        );
        assert!(
            stark[3990..4010].iter().fold(0f32, |a, b| a.max(b.abs()))
                < l[3990..4010].iter().fold(0f32, |a, b| a.max(b.abs()))
        );
        // PING-PONG: erste Wiederholung nur links, zweite nur rechts
        let (l, r) = echo_antwort(
            EchoWerte {
                ping_pong: true,
                ..Default::default()
            },
            4500,
        );
        assert!(
            l[2000].abs() > 0.1 && r[2000] == 0.0,
            "{} {}",
            l[2000],
            r[2000]
        );
        assert!(
            r[4000].abs() > 0.0 && l[4000] == 0.0,
            "{} {}",
            l[4000],
            r[4000]
        );
        // Grundstellung: Achtel, 0,3, 0,3, kein Ping-Pong — und Stille-Grenze 8 s wie bisher
        let mut e = Echo::neu(48_000);
        e.einstellen(EchoWerte::default(), 48_000);
        assert_eq!(e.grenze, 8 * 48_000);
        e.einstellen(
            EchoWerte {
                rueck: 90.0,
                zeit: 4,
                ..Default::default()
            },
            48_000,
        );
        assert!(e.grenze > 60 * 48_000);
    }

    /// Stereo-Testsignal: Mitte und Seite getrennt als Sinus.
    fn ms(hz_mitte: f32, hz_seite: f32, n: usize, amp: f32) -> Vec<f32> {
        (0..n)
            .flat_map(|i| {
                let t = i as f32 * 2.0 * PI / RATE;
                let (m, s) = (amp * (t * hz_mitte).sin(), amp * (t * hz_seite).sin());
                [m + s, m - s]
            })
            .collect()
    }
    fn seite(d: &[f32]) -> f32 {
        d.chunks(2)
            .fold(0.0f32, |a, f| a.max((0.5 * (f[0] - f[1])).abs()))
    }

    #[test]
    fn breiter_ist_mitte_seite_mit_bass_mono_und_mono_bleibt_mono() {
        let summe = master_presets();
        let nr = |n: &str| summe.iter().position(|p| p.name == n).expect(n);
        assert_eq!(summe.len(), 15); // 2026-10-26: MAXIMIZER; F11: fünf Pedale
        // Mono bleibt genau mono (kein Chorus mehr, der den Bass verschmiert).
        let mut p = Platz::neu(48_000);
        p.setzen(Some(nr("WIDER")), 1.0);
        let mut mono = sinus(60.0, 48_000, 0.5);
        p.rechnen(&summe, &mut mono, RATE, takt0(), None);
        assert!(mono.chunks(2).all(|f| f[0] == f[1]));
        // Seite in den Höhen: lauter (×1,8); Seite im Bass (50 Hz): fast ganz in die Mitte.
        let mut hoch = ms(0.0, 2000.0, 48_000, 0.2);
        p.rechnen(&summe, &mut hoch, RATE, takt0(), None);
        assert!(
            (seite(&hoch[48_000..]) / 0.2 - 1.8).abs() < 0.05,
            "{}",
            seite(&hoch[48_000..])
        );
        let mut tief = ms(0.0, 50.0, 48_000, 0.2);
        let mut p2 = Platz::neu(48_000);
        p2.setzen(Some(nr("BASS MONO")), 1.0);
        p2.rechnen(&summe, &mut tief, RATE, takt0(), None);
        assert!(
            seite(&tief[48_000..]) < 0.2 * 0.25,
            "{}",
            seite(&tief[48_000..])
        );
        // BASS MONO lässt die Höhen-Seite (fast) stehen.
        let mut p3 = Platz::neu(48_000);
        p3.setzen(Some(nr("BASS MONO")), 1.0);
        let mut h2 = ms(0.0, 4000.0, 48_000, 0.2);
        p3.rechnen(&summe, &mut h2, RATE, takt0(), None);
        assert!(seite(&h2[48_000..]) > 0.19);
    }

    #[test]
    fn tape_waermt_ohne_zu_uebersteuern_und_luft_hebt_die_hoehen() {
        let summe = master_presets();
        let nr = |n: &str| summe.iter().position(|p| p.name == n).expect(n);
        let mut p = Platz::neu(48_000);
        p.setzen(Some(nr("TAPE")), 1.0);
        let mut leise = sinus(200.0, 48_000, 0.1);
        p.rechnen(&summe, &mut leise, RATE, takt0(), None);
        let g = spitze(&leise[24_000..]) / 0.1;
        assert!(g > 1.05 && g < 1.5, "leise Anteile etwas lauter: {g}");
        let mut laut = sinus(200.0, 48_000, 1.0);
        let mut p = Platz::neu(48_000);
        p.setzen(Some(nr("TAPE")), 1.0);
        p.rechnen(&summe, &mut laut, RATE, takt0(), None);
        assert!(spitze(&laut) <= 1.0, "{}", spitze(&laut));
        // Höhen werden etwas leiser (Band)
        let mut hell = sinus(16_000.0, 48_000, 0.1);
        let mut p = Platz::neu(48_000);
        p.setzen(Some(nr("TAPE")), 1.0);
        p.rechnen(&summe, &mut hell, RATE, takt0(), None);
        assert!(spitze(&hell[24_000..]) < 0.1);
        // LUFT: 14 kHz um rund 4 dB lauter, 200 Hz unverändert
        let mut p = Platz::neu(48_000);
        p.setzen(Some(nr("AIR")), 1.0);
        let mut glanz = sinus(14_000.0, 48_000, 0.1);
        p.rechnen(&summe, &mut glanz, RATE, takt0(), None);
        let db = 20.0 * (spitze(&glanz[24_000..]) / 0.1).log10();
        assert!((db - 4.0).abs() < 0.8, "{db}");
        let mut p = Platz::neu(48_000);
        p.setzen(Some(nr("AIR")), 1.0);
        let mut tief = sinus(200.0, 48_000, 0.1);
        p.rechnen(&summe, &mut tief, RATE, takt0(), None);
        assert!((spitze(&tief[24_000..]) / 0.1 - 1.0).abs() < 0.02);
    }

    /// Takt bei 120 BPM / 48 kHz (1 Sechzehntel = 6000 Frames), läuft ab Frame 0.
    fn takt120() -> Takt {
        Takt {
            anker_frame: 0,
            anker_pos: 0.0,
            frames_je_step: 6000.0,
            laeuft: true,
            frame: 0,
            kick: None,
            takt_steps: 16.0,
        }
    }
    fn platz(name: &str) -> (Vec<Preset>, Platz) {
        let p = presets();
        let mut pl = Platz::neu(48_000);
        pl.setzen(
            Some(p.iter().position(|x| x.name == name).expect(name)),
            1.0,
        );
        (p, pl)
    }
    fn energie(d: &[f32]) -> f32 {
        d.iter().map(|x| x * x).sum()
    }

    #[test]
    fn neue_spur_effekte_haben_ihre_rollen_und_hoechstens_16_je_rolle() {
        let p = presets();
        let ziel = |n: &str| {
            p.iter()
                .find(|x| x.name == n)
                .map(|x| x.ziel.clone())
                .expect(n)
        };
        assert_eq!(ziel("Float"), ["flaeche", "instrument"]);
        assert_eq!(ziel("Jet"), ["hat", "perc", "flaeche"]);
        assert_eq!(ziel("Chopped"), ["flaeche", "instrument"]);
        assert_eq!(ziel("Wander"), ["perc", "hat", "instrument", "flaeche"]);
        // Lauf 16 (Regel 12): TELEFON auch für Vocals (wiederverwendet).
        assert_eq!(
            ziel("Phone"),
            ["instrument", "flaeche", "snare", "clap", "vocals"]
        );
        for n in [
            "Presence",
            "De-Ess",
            "Radio",
            "Double",
            "Echo Throw",
            "Reverb",
            "Tune",
            "Harmony",
            "Vocoder",
        ] {
            assert_eq!(ziel(n), ["vocals"], "{n}");
        }
        // Vocals bekommen kein Pumpen (Willi 2026-10-20).
        assert!(!ziel("Pump").iter().any(|z| z == "vocals"));
        assert_eq!(ziel("Reverse Reverb"), ["snare", "clap", "perc"]);
        assert_eq!(ziel("Tape"), ["bass", "kick", "instrument", "flaeche"]);
        for rolle in [
            "kick",
            "snare",
            "clap",
            "hat",
            "perc",
            "fx",
            "bass",
            "flaeche",
            "instrument",
            "vocals",
        ] {
            let n = p
                .iter()
                .filter(|x| x.ziel.iter().any(|z| z == rolle))
                .count();
            // F11: Auf allen Spuren außer VOCALS führt das 16. Pad zu den Pedalen.
            let pads = if rolle == "vocals" { 16 } else { 15 };
            assert!(n <= pads, "{rolle}: {n}");
        }
        // Die alten Nummern bleiben (gespeicherte Ketten): die neuen hängen hinten an.
        assert_eq!(p[18].name, "Off the Record");
        // Lauf 17: die Stimm-Effekte hinter den Vocals-Presets aus Lauf 16.
        assert_eq!(p[31].name, "Reverb");
        assert_eq!(
            p[32..].iter().map(|x| x.name.as_str()).collect::<Vec<_>>(),
            [
                "Tune",
                "Harmony",
                "Vocoder",
                "Octave Fuzz",
                "Ring Mod",
                "Env Filter",
                "Hard Drive",
                "Swell"
            ]
        );
        // F11: jedes Pedal hat sein Preset (für die Pedale auf allen Drums zusammen).
        assert_eq!(
            pedal_presets(&p),
            [Some(35), Some(36), Some(37), Some(38), Some(39)]
        );
    }

    #[test]
    fn zerhackt_schaltet_im_sechzehntel_und_wandern_wandert_im_takt() {
        let (p, mut g) = platz("Chopped");
        let mut d = sinus(440.0, 24_000, 0.5);
        g.rechnen(&p, &mut d, RATE, takt120(), None);
        // erste Hälfte des Sechzehntels an, zweite aus (nach den Flanken)
        assert!(spitze(&d[2 * 1000..2 * 2900]) > 0.45);
        assert!(spitze(&d[2 * 3500..2 * 5900]) < 0.01); // Flanke 1,5 ms
        assert!(spitze(&d[2 * 6200..2 * 8900]) > 0.45);
        // gestoppt: offen
        let (p, mut g) = platz("Chopped");
        let mut d = sinus(440.0, 12_000, 0.5);
        g.rechnen(&p, &mut d, RATE, takt0(), None);
        assert!(spitze(&d[2 * 3200..]) > 0.45);
        // WANDERN: nach 4 Sechzehnteln ganz rechts (links leiser), nach 12 ganz links
        let (p, mut w) = platz("Wander");
        let mut d = sinus(440.0, 96_000, 0.5);
        w.rechnen(&p, &mut d, RATE, takt120(), None);
        let lr = |von: usize| {
            let a = &d[2 * von..2 * (von + 480)];
            (
                a.iter().step_by(2).fold(0f32, |m, x| m.max(x.abs())),
                a.iter()
                    .skip(1)
                    .step_by(2)
                    .fold(0f32, |m, x| m.max(x.abs())),
            )
        };
        let (l, r) = lr(24_000);
        assert!(l < 0.05 && r > 0.45, "{l} {r}");
        let (l, r) = lr(72_000);
        assert!(r < 0.05 && l > 0.45, "{l} {r}");
    }

    #[test]
    fn telefon_ist_duenn_schweben_und_jet_bewegen_den_klang() {
        // TELEFON: 100 Hz und 8 kHz deutlich leiser als 1,1 kHz
        let pegel_bei = |name: &str, hz: f32| {
            let (p, mut x) = platz(name);
            let mut d = sinus(hz, 24_000, 0.3);
            x.rechnen(&p, &mut d, RATE, takt0(), None);
            spitze(&d[24_000..])
        };
        assert!(pegel_bei("Phone", 1100.0) > 0.25);
        assert!(pegel_bei("Phone", 100.0) < 0.12);
        assert!(pegel_bei("Phone", 8000.0) < 0.12);
        // SCHWEBEN/JET: Pegel bleibt in der Nähe, der Klang ändert sich über die Zeit (nicht nur einmal gefiltert)
        for name in ["Float", "Jet"] {
            let (p, mut x) = platz(name);
            let mut d = sinus(880.0, 192_000, 0.3);
            let roh = d.clone();
            x.rechnen(&p, &mut d, RATE, takt0(), None);
            assert!(spitze(&d) < 0.6, "{name}: {}", spitze(&d));
            let e: Vec<f32> = (0..8)
                .map(|k| energie(&d[k * 48_000..(k + 1) * 48_000]))
                .collect();
            let (min, max) = e
                .iter()
                .fold((f32::MAX, 0f32), |(a, b), &x| (a.min(x), b.max(x)));
            assert!(max > 1.3 * min, "{name} bewegt sich: {e:?}");
            assert!(d != roh);
        }
    }

    #[test]
    fn rueckwaerts_hall_schwillt_bis_zum_schlag_einen_halben_takt_spaeter_an() {
        let (p, mut x) = platz("Reverse Reverb");
        let mut rh = RueckHall::neu(48_000);
        // Schlag auf Step 4 (Beat 2); ein Abschnitt = 8 Sechzehntel = 48 000 Frames.
        let mut d = vec![0.0f32; 2 * 144_000];
        for k in 0..600 {
            let v = 0.8 * (1.0 - k as f32 / 600.0) * if k % 2 == 0 { 1.0 } else { -1.0 };
            d[2 * (24_000 + k)] = v;
            d[2 * (24_000 + k) + 1] = v;
        }
        let roh = d.clone();
        x.rechnen(&p, &mut d, RATE, takt120(), Some(&mut rh));
        let nass: Vec<f32> = d.iter().zip(roh.iter()).map(|(a, b)| a - b).collect();
        // im eigenen Abschnitt nichts; im nächsten (48 000 … 96 000) schwillt es an und ist kurz vor Step 12
        // (72 000, die nächste Snare) am lautesten
        assert_eq!(energie(&nass[..2 * 48_000]), 0.0);
        let e = |a: usize, b: usize| energie(&nass[2 * a..2 * b]);
        assert!(
            e(64_000, 72_000) > 4.0 * e(48_000, 56_000),
            "{} {}",
            e(64_000, 72_000),
            e(48_000, 56_000)
        );
        assert!(e(68_000, 72_000) > e(72_000, 76_000));
        // ohne Puffer (Summe) wirkt der Baustein nicht
        let (p, mut x) = platz("Reverse Reverb");
        let mut d2 = roh.clone();
        x.rechnen(&p, &mut d2, RATE, takt120(), None);
        assert_eq!(d2, roh);
    }

    #[test]
    fn gegenpruefung_wandern_gestoppt_mitte_im_dreivierteltakt_und_tape_ab_aus() {
        // Befund 4: gestoppt in der Mitte (Stopp bei Step 5 hätte sonst ganz rechts gestanden)
        let (p, mut w) = platz("Wander");
        let mut d = sinus(440.0, 4800, 0.5);
        let roh = d.clone();
        w.rechnen(
            &p,
            &mut d,
            RATE,
            Takt {
                anker_pos: 4.0,
                ..takt0()
            },
            None,
        );
        assert_eq!(d, roh);
        // Befund 10: in 3/4 ein Durchlauf in 12 Sechzehnteln — nach 3 ganz rechts
        let (p, mut w) = platz("Wander");
        let mut d = sinus(440.0, 24_000, 0.5);
        w.rechnen(
            &p,
            &mut d,
            RATE,
            Takt {
                takt_steps: 12.0,
                ..takt120()
            },
            None,
        );
        let a = &d[2 * 18_000..2 * 18_480];
        assert!(a.iter().step_by(2).fold(0f32, |m, x| m.max(x.abs())) < 0.05);
        // Befund 5: TAPE mit 1 % lässt das Signal fast unverändert (wie LAUTER ab „aus“)
        let summe = master_presets();
        let mut t = Platz::neu(48_000);
        t.setzen(summe.iter().position(|x| x.name == "TAPE"), 0.01);
        let mut d = sinus(200.0, 24_000, 0.9);
        let roh = d.clone();
        t.rechnen(&summe, &mut d, RATE, takt0(), None);
        let abw = d
            .iter()
            .zip(&roh)
            .fold(0f32, |m, (a, b)| m.max((a - b).abs()));
        assert!(abw < 0.01, "{abw}");
    }

    #[test]
    fn gegenpruefung_rueckwaerts_hall_tempo_langsamer_mitten_im_abschnitt() {
        // Befund 1: vorher Unterlauf und Absturz, wenn das Tempo im Abschnitt sinkt (laufend und gestoppt)
        let (p, mut x) = platz("Reverse Reverb");
        let mut rh = RueckHall::neu(48_000);
        let mut d = sinus(200.0, 30_000, 0.5);
        x.rechnen(&p, &mut d, RATE, takt120(), Some(&mut rh));
        let langsam = Takt {
            anker_frame: 30_000,
            anker_pos: 5.0,
            frames_je_step: 7200.0,
            frame: 30_000,
            ..takt120()
        };
        let mut d = sinus(200.0, 30_000, 0.5);
        x.rechnen(&p, &mut d, RATE, langsam, Some(&mut rh));
        let mut d = sinus(200.0, 30_000, 0.5);
        x.rechnen(
            &p,
            &mut d,
            RATE,
            Takt {
                laeuft: false,
                frames_je_step: 6000.0,
                ..takt0()
            },
            Some(&mut rh),
        );
        let mut d = sinus(200.0, 30_000, 0.5);
        x.rechnen(
            &p,
            &mut d,
            RATE,
            Takt {
                laeuft: false,
                frames_je_step: 9000.0,
                ..takt0()
            },
            Some(&mut rh),
        );
        assert!(d.iter().all(|v| v.is_finite()));
    }

    /// Klang-Gate (FEHLER 59): je neuer Baustein Pegel, Dauerbetrieb und Stille danach — 10 s Ton, 10 s nichts.
    #[test]
    fn neue_bausteine_pegel_dauerbetrieb_und_still_danach() {
        for name in [
            "Float",
            "Jet",
            "Chopped",
            "Wander",
            "Phone",
            "Reverse Reverb",
            "Tape",
        ] {
            let (p, mut x) = platz(name);
            let mut rh = RueckHall::neu(48_000);
            let mut takt = takt120();
            let mut spitze_max = 0f32;
            let mut letzte = 0f32;
            for b in 0..(20 * 48_000 / 4800) {
                let mut d = if b < 100 {
                    sinus(220.0, 4800, 0.5)
                } else {
                    vec![0.0; 9600]
                };
                takt.frame = (b * 4800) as u64;
                x.rechnen(&p, &mut d, RATE, takt, Some(&mut rh));
                assert!(d.iter().all(|v| v.is_finite()), "{name}");
                spitze_max = spitze_max.max(spitze(&d));
                if b >= 190 {
                    letzte = letzte.max(spitze(&d));
                }
            }
            assert!(spitze_max < 1.0, "{name}: Spitze {spitze_max}");
            assert!(
                letzte < 1e-4,
                "{name}: klingt nach 9 s Stille noch {letzte}"
            );
        }
    }

    fn takt0() -> Takt {
        Takt {
            anker_frame: 0,
            anker_pos: 0.0,
            frames_je_step: 8000.0,
            laeuft: false,
            frame: 0,
            kick: None,
            takt_steps: 16.0,
        }
    }

    #[test]
    fn lauter_menge_regelt_stufenlos_ab_aus() {
        // Abschluss-Prüfung Lauf 9: 1 % ändert eine Spitze von 0,9 kaum, 100 % begrenzt unter die Grenze.
        let spitze = |menge: f32| {
            let mut d = [0.9f32, -0.9, 0.05];
            super::lauter(&mut d, 6.0, menge);
            d
        };
        let wenig = spitze(0.01);
        assert!((wenig[0] - 0.9).abs() < 0.01, "{wenig:?}");
        let voll = spitze(1.0);
        assert!(
            voll[0] < LAUTER_GRENZE && voll[1] > -LAUTER_GRENZE,
            "{voll:?}"
        );
        assert!(voll[2] > 0.09, "leise Stellen doppelt so laut: {voll:?}");
        assert_eq!(spitze(0.0), [0.9, -0.9, 0.05]);
    }

    /// Lauter Mix-Ersatz: Rauschen mit harten Schlägen (Spitze 1,0) alle 0,25 s, dazu ein Bass-Sinus.
    fn schlaege(rate: f32, sek: f32) -> Vec<f32> {
        let n = (rate * sek) as usize;
        let mut z: u32 = 7;
        (0..n)
            .flat_map(|i| {
                z = z.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let rausch = ((z >> 9) as f32 / (1u32 << 23) as f32 - 0.5) * 0.2;
                let t = i as f32 / rate;
                let schlag = (-(t % 0.25) * 40.0).exp() * (t * 60.0 * 2.0 * PI).sin() * 0.7;
                let bass = 0.2 * (t * 55.0 * 2.0 * PI).sin();
                let s = (rausch + schlag + bass).clamp(-1.0, 1.0);
                [s, s * 0.8]
            })
            .collect()
    }

    fn maximiert(d: &[f32], menge: f32, rate: u32, block: usize) -> Vec<f32> {
        let summe = master_presets();
        let nr = summe
            .iter()
            .position(|p| p.name == "MAXIMIZER")
            .expect("MAXIMIZER");
        let mut platz = Platz::neu(rate);
        platz.setzen(Some(nr), menge);
        let mut aus = d.to_vec();
        let takt = Takt {
            anker_frame: 0,
            anker_pos: 0.0,
            frames_je_step: rate as f64 / 8.0,
            laeuft: false,
            frame: 0,
            kick: None,
            takt_steps: 16.0,
        };
        for teil in aus.chunks_mut(block * 2) {
            platz.rechnen(&summe, teil, rate as f32, takt, None);
        }
        aus
    }

    #[test]
    fn maximizer_haelt_die_decke_bei_jeder_rate_und_blockgroesse() {
        // Willi 2026-10-26: Export zu leise. Bei voller Menge +8 dB; keine Spitze über −1 dBFS (0,891), bei 44,1, 48 und
        // 96 kHz; das Ergebnis hängt nicht von der Blockgröße ab.
        for rate in [44_100u32, 48_000, 96_000] {
            let ein = schlaege(rate as f32, 2.0);
            let aus = maximiert(&ein, 1.0, rate, 512);
            let decke = 10f32.powf(-1.0 / 20.0);
            // A1: die ersten Frames nach dem Leeren laufen unverzögert (Einlauf), danach hält die Vorausschau die Decke.
            let einlauf = (vorausschau(rate) + (EINLAUF_S * rate as f32) as usize + 1) * 2;
            assert!(
                spitze(&aus[einlauf..]) <= decke + 1e-5,
                "{rate}: {}",
                spitze(&aus[einlauf..])
            ); // Rundung des Mittels
            assert!(
                spitze(&aus) > decke * 0.98,
                "{rate}: die Decke wird erreicht"
            );
            let rms = |d: &[f32]| (d.iter().map(|x| x * x).sum::<f32>() / d.len() as f32).sqrt();
            let mehr = 20.0 * (rms(&aus) / rms(&ein)).log10();
            assert!(mehr > 3.0, "{rate}: deutlich lauter, {mehr:.1} dB");
            for block in [1usize, 37, 4096] {
                let b = maximiert(&ein, 1.0, rate, block);
                assert!(
                    aus.iter().zip(&b).all(|(x, y)| x.to_bits() == y.to_bits()),
                    "{rate} Block {block}"
                );
            }
        }
    }

    #[test]
    fn maximizer_hebt_leises_um_die_menge_an_und_verzoegert_um_die_vorausschau() {
        // Leiser Sinus (−20 dBFS): kein Eingriff der Decke, also genau +8 dB × Menge, L − 1 Frames später.
        let ein = sinus(220.0, 4800, 0.1);
        let l = vorausschau(48_000) - 1;
        for (menge, db) in [(1.0f32, 8.0f32), (0.5, 4.0), (0.01, 0.08)] {
            let aus = maximiert(&ein, menge, 48_000, 256);
            let g = 10f32.powf(db / 20.0);
            // A1: nach dem Einlauf genau verzögert; davor unverzögert statt Stille (kein Knack beim Einschalten).
            let einlauf = vorausschau(48_000) + (EINLAUF_S * 48_000.0) as usize + 1;
            for i in einlauf - l..ein.len() / 2 - l {
                assert!(
                    (aus[(i + l) * 2] - ein[i * 2] * g).abs() < 1e-5,
                    "Menge {menge}, Frame {i}"
                );
            }
            for i in 0..l {
                assert!(
                    (aus[i * 2] - ein[i * 2] * g).abs() < 1e-5,
                    "Menge {menge}: erst unverzögert, Frame {i}"
                );
            }
        }
        // Menge 0 und ohne Preset: unverändert, ohne Verzögerung.
        assert_eq!(maximiert(&ein, 0.0, 48_000, 256), ein);
    }
}
