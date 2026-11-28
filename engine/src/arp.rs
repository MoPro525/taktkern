//! ARP als Spielart eines Steps (Lauf 9, T8; Willi): Ein Step mit mehreren Tönen spielt sie nacheinander über seine
//! Länge — AUF, AB oder AUF+AB — im ARP-TEMPO 1/8, 1/16 oder 1/32. Ein Step mit nur einem Ton spielt normal. Jeder
//! Arp-Ton klingt einen halben Arp-Schritt (GATE 50 %, die Grundstellung des Arps aus Lauf 7; Vorbild Digitone).
//!
//! Vorab angelegt, ohne Speicheranforderung; der Motor ruft `naechster`/`schlag` zwischen seinen Terminen auf, damit
//! jeder Arp-Ton sample-genau sitzt.

use crate::sequencer::Toene;

/// Spielart eines Steps (Reihe 4 der AKKORD-Pads).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Spielart {
    #[default]
    Zusammen,
    Auf,
    Ab,
    AufAb,
}

impl Spielart {
    pub fn aus_zahl(n: u8) -> Self {
        match n {
            1 => Spielart::Auf,
            2 => Spielart::Ab,
            3 => Spielart::AufAb,
            _ => Spielart::Zusammen,
        }
    }
}

/// Arp-Schritt in Sechzehnteln: ARP-TEMPO 0 = 1/8, 1 = 1/16, 2 = 1/32.
pub fn schritt(tempo: u8) -> f64 {
    [2.0, 1.0, 0.5][tempo.min(2) as usize]
}

/// Anteil des Arp-Schritts, den ein Ton klingt.
pub const GATE: f64 = 0.5;

/// Ein laufendes Arpeggio.
#[derive(Debug, Clone, Copy, Default)]
pub struct Lauf {
    pub aktiv: bool,
    /// Genauer Zeitpunkt (Frame, mit Bruchteil) des nächsten Arp-Tons: wächst je Ton um den Arp-Schritt, der in
    /// diesem Moment gilt. Wird das Tempo gedreht, geht es von hier weiter (Prüfbefund 1, Lauf 7: absolut ab dem
    /// ersten Ton gerechnet, holte ein schnellerer Schritt alle „verpassten“ Töne auf einmal nach).
    pub ziel: f64,
    /// Absoluter Frame des nächsten Arp-Tons und Ende der Note.
    pub naechster: u64,
    pub bis: u64,
    pub zaehler: u32,
    pub velo: u8,
    pub art: Spielart,
    pub tempo: u8,
    /// Töne des Steps, aufsteigend, und seine LOCK-Werte.
    pub toene: Toene,
    pub locks: crate::formung::Locks,
    /// Lauf 17 (B46): Arpeggio einer stummen Spur, die einem VOCODER ihre Töne gibt — klingt nicht.
    pub stumm: bool,
}

/// Ton Nummer `zaehler` des Arpeggios aus den Tönen `toene` (aufsteigend sortiert).
pub fn ton(art: Spielart, toene: &[u8], zaehler: u32) -> Option<u8> {
    let n = toene.len();
    if n == 0 {
        return None;
    }
    let z = zaehler as usize;
    let i = match art {
        Spielart::Ab => n - 1 - z % n,
        // AUF+AB ohne doppelte Endtöne: 0 1 2 3 2 1 0 1 …
        Spielart::AufAb => {
            let periode = (2 * n).saturating_sub(2).max(1);
            let p = z % periode;
            if p < n { p } else { periode - p }
        }
        Spielart::Auf | Spielart::Zusammen => z % n,
    };
    Some(toene[i])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auf_ab_aufab() {
        let t = [57, 60, 64];
        let folge = |a: Spielart| -> Vec<u8> { (0..8).filter_map(|z| ton(a, &t, z)).collect() };
        assert_eq!(folge(Spielart::Auf), vec![57, 60, 64, 57, 60, 64, 57, 60]);
        assert_eq!(folge(Spielart::Ab), vec![64, 60, 57, 64, 60, 57, 64, 60]);
        assert_eq!(folge(Spielart::AufAb), vec![57, 60, 64, 60, 57, 60, 64, 60]);
        assert_eq!(ton(Spielart::Auf, &[], 0), None);
        assert_eq!(Spielart::aus_zahl(9), Spielart::Zusammen);
        assert_eq!(
            [schritt(0), schritt(1), schritt(2), schritt(7)],
            [2.0, 1.0, 0.5, 0.5]
        );
    }
}
