//! Audio-Ausgang starten und überwachen: Herzschlag, Unterbrechungen, Neuaufbau, Feld auf dem Sperrbildschirm.

use super::*;

pub(super) fn ausgang_starten(
    geraeusche: Option<Arc<motor::geraeusche::Bank>>,
) -> Result<Ausgang, String> {
    let (mut steuerung, uhr, strom) = audio::starten()?;
    // Lauf 13 (B40): Der neue Motor bekommt die Bediengeräusche (eine leere Warteschlange nimmt den ersten Befehl immer).
    if let Some(b) = geraeusche {
        let _ = steuerung.senden(Befehl::GeraeuschBank(b));
    }
    Ok(Ausgang {
        steuerung,
        uhr,
        strom: Some(strom),
    })
}

/// Wächter (L13): prüft zweimal pro Sekunde den echten Zustand des Stroms — nicht, was das System meldet. Steht
/// der Herzschlag des Callbacks, meldet cpal einen Fehler oder kam eine Unterbrechung/ein Routenwechsel, wird die
/// Sitzung neu aktiviert; läuft der Strom danach immer noch nicht, wird er neu aufgebaut. Die Oberfläche sieht
/// den Neustart an `neustarts` und schickt Muster und Klänge neu.
pub(super) fn waechter(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let z = app.state::<Zustand>();
        let mut gezeigt = None;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(500));
            feld_setzen(&app, &z, &mut gezeigt);
            if let Pruefung::Fehlgeschlagen(_) = pruefen(&z) {
                // Z. B. während eines Anrufs: in 2 s erneut versuchen.
                std::thread::sleep(std::time::Duration::from_secs(2));
            }
        }
    });
}

/// B75 (Regel 5): Hält das Feld auf dem Sperrbildschirm aktuell — Projekt, Interpret, läuft oder steht. Ohne Namen
/// (frisches Projekt, die Oberfläche hat noch nichts geschickt) steht dort der Name der App.
pub(super) fn feld_setzen(
    app: &tauri::AppHandle,
    z: &Zustand,
    gezeigt: &mut Option<jetzt_laeuft::Anzeige>,
) {
    let (titel, interpret) = z.jetzt.lock().map(|j| j.clone()).unwrap_or_default();
    let jetzt = jetzt_laeuft::Anzeige {
        titel: if titel.is_empty() {
            "TAKTKERN".into()
        } else {
            titel
        },
        interpret: if interpret.is_empty() {
            "TAKTKERN".into()
        } else {
            interpret
        },
        laeuft: beat_laeuft(z),
    };
    if !jetzt_laeuft::neu_zu_zeigen(gezeigt, &jetzt) {
        return;
    }
    *gezeigt = Some(jetzt.clone());
    #[cfg(target_os = "ios")]
    {
        let icon = app
            .path()
            .resource_dir()
            .ok()
            .map(|d| d.join("jetzt-laeuft.png"));
        // MediaPlayer und UIKit gehören dem Hauptfaden.
        let _ = app.run_on_main_thread(move || jetzt_laeuft::zeigen(&jetzt, icon.as_deref()));
    }
    #[cfg(not(target_os = "ios"))]
    let _ = app;
}

#[derive(Debug, PartialEq)]
pub(super) enum Pruefung {
    InOrdnung,
    /// Nach Meldung oder Stillstand neu aktiviert, der Strom lief danach von selbst weiter.
    Belebt,
    NeuGestartet,
    Fehlgeschlagen(String),
}

/// So lange nach einer eigenen Umschaltung der Sitzung gilt eine cpal-Störung als deren Folge (ms). Der Wächter prüft
/// alle 500 ms und wartet 300 ms nach dem Aktivieren.
pub(super) const UMSCHALT_FENSTER_MS: u64 = 3_000;

