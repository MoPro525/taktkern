//! Tonhöhe messen (YIN, de Cheveigné & Kawahara 2002: kumulativ normierte Differenzfunktion, erste Senke unter 0,15 —
//! fängt die Oktavfehler einer reinen Autokorrelation bei verzerrten 808ern). Seit Lauf 12 (B39) misst der Test
//! `grundton_808.rs` damit die langen 808er; seit Lauf 15 (B33, Regel 11) schlägt dieselbe Messung Art und Grundton
//! eigener Samples vor; seit Lauf 17 (B46) misst sie beim Laden eines Takes seinen Tonhöhenverlauf (`Tonspur`) für
//! KORRIGIEREN und HARMONIE. Läuft nie im Audio-Callback.

use crate::bibliothek::Zone;

/// Grundfrequenz (Hz) im Fenster `x` nach YIN zwischen `min_hz` und `max_hz`; `None` ohne erkennbare Periode.
pub fn yin(x: &[f32], rate: f32, min_hz: f32, max_hz: f32) -> Option<f32> {
    yin_mit_klarheit(x, rate, min_hz, max_hz).map(|(hz, _)| hz)
}

/// Wie `yin`, dazu der Wert der normierten Differenzfunktion in der Senke (0 = ganz periodisch, bis 0,15).
pub fn yin_mit_klarheit(x: &[f32], rate: f32, min_hz: f32, max_hz: f32) -> Option<(f32, f32)> {
    let (min_tau, max_tau) = (((rate / max_hz) as usize).max(2), (rate / min_hz) as usize);
    let n = x.len().saturating_sub(max_tau);
    if n < max_tau || max_tau <= min_tau + 1 {
        return None;
    }
    let mut d = vec![0f64; max_tau + 1];
    for (tau, dt) in d.iter_mut().enumerate().skip(1) {
        *dt = (0..n)
            .map(|i| (x[i] as f64 - x[i + tau] as f64).powi(2))
            .sum();
    }
    let mut cmnd = vec![1f64; max_tau + 1];
    let mut summe = 0f64;
    for tau in 1..=max_tau {
        summe += d[tau];
        cmnd[tau] = d[tau] * tau as f64 / summe.max(1e-30);
    }
    let mut tau = (min_tau..max_tau).find(|&t| cmnd[t] < 0.15)?;
    while tau + 1 < max_tau && cmnd[tau + 1] < cmnd[tau] {
        tau += 1;
    }
    // Parabel durch die Senke
    let (a, b, c) = (cmnd[tau - 1], cmnd[tau], cmnd[tau + 1]);
    let nenner = a - 2.0 * b + c;
    let versatz = if nenner.abs() > 1e-12 {
        0.5 * (a - c) / nenner
    } else {
        0.0
    };
    Some((rate / (tau as f64 + versatz) as f32, b as f32))
}

/// Hz → MIDI-Ton mit Bruchteil (A4 = 440 Hz = 69).
pub fn midi(hz: f32) -> f32 {
    69.0 + 12.0 * (hz / 440.0).log2()
}

/// MIDI-Ton mit Bruchteil → Hz.
pub fn hz(midi: f32) -> f32 {
    440.0 * 2f32.powf((midi - 69.0) / 12.0)
}

// ---------- Lauf 17 (B46): Tonhöhenverlauf eines Takes ----------

/// Stimmumfang, den die Messung sucht (Bass bis hohe Sopranlage).
pub const STIMME_MIN_HZ: f32 = 70.0;
pub const STIMME_MAX_HZ: f32 = 1000.0;
/// Abstand der Messpunkte.
pub const HOP_S: f32 = 0.005;
/// Unter diesem Pegel (Effektivwert über ±10 ms) ist es Stille, auch wenn YIN eine Periode fände (Rauschen, Hall).
const STILL_DB: f32 = -50.0;
/// Periode, mit der die Tonhöhenverschiebung stimmlose Stellen in Körner teilt (sie verschiebt dort nichts).
pub const STIMMLOS_PERIODE_S: f32 = 0.004;
/// Ränder einer stimmhaften Stelle: so lange blendet `stimmhaft` ein bzw. aus (gegen Knacken).
const RAND_S: f32 = 0.010;
/// Kürzer ist keine gesungene Silbe: eine stimmhafte Stelle unter 30 ms (ein Klick, ein Knacken, der Anschlag eines
/// Konsonanten) gilt als stimmlos — KORRIGIEREN und HARMONIE lassen sie unverändert (K1).
const MIN_STIMMHAFT_S: f32 = 0.030;
/// Der ruhige Verlauf (Wahl des Zieltons) mittelt ±100 ms — eine Vibrato-Periode bei 5 Hz, so kippt ein Ton genau zwischen
/// zwei Tönen der Tonleiter nicht mit jedem Schwung.
const RUHIG_S: f32 = 0.100;

