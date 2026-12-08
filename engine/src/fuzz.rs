//! OCTAVE FUZZ (Backlog F11, Regeln P1–P7, Willi 2026-11-27: „Ja, so bauen“). Vorbild: Univox Super-Fuzz / Boss FZ-2 /
//! Behringer SF300 (Recherche `docs/recherche/2026-11-27-super-fuzz-und-pedale.md`). Kein Nachbau der Schaltung,
//! sondern ihr Signalweg:
//!
//! 1. Vorverstärkung (GAIN), bezogen auf den Pegel, den die Spur gerade hat — so klingt der Effekt auf einer leisen
//!    Spur wie auf einer lauten, und sein Ausgang ist etwa so laut wie sein Eingang (Pegelausgleich, P4).
//! 2. Oktav-Zweig (OCTAVE): Betrag des Signals ohne Gleichanteil, zum Original gemischt. Das verdoppelt die Frequenz.
//! 3. Harter, leicht ungleicher Clip: eine gleich laute Wand.
//! 4. TONE: ein Bandpass um 1 kHz wird zugemischt (links, mittenbetont wie FUZZ 1) oder abgezogen (rechts, ausgehöhlt
//!    wie FUZZ 2). Danach ein Tiefpass gegen das Sägen ganz oben.
//! 5. Fällt der Eingang weit unter seinen letzten Pegel, bricht der Ton ab (das Ausklingen der Pedale).
//! 6. MIX = Menge des Platzes: Anteil gegen das saubere Signal.
//!
//! Gleichrichten und hartes Abschneiden erzeugen Obertöne weit über der halben Abtastrate; darum rechnen die Schritte
//! 2–4 vierfach überabgetastet (zwei Halbband-Stufen hinauf und hinunter). Das verzögert den Effekt um 10,5 Frames; das
//! saubere Signal läuft 11 Frames später mit, damit MIX nicht kämmt.
//!
//! Läuft im Audio-Thread: fester Zustand, keine Speicheranforderung. Jeder Schritt hängt nur am Signal und an der Zahl
//! der gerechneten Frames, nie an Blockgrenzen (Export = Echtzeit).

use std::f32::consts::PI;

/// Die drei Regler neben MIX, je 0–1.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FuzzWerte {
    pub gain: f32,
    pub ton: f32,
    pub oktave: f32,
}

impl Default for FuzzWerte {
    fn default() -> Self {
        Self {
            gain: 0.6,
            ton: 0.5,
            oktave: 0.5,
        }
    }
}

impl FuzzWerte {
    pub fn begrenzt(self) -> Self {
        let b = |x: f32| {
            if x.is_finite() {
                x.clamp(0.0, 1.0)
            } else {
                0.5
            }
        };
        Self {
            gain: b(self.gain),
            ton: b(self.ton),
            oktave: b(self.oktave),
        }
    }
}

/// Halbband-Filter (15 Taps, Kaiser β = 5): Gewichte der Abstände ±1, ±3, ±5, ±7 von der Mitte (Mitte 0,5; die
/// geraden Abstände sind 0). Sperrt ab 0,75 × halber Rate mit ≥ 59 dB.
const HALB: [f32; 4] = [0.303_486, -0.069_02, 0.017_200_1, -0.001_666_1];

/// Verzögerung des sauberen Signals in Frames: Schwerpunkt der Impulsantwort der Kaskade 9,75 Frames (N1; vorher 11
/// für die getrennten Filter, die in Wahrheit 13 Frames verzögerten).
pub(crate) const TROCKEN: usize = 10;

/// N1 (Effekt-Prüfung, 2026-12-01): Die zweite Stufe ist eine Kaskade — ein `Hoch` und ein `Runter`, nacheinander mit
/// beiden Werten der ersten Stufe gefüttert. Vorher je Wert ein eigenes Filter: jedes sah nur jeden zweiten Wert, die
/// Überabtastung rechnete in Wahrheit zweifach (Spiegelton −32 statt −72 dB).
/// Eine Stufe hinauf: aus einem Wert zwei bei doppelter Rate.
#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct Hoch {
    x: [f32; 8],
}

