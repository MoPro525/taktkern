//! Sequencer: 16 Spuren mit eigener Länge 1–128 Steps (G4), Steps mit Ton, Länge, Velo, Chance, Glide (D6, S2),
//! Swing pro Spur (S4) mit der Rechenweise aus T-2, Tempo, hörbare Spuren (Stumm/Solo, G7); Seite TIMING (Lauf 4):
//! Ratchets, Mikro-Timing und Bedingungen (S3).
//!
//! Teile (Lauf 9, Willi; ersetzt Szenen und Song-Blöcke): 1–16 Teile mit eigenen Mustern (Noten, Spurlängen,
//! Stummschaltung) liegen vorab im Speicher. Ein Teil beginnt an `start`; alle Spuren zählen ihre Steps ab dort.
//! Ein Teil ist so lang wie seine längste Spur in ganzen Takten (rechnet die Oberfläche, `teil_laenge`); an seinem
//! Ende beginnt er von vorn — alle Spuren wieder ab Step 1, kürzere Spuren wiederholen sich darin (Vorbild:
//! Elektron-Pattern mit Master-Länge). Mit KETTE folgt am Ende der nächste Teil (nach dem letzten wieder Teil 1).
//! Bedingungen „jedes 2./4.“ zählen die Durchläufe einer Spur ab dem Start des Teils, über seine Wiederholungen
//! hinweg. Ein Teil-Tipp bei laufendem Beat wechselt am Taktende, sample-genau im Audio-Thread.
//!
//! Er läuft im Audio-Thread und ist der einzige Besitzer aller Termine (L11): Kein Zeitgeber in der Oberfläche
//! plant Töne. Regler ändern nur Werte (L10); gelesen wird beim Erreichen des Steps. Zeit wird in ganzen Frames
//! gezählt, Termine werden aus einem Anker (Frame, Position) berechnet — darum hängt das Ergebnis nicht davon ab,
//! in welchen Blöcken gerechnet wird (Offline-Render = Echtzeit, bitgleich).

use crate::formung::Locks;
use crate::motor::SPUREN;

pub const STEPS: usize = 128;
/// Bahnen des Sequencers: die Spuren und dahinter die Summen-Bahn (B4, Willi 2026-11-27). Sie spielt keinen Ton; ihre
/// Steps tragen nur Locks für MASTER (Mengen der Summen-Effekte, ECHO, REVERB, GLUE) und gehören wie jedes Muster zum
/// Teil. Ihre Länge ist die des Teils, ihr Raster Sechzehntel (bei Teilen über 128 Sechzehntel Achtel, `spur_tempo`).
pub const SUMMEN_BAHN: usize = SPUREN;
pub const BAHNEN: usize = SPUREN + 1;
/// Höchstzahl der Teile (Lauf 9).
pub const TEILE: usize = 16;
/// Ein Takt in 4/4 = 16 Sechzehntel (Grundstellung; die Taktart des Projekts steht in `Taktart`, Lauf 9, T14).
pub const TAKT: f64 = 16.0;

/// TAKTART (Lauf 9, T14, G10): 4/4, 3/4, 6/8. Ein Takt = 16 bzw. 12 Sechzehntel; das Metronom klickt Viertel (4/4,
/// 3/4) bzw. Achtel (6/8, Vorbild MPC/Logic), betont auf der Eins.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Taktart {
    #[default]
    VierViertel,
    DreiViertel,
    SechsAchtel,
}

impl Taktart {
    pub fn aus_zahl(n: u8) -> Self {
        match n {
            1 => Taktart::DreiViertel,
            2 => Taktart::SechsAchtel,
            _ => Taktart::VierViertel,
        }
    }

    /// Länge eines Takts in Sechzehnteln.
    pub fn takt(self) -> f64 {
        match self {
            Taktart::VierViertel => 16.0,
            _ => 12.0,
        }
    }

    /// Länge eines Metronom-Schlags in Sechzehnteln.
    pub fn schlag(self) -> f64 {
        match self {
            Taktart::SechsAchtel => 2.0,
            _ => 4.0,
        }
    }
}
/// Länge eines Teils, solange die Oberfläche keine geschickt hat: 8 Takte (die längste mögliche Spur).
pub const TEIL_LAENGE_VOR: f64 = 8.0 * TAKT;

/// Was an einer Taktgrenze geschieht: vorgemerkter Teil oder Ende des laufenden Teils (Wiederholung bzw. KETTE).
#[derive(Debug, Clone, Copy)]
enum Wechsel {
    Teil(usize),
    Ende,
}

/// Höchstzahl der Töne eines Steps (Lauf 9): ein Akkord mit fünf Stimmen und darüber gehaltene Pads.
pub const STEP_TOENE: usize = 8;

/// Die Töne eines Steps (Lauf 9): fertige MIDI-Tonhöhen, absolut (die Oberfläche rechnet Klang, Oktave, Stimmung),
/// der erste ist der Grundton. Vorab angelegt, ohne Speicheranforderung.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Toene {
    werte: [u8; STEP_TOENE],
    anzahl: u8,
}

impl Toene {
    /// Bis zu `STEP_TOENE` Töne; mehr werden abgeschnitten, keiner zählt wie Ton 0.
    pub fn neu(toene: &[u8]) -> Self {
        let mut werte = [0; STEP_TOENE];
        let n = toene.len().clamp(1, STEP_TOENE);
        for (w, &t) in werte.iter_mut().zip(toene) {
            *w = t.min(127);
        }
        Self {
            werte,
            anzahl: n as u8,
        }
    }

