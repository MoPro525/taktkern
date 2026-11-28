//! AUFNEHMEN (Lauf 15, B33, Regeln 3–8): Mikro-Eingang über cpal. Der Eingangs-Callback mischt auf Mono und schiebt
//! jeden Wert in eine lock-freie Warteschlange (`rtrb`, vorab angelegt) — kein Speicher, keine Sperre, kein Logging im
//! Callback (AGENTS.md). Ein eigener Arbeitsfaden holt die Werte alle 10 ms ab und gibt sie dem Rekorder des Motors
//! (`motor::aufnahme`, Schwelle, Vorlauf, 30 s). Der Beat läuft im Ausgangs-Strom weiter und kommt nicht in die
//! Aufnahme (getrennter Strom); man hört sich nicht selbst (der Eingang geht nirgends hin).
//!
//! Wie die Aufnahme endet (Regel 4, FEHLER E3/115 „Ende kommt nie“): ausdrücklich (`stopp` = behalten, `verwerfen`),
//! von selbst nach 30 s, und per Notbremse ohne Meldung der Oberfläche — fragt sie im Vordergrund 3 s lang nicht mehr
//! nach (WebView eingefroren), wird verworfen. Liefert das Mikro 2 s nichts (Anruf, Gerät weg), ebenso.
//! B75 (Willi 2026-11-17): Im Hintergrund (gesperrt, App gewechselt) läuft die Aufnahme weiter; dort zeichnet die
//! Oberfläche nicht, ihr Schweigen zählt nicht. Wartet AUFNEHMEN dort länger als 2 Minuten auf einen Ton, wird verworfen.
//! In jedem Fall geht die Audio-Sitzung danach auf „Wiedergabe“ zurück (`SitzungZurueck`).

use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use motor::aufnahme::{Phase, Rekorder};
use motor::takes::Marke;

pub const BEREIT: u8 = 0;
pub const LAEUFT: u8 = 1;
pub const FERTIG: u8 = 2;

/// Notbremse: so lange darf die Oberfläche schweigen (ms).
pub const ABRUF_FRIST_MS: u64 = 3_000;
/// So lange darf das Mikro schweigen (ms).
pub const EINGANG_FRIST_MS: u64 = 2_000;
/// B75: So lange wartet AUFNEHMEN im Hintergrund auf einen Ton über der Schwelle (ms) — das Mikro bleibt nicht
/// unbegrenzt offen, wenn niemand hinsieht. (Im Test kurz, damit er nicht zwei Minuten läuft.)
#[cfg(not(test))]
pub const WARTE_FRIST_HINTEN_MS: u64 = 120_000;
#[cfg(test)]
pub const WARTE_FRIST_HINTEN_MS: u64 = 400;

/// Zustand für Oberfläche und Arbeitsfaden (nur Atomics; der Fehlertext liegt außerhalb des Callbacks).
pub struct Status {
    start: Instant,
    pub phase: AtomicU8,
    /// Spitze seit der letzten Abfrage, linear (f32-Bits).
    pegel: AtomicU32,
    sekunden: AtomicU32,
    schwelle_db: AtomicU32,
    pub stopp: AtomicBool,
    pub verwerfen: AtomicBool,
    /// Letzte Abfrage der Oberfläche (ms seit `start`).
    abruf_ms: AtomicU64,
    /// B75: Die App ist im Hintergrund (Merker der App, `Zustand::hinten`).
    hinten: Arc<AtomicBool>,
    pub fehler: Mutex<Option<String>>,
}

impl Status {
    #[cfg(test)]
    pub fn neu(schwelle_db: f32) -> Self {
        Self::neu_mit(schwelle_db, Arc::default())
    }

    pub fn neu_mit(schwelle_db: f32, hinten: Arc<AtomicBool>) -> Self {
        Self {
            hinten,
            start: Instant::now(),
            phase: AtomicU8::new(BEREIT),
            pegel: AtomicU32::new(0),
            sekunden: AtomicU32::new(0),
            schwelle_db: AtomicU32::new(schwelle_db.to_bits()),
            stopp: AtomicBool::new(false),
            verwerfen: AtomicBool::new(false),
            abruf_ms: AtomicU64::new(0),
            fehler: Mutex::new(None),
        }
    }

    fn jetzt_ms(&self) -> u64 {
        self.start.elapsed().as_millis() as u64
    }

    pub fn schwelle_setzen(&self, db: f32) {
        self.schwelle_db.store(db.to_bits(), Ordering::Relaxed);
    }

    /// Abfrage der Oberfläche: Phase, Pegel (dBFS, Spitze seit der letzten Abfrage), Sekunden. Zählt als Lebenszeichen.
    pub fn abfragen(&self) -> (u8, f32, f32) {
        self.abruf_ms.store(self.jetzt_ms(), Ordering::Release);
        let p = f32::from_bits(self.pegel.swap(0, Ordering::AcqRel));
        let db = if p > 0.0 {
            (20.0 * p.log10()).max(-90.0)
        } else {
            -90.0
        };
        (
            self.phase.load(Ordering::Acquire),
            db,
            f32::from_bits(self.sekunden.load(Ordering::Relaxed)),
        )
    }
}

/// Der Arbeitsfaden (ohne Gerät testbar): holt alle 10 ms den Mikro-Strom aus `ein` und gibt ihn dem Rekorder, bis
/// die Aufnahme auf einem der Wege endet. Gibt das Aufgenommene (Stereo) zurück, `None` = verworfen.
pub fn arbeiten(
    mut ein: rtrb::Consumer<f32>,
    status: &Status,
    rate: u32,
) -> Option<(u32, Vec<f32>)> {
    let mut rek = Rekorder::neu(
        rate,
        f32::from_bits(status.schwelle_db.load(Ordering::Relaxed)),
    );
    let mut stueck = vec![0.0f32; 4096];
    status.abruf_ms.store(status.jetzt_ms(), Ordering::Release);
    let mut zuletzt_eingang = status.jetzt_ms();
    // B75: seit wann die App im Hintergrund ist (ms seit Start der Aufnahme).
    let mut hinten_seit: Option<u64> = None;
    loop {
        std::thread::sleep(Duration::from_millis(10));
        rek.schwelle_setzen(f32::from_bits(status.schwelle_db.load(Ordering::Relaxed)));
        loop {
            let n = ein.slots().min(stueck.len());
            if n == 0 {
                break;
            }
            let Ok(teil) = ein.read_chunk(n) else { break };
            let (a, b) = teil.as_slices();
            stueck[..a.len()].copy_from_slice(a);
            stueck[a.len()..n].copy_from_slice(b);
            teil.commit_all();
            rek.zufuehren(&stueck[..n]);
            zuletzt_eingang = status.jetzt_ms();
        }
        let neu = rek.spitze_abholen();
        let alt = f32::from_bits(status.pegel.load(Ordering::Relaxed));
        if neu > alt {
            status.pegel.store(neu.to_bits(), Ordering::Relaxed);
        }
        status
            .sekunden
            .store((rek.sekunden() as f32).to_bits(), Ordering::Relaxed);
        status.phase.store(
            match rek.phase() {
                Phase::Bereit => BEREIT,
                Phase::Laeuft => LAEUFT,
                Phase::Fertig => FERTIG,
            },
            Ordering::Release,
        );
        let jetzt = status.jetzt_ms();
        // B75: Im Hintergrund fragt die Oberfläche nicht nach; die Frist der Notbremse beginnt erst wieder, wenn die App
        // zurück ist.
        if status.hinten.load(Ordering::Acquire) {
            status.abruf_ms.store(jetzt, Ordering::Release);
            hinten_seit.get_or_insert(jetzt);
        } else {
            hinten_seit = None;
        }
        if status.verwerfen.load(Ordering::Acquire) {
            break;
        }
        if status.stopp.load(Ordering::Acquire) {
            rek.beenden();
            break;
        }
        if rek.phase() == Phase::Fertig {
            break; // 30 s
        }
        if jetzt.saturating_sub(status.abruf_ms.load(Ordering::Acquire)) > ABRUF_FRIST_MS {
            status.verwerfen.store(true, Ordering::Release);
            break;
        }
        if rek.phase() == Phase::Bereit
            && hinten_seit.is_some_and(|seit| jetzt.saturating_sub(seit) > WARTE_FRIST_HINTEN_MS)
        {
            status.verwerfen.store(true, Ordering::Release);
            break;
        }
        if jetzt.saturating_sub(zuletzt_eingang) > EINGANG_FRIST_MS {
            if let Ok(mut f) = status.fehler.lock() {
                *f = Some("MIC LOST".into());
            }
            status.verwerfen.store(true, Ordering::Release);
            break;
        }
    }
    status.phase.store(FERTIG, Ordering::Release);
    (!status.verwerfen.load(Ordering::Acquire)).then(|| rek.ergebnis())
}

