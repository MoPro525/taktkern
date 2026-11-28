//! Der Motor: Stimmen-Pool, ein Klang je Spur, Befehle aus der Bedienung. `Motor::rendern` ist derselbe Code für
//! den Audio-Callback und den Offline-Render (G6, L18) und fordert keinen Speicher an.
//!
//! Übergabe: Die Bedienung hält die `Steuerung` und schickt `Befehl`e über eine lock-freie Warteschlange (rtrb).
//! Klänge kommen als `Arc<Klang>` herein; jeder Klang, den der Audio-Thread loslässt, geht über die
//! Müll-Warteschlange zurück und wird in `Steuerung::aufraeumen` freigegeben — nie im Audio-Thread.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};

use rtrb::{Consumer, Producer, RingBuffer};

use crate::bibliothek::Klang;
use crate::effekte::{
    Baustein, BausteinZustand, Echo, Kicks, MENGEN_RASTER, PLAETZE, Platz, Preset, Takt,
    kompressor, presets,
};
use crate::formung::{
    DECAY_NATUERLICH, FILTER_OFFEN, HALL_AUS, Hall, Koef, Locks, RaumWerte, STEHEND, STEHEND_ECHO,
    STEHEND_PAN, STEHEND_PEDAL, STEHEND_STIMM, SUMME_DRUM_MIX, SUMME_ECHO_FILTER, SUMME_ECHO_RUECK,
    SUMME_KLEBER, SUMME_PEDAL_DRUMS, SUMME_PEDAL_SUMME, SUMME_RAUM_DAEMPFUNG, SUMME_RAUM_GROESSE,
    SUMME_RAUM_PEGEL, SUMME_RAUM_VOR, SUMME_STEHEND, decay_t60, filter_ecke, hall_anteil,
    stehend_nr, summe_nr,
};
use crate::punchin::PunchIn;
use crate::sequencer::{
    FAKTOREN, STEPS, SUMMEN_BAHN, Sequencer, Step, TEILE, TERMINE_JE_BLOCK, Termin, step_bei,
};
use crate::stimme::{ABSCHNEIDE_S, Anschlag, STOPP_AUSBLENDE_S, Stimme};

mod befehl;
mod noten;
mod rendern;
mod status;
#[cfg(test)]
mod tests;

pub use befehl::{Befehl, PedalOrt};
pub use status::{Pegel, Status, Steuerung};

pub const SPUREN: usize = 16;
pub const STIMMEN: usize = 64;
/// Fixes nach Build 21 (F1, B48): Stimmen zusätzlich zu den `STIMMEN` für Noten, damit Takes immer Platz haben — je
/// Vocals-Spur der laufende Take samt UNISON und der ausblendende vorige. Ein Take verdrängt eine Note, nie umgekehrt.
pub const TAKE_STIMMEN: usize = 16;
/// K3 (Willi 2026-11-19): Plätze für Noten, die bei vollem Haus verdrängt werden und noch `ABSCHNEIDE_S` ausblenden.
/// Vorher bekam der neue Anschlag die Stimme der ältesten Note sofort, und die brach mit einem Knack ab.
pub const BLENDE_STIMMEN: usize = 8;
const BEFEHLE: usize = 4096;
/// Platz für losgelassene Klänge zwischen zwei Aufräum-Durchgängen. Ein Stimmen-Ende = ein Eintrag; die App
/// räumt mindestens alle 500 ms auf (Wächter), bei 64 Stimmen und dichten Hats reichen 4096 Plätze für Sekunden.
const MUELL: usize = 4096;
/// Größter Abschnitt, den der Motor am Stück rechnet (Zwischenpuffer werden vorab in dieser Größe angelegt; größere
/// Blöcke werden in Abschnitte geteilt — das Ergebnis ist dasselbe).
const ABSCHNITT: usize = 4096;
/// Drum-Spuren 1–8 (G8): auf sie wirkt „Drums zusammenkleben“ (K6).
const DRUM_SPUREN: usize = 8;
/// Schwelle des Schutz-Limiters: −0,3 dBFS.
const LIMIT: f32 = 0.966;
/// Vorhören (Lauf 10, B19): so laut wie eine Spur in Grundstellung (LAUTST. 80 → (80/100)², wie `pegel` in `musik.ts`).
const VORHOER_PEGEL: f32 = 0.64;
/// Unter dieser Decay-Hüllkurve (−80 dB) ist eine Stimme verklungen und wird frei.
const ABKLING_ENDE: f32 = 1e-4;