    pub fn alle(&self) -> &[u8] {
        &self.werte[..(self.anzahl as usize).clamp(1, STEP_TOENE)]
    }

    pub fn grundton(&self) -> u8 {
        self.werte[0]
    }

    /// Dieselben Töne aufsteigend (für den ARP).
    pub fn sortiert(mut self) -> Self {
        let n = (self.anzahl as usize).clamp(1, STEP_TOENE);
        self.werte[..n].sort_unstable();
        self
    }
}

impl From<u8> for Toene {
    fn from(ton: u8) -> Self {
        Self::neu(&[ton])
    }
}

impl Default for Toene {
    fn default() -> Self {
        Self::from(0)
    }
}

/// Ein gesetzter Step: seine Töne und die Werte, die für den ganzen Step gelten (Länge, Velo, Glide …).
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Step {
    pub toene: Toene,
    /// Länge in Steps der Spur (1–128). 0 = auf einem Drum-Teil voll ausklingen (sonst wie 1).
    pub laenge: u8,
    pub velo: u8,
    /// Wahrscheinlichkeit 0–100 %.
    pub chance: u8,
    /// Gleiten 0 (aus) bis 10 (volle Notenlänge, P-8).
    pub gleiten: u8,
    /// Ratchet: so viele gleichmäßige Schläge innerhalb des Steps (1–4; 0 zählt wie 1).
    pub ratchet: u8,
    /// Mikro-Timing in Prozent eines Steps, −50 (früher) bis +50 (später).
    pub mikro: i8,
    /// Bedingung (Mockup `CONDS`): 0 immer, 1 jedes 2., 2 jedes 4. (gezählt in Durchläufen der eigenen Spur:
    /// 2., 4., … bzw. 4., 8., …).
    pub bedingung: u8,
    /// Seite LOCK (Lauf 4): Filter, Decay, Hall nur für diesen Step. Die Tonhöhe steckt schon in `toene`.
    pub locks: Locks,
    /// Spielart (Lauf 9, T8): 0 ZUSAMMEN, 1 ARP ↑, 2 ARP ↓, 3 ARP ↑↓ — und ARP-TEMPO 0 = 1/8, 1 = 1/16, 2 = 1/32.
    pub art: u8,
    pub arp_tempo: u8,
    /// Mini-Note (Lauf 16, B45, Vorbild Digitone): 0 = normale Länge; 2, 4, 8 = die Note klingt nur 1/2, 1/4, 1/8 Step
    /// und klingt dann aus wie jede endende Note. Gilt mit `laenge` 1; mit Ratchet für jeden Schlag.
    pub bruchteil: u8,
    /// Automation L3 (Vorbild Elektron „Trigless Lock“): ein leerer Step, der nur Locks trägt — er spielt keinen Ton,
    /// seine Werte gelten für den Ton, der auf der Spur gerade klingt.
    pub ohne_ton: bool,
}

impl Step {
    /// Mini-Note (Lauf 16, B45): klingt kürzer als ein Step.
    pub fn ist_mini(&self) -> bool {
        matches!(self.bruchteil, 2 | 4 | 8) && self.laenge <= 1
    }
}

/// Lauf 16 (B34, Regeln 3, 5): Take-Aufnahme einer Vocals-Spur. Anfang = der nächste Anfang der Spur in Teil `teil`,
/// Ende = ihr nächster Anfang danach (genau ein Durchlauf; ein Teilwechsel startet alle Spuren neu und beendet sie damit
/// ebenso) — beides als Frame an der Songposition, nie über einen Zähler seit dem Start (FEHLER 113).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TakeLauf {
    pub teil: usize,
    pub spur: usize,
    pub start: Option<u64>,
    pub ende: Option<u64>,
}

/// Bedingung eines Steps im `durchlauf`-ten Durchlauf seiner Spur (0 = erster).
pub fn bedingung_erfuellt(bedingung: u8, durchlauf: u64) -> bool {
    match bedingung {
        1 => durchlauf % 2 == 1,
        2 => durchlauf % 4 == 3,
        _ => true,
    }
}

/// Tempo-Faktor einer Spur (Seite SPUR: ½×, 1×, 2×).
pub const FAKTOREN: [f64; 3] = [0.5, 1.0, 2.0];

/// Muster einer Spur in einem Teil: Noten, Länge, hörbar (Stumm des Teils, Solo).
#[derive(Debug, Clone)]
pub struct Muster {
    pub steps: [Option<Step>; STEPS],
    pub laenge: usize,
    pub hoerbar: bool,
}

impl Default for Muster {
    fn default() -> Self {
        Self {
            steps: [None; STEPS],
            laenge: 16,
            hoerbar: true,
        }
    }
}

/// Dehnung des Schlags (T-2): Zählzeiten bleiben fest, der Achtel-Offbeat wandert bei vollem Ausschlag um ein
/// Sechstel des Schlags nach hinten, die Sechzehntel dazwischen wandern mit ihrer Umgebung mit.
/// `x` = Lage im Schlag (0–1), Ergebnis = gedehnte Lage.
pub fn dehnen(x: f64, swing: f64) -> f64 {
    let d = swing.clamp(0.0, 1.0) / 6.0;
    if x <= 0.5 {
        x * (0.5 + d) / 0.5
    } else {
        0.5 + d + (x - 0.5) * (0.5 - d) / 0.5
    }
}

/// Umkehrung von `dehnen`: Aus der gehörten Lage im Schlag die Lage im Raster.
pub fn stauchen(y: f64, swing: f64) -> f64 {
    let d = swing.clamp(0.0, 1.0) / 6.0;
    if y <= 0.5 + d {
        y * 0.5 / (0.5 + d)
    } else {
        0.5 + (y - 0.5 - d) * 0.5 / (0.5 - d)
    }
}