/// Stellt die Sitzung auf „Wiedergabe“ zurück, wie der Faden auch endet (auch bei einem Fehler unterwegs).
struct SitzungZurueck;
impl Drop for SitzungZurueck {
    fn drop(&mut self) {
        crate::sitzung::aufnahme_aus();
    }
}

/// Eine laufende Aufnahme.
pub struct Lauf {
    /// Lauf-Nummer der Oberfläche (steigt mit jedem Start und Ende): Beenden trifft nur diese Aufnahme, ein verspäteter
    /// Start ersetzt keine neuere (Gegenprüfung Befund 9).
    pub nr: u64,
    pub status: Arc<Status>,
    pub mikro: &'static str,
    faden: std::thread::JoinHandle<Option<(u32, Vec<f32>)>>,
}

impl Lauf {
    /// Beendet (`behalten`) oder verwirft und wartet auf den Faden; die Sitzung ist danach wieder „Wiedergabe“.
    pub fn ende(self, behalten: bool) -> Option<(u32, Vec<f32>)> {
        if behalten {
            self.status.stopp.store(true, Ordering::Release);
        } else {
            self.status.verwerfen.store(true, Ordering::Release);
        }
        self.faden.join().ok().flatten()
    }
}

/// Gehört ein neuer Start mit `neu` vor eine bestehende Aufnahme `alt`? Nur, wenn er jünger ist.
pub fn juenger(neu: u64, alt: Option<u64>) -> bool {
    alt.is_none_or(|a| neu > a)
}

/// Startet die Aufnahme: Erlaubnis (beim ersten Mal fragt iOS), Sitzung, Eingangs-Strom, Arbeitsfaden. `Err("MIKRO
/// AUS")`, wenn das Mikro abgelehnt ist (Regel 8).
pub fn starten(schwelle_db: f32, nr: u64, hinten: Arc<AtomicBool>) -> Result<Lauf, String> {
    if !crate::sitzung::mikro_erlaubt() {
        return Err("MIC OFF".into());
    }
    let status = Arc::new(Status::neu_mit(schwelle_db, hinten));
    let (tx, rx) = std::sync::mpsc::channel::<Result<&'static str, String>>();
    let s2 = status.clone();
    let faden = std::thread::Builder::new()
        .name("mikro".into())
        .spawn(move || {
            let _zurueck = SitzungZurueck;
            let mikro = match crate::sitzung::aufnahme_an() {
                Ok(m) => m,
                Err(e) => {
                    let _ = tx.send(Err(e));
                    return None;
                }
            };
            let (strom, ein, _marken, rate) = match eingang_bauen(Instant::now()) {
                Ok(x) => x,
                Err(e) => {
                    let _ = tx.send(Err(e));
                    return None;
                }
            };
            let _ = tx.send(Ok(mikro));
            let erg = arbeiten(ein, &s2, rate);
            drop(strom);
            erg
        })
        .map_err(|e| e.to_string())?;
    let mikro = rx
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| "MIC FAILED".to_string())??;
    Ok(Lauf {
        nr,
        status,
        mikro,
        faden,
    })
}

/// Eingangs-Strom des Standard-Mikros (f32). Der Callback mischt auf Mono und schiebt in die Warteschlange (2 s); je
/// Callback eine Marke (Lauf 16: Index des ersten Werts und seine Zeit in ns seit `uhr`, ohne Eingangslatenz).
fn eingang_bauen(
    uhr: Instant,
) -> Result<
    (
        cpal::Stream,
        rtrb::Consumer<f32>,
        rtrb::Consumer<Marke>,
        u32,
    ),
    String,
> {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    let host = cpal::default_host();
    let geraet = host.default_input_device().ok_or("kein Mikro")?;
    let vorgabe = geraet.default_input_config().map_err(|e| e.to_string())?;
    if vorgabe.sample_format() != cpal::SampleFormat::F32 {
        return Err(format!(
            "Mikro-Format {:?} nicht unterstützt",
            vorgabe.sample_format()
        ));
    }
    let rate = vorgabe.sample_rate();
    let kanaele = (vorgabe.channels() as usize).max(1);
    let (mut aus, ein) = rtrb::RingBuffer::<f32>::new(rate as usize * 2);
    let (mut marken_aus, marken) = rtrb::RingBuffer::<Marke>::new(4096);
    let mut index: u64 = 0;
    let strom = geraet
        .build_input_stream(
            vorgabe.config(),
            move |daten: &[f32], info: &cpal::InputCallbackInfo| {
                assert_no_alloc::assert_no_alloc(|| {
                    let n = daten.len() / kanaele;
                    // Ohne Sitzung (Mac) misst cpal die Eingangslatenz selbst (Callback − Aufnahme); auf dem iPhone
                    // zieht der Take-Faden `inputLatency` der Sitzung ab.
                    let ts = info.timestamp();
                    let mac_latenz = if cfg!(target_os = "ios") {
                        0.0
                    } else {
                        ts.callback.duration_since(ts.capture).as_secs_f64() * 1e9
                    };
                    let ns =
                        uhr.elapsed().as_nanos() as f64 - n as f64 * 1e9 / rate as f64 - mac_latenz;
                    let _ = marken_aus.push(Marke { index, ns });
                    index += n as u64;
                    for f in daten.chunks_exact(kanaele) {
                        let x = f.iter().sum::<f32>() / kanaele as f32;
                        // Voll (Arbeitsfaden hängt): der Wert fällt weg, der Callback wartet nie.
                        let _ = aus.push(x);
                    }
                });
            },
            |_e: cpal::Error| {},
            None,
        )
        .map_err(|e| e.to_string())?;
    strom.play().map_err(|e| e.to_string())?;
    Ok((strom, ein, marken, rate))
}