/// Tonhöhenverlauf eines Takes: je Messpunkt (alle `hop` Frames der Zone) der Ton (MIDI mit Bruchteil, 0 = stimmlos), sein
/// ruhiger Verlauf (gemittelt, für die Wahl des Zieltons) und wie stimmhaft (0–1, an den Rändern eingeblendet) die Stelle
/// ist. Wird beim Laden des Takes einmal gerechnet (Lade-Faden) — weil der ganze Take da ist,
/// mitteln die Werte nach vorn und hinten, ohne Verzögerung; der Audio-Thread schlägt nur nach (`bei`).
#[derive(Debug, Clone)]
pub struct Tonspur {
    pub hop: usize,
    pub rate: u32,
    pub ton: Vec<f32>,
    pub ruhig: Vec<f32>,
    pub stimmhaft: Vec<f32>,
}

/// Die Stelle `pos` (Frames der Zone): Ton und ruhiger Ton (0 = stimmlos), stimmhaft, Periode in Frames der Zone.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Lage {
    pub ton: f32,
    pub ruhig: f32,
    pub stimmhaft: f32,
    pub periode: f64,
}

/// Tiefpass zweiter Ordnung (RBJ) in Folge, für das Herunterrechnen vor der Messung.
fn tiefpass(x: &mut [f32], hz: f32, rate: f32, q: f32) {
    let w = std::f32::consts::TAU * hz / rate;
    let (sw, cw) = w.sin_cos();
    let alpha = sw / (2.0 * q);
    let a0 = 1.0 + alpha;
    let b0 = (1.0 - cw) / 2.0 / a0;
    let b1 = (1.0 - cw) / a0;
    let (a1, a2) = (-2.0 * cw / a0, (1.0 - alpha) / a0);
    let (mut x1, mut x2, mut y1, mut y2) = (0f32, 0f32, 0f32, 0f32);
    for v in x.iter_mut() {
        let y = b0 * *v + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
        (x2, x1, y2, y1) = (x1, *v, y1, y);
        *v = y;
    }
}

/// Feinmessung an der vollen Rate: Senke der Differenzfunktion um `tau0` (± 2 Frames), Parabel durch die Senke.
fn verfeinern(m: &[f32], mitte: usize, tau0: f64, n: usize) -> Option<f64> {
    let t0 = tau0.round() as usize;
    if t0 < 4 || mitte < n || mitte + t0 + 3 > m.len() {
        return None;
    }
    let d = |tau: usize| -> f64 {
        (mitte - n..mitte)
            .map(|i| (m[i] as f64 - m[i + tau] as f64).powi(2))
            .sum()
    };
    let werte: Vec<(usize, f64)> = (t0 - 2..=t0 + 2).map(|t| (t, d(t))).collect();
    let k = (1..4).min_by(|&a, &b| werte[a].1.total_cmp(&werte[b].1))?;
    let (a, b, c) = (werte[k - 1].1, werte[k].1, werte[k + 1].1);
    let nenner = a - 2.0 * b + c;
    let versatz = if nenner.abs() > 1e-18 {
        0.5 * (a - c) / nenner
    } else {
        0.0
    };
    Some(werte[k].0 as f64 + versatz.clamp(-1.0, 1.0))
}