/// Einsatz des n-ten Steps einer Spur in globalen Sechzehnteln (Swing und Spur-Tempo eingerechnet).
pub fn einsatz(n: u64, swing: f64, faktor: f64) -> f64 {
    let schlag = (n / 4) as f64;
    let lage = (n % 4) as f64 / 4.0;
    4.0 * (schlag + dehnen(lage, swing)) / faktor
}

/// Welcher Step einer Spur bei globaler Position `pos` (Sechzehntel) gerade klingt (für die Anzeige, L9).
pub fn step_bei(pos: f64, swing: f64, faktor: f64) -> u64 {
    if pos <= 0.0 {
        return 0;
    }
    let t = pos * faktor / 4.0;
    let schlag = t.floor();
    let lage = stauchen(t - schlag, swing);
    schlag as u64 * 4 + ((lage * 4.0 + 1e-9).floor() as u64).min(3)
}

/// Lage in Steps einer Spur (mit Bruchteil) bei Position `rel` (Sechzehntel seit Teilanfang): 3,0 = genau auf Step
/// 3, 3,4 = 40 % des Wegs zu Step 4 — gemessen im Raster der Spur (Swing, Spur-Tempo). Für die Einspiel-Korrektur
/// (Lauf 7, T9).
pub fn lage(rel: f64, swing: f64, faktor: f64) -> f64 {
    if rel <= 0.0 {
        return rel * faktor;
    }
    let n = step_bei(rel, swing, faktor);
    let (von, bis) = (einsatz(n, swing, faktor), einsatz(n + 1, swing, faktor));
    n as f64 + ((rel - von) / (bis - von)).clamp(0.0, 1.0)
}

/// FNV-1a über die Zahlen, aus denen ein Chance-Zug entsteht (B-9: Seed des Projekts, kein Laufzeit-Zufall).
pub fn fnv1a(teile: &[u32]) -> u32 {
    let mut h: u32 = 0x811c_9dc5;
    for t in teile {
        for b in t.to_le_bytes() {
            h ^= b as u32;
            h = h.wrapping_mul(0x0100_0193);
        }
    }
    h
}

/// Entscheidet über die Chance eines Steps: Projekt-Seed, Spur, Step und Durchlauf ergeben immer dasselbe.
pub fn spielt(chance: u8, seed: u32, spur: usize, step: usize, durchlauf: u64) -> bool {
    if chance >= 100 {
        return true;
    }
    if chance == 0 {
        return false;
    }
    fnv1a(&[
        seed,
        spur as u32,
        step as u32,
        durchlauf as u32,
        (durchlauf >> 32) as u32,
    ]) % 100
        < chance as u32
}

/// Ein fälliger Anschlag innerhalb eines Blocks — oder (`teil = Some`) der Teilwechsel an dieser Stelle.
#[derive(Debug, Clone, Copy, Default)]
pub struct Termin {
    pub versatz: usize,
    pub spur: usize,
    pub step: Step,
    pub dauer: u64,
    pub gleiten_s: f32,
    /// Teilwechsel (Lauf 9): ab diesem Frame gilt Teil `t` (Stummschaltung im Motor). Kein Anschlag.
    pub teil: Option<u8>,
    /// Metronom-Schlag (Lauf 7, T8): 0 keiner, 1 Viertel, 2 Zählzeit 1. Kein Anschlag einer Spur.
    pub klick: u8,
    /// Lauf 17 (B46, Regel 10): Anschlag einer stummen Spur, die einem VOCODER ihre Töne gibt — er klingt nicht, der
    /// Motor merkt sich nur die Töne.
    pub stumm: bool,
    /// Automation L2: Ein Step, der nicht spielt (CHANCE, BEDINGUNG, stumme Spur), setzt trotzdem seine Effekt-Mengen —
    /// sie bleiben stehen, bis der nächste Lock kommt; was gilt, hängt so nur an der Songposition. Kein Anschlag.
    pub nur_spur: bool,
}

pub const TERMINE_JE_BLOCK: usize = 256;

#[derive(Debug, Clone)]
pub struct Sequencer {
    /// Muster je Teil und Spur (`muster[teil][spur]`), vorab angelegt.
    pub muster: Vec<[Muster; BAHNEN]>,
    /// Spur-Tempo und Swing je Teil und Spur (`faktor[teil][spur]`; Willi 2026-10-26: wie Klang und Lautstärke je
    /// Teil). Swing = Anteil am vollen Ausschlag 0–1 (T-2).
    pub faktor: [[f64; BAHNEN]; TEILE],
    pub swing: [[f64; BAHNEN]; TEILE],
    /// Laufender Teil, Anzahl der Teile (1–16), Länge je Teil in Sechzehnteln, KETTE an/aus.
    pub teil: usize,
    pub anzahl: usize,
    pub laenge: [f64; TEILE],
    /// TAKTART des Projekts (T14).
    pub taktart: Taktart,
    pub kette: bool,
    /// Vorgemerkter Teil und die Position (Sechzehntel), an der er beginnt: das Ende des Takts, in dem gewählt wurde.
    pub naechste: Option<(usize, f64)>,
    /// Anfang des laufenden Teils (Position) und wie oft er seit seinem Start schon von vorn begann.
    pub start: f64,
    schleife: u64,
    /// Metronom (Lauf 7, T8): klickt, solange aufgenommen wird (`metronom`) und im Vorzähler (bis `vorlauf_bis`).
    pub metronom: bool,
    pub vorlauf_bis: Option<f64>,
    /// Lauf 16 (B34): laufende Take-Aufnahme (höchstens eine).
    pub take_lauf: Option<TakeLauf>,
    /// Lauf 17 (B46, Regel 10): Spuren, die einem VOCODER ihre Töne geben (Bit = Spur). Eine solche Spur plant ihre Steps
    /// auch, wenn sie stumm ist (`Termin::stumm`); sonst ändert sich nichts.
    pub traeger: u16,
    /// Teilanfang vor dem letzten Wechsel und der Frame des Wechsels: Was im selben Audioblock vor dem Wechsel liegt,
    /// zählt noch zum alten Anfang (`start_bei`; Prüfbefund 6, Lauf 7).
    start_vorher: f64,
    wechsel_frame: u64,
    pub bpm: f64,
    pub laeuft: bool,
    pub seed: u32,
    rate: f64,
    /// Frames seit Anlegen des Motors (Ende des letzten Blocks).
    pub frame: u64,
    anker_frame: u64,
    anker_pos: f64,
    naechster: [u64; BAHNEN],
    /// Nächster Ratchet-Schlag innerhalb von `naechster` (0 = erster).
    unter: [u8; BAHNEN],
}