// ---------- Lauf 16 (B34, Regeln 3–7): Take-Aufnahme einer Vocals-Spur ----------
//
// REC auf einer Vocals-Spur öffnet das Mikro (Sitzung wie AUFNEHMEN), dann merkt der Motor die Aufnahme vor: Anfang ist
// der nächste Anfang der Spur, Ende ihr nächster Anfang danach (`Sequencer::take_lauf`, Songposition). Der Faden hier
// sammelt den Mikro-Strom mit Marken und schneidet den Take heraus, sobald das Mikro über das Ende hinaus geliefert hat
// (`motor::takes::ausschneiden`). Ausgleich (Regel 7): Wann der Anfang der Spur zu hören war = Callback-Zeit des Ausgangs
// + Ausgangslatenz + Puffer; dazu Eingangslatenz und die LATENZ-Feinkorrektur des Mikros. Wege, auf denen es endet
// (FEHLER E3/115): fertig, behalten bis jetzt (V1, Willi 2026-11-16: Stopp, REC aus, Funktions-, Teilwechsel →
// Oberfläche), verworfen (Projekt-, App-Wechsel → Oberfläche), der Motor hat keine Aufnahme mehr (Stopp; die Entscheidung
// der Oberfläche kommt höchstens `ENTSCHEID_FRIST_MS` später), der Ausgang schweigt 2 s (Neuaufbau), der Motor quittiert
// die Vormerkung 2 s nicht, Notbremse (die Oberfläche fragt 3 s nicht), Mikro schweigt 2 s, Obergrenze.

pub const TAKE_WARTET: u8 = 0;
pub const TAKE_LAEUFT: u8 = 1;
pub const TAKE_FERTIG: u8 = 2;
/// Längste Aufnahme samt Warten (s): mehr als 8 Takte bei jedem einstellbaren Tempo.
pub const TAKE_MAX_S: f64 = 600.0;
/// Gegenprüfung B3/B4: So lange darf der Motor die Vormerkung nicht quittieren bzw. der Ausgang still sein (ms).
const QUITTUNG_FRIST_MS: u64 = 2_000;
const AUSGANG_FRIST_MS: u64 = 2_000;
/// Solange der Anfang nicht feststeht, genügt so viel Mikro-Strom (s); Älteres fällt weg.
const VORRAT_S: f64 = 2.0;
/// V1 (Willi 2026-11-16): So lange wartet ein Faden, dessen Motor die Aufnahme schon vergessen hat (Stopp), auf die
/// Entscheidung der Oberfläche, ob das Aufgenommene bleibt (ms). Beide kommen auf getrennten Wegen an, der Stopp oft zuerst.
const ENTSCHEID_FRIST_MS: u64 = 500;

/// Was der Faden vom Ausgang braucht (im Test nachgebildet).
pub trait TakeQuelle {
    /// Stand der Aufnahme im Motor (`Status::take_stand`).
    fn stand(&self) -> (u32, Option<u64>, Option<u64>);
    /// Wann Motor-Frame `frame` aus Kopfhörer oder Lautsprecher kommt (ns der Uhr); `None` ohne Bezug.
    fn hoerzeit_ns(&self, frame: u64) -> Option<f64>;
    /// Motor-Frame jetzt (für die Sekunden im Display).
    fn frame(&self) -> u64;
    fn rate(&self) -> f64;
    /// Wie lange der Ausgang schon keinen Callback mehr hatte (ms); ein neu aufgebauter Ausgang lässt den alten still.
    fn still_ms(&self) -> u64;
}

/// Zustand für Oberfläche und Faden.
pub struct TakeStatus {
    start: Instant,
    pub phase: AtomicU8,
    sekunden: AtomicU32,
    pub verwerfen: AtomicBool,
    /// V1 (Willi 2026-11-16): Stopp, REC aus, Funktions- oder Teilwechsel beenden die Aufnahme; was bis dahin gesungen
    /// ist, wird der Take (statt verworfen zu werden).
    pub behalten: AtomicBool,
    abruf_ms: AtomicU64,
    /// B75: Die App ist im Hintergrund (Merker der App, `Zustand::hinten`).
    hinten: Arc<AtomicBool>,
    pub fehler: Mutex<Option<String>>,
}

impl TakeStatus {
    #[cfg(test)]
    pub fn neu() -> Self {
        Self::neu_mit(Arc::default())
    }

    pub fn neu_mit(hinten: Arc<AtomicBool>) -> Self {
        Self {
            hinten,
            start: Instant::now(),
            phase: AtomicU8::new(TAKE_WARTET),
            sekunden: AtomicU32::new(0),
            verwerfen: AtomicBool::new(false),
            behalten: AtomicBool::new(false),
            abruf_ms: AtomicU64::new(0),
            fehler: Mutex::new(None),
        }
    }
    fn jetzt_ms(&self) -> u64 {
        self.start.elapsed().as_millis() as u64
    }
    /// Abfrage der Oberfläche: Phase und Sekunden der laufenden Aufnahme. Zählt als Lebenszeichen.
    pub fn abfragen(&self) -> (u8, f32) {
        self.abruf_ms.store(self.jetzt_ms(), Ordering::Release);
        (
            self.phase.load(Ordering::Acquire),
            f32::from_bits(self.sekunden.load(Ordering::Relaxed)),
        )
    }
    fn fehler(&self, text: &str) {
        if let Ok(mut f) = self.fehler.lock() {
            *f = Some(text.into());
        }
        self.verwerfen.store(true, Ordering::Release);
    }
}