#[derive(Debug, Default)]
struct SpurZustand {
    klang: Option<Arc<Klang>>,
    /// Balance −1…+1 (T15); 0 = Mitte, dann wird nichts gerechnet.
    pan: f32,
    /// FORMEN (Lauf 9, T10); Grundstellung = unverändert.
    form: crate::formen::Form,
}

/// Klangwerte einer Spur (KLANG-Regler und Lautstärke; seit Lauf 9 im ganzen Song).
#[derive(Debug, Clone, Copy)]
struct Klangwerte {
    pegel: f32,
    filter: f32,
    decay: f32,
    hall: f32,
    /// MIX · ECHO (T12): Anteil am gemeinsamen Echo.
    echo: f32,
}

impl Default for Klangwerte {
    fn default() -> Self {
        Self {
            pegel: 1.0,
            filter: FILTER_OFFEN,
            decay: DECAY_NATUERLICH,
            hall: HALL_AUS,
            echo: 0.0,
        }
    }
}

/// Teile-Umbau (T1, Willi 2026-10-25): Einstellungen einer Spur in einem Teil. Der Motor merkt sie je Teil und übernimmt
/// sie in den klingenden Zustand (`spuren`, `werte`, `plaetze`, `stimm_werte`), sobald der Teil klingt — am Teilende
/// genau wie die Noten des neuen Teils, im Stand sofort. Effekt-Zustände (Hall-Fahnen, Puffer) gibt es nur einmal je Spur.
#[derive(Debug, Clone, Default)]
struct SpurImTeil {
    klang: Option<Arc<Klang>>,
    pan: f32,
    form: crate::formen::Form,
    werte: Klangwerte,
    kette: [(Option<u8>, f32); PLAETZE],
    stimme: crate::stimmfx::StimmWerte,
    /// Pedale (F11): die drei Regler jedes Pedals dieser Spur in diesem Teil.
    pedale: crate::pedale::PedalSatz,
}

/// Teile, für die eine Einstellung gilt (`None` = alle); ein Teil außerhalb ergibt keinen.
fn teile_von(teil: Option<u8>) -> std::ops::Range<usize> {
    match teil.map(usize::from) {
        None => 0..TEILE,
        Some(t) => t.min(TEILE)..(t + 1).min(TEILE),
    }
}