impl Sequencer {
    pub fn neu(rate: u32) -> Self {
        Self {
            muster: (0..TEILE)
                .map(|_| std::array::from_fn(|_| Muster::default()))
                .collect(),
            faktor: [[1.0; BAHNEN]; TEILE],
            swing: [[0.0; BAHNEN]; TEILE],
            teil: 0,
            anzahl: 1,
            laenge: [TEIL_LAENGE_VOR; TEILE],
            taktart: Taktart::VierViertel,
            kette: false,
            naechste: None,
            start: 0.0,
            schleife: 0,
            metronom: false,
            vorlauf_bis: None,
            take_lauf: None,
            traeger: 0,
            start_vorher: 0.0,
            wechsel_frame: 0,
            bpm: 90.0,
            laeuft: false,
            seed: 0,
            rate: rate as f64,
            frame: 0,
            anker_frame: 0,
            anker_pos: 0.0,
            naechster: [0; BAHNEN],
            unter: [0; BAHNEN],
        }
    }

    /// Frames je Sechzehntel.
    pub fn frames_je_step(&self) -> f64 {
        self.rate * 60.0 / (self.bpm * 4.0)
    }

    /// Globale Position (Sechzehntel) bei Frame `f`.
    pub fn position_bei(&self, f: u64) -> f64 {
        if !self.laeuft {
            return self.anker_pos;
        }
        self.anker_pos + (f as f64 - self.anker_frame as f64) / self.frames_je_step()
    }

    pub fn position(&self) -> f64 {
        self.position_bei(self.frame)
    }

    /// Anker (Frame, Position), aus dem jede Position gerechnet wird.
    pub fn anker(&self) -> (u64, f64) {
        (self.anker_frame, self.anker_pos)
    }

    fn neu_ankern(&mut self, pos: f64) {
        self.anker_pos = pos;
        self.anker_frame = self.frame;
        for spur in 0..BAHNEN {
            self.naechsten_suchen(spur);
        }
    }

    /// Automation L2, B3, B4: die stehenden Werte einer Bahn (Effekt-Mengen, PAN, ECHO, Regler der Pedale und
    /// Stimm-Effekte; auf der Summen-Bahn die Werte der Summe) — je Platz der Lock, der vor dem nächsten Step der Bahn
    /// zuletzt kam: rückwärts durch ihr Muster im laufenden Teil, über ihr Ende hinweg (der Wert bleibt stehen, Willi
    /// 2026-10-25). `vorn` = am Anfang des Teils (nach einem Teilwechsel). `None` = kein Lock, es gilt der Grundwert.
    /// `platz` ordnet der Nummer eines Lock-Ziels seinen Platz zu (`stehend_nr`, `summe_nr`).
    pub fn stehende<const N: usize>(
        &self,
        spur: usize,
        vorn: bool,
        platz: impl Fn(u8) -> Option<usize>,
    ) -> [Option<f32>; N] {
        let mut werte = [None; N];
        let Some(m) = self.muster.get(self.teil).and_then(|t| t.get(spur)) else {
            return werte;
        };
        let len = m.laenge.clamp(1, STEPS);
        let naechster = if vorn {
            0
        } else {
            (self.naechster[spur] % len as u64) as usize
        };
        for k in 1..=len {
            let Some(s) = m.steps[(naechster + len - k) % len] else {
                continue;
            };
            for (n, w) in s.locks.roh() {
                if let Some(x) = platz(n).and_then(|p| werte.get_mut(p))
                    && x.is_none()
                {
                    *x = Some(w);
                }
            }
        }
        werte
    }

    /// Muster einer Spur im laufenden Teil.
    pub fn lauf(&self, spur: usize) -> &Muster {
        &self.muster[self.teil][spur]
    }

    /// Nächster Step einer Spur ab Position `pos` (Steps zählen ab dem Teilanfang `start`).
    fn naechsten_ab(&mut self, spur: usize, pos: f64) {
        let (swing, faktor) = (self.swing[self.teil][spur], self.faktor[self.teil][spur]);
        let rel = pos - self.start;
        let mut n = step_bei(rel, swing, faktor);
        while einsatz(n, swing, faktor) < rel - 1e-9 {
            n += 1;
        }
        self.naechster[spur] = n;
        self.unter[spur] = 0;
    }