/// Der Take-Faden (ohne Gerät testbar). `ausgleich_ns` = Eingangslatenz + LATENZ-Feinkorrektur. Gibt den Take (Stereo,
/// Ausgangsrate) zurück, `None` = verworfen.
pub fn take_arbeiten(
    mut ein: rtrb::Consumer<f32>,
    mut marken_ein: rtrb::Consumer<Marke>,
    rate_ein: f64,
    status: &TakeStatus,
    quelle: &dyn TakeQuelle,
    nr: u32,
    ausgleich_ns: f64,
) -> Option<Vec<f32>> {
    let mut strom: Vec<f32> = Vec::new();
    let mut marken: Vec<Marke> = Vec::new();
    // Index des ersten Werts in `strom` (der Vorrat vor dem Anfang wird vorn gekürzt).
    let mut basis: u64 = 0;
    let mut t0: Option<f64> = None;
    status.abruf_ms.store(status.jetzt_ms(), Ordering::Release);
    let mut zuletzt_eingang = status.jetzt_ms();
    let beginn = status.jetzt_ms();
    let mut gesehen = false;
    // V1: Länge eines vollen Durchlaufs (Frames), Ende der Aufnahme in ns der Uhr (Stopp bzw. Wunsch zu behalten) und
    // wann der Motor sie vergaß.
    let mut voll: Option<usize> = None;
    let mut schluss: Option<f64> = None;
    let mut motor_weg: Option<u64> = None;
    let ergebnis = loop {
        std::thread::sleep(Duration::from_millis(10));
        while let Ok(m) = marken_ein.pop() {
            marken.push(m);
        }
        let n = ein.slots();
        if n > 0
            && let Ok(teil) = ein.read_chunk(n)
        {
            let (a, b) = teil.as_slices();
            strom.extend_from_slice(a);
            strom.extend_from_slice(b);
            teil.commit_all();
            zuletzt_eingang = status.jetzt_ms();
        }
        // Zeit (ns der Uhr), bis zu der das Mikro geliefert hat.
        let geliefert = marken.last().map_or(f64::MIN, |m| {
            m.ns + (basis + strom.len() as u64 - m.index) as f64 * 1e9 / rate_ein
        });
        let jetzt = status.jetzt_ms();
        // B75: Im Hintergrund fragt die Oberfläche nicht nach; die Frist der Notbremse beginnt erst wieder, wenn die App
        // zurück ist. Der Take wird am Ende des Durchlaufs auch ohne sie geschrieben.
        if status.hinten.load(Ordering::Acquire) {
            status.abruf_ms.store(jetzt, Ordering::Release);
        }
        if status.verwerfen.load(Ordering::Acquire) {
            break None;
        }
        if jetzt.saturating_sub(status.abruf_ms.load(Ordering::Acquire)) > ABRUF_FRIST_MS {
            break None;
        }
        if jetzt.saturating_sub(zuletzt_eingang) > EINGANG_FRIST_MS {
            status.fehler("MIC LOST");
            break None;
        }
        if jetzt as f64 / 1000.0 > TAKE_MAX_S {
            status.fehler("TOO LONG");
            break None;
        }
        // V1: Behalten — der Take reicht vom Anfang der Spur bis jetzt (bzw. bis zum Stopp des Motors, falls der früher
        // kam); danach ist die Spur still. Vor dem Anfang ist nichts aufgenommen.
        if status.behalten.load(Ordering::Acquire) {
            let Some(t0) = t0 else { break None };
            let bis = *schluss.get_or_insert(geliefert);
            let rate = quelle.rate();
            let frames = (((bis - t0) * rate / 1e9).floor().max(0.0) as usize)
                .min(voll.unwrap_or(usize::MAX));
            if frames == 0 {
                break None;
            }
            break Some(schneiden(
                &strom, &marken, basis, rate_ein, t0, frames, rate,
            ));
        }
        if let Some(weg) = motor_weg {
            // Der Motor hat schon gestoppt; ohne Entscheidung „behalten“ ist die Aufnahme verworfen.
            if jetzt.saturating_sub(weg) > ENTSCHEID_FRIST_MS {
                break None;
            }
            continue;
        }
        // Gegenprüfung B4: Ein neu aufgebauter Ausgang (AUDIO-PUFFER, Wächter) lässt den alten, dessen Stand hier gelesen
        // wird, verstummen; dessen Frames gelten nicht mehr.
        if quelle.still_ms() > AUSGANG_FRIST_MS {
            status.fehler("OUTPUT LOST");
            break None;
        }
        let (nr_motor, start, ende) = quelle.stand();
        if nr_motor != nr {
            // Gegenprüfung B3 (E11, Quittung statt Frist): Der Motor übernimmt die Vormerkung erst im nächsten Callback.
            // Erst wenn er sie hatte, heißt eine andere Nummer: keine Aufnahme mehr (Stopp). V1: Lief sie schon, wartet
            // der Faden kurz, ob die Oberfläche behalten will; die Aufnahme endet hier.
            if gesehen {
                if t0.is_none() {
                    break None;
                }
                schluss.get_or_insert(geliefert);
                motor_weg = Some(jetzt);
                continue;
            }
            if jetzt.saturating_sub(beginn) > QUITTUNG_FRIST_MS {
                status.fehler("NO OUTPUT");
                break None;
            }
            continue;
        }
        gesehen = true;
        let Some(start) = start else {
            // Noch kein Anfang: nur den Vorrat behalten (sonst wüchse der Speicher, solange REC wartet).
            let vorrat = (VORRAT_S * rate_ein) as usize;
            if strom.len() > 2 * vorrat {
                let weg = strom.len() - vorrat;
                strom.drain(..weg);
                basis += weg as u64;
                marken.retain(|m| m.index >= basis);
            }
            continue;
        };
        if t0.is_none() {
            let Some(h) = quelle.hoerzeit_ns(start) else {
                status.fehler("NO OUTPUT");
                break None;
            };
            t0 = Some(h + ausgleich_ns);
            status.phase.store(TAKE_LAEUFT, Ordering::Release);
        }
        let rate = quelle.rate();
        let sek = quelle.frame().saturating_sub(start) as f64 / rate;
        status
            .sekunden
            .store((sek as f32).to_bits(), Ordering::Relaxed);
        let (Some(ende), Some(t0)) = (ende, t0) else {
            continue;
        };
        let frames = ende.saturating_sub(start) as usize;
        voll = Some(frames);
        let t_ende = t0 + frames as f64 * 1e9 / rate;
        // Das Mikro hat über das Ende hinaus geliefert (30 ms Luft): schneiden.
        if geliefert >= t_ende + 30e6 {
            break Some(schneiden(
                &strom, &marken, basis, rate_ein, t0, frames, rate,
            ));
        }
    };
    status.phase.store(TAKE_FERTIG, Ordering::Release);
    if ergebnis.is_none() {
        status.verwerfen.store(true, Ordering::Release);
    }
    ergebnis
}

/// Schneidet `frames` Frames ab `t0` aus dem gesammelten Strom (dessen erster Wert Index `basis` hat).
fn schneiden(
    strom: &[f32],
    marken: &[Marke],
    basis: u64,
    rate_ein: f64,
    t0: f64,
    frames: usize,
    rate: f64,
) -> Vec<f32> {
    let relativ: Vec<Marke> = marken
        .iter()
        .map(|m| Marke {
            index: m.index - basis,
            ns: m.ns,
        })
        .collect();
    motor::takes::ausschneiden(strom, &relativ, rate_ein, t0, frames, rate)
}

/// Fertiger Take für die Oberfläche.
#[derive(Debug, Clone, serde::Serialize)]
pub struct TakeFertig {
    pub id: String,
    pub sekunden: f32,
    pub spitzen: Vec<f32>,
}

/// Eine laufende Take-Aufnahme.
pub struct TakeLauf {
    pub nr: u32,
    pub status: Arc<TakeStatus>,
    pub mikro: &'static str,
    pub kopfhoerer: bool,
    faden: std::thread::JoinHandle<Result<Option<TakeFertig>, String>>,
}

impl TakeLauf {
    pub fn fertig(&self) -> bool {
        self.faden.is_finished()
    }
    /// Wartet auf den Faden (nach `verwerfen` oder wenn er fertig ist). Die Sitzung ist danach wieder „Wiedergabe“.
    pub fn ende(self, verwerfen: bool) -> Result<Option<TakeFertig>, String> {
        if verwerfen {
            self.status.verwerfen.store(true, Ordering::Release);
        }
        self.faden.join().map_err(|_| "Faden".to_string())?
    }
}

/// Wohin ein fertiger Take geschrieben wird.
pub struct TakeZiel {
    pub basis: std::path::PathBuf,
    pub projekt: String,
    pub id: String,
}