/// Fix nach Build 23 („AUSGANG WEG“): Ist eine Störung nur die Meldung der eigenen Umschaltung? Ja, wenn die App eben
/// umgeschaltet hat, der Strom noch schlägt und die Sitzung dieselbe Rate liefert, mit der er gebaut wurde.
pub(super) fn stoerung_nur_umschaltung(
    still_ms: u64,
    umgeschaltet_vor_ms: Option<u64>,
    rate_strom: u32,
    rate_sitzung: Option<f64>,
) -> bool {
    still_ms < 200
        && umgeschaltet_vor_ms.is_some_and(|t| t < UMSCHALT_FENSTER_MS)
        && rate_sitzung.is_none_or(|r| r.round() as u32 == rate_strom)
}

/// Ein Durchgang des Wächters.
pub(super) fn pruefen(z: &Zustand) -> Pruefung {
    // Regelmäßig aufräumen, unabhängig davon, ob die Oberfläche fragt oder sendet (Prüfbefund B1).
    if let Ok(mut a) = z.ausgang.lock()
        && let Some(a) = a.as_mut()
    {
        a.steuerung.aufraeumen();
    }
    // B75: Im Hintergrund klingt nur, was die Regeln erlauben. Endet dort die Aufnahme oder stoppt der Beat (STOP vom
    // Sperrbildschirm), ruht der Ausgang ab dann. Ein ruhender Ausgang ist nicht tot: nicht beleben, nicht neu bauen.
    if z.hinten.load(Ordering::Acquire)
        && !z.ruht.load(Ordering::Acquire)
        && !hintergrund_weiter(
            aufnahme_aktiv(z),
            beat_laeuft(z),
            z.hintergrund_spiel.load(Ordering::Acquire),
        )
    {
        ruhen(z);
    }
    if z.ruht.load(Ordering::Acquire) {
        return Pruefung::InOrdnung;
    }
    let gemeldet = z.meldungen.pruefen.swap(false, Ordering::AcqRel);
    let zustand = |a: &Option<Ausgang>| match a.as_ref() {
        Some(a) => (
            a.uhr.still_seit_ms(),
            a.uhr.gestoert.load(Ordering::Acquire),
        ),
        None => (u64::MAX, true),
    };
    let Ok((still, gestoert)) = z.ausgang.lock().map(|a| zustand(&a)) else {
        return Pruefung::InOrdnung;
    };
    if !gemeldet && !gestoert && still < 600 {
        return Pruefung::InOrdnung;
    }
    sitzung::aktivieren();
    std::thread::sleep(std::time::Duration::from_millis(300));
    // Echten Zustand prüfen, nicht der Meldung glauben (L13).
    let lebt = z
        .ausgang
        .lock()
        .map(|a| {
            let (still, gestoert) = zustand(&a);
            still < 200 && !gestoert
        })
        .unwrap_or(false);
    if lebt {
        return Pruefung::Belebt;
    }
    // Fix nach Build 23: Kam die Störung nur von der eigenen Umschaltung der Aufnahme-Sitzung und läuft der Strom mit
    // der Rate der Sitzung weiter, bleibt er (sonst schwiege der Ausgang, den eine Aufnahme beobachtet, und der Beat
    // stünde nach jeder Aufnahme).
    if let Ok(a) = z.ausgang.lock()
        && let Some(a) = a.as_ref()
        && stoerung_nur_umschaltung(
            a.uhr.still_seit_ms(),
            sitzung::umgeschaltet_vor_ms(),
            a.uhr.rate.load(Ordering::Relaxed),
            sitzung::rate(),
        )
    {
        a.uhr.gestoert.store(false, Ordering::Release);
        return Pruefung::Belebt;
    }
    // Erst den alten Strom beenden, dann neu aufbauen.
    if let Ok(mut a) = z.ausgang.lock() {
        a.take();
    }
    match ausgang_starten(z.geraeusche.clone()) {
        Ok(neu) => {
            if let Ok(mut a) = z.ausgang.lock() {
                *a = Some(neu);
            }
            z.neustarts.fetch_add(1, Ordering::AcqRel);
            Pruefung::NeuGestartet
        }
        Err(e) => {
            if let Ok(mut f) = z.fehler.lock() {
                f.merken(KEIN_AUSGANG, format!("Audio-Neustart: {e}"));
            }
            Pruefung::Fehlgeschlagen(e)
        }
    }
}