    fn naechsten_suchen(&mut self, spur: usize) {
        let pos = self.position();
        self.naechsten_ab(spur, pos);
    }

    /// Ende des Takts, in dem gerade gespielt wird (am Taktanfang selbst: dieser Takt läuft noch ganz).
    fn ende_dieses_takts(&self) -> f64 {
        let rel = (self.position() - self.start).max(0.0);
        let takt = self.taktart.takt();
        self.start + takt * ((rel / takt + 1e-9).floor() + 1.0)
    }

    /// Teil wählen (Lauf 9, wie bisher Szenen): im Stand sofort (der Teil beginnt an der Abspielstelle), bei laufendem
    /// Beat am Taktende. Den laufenden Teil noch einmal wählen nimmt eine Vormerkung zurück.
    pub fn teil_waehlen(&mut self, teil: usize) {
        let teil = teil.min(self.anzahl.max(1) - 1);
        if teil == self.teil {
            self.naechste = None;
        } else if self.laeuft {
            // Gibt es den laufenden Teil nicht mehr (TEIL LÖSCHEN), sofort; sonst am Taktende.
            let ab = if self.teil >= self.anzahl {
                self.position()
            } else {
                self.ende_dieses_takts()
            };
            self.naechste = Some((teil, ab));
        } else {
            self.naechste = None;
            self.teil = teil;
            self.schleife = 0;
            self.start = self.anker_pos;
            for spur in 0..BAHNEN {
                self.naechsten_suchen(spur);
            }
        }
    }

    /// Anzahl der Teile (1–16). Fällt der vorgemerkte Teil weg, gilt der letzte. Fällt der laufende weg (TEIL
    /// LÖSCHEN, Rückgängig), wechselt der Motor sofort auf den letzten — laufend am Anfang des nächsten Blocks, damit
    /// er nie einen Teil meldet, den die Oberfläche nicht mehr hat (Gegenprüfung Lauf 9, Befund 1).
    pub fn teil_anzahl(&mut self, n: usize) {
        self.anzahl = n.clamp(1, TEILE);
        if let Some((t, pos)) = self.naechste
            && t >= self.anzahl
        {
            self.naechste = Some((self.anzahl - 1, pos));
        }
        if self.teil >= self.anzahl {
            if self.laeuft {
                self.naechste = Some((self.anzahl - 1, self.position()));
            } else {
                self.teil_waehlen(self.anzahl - 1);
            }
        }
    }

    /// Länge eines Teils in Sechzehnteln (ganze Takte, mindestens einer).
    pub fn teil_laenge(&mut self, teil: usize, sechzehntel: f64) {
        if let Some(l) = self.laenge.get_mut(teil) {
            *l = if sechzehntel.is_finite() {
                let takt = self.taktart.takt();
                (sechzehntel / takt).round().clamp(1.0, 64.0) * takt
            } else {
                self.taktart.takt()
            };
        }
    }

    pub fn starten(&mut self) {
        if !self.laeuft {
            let pos = self.anker_pos;
            self.laeuft = true;
            self.neu_ankern(pos);
        }
    }

    /// Start mit Vorzähler (Lauf 7, T8): `takte` Takte nur Metronom, dann geht es an der Abspielstelle weiter. Die
    /// Uhr beginnt um den Vorlauf früher; die Spuren warten bis zur Abspielstelle.
    pub fn starten_mit_vorzaehler(&mut self, takte: u8) {
        if self.laeuft {
            return;
        }
        if takte == 0 {
            self.starten();
            return;
        }
        let pos = self.anker_pos;
        self.laeuft = true;
        self.vorlauf_bis = Some(pos);
        self.neu_ankern(pos - self.taktart.takt() * takte as f64);
        for spur in 0..BAHNEN {
            self.naechsten_ab(spur, pos);
        }
    }

    /// Metronom-Schläge auf den Vierteln (Raster ab Teilanfang, Zählzeit 1 betont) im Bereich [von, bis) Frames,
    /// solange aufgenommen wird oder der Vorzähler läuft.
    fn metronom_planen(
        &mut self,
        von: u64,
        bis: u64,
        termine: &mut [Termin; TERMINE_JE_BLOCK],
        anzahl: &mut usize,
    ) {
        let vorlauf = self.vorlauf_bis.unwrap_or(f64::MIN);
        if !self.metronom && self.position_bei(von) >= vorlauf {
            return;
        }
        let (p_von, p_bis) = (self.position_bei(von), self.position_bei(bis));
        // Schläge der Taktart (T14): Viertel bzw. Achtel, betont auf der Eins jedes Takts.
        let schlag = self.taktart.schlag();
        let je_takt = (self.taktart.takt() / schlag).round() as i64;
        let mut k = ((p_von - self.start) / schlag - 1e-9).ceil() as i64;
        loop {
            let q = self.start + schlag * k as f64;
            if q >= p_bis {
                break;
            }
            let f = self.frame_bei(q).max(von);
            if f >= bis {
                break;
            }
            if (self.metronom || q < vorlauf) && *anzahl < TERMINE_JE_BLOCK {
                termine[*anzahl] = Termin {
                    versatz: (f - self.frame) as usize,
                    klick: if k.rem_euclid(je_takt) == 0 { 2 } else { 1 },
                    ..Termin::default()
                };
                *anzahl += 1;
            }
            k += 1;
        }
    }

    pub fn halten(&mut self) {
        self.vorlauf_bis = None;
        if self.laeuft {
            let pos = self.position();
            self.laeuft = false;
            self.anker_pos = pos;
            self.anker_frame = self.frame;
        }
    }

