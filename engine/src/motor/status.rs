//! Was der Audio-Thread veröffentlicht (`Status`, `Pegel`) und die Seite der Bedienung (`Steuerung`).

use super::*;

/// Was der Audio-Thread nach jedem Block veröffentlicht (für die Anzeige auf Hörzeit, L9).
#[derive(Debug, Default)]
pub struct Status {
    pub(super) laeuft: AtomicBool,
    /// Laufender Teil (Lauf 9) und Position seines Anfangs (Sechzehntel, f64-Bits).
    pub(super) teil: AtomicU64,
    pub(super) start: AtomicU64,
    /// Position (Sechzehntel) am Anfang des zuletzt gerechneten Blocks, als f64-Bits.
    pub(super) pos: AtomicU64,
    /// Frames je Sechzehntel, als f64-Bits.
    pub(super) frames_je_step: AtomicU64,
    /// Frame-Zähler am Anfang des zuletzt gerechneten Blocks.
    pub(super) frame: AtomicU64,
    /// Lauf 12, T6 (B37, Regel E16/E17): Spitzenpegel seit dem letzten Abholen — je Spur (nach Fader und Spur-Effekten,
    /// vor Master), die Summe links/rechts vor dem Schutz-Limiter und dessen stärkster Eingriff in dB. Als f32-Bits:
    /// für Zahlen ≥ 0 wächst das Bitmuster mit dem Wert, darum genügt `fetch_max` (keine Sperre im Audio-Thread).
    pub(super) spur_pegel: [AtomicU32; SPUREN],
    pub(super) summe_pegel: [AtomicU32; 2],
    pub(super) eingriff_db: AtomicU32,
    /// Lauf 16 (B34): Take-Aufnahme — Nummer, Anfang und Ende als Frame + 1 (0 = noch nicht).
    pub(super) take_nr: AtomicU32,
    pub(super) take_start: AtomicU64,
    pub(super) take_ende: AtomicU64,
}

/// Abgeholte Pegel (Lauf 12, T6): Spitzenwerte linear (1 = 0 dBFS), Eingriff des Limiters in dB (0 = greift nicht).
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Pegel {
    pub spuren: [f32; SPUREN],
    pub links: f32,
    pub rechts: f32,
    pub eingriff_db: f32,
}

impl Status {
    pub fn laeuft(&self) -> bool {
        self.laeuft.load(Ordering::Acquire)
    }
    pub fn position(&self) -> f64 {
        f64::from_bits(self.pos.load(Ordering::Acquire))
    }
    pub fn frames_je_step(&self) -> f64 {
        f64::from_bits(self.frames_je_step.load(Ordering::Acquire))
    }
    pub fn frame(&self) -> u64 {
        self.frame.load(Ordering::Acquire)
    }
    /// Lauf 16 (B34): Stand der Take-Aufnahme — Nummer, Anfang und Ende (Frames des Motors), sobald bekannt.
    pub fn take_stand(&self) -> (u32, Option<u64>, Option<u64>) {
        let f = |a: &AtomicU64| a.load(Ordering::Acquire).checked_sub(1);
        // Ende vor Anfang lesen: ist das Ende da, ist es der Anfang auch (geschrieben in umgekehrter Folge).
        let ende = f(&self.take_ende);
        (
            self.take_nr.load(Ordering::Acquire),
            f(&self.take_start),
            ende,
        )
    }
    pub fn teil(&self) -> usize {
        self.teil.load(Ordering::Acquire) as usize
    }
    pub fn start(&self) -> f64 {
        f64::from_bits(self.start.load(Ordering::Acquire))
    }
    /// Spitzenpegel seit dem letzten Aufruf (setzt sie zurück). Für die Oberfläche, nie im Audio-Thread.
    pub fn pegel_abholen(&self) -> Pegel {
        let hol = |a: &AtomicU32| f32::from_bits(a.swap(0, Ordering::AcqRel));
        Pegel {
            spuren: std::array::from_fn(|i| hol(&self.spur_pegel[i])),
            links: hol(&self.summe_pegel[0]),
            rechts: hol(&self.summe_pegel[1]),
            eingriff_db: hol(&self.eingriff_db),
        }
    }
    pub(super) fn pegel_melden(a: &AtomicU32, wert: f32) {
        if wert.is_finite() && wert > 0.0 {
            a.fetch_max(wert.to_bits(), Ordering::AcqRel);
        }
    }
}