/// Seite des Audio-Threads.
pub struct Motor {
    rx: Consumer<Befehl>,
    muell: Producer<Arc<Klang>>,
    pub rate: u32,
    stimmen: Vec<Stimme>,
    spuren: [SpurZustand; SPUREN],
    /// Lauf 16 (B34): aktiver Take je Teil und Vocals-Spur (`spur_klang`).
    takes: [[Option<Arc<Klang>>; SPUREN]; TEILE],
    /// V2: Versatz des aktiven Takes je Teil und Spur (Sechzehntel der Spur, ms; `take_versatz_frames`).
    take_versatz: [[(f32, f32); SPUREN]; TEILE],
    /// Gegenprüfung B12: Frame des letzten Anschlags je Spur im klingenden Teil (Anfang eines Take-Durchlaufs); `None`
    /// nach Stopp, Sprung und Teilwechsel.
    anschlag: [Option<u64>; SPUREN],
    /// Automation L2, B3: stehende Werte je Spur aus Locks — Effekt-Mengen je Platz, PAN, ECHO-Anteil (`None` = Wert der Spur). Was gilt, hängt an
    /// der Songposition: gesetzt von jedem Step mit Mengen-Lock, beim Start, Sprung und Teilwechsel aus dem Muster.
    fx_lock: [[Option<f32>; STEHEND]; SPUREN],
    /// B4: stehende Werte der Summe aus Locks der Summen-Bahn (`LockZiel::summe`; `None` = Grundwert) und die
    /// Grundwerte, wie die Bedienung sie zuletzt gesetzt hat. Was gilt, hängt wie bei `fx_lock` an der Songposition.
    summe_lock: [Option<f32>; SUMME_STEHEND],
    summe_grund: [f32; crate::effekte::MASTER_PLAETZE],
    raum_grund: RaumWerte,
    echo_grund: crate::effekte::EchoWerte,
    kleber_grund: f32,
    /// B3 (Rest): Grundwerte der Pedale auf allen Drums zusammen (Regler und MIX) und in MASTER.
    drum_pedal_grund: crate::pedale::PedalSatz,
    drum_mix_grund: [f32; crate::pedale::PEDALE],
    summe_pedal_grund: crate::pedale::PedalSatz,
    /// Klangwerte je Spur; `teil` = der Teil, dessen Stummschaltung gerade klingt (wechselt am Wechsel-Termin).
    werte: [Klangwerte; SPUREN],
    /// T1: Einstellungen je Teil und Spur; `spuren`, `werte`, `plaetze` und `stimm_werte` zeigen die des klingenden Teils.
    je_teil: Box<[[SpurImTeil; SPUREN]; TEILE]>,
    teil: usize,
    /// Lautstärke je Spur geglättet je Sample (Lauf 7, T6: Regler ohne Knackser); `lauf` = Verlauf im
    /// laufenden Abschnitt, solange sie wandert.
    pegel_ist: [f32; SPUREN],
    pegel_lauf: Vec<f32>,
    /// K1 (Willi 2026-11-19): MASTER, PAN, REVERB- und ECHO-Anteil gleiten wie die Lautstärke je Sample in ~10 ms zum
    /// neuen Wert, statt am Abschnitt zu springen (`gleiten`). `ist` = Wert am Ende des letzten Abschnitts (`NAN` =
    /// noch keiner, der nächste Abschnitt beginnt beim Ziel), `lauf` = Verlauf im laufenden Abschnitt, solange der
    /// Wert wandert. Steht er, rechnet alles mit dem festen Wert wie zuvor (bitgleich).
    master_ist: f32,
    master_lauf: Vec<f32>,
    pan_ist: [f32; SPUREN],
    pan_lauf: Vec<f32>,
    hall_ist: [f32; SPUREN],
    hall_lauf: Vec<f32>,
    echo_ist: [f32; SPUREN],
    echo_lauf: Vec<f32>,
    /// Export (Lauf 7, G6): `stem` = nur diese Spur klingt (die anderen laufen mit, damit z. B. Pumpen auf die Kick
    /// weiter duckt); `summe` = Summen-Teile (Drums kleben, Punch-in, Limiter) rechnen — im Stem nicht.
    stem: Option<usize>,
    summe: bool,
    metronom: crate::metronom::Metronom,
    /// Arpeggiator je Spur (T12): Einstellung und laufendes Arpeggio.
    /// ARP (Lauf 9, T8): ein laufendes Arpeggio je Spur (Step mit Spielart ARP).
    arp_lauf: [crate::arp::Lauf; SPUREN],
    master: f32,
    zaehler: u64,
    pub seq: Sequencer,
    termine: Box<[Termin; TERMINE_JE_BLOCK]>,
    status: Arc<Status>,
    /// Zwischenpuffer je Stimme und Eingang des gemeinsamen Halls (vorab angelegt, `ABSCHNITT` Frames).
    stimme_puffer: Vec<f32>,
    hall_ein: Vec<f32>,
    hall: Hall,
    /// Spur-Effekte (Lauf 5): Preset-Tabelle, je Spur drei Plätze, Spur-Busse (nur für Spuren mit aktiver Kette)
    /// und das gemeinsame Echo — alles vorab angelegt.
    presets: Vec<Preset>,
    plaetze: Vec<[Platz; PLAETZE]>,
    /// Lauf 17 (B46): Einstellungen der Stimm-Effekte je Spur und, daraus mit den Mengen der Kette, was eine Take-Stimme
    /// der Spur je Abschnitt bekommt (neu gerechnet bei `Kette` und `Stimme`).
    stimm_werte: [crate::stimmfx::StimmWerte; SPUREN],
    stimm_lagen: [crate::stimmfx::StimmLage; SPUREN],
    /// VOCODER (Regeln 7, 10): die Töne jeder Spur (Sequencer, Arp, Pads), auch stumm; `stumm_lauf` = gerade läuft der
    /// Anschlag einer stummen Spur, er wird nur gemerkt.
    traeger: [crate::stimmfx::Traeger; SPUREN],
    stumm_lauf: bool,
    /// MASTER (T12): Presets und Plätze der Summe.
    master_presets: Vec<Preset>,
    master_plaetze: Vec<Platz>,
    spur_bus: Vec<f32>,
    echo_ein: Vec<f32>,
    echo: Echo,
    punchin: PunchIn,
    /// Lauf 13 (B40): Bediengeräusche auf eigenem Bus hinter dem Limiter; im Export aus (`ohne_geraeusche`).
    geraeusche: crate::geraeusche::Geraeusche,
    geraeusche_hoerbar: bool,
    /// K7: Kick-Spuren, deren letzte Anschläge, und der Versatz im Block, zu dem gerade angeschlagen wird.
    kick_maske: [u16; TEILE],
    kicks: Kicks,
    versatz: usize,
    /// Lauf 13: zählt gestoppt angeschlagene Noten (Zufall je Schlag ohne laufende Songposition).
    zufall_zaehler: u32,
    /// K8: Verstärkung des Schutz-Limiters am Ende (1 = greift nicht).
    limiter: f32,
    /// K6: Menge (0 = aus), Kompressor-Werte aus der Preset-Datei, Zustand und Drum-Bus.
    drum_kleber: f32,
    kleber_werte: (f32, f32, f32),
    kleber_zustand: BausteinZustand,
    drum_bus: Vec<f32>,
    /// Pedale auf allen Drums zusammen (F11, wie GLUE DRUMS auf dem Drum-Bus, davor): je Pedal ein Platz mit seinem
    /// Spur-Preset, in der Reihenfolge von `Pedal::ALLE`; Menge 0 = aus.
    drum_pedale: Vec<Platz>,
    drum_presets: [Option<usize>; crate::pedale::PEDALE],
    /// Glättung des Filter-Reglers je Sample (Ein-Pol, ~10 ms).
    glaettung: f32,
    /// Vorhören (Lauf 10, B19): zwei eigene Stimmen — die vorige blendet aus, während die neue einsetzt; `vorhoer_neu`
    /// = die zuletzt angeschlagene.
    vorhoer: [Stimme; 2],
    vorhoer_neu: usize,
    /// Lauf 12, T6: Spitzenpegel je Spur im laufenden Block (vor Master), am Blockende an `Status` gemeldet.
    spitzen: [f32; SPUREN],
    /// Lauf 12, T8: Puffer für RÜCKWÄRTS-HALL je Spur (vorab angelegt, je ~0,6 MB).
    rueck_hall: Vec<crate::effekte::RueckHall>,
}