impl Tonspur {
    /// Misst den Verlauf einer Zone (Mono-Summe): YIN auf ~12 kHz heruntergerechnet je 5 ms (Fenster ±1 Periode der
    /// tiefsten Stimme), dann an der vollen Rate verfeinert; Ausreißer einzelner Messpunkte per Median aus drei.
    pub fn analysieren(z: &Zone) -> Self {
        let rate = z.rate.max(1);
        let rf = rate as f32;
        let n = z.frames();
        let hop = ((rf * HOP_S).round() as usize).max(1);
        let m: Vec<f32> = z
            .stereo()
            .as_chunks::<2>()
            .0
            .iter()
            .map(|f| (f[0] + f[1]) * 0.5)
            .collect();
        let teil = ((rf / 12_000.0).round() as usize).max(1);
        let rd = rf / teil as f32;
        let mut tief = m.clone();
        // Butterworth 4. Ordnung bei 2,5 kHz (zwei Stufen) gegen Spiegelfrequenzen beim Herunterrechnen.
        tiefpass(&mut tief, 2500f32.min(rd * 0.4), rf, 0.541);
        tiefpass(&mut tief, 2500f32.min(rd * 0.4), rf, 1.307);
        let d: Vec<f32> = tief.iter().step_by(teil).copied().collect();
        let mt = (rd / STIMME_MIN_HZ) as usize;
        let mt_voll = (rf / STIMME_MIN_HZ) as usize;
        let rms_halb = (rf * 0.010) as usize;
        let punkte = n.div_ceil(hop);
        let mut ton = vec![0f32; punkte];
        let mut fenster = vec![0f32; 2 * mt + 1];
        for (i, t) in ton.iter_mut().enumerate() {
            let c = i * hop;
            let (a, b) = (c.saturating_sub(rms_halb), (c + rms_halb).min(n));
            if b <= a {
                continue;
            }
            let leistung = m[a..b].iter().map(|x| x * x).sum::<f32>() / (b - a) as f32;
            if 10.0 * leistung.max(1e-20).log10() < STILL_DB {
                continue;
            }
            let cd = (c / teil) as isize;
            for (k, w) in fenster.iter_mut().enumerate() {
                let j = cd - mt as isize + k as isize;
                *w = if j >= 0 && (j as usize) < d.len() {
                    d[j as usize]
                } else {
                    0.0
                };
            }
            let Some((f, _)) = yin_mit_klarheit(&fenster, rd, STIMME_MIN_HZ, STIMME_MAX_HZ) else {
                continue;
            };
            let tau =
                verfeinern(&m, c, rf as f64 / f as f64, mt_voll).unwrap_or(rf as f64 / f as f64);
            *t = midi((rf as f64 / tau) as f32);
        }
        // Ausreißer (Oktavfehler, auch über einige Messpunkte): weicht ein Punkt mehr als 3 Halbtöne vom Median der
        // stimmhaften Punkte in ±50 ms ab, gilt der Median.
        let roh = ton.clone();
        let mut nachbarn = Vec::with_capacity(21);
        for i in 0..punkte {
            if roh[i] <= 0.0 {
                continue;
            }
            nachbarn.clear();
            nachbarn.extend(
                roh[i.saturating_sub(10)..(i + 11).min(punkte)]
                    .iter()
                    .filter(|&&x| x > 0.0),
            );
            nachbarn.sort_by(f32::total_cmp);
            let median = nachbarn[nachbarn.len() / 2];
            if (roh[i] - median).abs() > 3.0 {
                ton[i] = median;
            }
        }
        // Stimmhaft mit Rändern; ruhiger Verlauf innerhalb der stimmhaften Stelle.
        let rand = |abstand: usize, s: f32| ((abstand as f32 - 0.5) * HOP_S / s).clamp(0.0, 1.0);
        let mut stimmhaft = vec![0f32; punkte];
        let mut ruhig = vec![0f32; punkte];
        let mittel = (RUHIG_S / HOP_S).round() as usize;
        let mut i = 0;
        while i < punkte {
            if ton[i] <= 0.0 {
                i += 1;
                continue;
            }
            let anfang = i;
            while i < punkte && ton[i] > 0.0 {
                i += 1;
            }
            let ende = i; // exklusiv
            if ((ende - anfang) as f32) * HOP_S < MIN_STIMMHAFT_S {
                ton[anfang..ende].fill(0.0);
                continue;
            }
            for k in anfang..ende {
                let abstand = (k - anfang + 1).min(ende - k);
                stimmhaft[k] = rand(abstand, RAND_S);
                let (a, b) = (
                    k.saturating_sub(mittel).max(anfang),
                    (k + mittel + 1).min(ende),
                );
                ruhig[k] = ton[a..b].iter().sum::<f32>() / (b - a) as f32;
            }
        }
        Self {
            hop,
            rate,
            ton,
            ruhig,
            stimmhaft,
        }
    }

    /// Die Stelle `pos` (Frames der Zone), zwischen zwei Messpunkten linear; der Ton nur zwischen zwei stimmhaften, sonst
    /// der nähere stimmhafte.
    pub fn bei(&self, pos: f64) -> Lage {
        let n = self.ton.len();
        let stimmlos = Lage {
            ton: 0.0,
            ruhig: 0.0,
            stimmhaft: 0.0,
            periode: (STIMMLOS_PERIODE_S * self.rate as f32) as f64,
        };
        if n == 0 || pos.is_nan() || pos < 0.0 {
            return stimmlos;
        }
        let f = pos / self.hop as f64;
        let i = (f.floor() as usize).min(n - 1);
        let j = (i + 1).min(n - 1);
        let t = (f - i as f64).clamp(0.0, 1.0) as f32;
        let mix = |v: &[f32]| v[i] + (v[j] - v[i]) * t;
        let stimmhaft_mix = |v: &[f32]| match (v[i] > 0.0, v[j] > 0.0) {
            (true, true) => v[i] + (v[j] - v[i]) * t,
            (true, false) => v[i],
            (false, true) => v[j],
            _ => 0.0,
        };
        let ton = stimmhaft_mix(&self.ton);
        Lage {
            ton,
            ruhig: stimmhaft_mix(&self.ruhig),
            stimmhaft: mix(&self.stimmhaft),
            periode: if ton > 0.0 {
                self.rate as f64 / hz(ton) as f64
            } else {
                stimmlos.periode
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sinus_wird_auf_einen_hundertstel_halbton_genau_gemessen() {
        for hz in [55.0f32, 110.0, 261.63, 440.0, 880.0] {
            let rate = 48_000.0;
            let x: Vec<f32> = (0..9600)
                .map(|i| (std::f32::consts::TAU * hz * i as f32 / rate).sin())
                .collect();
            let g = yin(&x, rate, 30.0, 1200.0).expect("Ton");
            assert!((midi(g) - midi(hz)).abs() < 0.05, "{hz}: {g}");
        }
        // Rauschen hat keine Periode.
        let mut z = 12345u32;
        let rauschen: Vec<f32> = (0..9600)
            .map(|_| {
                z = z.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                (z >> 8) as f32 / 8_388_608.0 - 1.0
            })
            .collect();
        assert_eq!(yin(&rauschen, 48_000.0, 30.0, 1200.0), None);
    }
}