    /// Abspielstelle setzen; der laufende Teil beginnt dort neu (Step 1), eine Vormerkung gilt sofort.
    pub fn springen(&mut self, pos: f64) {
        self.springen_im_teil(pos, pos);
    }

    /// Abspielstelle mitten im Teil setzen (T2, Willi 2026-11-27: PLAY beginnt am Cursor): Der laufende Teil hat bei
    /// `start` begonnen, gespielt wird ab `pos`. Eine Vormerkung gilt sofort.
    pub fn springen_im_teil(&mut self, pos: f64, start: f64) {
        let pos = pos.max(0.0);
        if let Some((n, _)) = self.naechste.take() {
            self.teil = n;
        }
        self.schleife = 0;
        self.start = start.max(0.0).min(pos);
        self.neu_ankern(pos);
    }

    /// Ende des laufenden Teils (Position). Wurde er gekürzt und ist schon vorbei: am Ende dieses Takts.
    fn teil_ende(&self) -> f64 {
        let ende = self.start + self.laenge[self.teil].max(self.taktart.takt());
        let jetzt = self.position();
        if ende < jetzt - 1e-9 {
            self.start
                + self.taktart.takt() * ((jetzt - self.start) / self.taktart.takt() - 1e-9).ceil()
        } else {
            ende
        }
    }

    /// Nächstes Ereignis an einer Taktgrenze: vorgemerkter Teil oder Ende des laufenden. Bei gleicher Position gilt die
    /// Vormerkung (Willis Tipp) vor dem Ende.
    fn naechstes_ereignis(&self) -> (f64, Wechsel) {
        let ende = (self.teil_ende(), Wechsel::Ende);
        match self.naechste {
            Some((t, pos)) if pos < ende.0 + 1e-9 => (pos, Wechsel::Teil(t)),
            _ => ende,
        }
    }

    fn anwenden(&mut self, w: Wechsel, pos: f64) {
        match w {
            Wechsel::Teil(t) => {
                self.naechste = None;
                self.teil = t.min(self.anzahl.max(1) - 1);
                self.schleife = 0;
            }
            // Ende: mit KETTE der nächste Teil (nach dem letzten wieder Teil 1), sonst derselbe noch einmal.
            Wechsel::Ende if self.kette && self.anzahl > 1 => {
                self.teil = (self.teil + 1) % self.anzahl;
                self.schleife = 0;
            }
            Wechsel::Ende => self.schleife += 1,
        }
        self.start = pos;
        for spur in 0..BAHNEN {
            self.naechsten_ab(spur, pos);
        }
    }

    /// Teilanfang (Sechzehntel), der am Frame `frame` gilt.
    pub fn start_bei(&self, frame: u64) -> f64 {
        if frame < self.wechsel_frame {
            self.start_vorher
        } else {
            self.start
        }
    }

    /// Tempo ändern: nur der Anker wandert an die Stelle, an der gerade gespielt wird. Welcher Step als nächster kommt
    /// und wie viele Ratchet-Schläge er schon hatte, hängt nicht am Tempo — eine neue Suche am Raster ließ vorgezogene
    /// Noten (MIKRO −) noch einmal klingen, verzögerte (MIKRO +) und restliche Ratchet-Schläge wegfallen.
    pub fn tempo(&mut self, bpm: f64) {
        if !bpm.is_finite() {
            return;
        }
        let pos = self.position();
        self.bpm = bpm.clamp(20.0, 400.0);
        self.anker_pos = pos;
        self.anker_frame = self.frame;
    }

    /// Spur-Tempo der Spur `spur` in Teil `teil`; gilt es im laufenden Teil, sucht die Spur ihren nächsten Step neu.
    pub fn spur_tempo(&mut self, teil: usize, spur: usize, faktor: f64) {
        if spur < BAHNEN && teil < TEILE {
            self.faktor[teil][spur] = faktor;
            if teil == self.teil {
                self.naechsten_suchen(spur);
            }
        }
    }

    /// Alles leeren (L11): Muster aller Teile, Position, Lauf, ein Teil.
    pub fn leeren(&mut self) {
        self.take_lauf = None;
        self.laeuft = false;
        for t in self.muster.iter_mut() {
            for m in t.iter_mut() {
                // An Ort und Stelle (im Audio-Thread keine Speicheranforderung).
                m.steps = [None; STEPS];
                m.laenge = 16;
                m.hoerbar = true;
            }
        }
        self.faktor = [[1.0; BAHNEN]; TEILE];
        self.swing = [[0.0; BAHNEN]; TEILE];
        self.taktart = Taktart::VierViertel;
        self.teil = 0;
        self.anzahl = 1;
        self.laenge = [TEIL_LAENGE_VOR; TEILE];
        self.kette = false;
        self.naechste = None;
        self.start = 0.0;
        self.schleife = 0;
        self.metronom = false;
        self.vorlauf_bis = None;
        self.anker_pos = 0.0;
        self.anker_frame = self.frame;
        self.naechster = [0; BAHNEN];
        self.unter = [0; BAHNEN];
    }

    /// Schließt die Note an Step `c` an eine vorige an, die bis hierher klingt (P-8, gerechnet im Raster)?
    fn haengt_an(m: &Muster, c: usize) -> bool {
        let len = m.laenge.max(1);
        for k in 1..len {
            let pc = (c + len - k) % len;
            if let Some(s) = m.steps[pc].filter(|s| !s.ohne_ton) {
                return s.laenge as usize >= k;
            }
        }
        false
    }