/// Kompressor-Werte von „Drums zusammenkleben“ aus `assets/effekte.json` (eine Quelle mit den Spur-Presets).
fn kleber_werte() -> (f32, f32, f32) {
    presets()
        .iter()
        .find(|p| p.name == "Glue Drums")
        .and_then(|p| {
            p.kette.iter().find_map(|b| match *b {
                Baustein::Kompressor {
                    staerke,
                    zupacken_ms,
                    loslassen_ms,
                } => Some((staerke, zupacken_ms, loslassen_ms)),
                _ => None,
            })
        })
        .unwrap_or((0.4, 20.0, 250.0))
}

/// Legt Motor und Steuerung an. Alles, was der Audio-Thread braucht, wird hier vorab angelegt.
pub fn neu(rate: u32) -> (Steuerung, Motor) {
    let (tx, rx) = RingBuffer::new(BEFEHLE);
    let (muell_tx, muell_rx) = RingBuffer::new(MUELL);
    let mut stimmen = Vec::with_capacity(STIMMEN + TAKE_STIMMEN + BLENDE_STIMMEN);
    stimmen.resize_with(STIMMEN + TAKE_STIMMEN + BLENDE_STIMMEN, Stimme::default);
    let spuren = std::array::from_fn(|_| SpurZustand::default());
    let seq = Sequencer::neu(rate);
    let status = Arc::new(Status::default());
    status
        .frames_je_step
        .store(seq.frames_je_step().to_bits(), Ordering::Release);
    (
        Steuerung {
            tx,
            muell: muell_rx,
            status: status.clone(),
            swing: [[0.0; SPUREN]; TEILE],
            faktor: [[1.0; crate::sequencer::BAHNEN]; TEILE],
        },
        Motor {
            rx,
            muell: muell_tx,
            rate,
            stimmen,
            spuren,
            takes: std::array::from_fn(|_| std::array::from_fn(|_| None)),
            take_versatz: [[(0.0, 0.0); SPUREN]; TEILE],
            anschlag: [None; SPUREN],
            fx_lock: [[None; STEHEND]; SPUREN],
            summe_lock: [None; SUMME_STEHEND],
            summe_grund: [1.0; crate::effekte::MASTER_PLAETZE],
            raum_grund: RaumWerte::default(),
            echo_grund: crate::effekte::EchoWerte::default(),
            kleber_grund: 0.0,
            drum_pedal_grund: crate::pedale::PedalSatz::default(),
            drum_mix_grund: [0.0; crate::pedale::PEDALE],
            summe_pedal_grund: crate::pedale::PedalSatz::default(),
            werte: [Klangwerte::default(); SPUREN],
            je_teil: Box::new(std::array::from_fn(|_| {
                std::array::from_fn(|_| SpurImTeil::default())
            })),
            teil: 0,
            pegel_ist: [f32::NAN; SPUREN],
            pegel_lauf: vec![0.0; SPUREN * ABSCHNITT],
            master_ist: f32::NAN,
            master_lauf: vec![0.0; ABSCHNITT],
            pan_ist: [f32::NAN; SPUREN],
            pan_lauf: vec![0.0; SPUREN * ABSCHNITT],
            hall_ist: [f32::NAN; SPUREN],
            hall_lauf: vec![0.0; SPUREN * ABSCHNITT],
            echo_ist: [f32::NAN; SPUREN],
            echo_lauf: vec![0.0; SPUREN * ABSCHNITT],
            stem: None,
            summe: true,
            metronom: crate::metronom::Metronom::neu(rate),
            arp_lauf: [crate::arp::Lauf::default(); SPUREN],
            master: 1.0,
            zaehler: 0,
            seq,
            termine: Box::new([Termin::default(); TERMINE_JE_BLOCK]),
            status,
            stimme_puffer: vec![0.0; ABSCHNITT * 2],
            hall_ein: vec![0.0; ABSCHNITT * 2],
            hall: Hall::neu(rate),
            presets: presets(),
            master_presets: crate::effekte::master_presets(),
            master_plaetze: (0..crate::effekte::MASTER_PLAETZE)
                .map(|_| Platz::neu(rate))
                .collect(),
            plaetze: (0..SPUREN)
                .map(|_| std::array::from_fn(|_| Platz::neu(rate)))
                .collect(),
            stimm_werte: [crate::stimmfx::StimmWerte::default(); SPUREN],
            stimm_lagen: [crate::stimmfx::StimmLage::default(); SPUREN],
            traeger: [crate::stimmfx::Traeger::default(); SPUREN],
            stumm_lauf: false,
            spur_bus: vec![0.0; SPUREN * ABSCHNITT * 2],
            echo_ein: vec![0.0; ABSCHNITT * 2],
            echo: Echo::neu(rate),
            punchin: PunchIn::neu(rate),
            geraeusche: crate::geraeusche::Geraeusche::neu(rate),
            geraeusche_hoerbar: true,
            kick_maske: [0; TEILE],
            kicks: Kicks::default(),
            versatz: 0,
            zufall_zaehler: 0,
            limiter: 1.0,
            drum_kleber: 0.0,
            kleber_werte: kleber_werte(),
            kleber_zustand: BausteinZustand::neu(rate),
            drum_bus: vec![0.0; ABSCHNITT * 2],
            drum_pedale: (0..crate::pedale::PEDALE)
                .map(|_| Platz::neu(rate))
                .collect(),
            drum_presets: crate::effekte::pedal_presets(&presets()),
            glaettung: 1.0 - (-1.0 / (0.010 * rate as f32)).exp(),
            vorhoer: [Stimme::default(), Stimme::default()],
            vorhoer_neu: 0,
            spitzen: [0.0; SPUREN],
            rueck_hall: (0..SPUREN)
                .map(|_| crate::effekte::RueckHall::neu(rate))
                .collect(),
        },
    )
}