/// Startet die Take-Aufnahme: Erlaubnis, Sitzung, Mikro-Strom, Faden; `scharf` merkt sie im Motor vor, sobald das
/// Mikro läuft (sonst begänne der Take vor dem ersten Mikro-Wert), und gibt die Quelle genau des Ausgangs zurück, an den
/// die Vormerkung ging (Fix nach Build 23: das Umschalten der Sitzung kann den Ausgang ersetzen). `basis` = Zeitbezug
/// der Mikro-Marken; die Quelle rechnet ihre Hörzeiten darauf um. `korrektur_ms` = LATENZ je Mikro (AIRPODS, IPHONE,
/// KABEL).
pub fn take_starten(
    nr: u32,
    korrektur_ms: [f64; 3],
    basis: Instant,
    ziel: TakeZiel,
    hinten: Arc<AtomicBool>,
    scharf: impl FnOnce() -> Result<Box<dyn TakeQuelle + Send>, String> + Send + 'static,
) -> Result<TakeLauf, String> {
    if !crate::sitzung::mikro_erlaubt() {
        return Err("MIC OFF".into());
    }
    let status = Arc::new(TakeStatus::neu_mit(hinten));
    let (tx, rx) = std::sync::mpsc::channel::<Result<(&'static str, bool), String>>();
    let s2 = status.clone();
    // Gegenprüfung B11: Nach einer Zeitüberschreitung merkt der Faden nichts mehr im Motor vor (die Sperre schließt die
    // Lücke zwischen Prüfen und Vormerken).
    let abgesagt = Arc::new(Mutex::new(false));
    let abgesagt2 = abgesagt.clone();
    let faden = std::thread::Builder::new()
        .name("take".into())
        .spawn(move || {
            let _zurueck = SitzungZurueck;
            let mikro = match crate::sitzung::aufnahme_an() {
                Ok(m) => m,
                Err(e) => {
                    let _ = tx.send(Err(e.clone()));
                    return Err(e);
                }
            };
            let (strom, ein, marken, rate) = match eingang_bauen(basis) {
                Ok(x) => x,
                Err(e) => {
                    let _ = tx.send(Err(e.clone()));
                    return Err(e);
                }
            };
            let quelle = {
                let a = abgesagt2.lock().map_err(|_| "gesperrt".to_string())?;
                if *a {
                    return Ok(None);
                }
                match scharf() {
                    Ok(q) => q,
                    Err(e) => {
                        let _ = tx.send(Err(e.clone()));
                        return Err(e);
                    }
                }
            };
            let (ein_lat, _, _) = crate::sitzung::latenzen();
            let k = match mikro {
                "AIRPODS" => korrektur_ms[0],
                "WIRED" => korrektur_ms[2],
                _ => korrektur_ms[1],
            };
            let _ = tx.send(Ok((mikro, crate::sitzung::kopfhoerer())));
            let take = take_arbeiten(
                ein,
                marken,
                rate as f64,
                &s2,
                quelle.as_ref(),
                nr,
                ein_lat * 1e9 + k * 1e6,
            );
            drop(strom);
            let Some(take) = take else { return Ok(None) };
            motor::takes::schreiben(
                &ziel.basis,
                &ziel.projekt,
                &ziel.id,
                quelle.rate() as u32,
                &take,
            )?;
            Ok(Some(TakeFertig {
                id: ziel.id,
                sekunden: (take.len() / 2) as f32 / quelle.rate() as f32,
                spitzen: motor::takes::spitzen(&take, 256),
            }))
        })
        .map_err(|e| e.to_string())?;
    // Mikro öffnen plus Warten auf einen ruhigen Ausgang (höchstens 3 s, `scharf`).
    let (mikro, kopfhoerer) = match rx.recv_timeout(Duration::from_secs(8)) {
        Ok(x) => x?,
        Err(_) => {
            if let Ok(mut a) = abgesagt.lock() {
                *a = true;
            }
            status.verwerfen.store(true, Ordering::Release);
            return Err("MIC FAILED".into());
        }
    };
    Ok(TakeLauf {
        nr,
        status,
        mikro,
        kopfhoerer,
        faden,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48_000;

    /// Arbeitsfaden mit einer Test-Quelle: `fuettern` schiebt so lange 10-ms-Stücke, wie es `true` sagt.
    fn mit_quelle(
        status: Arc<Status>,
        pegel: f32,
        mut weiter: impl FnMut(&Status, usize) -> bool + Send + 'static,
    ) -> Option<(u32, Vec<f32>)> {
        let (mut aus, ein) = rtrb::RingBuffer::<f32>::new(RATE as usize * 2);
        let s2 = status.clone();
        let faden = std::thread::spawn(move || arbeiten(ein, &s2, RATE));
        let mut k = 0;
        while !faden.is_finished() && weiter(&status, k) {
            for i in 0..480 {
                let x = pegel
                    * (std::f32::consts::TAU * 440.0 * (k * 480 + i) as f32 / RATE as f32).sin();
                let _ = aus.push(x);
            }
            k += 1;
            std::thread::sleep(Duration::from_millis(10));
        }
        faden.join().unwrap()
    }

    // ---------- Lauf 16 (B34): Take-Faden ----------

    /// Nachgebildeter Ausgang: Motor-Frame `f` ist zur Zeit `t_null + f / RATE + aus_ns` zu hören.
    struct Ausgang {
        nr: u32,
        start: Option<u64>,
        ende: Option<u64>,
        t_null: f64,
        aus_ns: f64,
    }
    impl TakeQuelle for Ausgang {
        fn stand(&self) -> (u32, Option<u64>, Option<u64>) {
            (self.nr, self.start, self.ende)
        }
        fn hoerzeit_ns(&self, frame: u64) -> Option<f64> {
            Some(self.t_null + frame as f64 * 1e9 / RATE as f64 + self.aus_ns)
        }
        fn frame(&self) -> u64 {
            self.ende.unwrap_or(0)
        }
        fn rate(&self) -> f64 {
            RATE as f64
        }
        fn still_ms(&self) -> u64 {
            0
        }
    }

    /// Gegenprüfung B3/B4: Quelle, deren Motor-Nummer und Herzschlag sich mit der Zeit (ms seit Beginn) ändern.
    struct Zeitlich {
        beginn: Instant,
        nr: fn(u64) -> u32,
        still: fn(u64) -> u64,
    }
    impl TakeQuelle for Zeitlich {
        fn stand(&self) -> (u32, Option<u64>, Option<u64>) {
            (
                (self.nr)(self.beginn.elapsed().as_millis() as u64),
                None,
                None,
            )
        }
        fn hoerzeit_ns(&self, _: u64) -> Option<f64> {
            None
        }
        fn frame(&self) -> u64 {
            0
        }
        fn rate(&self) -> f64 {
            RATE as f64
        }
        fn still_ms(&self) -> u64 {
            (self.still)(self.beginn.elapsed().as_millis() as u64)
        }
    }

    /// Faden mit fragender Oberfläche und laufendem Mikro; nach 4 s verwirft der Test selbst. → (Take, Fehler, ms).
    fn zeitlich(nr: fn(u64) -> u32, still: fn(u64) -> u64) -> (bool, Option<String>, u64) {
        let (mut aus, ein) = rtrb::RingBuffer::<f32>::new(RATE as usize * 8);
        let (_m_aus, marken) = rtrb::RingBuffer::<Marke>::new(16);
        let st = Arc::new(TakeStatus::neu());
        let s2 = st.clone();
        let t = Instant::now();
        let faden = std::thread::spawn(move || {
            let q = Zeitlich {
                beginn: Instant::now(),
                nr,
                still,
            };
            take_arbeiten(ein, marken, RATE as f64, &s2, &q, 1, 0.0).is_some()
        });
        while !faden.is_finished() {
            if t.elapsed().as_millis() > 4_000 {
                st.verwerfen.store(true, Ordering::Release);
            }
            for _ in 0..480 {
                let _ = aus.push(0.1);
            }
            let _ = st.abfragen();
            std::thread::sleep(Duration::from_millis(10));
        }
        let dauer = t.elapsed().as_millis() as u64;
        let fehler = st.fehler.lock().unwrap().clone();
        (faden.join().unwrap(), fehler, dauer)
    }

    /// Gegenprüfung B3 (E11, Quittung statt Frist): Übernimmt der Motor die Vormerkung erst nach 30 ms (langer Puffer,
    /// Bluetooth, Pause beim Umschalten der Sitzung), läuft die Aufnahme; erst eine Nummer, die nach dem Sehen wieder
    /// fehlt, heißt Stopp. Sieht der Faden sie nie, endet er nach 2 s mit „KEIN AUSGANG“.
    #[test]
    fn take_faden_wartet_auf_die_quittung_des_motors() {
        let (take, fehler, ms) = zeitlich(|t| u32::from((30..300).contains(&t)), |_| 0);
        assert!(!take);
        assert_eq!(fehler, None, "Stopp nach dem Sehen: verworfen ohne Fehler");
        assert!(
            (280..1_000).contains(&ms),
            "endet mit dem Stopp nach 300 ms, nicht nach 10 ms: {ms} ms"
        );
        let (_, fehler, ms) = zeitlich(|_| 0, |_| 0);
        assert_eq!(fehler.as_deref(), Some("NO OUTPUT"));
        assert!((2_000..3_000).contains(&ms), "{ms} ms");
    }

    /// Gegenprüfung B4: Wird der Audio-Ausgang neu aufgebaut (AUDIO-PUFFER, Wächter), schweigt der alte, dessen Stand der
    /// Faden liest — nach 2 s endet er mit „AUSGANG WEG“, statt bis zur Obergrenze (600 s) zu warten.
    #[test]
    fn take_faden_endet_wenn_der_ausgang_still_ist() {
        let (take, fehler, ms) = zeitlich(|_| 1, |t| t.saturating_sub(200));
        assert!(!take);
        assert_eq!(fehler.as_deref(), Some("OUTPUT LOST"));
        assert!((2_100..3_500).contains(&ms), "{ms} ms");
    }

    /// Mikro-Strom mit Klicks, die zu den wahren Zeiten `t_klicks` am Mikro ankommen; die Marken kennen nur die
    /// Callback-Zeit (Block von 256 Werten), die Eingangslatenz `ein_ns` steckt dazwischen.
    fn mikro_strom(
        rate_ein: f64,
        t_beginn: f64,
        sekunden: f64,
        t_klicks: &[f64],
        ein_ns: f64,
    ) -> (rtrb::Consumer<f32>, rtrb::Consumer<Marke>) {
        let n = (sekunden * rate_ein) as usize;
        let (mut aus, ein) = rtrb::RingBuffer::<f32>::new(n + 16);
        let (mut m_aus, m_ein) = rtrb::RingBuffer::<Marke>::new(n / 256 + 16);
        // Wert i wird zur wahren Zeit t_beginn + i/rate aufgenommen; die Marke sagt t_beginn + i/rate + ein_ns.
        let klicks: Vec<usize> = t_klicks
            .iter()
            .map(|t| ((t - t_beginn) * rate_ein / 1e9).round() as usize)
            .collect();
        for i in 0..n {
            if i % 256 == 0 {
                let _ = m_aus.push(Marke {
                    index: i as u64,
                    ns: t_beginn + i as f64 * 1e9 / rate_ein + ein_ns,
                });
            }
            let _ = aus.push(if klicks.contains(&i) { 1.0 } else { 0.0 });
        }
        (ein, m_ein)
    }

    /// Klicks auf Zählzeit 1 und 500 ms später (Zählzeit 2 bei 120 BPM); gibt Frame 0 und den Frame des zweiten zurück.
    /// Der erste liegt in der 1-ms-Einblende des Schnitts (`takes::ausschneiden`); dass Frame 0 ohne Blende stimmt,
    /// prüft `takes::tests::klick_auf_der_eins_landet_auf_frame_null`.
    fn klick_im_take(rate_ein: f64, ausgleich_ns: f64) -> Option<(f32, usize)> {
        // Der Anfang der Spur (Motor-Frame 96 000) ist bei t = 7,3 s zu hören (Ausgang 5,22 s + 2 s + 80 ms Latenz und
        // Puffer); wer genau dann singt, kommt mit 35 ms Eingangslatenz im Mikro-Strom an. Take = 1 s (48 000 Frames).
        let quelle = Ausgang {
            nr: 9,
            start: Some(96_000),
            ende: Some(144_000),
            t_null: 5.22e9,
            aus_ns: 80e6,
        };
        let t_eins = quelle.hoerzeit_ns(96_000)?;
        let (ein, marken) = mikro_strom(rate_ein, 6.0e9, 4.0, &[t_eins, t_eins + 0.5e9], 35e6);
        let status = TakeStatus::neu();
        let take = take_arbeiten(ein, marken, rate_ein, &status, &quelle, 9, ausgleich_ns)?;
        assert_eq!(take.len(), 48_000 * 2);
        Some((take[0], (100..48_000).find(|&k| take[k * 2] > 0.4)?))
    }

    /// Regel 7 (Prompt: „Test mit künstlich verschobenem Eingang“): Ein Klick, der genau auf Zählzeit 1 ankommt, liegt
    /// nach dem Ausgleich auf Frame 0 (auch mit 44,1-kHz-Mikro). Mit verstellter Latenz (10 ms daneben) liegt er
    /// woanders — der Test wäre rot.
    #[test]
    fn klick_auf_zaehlzeit_eins_liegt_nach_dem_ausgleich_auf_frame_null() {
        for rate_ein in [48_000.0, 44_100.0] {
            let (eins, k) = klick_im_take(rate_ein, 35e6).expect("Take");
            assert_eq!(eins, 0.0, "Frame 0 = Anfang der Einblende");
            assert!(
                k.abs_diff(24_000) <= 1,
                "Rate {rate_ein}: Zählzeit 2 bei Frame {k}"
            );
        }
        // Verstellt (10 ms zu wenig Ausgleich): die Eins rutscht aus der Blende auf Frame 480 — der Test wäre rot.
        let (_, daneben) = klick_im_take(48_000.0, 25e6).expect("Take");
        assert!(
            daneben.abs_diff(480) <= 1,
            "verstellte Latenz: Eins bei Frame {daneben} statt 480"
        );
    }

    /// V1 (Willi 2026-11-16): Ausgang wie in `klick_im_take`, dessen Motor die Aufnahme ab `weg_ms` (seit Beginn) vergisst
    /// (Stopp); das Ende der Spur kommt nie.
    struct Stoppt {
        beginn: Instant,
        weg_ms: u64,
    }
    impl TakeQuelle for Stoppt {
        fn stand(&self) -> (u32, Option<u64>, Option<u64>) {
            if self.beginn.elapsed().as_millis() as u64 >= self.weg_ms {
                (0, None, None)
            } else {
                (9, Some(96_000), None)
            }
        }
        fn hoerzeit_ns(&self, frame: u64) -> Option<f64> {
            Some(5.22e9 + frame as f64 * 1e9 / RATE as f64 + 80e6)
        }
        fn frame(&self) -> u64 {
            96_000
        }
        fn rate(&self) -> f64 {
            RATE as f64
        }
        fn still_ms(&self) -> u64 {
            0
        }
    }

    /// Take-Faden mit Mikro-Strom von 6,0 bis 8,0 s (Klicks auf Zählzeit 1 und 500 ms später, 35 ms Eingangslatenz) und
    /// fragender Oberfläche; `behalten_ms` = wann sie „behalten“ meldet (ab Beginn der Aufnahme, `None` = nie).
    fn behalten_lauf(weg_ms: u64, behalten_ms: Option<u64>) -> (Option<Vec<f32>>, u64) {
        let t_eins = 5.22e9 + 2.0e9 + 80e6;
        let (ein, marken) = mikro_strom(48_000.0, 6.0e9, 2.0, &[t_eins, t_eins + 0.5e9], 35e6);
        let st = Arc::new(TakeStatus::neu());
        let s2 = st.clone();
        let t = Instant::now();
        let faden = std::thread::spawn(move || {
            let q = Stoppt {
                beginn: Instant::now(),
                weg_ms,
            };
            take_arbeiten(ein, marken, 48_000.0, &s2, &q, 9, 35e6)
        });
        let mut laeuft_seit = None;
        while !faden.is_finished() {
            let (phase, _) = st.abfragen();
            if phase == TAKE_LAEUFT && laeuft_seit.is_none() {
                laeuft_seit = Some(t.elapsed().as_millis() as u64);
            }
            if let (Some(l), Some(b)) = (laeuft_seit, behalten_ms)
                && t.elapsed().as_millis() as u64 >= l + b
            {
                st.behalten.store(true, Ordering::Release);
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        (faden.join().unwrap(), t.elapsed().as_millis() as u64)
    }

    /// V1: Stopp mitten im Durchlauf behält, was gesungen ist — vom Anfang der Spur bis zum Ende des Gelieferten
    /// (8,0 s + 35 ms Latenz − Anfang 7,335 s = 0,7 s), mit der Silbe auf Zählzeit 2 an derselben Stelle wie im vollen Take.
    #[test]
    fn behalten_mitten_im_durchlauf_gibt_den_take_bis_zum_stopp() {
        let (take, _) = behalten_lauf(u64::MAX, Some(50));
        let take = take.expect("behalten");
        let frames = take.len() / 2;
        assert!(frames.abs_diff(33_600) <= 2, "{frames} Frames");
        let k = (100..frames).find(|&k| take[k * 2] > 0.4).expect("Klick");
        assert!(k.abs_diff(24_000) <= 1, "Zählzeit 2 bei Frame {k}");
    }

    /// V1: Der Stopp erreicht den Motor oft vor der Entscheidung der Oberfläche. Kommt „behalten“ innerhalb der Frist,
    /// bleibt der Take; kommt nichts, ist er nach der Frist verworfen (ohne Fehler).
    #[test]
    fn stopp_im_motor_wartet_kurz_auf_behalten() {
        let (take, _) = behalten_lauf(100, Some(250));
        assert!(
            take.is_some_and(|t| t.len() / 2 > 30_000),
            "behalten nach dem Stopp"
        );
        let (take, ms) = behalten_lauf(100, None);
        assert!(take.is_none());
        assert!(
            (100 + ENTSCHEID_FRIST_MS..100 + ENTSCHEID_FRIST_MS + 400).contains(&ms),
            "{ms} ms"
        );
    }

    /// V1: Vor dem Anfang der Spur (Vorzähler, Warten) ist nichts aufgenommen — „behalten“ gibt keinen Take.
    #[test]
    fn behalten_vor_dem_anfang_gibt_nichts() {
        let q = Ausgang {
            nr: 1,
            start: None,
            ende: None,
            t_null: 0.0,
            aus_ns: 0.0,
        };
        let (ein, marken) = mikro_strom(48_000.0, 0.0, 0.5, &[], 0.0);
        let st = TakeStatus::neu();
        st.behalten.store(true, Ordering::Release);
        assert!(take_arbeiten(ein, marken, 48_000.0, &st, &q, 1, 0.0).is_none());
    }

    #[test]
    fn take_faden_endet_verworfen_bei_abbruch_motor_ohne_aufnahme_und_stillem_mikro() {
        // Verworfen (Stopp, REC aus …): sofort zu Ende, nichts geschrieben.
        let q = Ausgang {
            nr: 1,
            start: None,
            ende: None,
            t_null: 0.0,
            aus_ns: 0.0,
        };
        let (ein, marken) = mikro_strom(48_000.0, 0.0, 0.5, &[], 0.0);
        let st = TakeStatus::neu();
        st.verwerfen.store(true, Ordering::Release);
        assert!(take_arbeiten(ein, marken, 48_000.0, &st, &q, 1, 0.0).is_none());
        assert_eq!(st.phase.load(Ordering::Acquire), TAKE_FERTIG);
        // Mikro schweigt (0,1 s Strom, dann nichts): nach 2 s „MIKRO WEG“, obwohl die Oberfläche fragt.
        let (ein, marken) = mikro_strom(48_000.0, 0.0, 0.1, &[], 0.0);
        let st = Arc::new(TakeStatus::neu());
        let s2 = st.clone();
        let faden = std::thread::spawn(move || {
            let q = Ausgang {
                nr: 1,
                start: None,
                ende: None,
                t_null: 0.0,
                aus_ns: 0.0,
            };
            take_arbeiten(ein, marken, 48_000.0, &s2, &q, 1, 0.0)
        });
        while !faden.is_finished() {
            let _ = st.abfragen();
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(faden.join().unwrap().is_none());
        assert_eq!(st.fehler.lock().unwrap().as_deref(), Some("MIC LOST"));
    }

    #[test]
    fn take_faden_laeuft_im_hintergrund_ohne_abfrage_weiter() {
        // B75: Die App ist im Hintergrund, die Oberfläche fragt nie — der Take-Faden lebt über die 3 s hinaus und endet
        // erst mit dem ausdrücklichen Verwerfen.
        let (mut aus, ein) = rtrb::RingBuffer::<f32>::new(RATE as usize * 8);
        let (_m_aus, marken) = rtrb::RingBuffer::<Marke>::new(16);
        let st = Arc::new(TakeStatus::neu_mit(Arc::new(AtomicBool::new(true))));
        let s2 = st.clone();
        let t = Instant::now();
        let faden = std::thread::spawn(move || {
            let q = Ausgang {
                nr: 1,
                start: None,
                ende: None,
                t_null: 0.0,
                aus_ns: 0.0,
            };
            take_arbeiten(ein, marken, RATE as f64, &s2, &q, 1, 0.0)
        });
        while (t.elapsed().as_millis() as u64) < ABRUF_FRIST_MS + 700 {
            for _ in 0..480 {
                let _ = aus.push(0.1);
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(
            !faden.is_finished(),
            "im Hintergrund zieht die Notbremse nicht"
        );
        st.verwerfen.store(true, Ordering::Release);
        assert!(faden.join().unwrap().is_none());
    }

    #[test]
    fn take_faden_ende_kommt_nie_notbremse_nach_drei_sekunden() {
        // Die Oberfläche fragt nie (WebView eingefroren): nach 3 s verworfen, Faden zu Ende (FEHLER E3).
        let (mut aus, ein) = rtrb::RingBuffer::<f32>::new(RATE as usize * 8);
        let (_m_aus, marken) = rtrb::RingBuffer::<Marke>::new(16);
        let st = Arc::new(TakeStatus::neu());
        let s2 = st.clone();
        let t = Instant::now();
        let faden = std::thread::spawn(move || {
            let q = Ausgang {
                nr: 1,
                start: None,
                ende: None,
                t_null: 0.0,
                aus_ns: 0.0,
            };
            take_arbeiten(ein, marken, RATE as f64, &s2, &q, 1, 0.0)
        });
        while !faden.is_finished() {
            for _ in 0..480 {
                let _ = aus.push(0.1);
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(faden.join().unwrap().is_none());
        let dauer = t.elapsed().as_millis() as u64;
        assert!(
            (ABRUF_FRIST_MS..ABRUF_FRIST_MS + 1_500).contains(&dauer),
            "{dauer} ms"
        );
        assert!(st.verwerfen.load(Ordering::Acquire));
    }

    #[test]
    fn nur_ein_juengerer_start_ersetzt() {
        assert!(juenger(3, None));
        assert!(juenger(3, Some(2)));
        assert!(!juenger(3, Some(3)));
        assert!(!juenger(2, Some(5)));
    }

    #[test]
    fn stopp_behaelt_und_verwerfen_verwirft() {
        let s = Arc::new(Status::neu(-40.0));
        let erg = mit_quelle(s.clone(), 0.3, |st, k| {
            let _ = st.abfragen();
            if k == 30 {
                st.stopp.store(true, Ordering::Release);
            }
            true
        });
        let (rate, d) = erg.expect("behalten");
        assert_eq!(rate, RATE);
        assert!(d.len() / 2 > RATE as usize / 10, "{}", d.len());
        assert_eq!(s.phase.load(Ordering::Acquire), FERTIG);
        let s = Arc::new(Status::neu(-40.0));
        let erg = mit_quelle(s, 0.3, |st, k| {
            let _ = st.abfragen();
            if k == 20 {
                st.verwerfen.store(true, Ordering::Release);
            }
            true
        });
        assert!(erg.is_none());
    }

    #[test]
    fn ende_kommt_nie_die_notbremse_verwirft_nach_der_frist() {
        // Die Oberfläche fragt nie nach (WebView eingefroren): nach 3 s verworfen, Faden zu Ende.
        let s = Arc::new(Status::neu(-40.0));
        let t = Instant::now();
        let erg = mit_quelle(s.clone(), 0.3, |_, _| true);
        assert!(erg.is_none());
        let dauer = t.elapsed().as_millis() as u64;
        assert!(
            (ABRUF_FRIST_MS..ABRUF_FRIST_MS + 1_500).contains(&dauer),
            "{dauer} ms"
        );
        assert!(s.verwerfen.load(Ordering::Acquire));
    }

    #[test]
    fn im_hintergrund_zieht_die_notbremse_nicht_erst_wieder_im_vordergrund() {
        // B75: App gewechselt, die Oberfläche fragt nicht — die Aufnahme läuft weiter. Zurück im Vordergrund hat die
        // Oberfläche wieder 3 s; fragt sie dann nicht, wird verworfen (das Ende kommt auf jedem Weg).
        let hinten = Arc::new(AtomicBool::new(true));
        let s = Arc::new(Status::neu_mit(-40.0, hinten.clone()));
        let t = Instant::now();
        let mut zurueck: Option<Instant> = None;
        let erg = mit_quelle(s.clone(), 0.3, move |st, _| {
            let ms = t.elapsed().as_millis() as u64;
            if ms > ABRUF_FRIST_MS + 700 && zurueck.is_none() {
                assert!(
                    !st.verwerfen.load(Ordering::Acquire),
                    "im Hintergrund nach {ms} ms noch nicht verworfen"
                );
                hinten.store(false, Ordering::Release);
                zurueck = Some(Instant::now());
            }
            true
        });
        assert!(erg.is_none());
        let dauer = t.elapsed().as_millis() as u64;
        // Zurück kommt sie nach gut 3,7 s, verworfen wird 3 s nach dem letzten Lebenszeichen. Das letzte setzt der Faden
        // selbst in seinem Durchgang vor dem Wechsel, also bis zu einem Durchgang früher: darum 200 ms Luft nach unten
        // (auf GitHub einmal 6699 ms gegen die frühere Grenze 6700).
        assert!(
            (2 * ABRUF_FRIST_MS + 500..2 * ABRUF_FRIST_MS + 2_500).contains(&dauer),
            "{dauer} ms"
        );
        assert!(s.verwerfen.load(Ordering::Acquire));
    }

    #[test]
    fn im_hintergrund_wartet_aufnehmen_nicht_ewig_auf_einen_ton() {
        // B75: Kein Ton über der Schwelle, die App im Hintergrund — nach der Wartefrist verworfen (im Test 0,4 s).
        let s = Arc::new(Status::neu_mit(-10.0, Arc::new(AtomicBool::new(true))));
        let t = Instant::now();
        let erg = mit_quelle(s.clone(), 0.001, |_, _| true);
        assert!(erg.is_none());
        let dauer = t.elapsed().as_millis() as u64;
        assert!(
            (WARTE_FRIST_HINTEN_MS..WARTE_FRIST_HINTEN_MS + 1_000).contains(&dauer),
            "{dauer} ms"
        );
        assert!(s.verwerfen.load(Ordering::Acquire));
    }

    #[test]
    fn schweigt_das_mikro_endet_es_mit_meldung() {
        let s = Arc::new(Status::neu(-40.0));
        // Erst 0,2 s Daten, dann keine mehr; die Oberfläche fragt weiter.
        let s2 = s.clone();
        let (mut aus, ein) = rtrb::RingBuffer::<f32>::new(RATE as usize);
        for _ in 0..9_600 {
            let _ = aus.push(0.2);
        }
        let faden = std::thread::spawn(move || arbeiten(ein, &s2, RATE));
        while !faden.is_finished() {
            let _ = s.abfragen();
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(faden.join().unwrap().is_none());
        assert_eq!(s.fehler.lock().unwrap().as_deref(), Some("MIC LOST"));
    }

    #[test]
    fn pegel_und_schwelle_kommen_an() {
        let s = Arc::new(Status::neu(-10.0));
        let mut gesehen = Vec::new();
        let erg = mit_quelle(s.clone(), 0.1, move |st, k| {
            let (phase, db, _) = st.abfragen();
            gesehen.push((phase, db));
            // −20 dBFS liegt unter −10: bleibt BEREIT; dann Schwelle −30 → läuft.
            if k == 10 {
                assert!(gesehen.iter().all(|g| g.0 == BEREIT));
                assert!(
                    gesehen.iter().skip(3).any(|g| (g.1 - -20.0).abs() < 1.0),
                    "{gesehen:?}"
                );
                st.schwelle_setzen(-30.0);
            }
            if k == 25 {
                assert!(gesehen.iter().any(|g| g.0 == LAEUFT));
                st.stopp.store(true, Ordering::Release);
            }
            true
        });
        assert!(erg.is_some());
    }
}