    /// Frame einer Position (frühestens der Blockanfang).
    fn frame_bei(&self, pos: f64) -> u64 {
        let f = self.anker_frame as f64 + (pos - self.anker_pos) * self.frames_je_step();
        f.round().max(self.frame as f64) as u64
    }

    /// Sammelt die Anschläge im Block [frame, frame + frames) sortiert in `termine`; gibt die Anzahl zurück.
    /// Fällt ein Teilwechsel (Vormerkung, Ende, KETTE) in den Block, plant er bis dorthin den alten Teil, setzt einen
    /// Wechsel-Termin und plant ab dort den neuen (alle Spuren ab Step 1).
    pub fn termine(&mut self, frames: usize, termine: &mut [Termin; TERMINE_JE_BLOCK]) -> usize {
        if !self.laeuft {
            return 0;
        }
        let ende = self.frame + frames as u64;
        let mut anzahl = 0;
        let mut von = self.frame;
        // Ereignisse an Taktgrenzen (Vormerkung, Teilende) in diesem Block, der Reihe nach.
        loop {
            let (grenze, w) = self.naechstes_ereignis();
            let f = self.frame_bei(grenze);
            if f >= ende {
                break;
            }
            self.planen(f, termine, &mut anzahl);
            self.metronom_planen(von, f, termine, &mut anzahl);
            von = f;
            let vorher = self.start;
            self.anwenden(w, grenze);
            (self.start_vorher, self.wechsel_frame) = (vorher, f);
            if anzahl < TERMINE_JE_BLOCK {
                termine[anzahl] = Termin {
                    versatz: (f - self.frame) as usize,
                    teil: Some(self.teil as u8),
                    ..Termin::default()
                };
                anzahl += 1;
            }
        }
        self.planen(ende, termine, &mut anzahl);
        self.metronom_planen(von, ende, termine, &mut anzahl);
        if self
            .vorlauf_bis
            .is_some_and(|v| self.position_bei(ende) >= v)
        {
            self.vorlauf_bis = None;
        }
        // Einfügesortierung nach Versatz (ohne Speicheranforderung, stabil: der Wechsel-Termin steht vor den
        // Anschlägen des neuen Teils am selben Frame).
        for i in 1..anzahl {
            let mut j = i;
            while j > 0 && termine[j - 1].versatz > termine[j].versatz {
                termine.swap(j - 1, j);
                j -= 1;
            }
        }
        anzahl
    }