impl Motor {
    fn wegwerfen(&mut self, k: Option<Arc<Klang>>) {
        if let Some(k) = k
            && let Err(rtrb::PushError::Full(k)) = self.muell.push(k)
        {
            // Darf nicht passieren, solange die Bedienung regelmäßig `aufraeumen` ruft (App: Wächter alle 500 ms und
            // jede `stand`-Abfrage — nicht nur beim Senden, sonst läuft die Warteschlange beim Abspielen voll). Lieber ein
            // Leck als eine Freigabe im Audio-Thread.
            std::mem::forget(k);
        }
    }

    /// Export als Stem (Lauf 7): nur Spur `spur` klingt, ohne Summen-Teile (Drums kleben, Punch-in, Limiter) — wie
    /// Stems aus einer DAW. Nur für einen eigenen Export-Motor, nie für den laufenden.
    /// Export (Lauf 13, Regel B12): Bediengeräusche sind nie zu hören, auch wenn Ereignisse ankommen.
    pub fn ohne_geraeusche(&mut self) {
        self.geraeusche_hoerbar = false;
    }

    pub fn als_stem(&mut self, spur: usize) {
        self.stem = Some(spur);
        self.summe = false;
        self.drum_kleber = 0.0;
        self.kleber_grund = 0.0;
        for p in self.drum_pedale.iter_mut() {
            p.sofort(None, 0.0);
        }
        self.drum_mix_grund = [0.0; crate::pedale::PEDALE];
        self.punchin.leeren();
    }