impl Hoch {
    pub(crate) fn schritt(&mut self, ein: f32) -> [f32; 2] {
        self.x.copy_within(0..7, 1);
        self.x[0] = ein;
        let x = &self.x;
        let zwischen = 2.0
            * (HALB[0] * (x[3] + x[4])
                + HALB[1] * (x[2] + x[5])
                + HALB[2] * (x[1] + x[6])
                + HALB[3] * (x[0] + x[7]));
        [zwischen, x[3]]
    }
}

/// Eine Stufe hinunter: aus zwei Werten einer bei halber Rate.
#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct Runter {
    v: [f32; 15],
}

impl Runter {
    pub(crate) fn schritt(&mut self, aelter: f32, juenger: f32) -> f32 {
        self.v.copy_within(0..13, 2);
        self.v[1] = aelter;
        self.v[0] = juenger;
        let v = &self.v;
        0.5 * v[7]
            + HALB[0] * (v[6] + v[8])
            + HALB[1] * (v[4] + v[10])
            + HALB[2] * (v[2] + v[12])
            + HALB[3] * (v[0] + v[14])
    }
}

/// C1 (Effekt-Prüfung, Willi 2026-11-30): vierfache Überabtastung für DRIVE in FORMEN, je Kanal einer Stimme.
#[derive(Debug, Clone, Copy, Default)]
pub struct Vierfach {
    hoch1: Hoch,
    hoch2: Hoch,
    runter2: Runter,
    runter1: Runter,
}

impl Vierfach {
    /// Ein Wert durch `f` bei vierfacher Rate; der Ausgang liegt 10,5 Frames zurück.
    #[inline]
    pub fn rechnen(&mut self, x: f32, f: impl Fn(f32) -> f32) -> f32 {
        let a = self.hoch1.schritt(x);
        let mut vier = [0.0f32; 4];
        for (j, &y) in a.iter().enumerate() {
            let b = self.hoch2.schritt(y);
            vier[j * 2] = f(b[0]);
            vier[j * 2 + 1] = f(b[1]);
        }
        let h = [
            self.runter2.schritt(vier[0], vier[1]),
            self.runter2.schritt(vier[2], vier[3]),
        ];
        self.runter1.schritt(h[0], h[1])
    }
}

/// Zustand je Kanal bei vierfacher Rate.
#[derive(Debug, Clone, Copy, Default)]
struct Kanal {
    hoch1: Hoch,
    hoch2: Hoch,
    runter2: Runter,
    runter1: Runter,
    /// Mittelwert des Betrags (Gleichanteil des Oktav-Zweigs).
    mittel: f32,
    /// Bandpass 1 kHz (Biquad, Direktform II transponiert).
    bp: [f32; 2],
    /// Zwei Ein-Pol-Tiefpässe.
    tp: [f32; 2],
    /// Gleichanteil-Sperre am Ausgang (bei einfacher Rate): letzter Ein- und Ausgang.
    sperre: [f32; 2],
}

/// Festwerte der Filter für eine Abtastrate.
#[derive(Debug, Clone, Copy)]
struct Koef {
    /// Mittelwert des Betrags: Ein-Pol bei 25 Hz (vierfache Rate).
    mittel: f32,
    /// Bandpass 1 kHz, Güte 0,7, Spitze 0 dB: b0 (b2 = −b0, b1 = 0), a1, a2.
    bp: [f32; 3],
    /// Tiefpass 7 kHz je Pol.
    tp: f32,
    /// Gleichanteil-Sperre 20 Hz (einfache Rate).
    sperre: f32,
    /// Hüllkurven bei einfacher Rate: Pegel (5 ms an, 1,5 s ab), Eingang für das Abbrechen (2 ms an, 60 ms ab),
    /// Öffnen und Schließen des Abbrechens (3 ms), Gleiten der Regler (10 ms).
    pegel_an: f32,
    pegel_ab: f32,
    ein_an: f32,
    ein_ab: f32,
    tor: f32,
    regler: f32,
}