    /// Plant alle Anschläge des laufenden Teils vor Frame `ende`.
    fn planen(&mut self, ende: u64, termine: &mut [Termin; TERMINE_JE_BLOCK], anzahl: &mut usize) {
        let d = self.frames_je_step();
        let tl = self.teil;
        let teil_laenge = self.laenge[tl].max(self.taktart.takt());
        for spur in 0..BAHNEN {
            let swing = self.swing[tl][spur];
            loop {
                let m = &self.muster[tl][spur];
                let faktor = self.faktor[tl][spur];
                let n = self.naechster[spur];
                let len = m.laenge.clamp(1, STEPS);
                let c = (n % len as u64) as usize;
                let step = m.steps[c];
                let ratchet = step.map_or(1, |s| s.ratchet.clamp(1, 4)) as u64;
                let k = self.unter[spur] as u64;
                // Ratchet verkleinert oder Step gelöscht, während er spielt: Die restlichen Schläge entfallen, weiter
                // mit dem nächsten Step (Prüfbefund 4: sonst lag der Einsatz weit hinter dem Step und die folgenden
                // Steps kamen zu spät oder zusammengeklemmt).
                if k >= ratchet {
                    self.naechster[spur] = n + 1;
                    self.unter[spur] = 0;
                    continue;
                }
                // Einsatz: Raster (mit Swing und Spur-Tempo) + Mikro-Versatz + k-ter Ratchet-Schlag. Die Steps einer
                // Spur werden der Reihe nach geplant; ein Step mit +50 % vor einem mit −50 % kann darum einen
                // Bruchteil zu spät kommen, nie verloren gehen.
                let von = self.start + einsatz(n, swing, faktor);
                let bis = self.start + einsatz(n + 1, swing, faktor);
                let mikro =
                    step.map_or(0.0, |s| s.mikro.clamp(-50, 50) as f64 / 100.0 * (bis - von));
                let lage = von + mikro + (bis - von) * k as f64 / ratchet as f64;
                let f = self.anker_frame as f64 + (lage - self.anker_pos) * d;
                let f = f.round().max(self.frame as f64) as u64;
                if f >= ende {
                    break;
                }
                // Lauf 16 (B34): Anfang der Spur → Anfang bzw. Ende der Take-Aufnahme (eine Vocals-Spur hat auf Step 1
                // keinen MIKRO-Versatz, `f` ist also der Frame des Rasters).
                if k == 0
                    && c == 0
                    && let Some(l) = self.take_lauf.as_mut()
                    && l.spur == spur
                {
                    if l.start.is_none() {
                        if tl == l.teil {
                            l.start = Some(f);
                        }
                    } else if l.ende.is_none() {
                        l.ende = Some(f);
                    }
                }
                if k + 1 < ratchet {
                    self.unter[spur] = k as u8 + 1;
                } else {
                    self.naechster[spur] = n + 1;
                    self.unter[spur] = 0;
                }
                let Some(step) = step else { continue };
                // Durchlauf seit dem Start des Teils, über seine Wiederholungen hinweg: jede Wiederholung bringt so
                // viele (auch angefangene) Durchläufe der Spur, wie in die Teil-Länge passen.
                let je_schleife =
                    ((teil_laenge * faktor / len as f64) - 1e-9).ceil().max(1.0) as u64;
                let durchlauf = self.schleife * je_schleife + n / len as u64;
                let stumm = !m.hoerbar;
                if (stumm && self.traeger & (1 << spur) == 0)
                    || !bedingung_erfuellt(step.bedingung, durchlauf)
                    || !spielt(step.chance, self.seed, spur, c, durchlauf)
                {
                    // L2: Effekt-Mengen gelten auch, wenn der Step nicht spielt (einmal je Step, nicht je Ratchet-Schlag).
                    if k == 0 && step.locks.hat_stehend() && *anzahl < TERMINE_JE_BLOCK {
                        termine[*anzahl] = Termin {
                            versatz: (f - self.frame) as usize,
                            spur,
                            step,
                            nur_spur: true,
                            ..Termin::default()
                        };
                        *anzahl += 1;
                    }
                    continue;
                }
                let dauer_steps = if ratchet > 1 {
                    // Ratchet-Schläge teilen sich den Step; jeder klingt bis zum nächsten.
                    (bis - von) / ratchet as f64
                } else {
                    step.laenge.max(1) as f64 / faktor
                };
                // Mini-Note (B45): höchstens 1/2, 1/4, 1/8 Step, gerechnet in Steps der Songposition wie jede Länge;
                // mit Ratchet kürzt sie jeden Schlag (RATCHET 4× + 1/8 ST = vier kurze Schläge).
                let dauer_steps = if step.ist_mini() {
                    dauer_steps.min(1.0 / (step.bruchteil as f64 * faktor))
                } else {
                    dauer_steps
                };
                let dauer = (dauer_steps * d).round().max(1.0) as u64;
                let gleiten_s = if k == 0 && step.gleiten > 0 && Self::haengt_an(m, c) {
                    (step.gleiten as f64 / 10.0 * dauer as f64 / self.rate) as f32
                } else {
                    0.0
                };
                if *anzahl < TERMINE_JE_BLOCK {
                    termine[*anzahl] = Termin {
                        versatz: (f - self.frame) as usize,
                        spur,
                        step,
                        dauer,
                        gleiten_s,
                        teil: None,
                        klick: 0,
                        stumm,
                        nur_spur: false,
                    };
                    *anzahl += 1;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn swing_dehnt_den_schlag_nach_t2() {
        // ohne Swing gleichmäßig
        assert_eq!(einsatz(2, 0.0, 1.0), 2.0);
        // voller Ausschlag = Triole: Offbeat-Achtel auf 2/3 des Schlags (67 % MPC)
        assert!((einsatz(2, 1.0, 1.0) - 4.0 * (0.5 + 1.0 / 6.0)).abs() < 1e-12);
        // Zählzeiten bleiben fest
        assert_eq!(einsatz(4, 1.0, 1.0), 4.0);
        assert_eq!(einsatz(0, 0.7, 1.0), 0.0);
        // Sechzehntel wandern mit: Step 1 liegt zwischen Step 0 und dem verschobenen Offbeat
        let s1 = einsatz(1, 1.0, 1.0);
        assert!(s1 > 1.0 && s1 < einsatz(2, 1.0, 1.0));
        // die Stufen aus T-2 als Anteil des Ausschlags: leicht 56 % ≈ 0,36; deutlich 61 % ≈ 0,66; stark 67 % = 1
        assert!((dehnen(0.5, 0.36) * 100.0 - 56.0).abs() < 0.1);
        assert!((dehnen(0.5, 0.66) * 100.0 - 61.0).abs() < 0.1);
        assert!((dehnen(0.5, 1.0) * 100.0 - 66.7).abs() < 0.1);
    }

    #[test]
    fn anzeige_trifft_den_gehoerten_step_auch_mit_swing() {
        for swing in [0.0, 0.35, 1.0] {
            for faktor in FAKTOREN {
                for n in 0..40u64 {
                    let e = einsatz(n, swing, faktor);
                    assert_eq!(
                        step_bei(e + 1e-6, swing, faktor),
                        n,
                        "swing {swing} faktor {faktor} n {n}"
                    );
                }
            }
        }
    }

    #[test]
    fn lage_trifft_die_steps_mit_bruchteil_auch_mit_swing() {
        for (swing, faktor) in [(0.0, 1.0), (0.66, 1.0), (1.0, 0.5), (0.3, 2.0)] {
            for n in 0..20u64 {
                let (a, b) = (einsatz(n, swing, faktor), einsatz(n + 1, swing, faktor));
                assert!((lage(a + 1e-9, swing, faktor) - n as f64).abs() < 1e-6);
                let mitte = lage(a + (b - a) * 0.25, swing, faktor);
                assert!(
                    (mitte - (n as f64 + 0.25)).abs() < 1e-6,
                    "{swing} {faktor} {n}: {mitte}"
                );
            }
        }
    }

    #[test]
    fn chance_ist_bei_gleichem_seed_gleich_und_ueber_viele_laeufe_richtig_verteilt() {
        let a: Vec<bool> = (0..1000).map(|d| spielt(30, 7, 3, 5, d)).collect();
        let b: Vec<bool> = (0..1000).map(|d| spielt(30, 7, 3, 5, d)).collect();
        assert_eq!(a, b, "deterministisch (B-9)");
        let anteil = a.iter().filter(|x| **x).count();
        assert!((250..350).contains(&anteil), "{anteil} von 1000 bei 30 %");
        let c: Vec<bool> = (0..1000).map(|d| spielt(30, 8, 3, 5, d)).collect();
        assert_ne!(a, c, "anderer Seed, anderes Muster");
    }
}