/// Seite der Bedienung (UI-Thread).
pub struct Steuerung {
    pub(super) tx: Producer<Befehl>,
    pub(super) muell: Consumer<Arc<Klang>>,
    pub status: Arc<Status>,
    /// Swing und Tempo-Faktor je Teil und Spur, wie zuletzt gesendet (für `steps_bei` und `lage` im laufenden Teil).
    pub(super) swing: [[f64; SPUREN]; TEILE],
    pub(super) faktor: [[f64; crate::sequencer::BAHNEN]; TEILE],
}

impl Steuerung {
    /// Schickt einen Befehl. Bei voller Warteschlange kommt er zurück (die Bedienung versucht es erneut).
    // Ausnahme (F27): `Befehl::Form` ist mit UNISON-Cent und Vibrato-Einblende 130 statt 128 Byte groß. Der Befehl geht
    // als Wert durch den lock-freien Ring zum Audio-Thread; eine Box würde dort Speicher freigeben (AGENTS.md, Rust-Regeln).
    #[allow(clippy::result_large_err)]
    pub fn senden(&mut self, b: Befehl) -> Result<(), Befehl> {
        self.aufraeumen();
        match &b {
            Befehl::Swing { teil, spur, anteil } if *spur < SPUREN => {
                for t in teile_von(*teil) {
                    self.swing[t][*spur] = *anteil;
                }
            }
            Befehl::SpurTempo { teil, spur, stufe } if *spur < crate::sequencer::BAHNEN => {
                for t in teile_von(*teil) {
                    self.faktor[t][*spur] = FAKTOREN[(*stufe).min(2)];
                }
            }
            Befehl::Leeren => {
                self.swing = [[0.0; SPUREN]; TEILE];
                self.faktor = [[1.0; crate::sequencer::BAHNEN]; TEILE];
            }
            _ => {}
        }
        self.tx.push(b).map_err(|rtrb::PushError::Full(b)| b)
    }

    /// Step je Spur seit dem Anfang des laufenden Teils (die Oberfläche rechnet `% Länge`) bei der globalen
    /// Position `pos`.
    pub fn steps_bei(&self, pos: f64) -> [u64; SPUREN] {
        let rel = pos - self.status.start();
        let t = self.status.teil().min(TEILE - 1);
        std::array::from_fn(|i| step_bei(rel, self.swing[t][i], self.faktor[t][i]))
    }

    /// Lage in Steps der Spur `spur` (mit Bruchteil, seit Anfang des laufenden Teils) bei der gehörten Position
    /// `pos`; `None`, solange nichts läuft oder der Vorzähler zählt (Live-Aufnahme, Lauf 7, T9).
    pub fn lage(&self, spur: usize, pos: f64) -> Option<f64> {
        let rel = pos - self.status.start();
        if !self.status.laeuft() || rel < 0.0 || spur >= crate::sequencer::BAHNEN {
            return None;
        }
        let t = self.status.teil().min(TEILE - 1);
        // Die Summen-Bahn (B4) hat keinen Swing.
        let swing = self.swing[t].get(spur).copied().unwrap_or(0.0);
        Some(crate::sequencer::lage(rel, swing, self.faktor[t][spur]))
    }

    /// Gibt Klänge frei, die der Audio-Thread nicht mehr braucht. Muss regelmäßig laufen, auch wenn keine Befehle
    /// gesendet werden (beim reinen Abspielen endet jede Stimme mit einem Eintrag in der Müll-Warteschlange).
    pub fn aufraeumen(&mut self) {
        while let Ok(k) = self.muell.pop() {
            drop(k);
        }
    }
}