impl Koef {
    fn neu(rate: f32) -> Self {
        let hoch = rate * 4.0;
        let pol = |hz: f32, r: f32| 1.0 - (-2.0 * PI * hz / r).exp();
        let zeit = |s: f32| 1.0 - (-1.0 / (s * rate)).exp();
        let w = 2.0 * PI * 1000.0 / hoch;
        let alpha = w.sin() / (2.0 * 0.7);
        let a0 = 1.0 + alpha;
        Self {
            mittel: pol(25.0, hoch),
            bp: [alpha / a0, -2.0 * w.cos() / a0, (1.0 - alpha) / a0],
            tp: pol(7000.0, hoch),
            sperre: (-2.0 * PI * 20.0 / rate).exp(),
            pegel_an: zeit(0.005),
            pegel_ab: zeit(1.5),
            ein_an: zeit(0.002),
            ein_ab: zeit(0.06),
            tor: zeit(0.003),
            regler: zeit(0.010),
        }
    }
}

#[derive(Debug, Clone)]
pub(crate) struct FuzzZustand {
    koef: Koef,
    kanal: [Kanal; 2],
    /// Regler, wie gerade gerechnet wird (`NAN` = seit dem Leeren noch nichts: der erste Frame beginnt beim Ziel).
    ist: [f32; 3],
    /// Langsamer Pegel des Eingangs (Bezug für Vorverstärkung und Ausgang) und schnelle Hüllkurve (Abbrechen).
    pegel: f32,
    ein: f32,
    tor: f32,
    /// Das saubere Signal, `TROCKEN` Frames verzögert (Ring, stereo).
    trocken: [[f32; 2]; 16],
    i: usize,
    /// A1: Übergang vom unverzögerten Eingang nach dem Leeren und beim Ausschalten.
    einlauf: crate::effekte::Einlauf,
    rate: f32,
}

/// Unter diesem Pegel gilt der Eingang als still (−80 dBFS): nichts wird hochgezogen.
pub(crate) const STILL: f32 = 1e-4;
/// Der Ton bricht ab, wenn der Eingang unter diesen Anteil seines letzten Pegels fällt; darüber ist er offen.
const TOR_ZU: f32 = 0.012;
const TOR_AUF: f32 = 0.045;
/// Der Ausgang der Wand liegt etwas unter dem Pegel des Eingangs (ein Rechteck ist lauter als eine Welle gleicher Höhe).
const AUSGLEICH: f32 = 0.7;

impl FuzzZustand {
    pub(crate) fn neu(rate: u32) -> Self {
        Self {
            koef: Koef::neu(rate as f32),
            kanal: [Kanal::default(); 2],
            ist: [f32::NAN; 3],
            pegel: 0.0,
            ein: 0.0,
            tor: 0.0,
            trocken: [[0.0; 2]; 16],
            i: 0,
            einlauf: crate::effekte::Einlauf::default(),
            rate: rate as f32,
        }
    }

    pub(crate) fn leeren(&mut self) {
        self.kanal = [Kanal::default(); 2];
        self.ist = [f32::NAN; 3];
        self.pegel = 0.0;
        self.ein = 0.0;
        self.tor = 0.0;
        self.trocken = [[0.0; 2]; 16];
        self.i = 0;
        self.einlauf = crate::effekte::Einlauf::default();
    }
}

/// Harter Clip mit kurzem Knie: bis etwa ±0,7 gerade, dann flach bei +1 bzw. −0,85.
fn clip(w: f32) -> f32 {
    let w2 = w * w;
    let y = w / (1.0 + w2 * w2).sqrt().sqrt();
    if y < 0.0 { 0.85 * y } else { y }
}

fn klein(x: &mut f32) {
    if x.abs() < 1e-20 {
        *x = 0.0;
    }
}