    /// Frame-Zähler des Motors am Anfang des nächsten Blocks (Lauf 16: Bezug zwischen Ausgangs-Uhr und Take-Aufnahme).
    pub fn frame(&self) -> u64 {
        self.seq.frame
    }

    /// Anzahl klingender Stimmen.
    pub fn klingend(&self) -> usize {
        self.stimmen.iter().filter(|s| s.aktiv()).count()
    }

    /// Klang, den die Spur jetzt spielt (eine Stelle, FEHLER K4): auf einer Vocals-Spur der aktive Take des klingenden
    /// Teils (Lauf 16), sonst der Klang der Spur.
    fn spur_klang(&self, spur: usize) -> Option<&Arc<Klang>> {
        self.takes
            .get(self.teil)
            .and_then(|t| t.get(spur))
            .and_then(Option::as_ref)
            .or_else(|| self.spuren.get(spur).and_then(|s| s.klang.as_ref()))
    }

    /// V2: Versatz des Takes der Spur `spur` im klingenden Teil in Frames des Takes (`rate_take`), positiv = später.
    /// Sechzehntel zählen im Tempo und Spur-Tempo von jetzt — wie die Steps der Spur (ein Take wird nie gedehnt).
    fn take_versatz_frames(&self, spur: usize, rate_take: f64) -> f64 {
        let Some(&(sechzehntel, ms)) = self.take_versatz.get(self.teil).and_then(|t| t.get(spur))
        else {
            return 0.0;
        };
        let faktor = self.seq.faktor[self.teil.min(TEILE - 1)][spur].max(1e-6);
        let sek =
            sechzehntel as f64 * 60.0 / (self.seq.bpm.max(1.0) * 4.0) / faktor + ms as f64 / 1000.0;
        sek * rate_take
    }

    /// Rate der ersten Zone des Takes der Spur im klingenden Teil (sonst die des Motors).
    fn take_rate(&self, spur: usize) -> f64 {
        self.takes
            .get(self.teil)
            .and_then(|t| t.get(spur))
            .and_then(Option::as_ref)
            .and_then(|k| k.zonen.first())
            .map_or(self.rate, |z| z.rate) as f64
    }
}

/// Schreibt Stereo-Frames (verschachtelt, f32) als WAV-Datei (32 Bit Fließkomma). Gleiche Daten → gleiche Bytes.
pub fn wav(daten: &[f32], rate: u32) -> Vec<u8> {
    let bytes = (daten.len() * 4) as u32;
    let mut w = Vec::with_capacity(daten.len() * 4 + 58);
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(50 + bytes).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&18u32.to_le_bytes());
    w.extend_from_slice(&3u16.to_le_bytes()); // IEEE-Fließkomma
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&rate.to_le_bytes());
    w.extend_from_slice(&(rate * 8).to_le_bytes());
    w.extend_from_slice(&8u16.to_le_bytes());
    w.extend_from_slice(&32u16.to_le_bytes());
    w.extend_from_slice(&0u16.to_le_bytes());
    w.extend_from_slice(b"fact");
    w.extend_from_slice(&4u32.to_le_bytes());
    w.extend_from_slice(&((daten.len() / 2) as u32).to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&bytes.to_le_bytes());
    for x in daten {
        w.extend_from_slice(&x.to_le_bytes());
    }
    w
}