/// Rechnet den Fuzz an Ort und Stelle (stereo, verschachtelt). `menge` = MIX 0–1.
pub(crate) fn fuzz(z: &mut FuzzZustand, daten: &mut [f32], menge: f32, werte: FuzzWerte) {
    let soll = [werte.gain, werte.ton, werte.oktave];
    if z.ist[0].is_nan() {
        z.ist = soll;
    }
    let k = z.koef;
    for frame in daten.as_chunks_mut::<2>().0 {
        // Regler gleiten (gegen Knackser beim Drehen).
        for (ist, soll) in z.ist.iter_mut().zip(soll) {
            *ist += k.regler * (soll - *ist);
        }
        let [gain, ton, oktave] = z.ist;
        // GAIN 0 fuzzt schon leicht; voll aufgedreht hält die Wand, bis der Ton auf ein Sechzigstel gefallen ist.
        let antrieb = 1.5 + 60.0 * gain * gain;
        // TONE: +0,8 (Mitten betont) … −0,85 (Mitten ausgehöhlt, etwa −16 dB bei 1 kHz).
        let mitten = 0.8 - 1.65 * ton;
        // Pegel und Hüllkurve des Eingangs (beide Kanäle zusammen, damit das Stereobild bleibt).
        let spitze = frame[0].abs().max(frame[1].abs());
        z.pegel += (if spitze > z.pegel {
            k.pegel_an
        } else {
            k.pegel_ab
        }) * (spitze - z.pegel);
        z.ein += (if spitze > z.ein { k.ein_an } else { k.ein_ab }) * (spitze - z.ein);
        klein(&mut z.pegel);
        klein(&mut z.ein);
        let bezug = z.pegel.max(STILL);
        // Abbrechen: unter `TOR_ZU` × Pegel zu, über `TOR_AUF` × Pegel offen, dazwischen anteilig; Stille bleibt still.
        let offen = if z.pegel < STILL {
            0.0
        } else {
            ((z.ein / bezug - TOR_ZU) / (TOR_AUF - TOR_ZU)).clamp(0.0, 1.0)
        };
        z.tor += k.tor * (offen - z.tor);
        klein(&mut z.tor);
        let aus = bezug * AUSGLEICH * z.tor;
        let alt = z.trocken[(z.i + 16 - TROCKEN) % 16];
        let jetzt = *frame;
        let gew = z.einlauf.gewicht(TROCKEN as u32, z.rate, menge);
        z.trocken[z.i] = *frame;
        z.i = (z.i + 1) % 16;
        for (c, x) in frame.iter_mut().enumerate() {
            let kn = &mut z.kanal[c];
            // Hinauf auf die vierfache Rate.
            let a = kn.hoch1.schritt(*x / bezug);
            let mut vier = [0.0f32; 4];
            for (j, &y) in a.iter().enumerate() {
                let b = kn.hoch2.schritt(y);
                vier[j * 2] = b[0];
                vier[j * 2 + 1] = b[1];
            }
            for s in vier.iter_mut() {
                // Oktav-Zweig: Betrag ohne Gleichanteil, doppelt (eine Sinuswelle behält so ihre Höhe).
                let betrag = s.abs();
                kn.mittel += k.mittel * (betrag - kn.mittel);
                let okt = 2.0 * (betrag - kn.mittel);
                let v = *s + oktave * (okt - *s);
                let w = clip(v * antrieb);
                // Bandpass 1 kHz zumischen oder abziehen.
                let bp = k.bp[0] * w + kn.bp[0];
                kn.bp[0] = -k.bp[1] * bp + kn.bp[1];
                kn.bp[1] = -k.bp[0] * w - k.bp[2] * bp;
                let t = w + mitten * bp;
                kn.tp[0] += k.tp * (t - kn.tp[0]);
                kn.tp[1] += k.tp * (kn.tp[0] - kn.tp[1]);
                *s = kn.tp[1];
            }
            // Hinunter.
            let h = [
                kn.runter2.schritt(vier[0], vier[1]),
                kn.runter2.schritt(vier[2], vier[3]),
            ];
            let nass = kn.runter1.schritt(h[0], h[1]);
            // Gleichanteil-Sperre (der ungleiche Clip schiebt die Welle).
            let frei = nass - kn.sperre[0] + k.sperre * kn.sperre[1];
            kn.sperre = [nass, frei];
            klein(&mut kn.mittel);
            klein(&mut kn.bp[0]);
            klein(&mut kn.bp[1]);
            klein(&mut kn.tp[0]);
            klein(&mut kn.tp[1]);
            klein(&mut kn.sperre[1]);
            let y = alt[c] + menge * (frei * aus - alt[c]);
            *x = jetzt[c] + gew * (y - jetzt[c]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vierfach_ist_eine_kaskade_und_verzoegert_um_trocken() {
        // N1: Rampe x[n] = n ergibt vier gleich weit auseinanderliegende Zeitpunkte je Frame (Abstand 0,25).
        let mut v = Vierfach::default();
        let mut werte = Vec::new();
        let mut h1 = Hoch::default();
        let mut h2 = Hoch::default();
        for n in 0..200 {
            let a = h1.schritt(n as f32);
            for y in a {
                werte.extend(h2.schritt(y));
            }
            v.rechnen(n as f32, |y| y);
        }
        let d: Vec<f32> = werte[400..408].windows(2).map(|p| p[1] - p[0]).collect();
        assert!(d.iter().all(|x| (x - 0.25).abs() < 0.01), "{d:?}");
        // Impuls: Schwerpunkt der Antwort ≈ TROCKEN Frames.
        let mut v = Vierfach::default();
        let r: Vec<f32> = (0..64)
            .map(|n| v.rechnen(if n == 0 { 1.0 } else { 0.0 }, |y| y))
            .collect();
        let s: f32 = r.iter().sum();
        let schwer: f32 = r.iter().enumerate().map(|(i, x)| i as f32 * x).sum::<f32>() / s;
        eprintln!("Schwerpunkt {schwer:.2}, Summe {s:.3}");
        assert!(
            (schwer - TROCKEN as f32).abs() <= 0.5,
            "Schwerpunkt {schwer:.2} gegen TROCKEN {TROCKEN}"
        );
    }

    const RATE: u32 = 48_000;

    fn sinus(hz: f32, amp: f32, frames: usize) -> Vec<f32> {
        (0..frames)
            .flat_map(|i| {
                let x = amp * (2.0 * PI * hz * i as f32 / RATE as f32).sin();
                [x, x]
            })
            .collect()
    }

    fn rechnen(mut d: Vec<f32>, menge: f32, w: FuzzWerte) -> Vec<f32> {
        let mut z = FuzzZustand::neu(RATE);
        fuzz(&mut z, &mut d, menge, w);
        d
    }

    fn rms(x: &[f32]) -> f32 {
        (x.iter().map(|v| v * v).sum::<f32>() / x.len() as f32).sqrt()
    }

    /// Anteil der Frequenz `hz` am Signal (linker Kanal, Goertzel über ganze Perioden).
    fn anteil(x: &[f32], hz: f32) -> f32 {
        let (mut re, mut im) = (0.0f64, 0.0f64);
        let n = x.len() / 2;
        for i in 0..n {
            let p = 2.0 * std::f64::consts::PI * hz as f64 * i as f64 / RATE as f64;
            re += x[i * 2] as f64 * p.cos();
            im += x[i * 2] as f64 * p.sin();
        }
        (2.0 * (re * re + im * im).sqrt() / n as f64) as f32
    }

    fn w(gain: f32, ton: f32, oktave: f32) -> FuzzWerte {
        FuzzWerte { gain, ton, oktave }
    }

    #[test]
    fn halbband_summe_ist_eins() {
        let s: f32 = 0.5 + 2.0 * HALB.iter().sum::<f32>();
        assert!((s - 1.0).abs() < 1e-5, "{s}");
    }

    #[test]
    fn mix_null_ist_das_saubere_signal_ohne_verzoegerung() {
        // A1: ohne MIX läuft der unverzögerte Eingang durch (so endet auch das Ausschalten ohne Sprung).
        let ein = sinus(220.0, 0.4, 4800);
        let aus = rechnen(ein.clone(), 0.0, FuzzWerte::default());
        assert_eq!(aus, ein);
    }

    #[test]
    fn mix_voll_nach_dem_einlauf_ist_elf_frames_spaeter_und_springt_beim_einschalten_nicht() {
        // A1: erst unverzögert, nach TROCKEN Frames über 5 ms auf den verzögerten Weg; kein Sprung größer als im Ton.
        let ein = sinus(110.0, 0.4, 4800);
        let aus = rechnen(ein.clone(), 1.0, w(0.0, 0.5, 0.0));
        let sprung = |d: &[f32]| {
            d.chunks(2)
                .collect::<Vec<_>>()
                .windows(2)
                .map(|p| (p[1][0] - p[0][0]).abs())
                .fold(0.0f32, f32::max)
        };
        assert!(
            sprung(&aus[..1200]) < 3.0 * sprung(&ein[..1200]),
            "{} gegen {}",
            sprung(&aus[..1200]),
            sprung(&ein[..1200])
        );
    }

    #[test]
    fn mix_ein_prozent_ist_fast_unveraendert() {
        // Lehre K1/K3: Menge bei 1 % fast unverändert — über das ganze Raster der Regler.
        let ein = sinus(110.0, 0.3, 9600);
        for gain in [0.0, 0.5, 1.0] {
            for ton in [0.0, 0.5, 1.0] {
                for oktave in [0.0, 0.5, 1.0] {
                    let aus = rechnen(ein.clone(), 0.01, w(gain, ton, oktave));
                    // A1: nach dem Einlauf (TROCKEN Frames, dann 5 ms Blende)
                    let diff: Vec<f32> = (TROCKEN + 260..9600)
                        .map(|i| aus[i * 2] - ein[(i - TROCKEN) * 2])
                        .collect();
                    assert!(
                        rms(&diff) < 0.02 * rms(&ein),
                        "gain {gain} ton {ton} oktave {oktave}: {}",
                        rms(&diff) / rms(&ein)
                    );
                }
            }
        }
    }

    #[test]
    fn ausgang_bleibt_in_grenzen_und_etwa_so_laut_wie_der_eingang() {
        // Über das ganze Raster der Regler und von sehr leise bis Vollaussteuerung: nie lauter als der Eingang hoch
        // ist, nie Unsinn, und (voll nass) in der Lautheit nahe am Eingang.
        for amp in [0.001f32, 0.01, 0.1, 0.5, 1.0] {
            let ein = sinus(220.0, amp, 24_000);
            for gain in [0.0, 0.25, 0.5, 0.75, 1.0] {
                for ton in [0.0, 0.5, 1.0] {
                    for oktave in [0.0, 0.5, 1.0] {
                        let aus = rechnen(ein.clone(), 1.0, w(gain, ton, oktave));
                        assert!(aus.iter().all(|x| x.is_finite()));
                        let ende = &aus[24_000..];
                        let spitze = ende.iter().fold(0.0f32, |a, x| a.max(x.abs()));
                        assert!(
                            spitze <= amp * 1.6,
                            "amp {amp} gain {gain} ton {ton} oktave {oktave}: Spitze {spitze}"
                        );
                        let verh = rms(ende) / rms(&ein[24_000..]);
                        assert!(
                            (0.25..=1.6).contains(&verh),
                            "amp {amp} gain {gain} ton {ton} oktave {oktave}: Lautheit ×{verh}"
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn oktave_legt_die_doppelte_frequenz_darueber() {
        let ein = sinus(200.0, 0.3, 48_000);
        let ohne = rechnen(ein.clone(), 1.0, w(0.5, 0.5, 0.0));
        let mit = rechnen(ein, 1.0, w(0.5, 0.5, 1.0));
        let (o, m) = (&ohne[48_000..], &mit[48_000..]);
        // Ohne Oktave: Grundton und ungerade Obertöne; mit voller Oktave trägt die doppelte Frequenz.
        assert!(
            anteil(o, 200.0) > 4.0 * anteil(o, 400.0),
            "ohne: {} / {}",
            anteil(o, 200.0),
            anteil(o, 400.0)
        );
        assert!(
            anteil(m, 400.0) > 4.0 * anteil(m, 200.0),
            "mit: {} / {}",
            anteil(m, 400.0),
            anteil(m, 200.0)
        );
    }

    #[test]
    fn gain_macht_die_wand_und_ton_hoehlt_die_mitten_aus() {
        // GAIN: Ein Ton, der auf ein Zehntel fällt, bleibt bei vollem GAIN fast gleich laut, bei GAIN 0 fällt er mit.
        let mut ein = sinus(150.0, 0.5, 24_000);
        ein.extend(sinus(150.0, 0.05, 12_000));
        let leise = |g: f32| {
            let aus = rechnen(ein.clone(), 1.0, w(g, 0.5, 0.0));
            rms(&aus[60_000..]) / rms(&aus[24_000..48_000])
        };
        assert!(leise(1.0) > 0.8, "volle Wand: {}", leise(1.0));
        assert!(leise(0.0) < 0.3, "GAIN 0 folgt dem Eingang: {}", leise(0.0));
        // TONE: bei 1 kHz liegen zwischen links und rechts mehr als 12 dB.
        let ein = sinus(1000.0, 0.3, 48_000);
        let bei = |t: f32| anteil(&rechnen(ein.clone(), 1.0, w(0.7, t, 0.0))[48_000..], 1000.0);
        assert!(
            bei(0.0) > 4.0 * bei(1.0),
            "TONE: {} / {}",
            bei(0.0),
            bei(1.0)
        );
    }

    #[test]
    fn der_ton_bricht_beim_ausklingen_ab_und_stille_bleibt_still() {
        // Ein Ton klingt über zwei Sekunden auf −80 dB aus: Die Wand hält, dann bricht sie ab — am Ende ist nichts mehr.
        let n = 96_000;
        let ein: Vec<f32> = (0..n)
            .flat_map(|i| {
                let t = i as f32 / RATE as f32;
                let x = 0.5 * (-4.6 * t).exp() * (2.0 * PI * 110.0 * t).sin();
                [x, x]
            })
            .collect();
        let aus = rechnen(ein, 1.0, w(1.0, 0.5, 0.5));
        let stueck = |von: usize, bis: usize| rms(&aus[von * 2..bis * 2]);
        assert!(
            stueck(4_800, 9_600) > 0.1,
            "Anfang: {}",
            stueck(4_800, 9_600)
        );
        assert!(
            stueck(86_400, 96_000) < 1e-4,
            "Ende: {}",
            stueck(86_400, 96_000)
        );
        // Stille hinein, Stille heraus — auch nach einem lauten Ton.
        let mut z = FuzzZustand::neu(RATE);
        let mut laut = sinus(220.0, 0.8, 4_800);
        fuzz(&mut z, &mut laut, 1.0, w(1.0, 0.0, 1.0));
        let mut still = vec![0.0f32; 96_000 * 2];
        fuzz(&mut z, &mut still, 1.0, w(1.0, 0.0, 1.0));
        assert!(still[48_000 * 2..].iter().all(|x| x.abs() < 1e-6));
    }

    #[test]
    fn gleich_bei_jeder_stueckelung() {
        let ein = sinus(180.0, 0.4, 9_000);
        let ganz = rechnen(ein.clone(), 0.7, w(0.8, 0.3, 0.6));
        let mut z = FuzzZustand::neu(RATE);
        let mut teile = ein;
        let mut von = 0;
        for laenge in [1usize, 7, 64, 513, 16, 3].iter().cycle() {
            if von >= 9_000 {
                break;
            }
            let bis = (von + laenge).min(9_000);
            fuzz(&mut z, &mut teile[von * 2..bis * 2], 0.7, w(0.8, 0.3, 0.6));
            von = bis;
        }
        assert!(
            ganz.iter()
                .zip(&teile)
                .all(|(a, b)| a.to_bits() == b.to_bits())
        );
    }

    #[test]
    fn wenig_spiegelfrequenzen() {
        // Ein hoher Ton (3 kHz) voll verzerrt: Was nicht auf einem Vielfachen von 3 kHz liegt, kann nur gespiegelt sein.
        let ein = sinus(3000.0, 0.5, 48_000);
        let aus = rechnen(ein, 1.0, w(1.0, 0.5, 0.0));
        let ende = &aus[48_000..];
        let grund = anteil(ende, 3000.0);
        for hz in [1000.0, 2000.0, 4000.0, 5000.0, 7000.0] {
            let a = anteil(ende, hz);
            assert!(
                a < grund * 0.01,
                "{hz} Hz: {} dB",
                20.0 * (a / grund).log10()
            );
        }
    }
}
