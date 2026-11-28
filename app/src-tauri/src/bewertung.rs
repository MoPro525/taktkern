//! Bewertung (Backlog F5, Regeln W1–W6): Apples System-Dialog „Bewerte diese App“ und die Bewertungsseite im App
//! Store. Wann gefragt wird, entscheidet die Oberfläche (`app/src/logik/bewertung.ts`); ob der Dialog erscheint,
//! entscheidet Apple (höchstens dreimal in 365 Tagen, in TestFlight nie, im Simulator und im Debug-Build immer).
//!
//! Der Aufruf geht über `SKStoreReviewController requestReviewInScene:`. Apple nennt ihn seit iOS 18 veraltet und
//! verweist auf `AppStore.requestReview(in:)`; das gibt es nur in Swift, und die App ruft iOS ohne Swift-Plugins aus
//! Rust. Die Klasse steht weiter im SDK (geprüft im SDK 27.0); fehlt sie eines Tages, geschieht hier nichts.

/// Bewertungsseite der App im App Store (W6).
#[cfg(target_os = "ios")]
const SEITE: &str = "https://apps.apple.com/app/id6821443872?action=write-review";

// StoreKit muss in die App gelinkt sein, sonst ist die Klasse zur Laufzeit unbekannt und es geschieht nichts. Die
// Rust-Bibliothek ist statisch; gelinkt wird in Xcode: `frameworks` in `tauri.conf.json`, `project.yml` und
// `groovebox.xcodeproj` (dort von Hand, wie MediaPlayer; `xcodegen generate` würfe Handergänzungen weg).

/// Bittet um den Bewertungsdialog. Liegt noch ein Fenster über der App (Teilen, Dateien), wird nicht gefragt (W2).
#[cfg(target_os = "ios")]
pub fn fragen(fenster: &tauri::WebviewWindow) -> Result<(), String> {
    fenster
        .with_webview(|wv| {
            use objc2::rc::Retained;
            use objc2::runtime::{AnyClass, AnyObject};
            use objc2::{MainThreadMarker, msg_send};
            use objc2_ui_kit::UIViewController;

            if MainThreadMarker::new().is_none() {
                return;
            }
            // SAFETY: Tauri gibt hier den lebenden UIViewController der WebView heraus (oder null).
            let Some(vc) = (unsafe { (wv.view_controller() as *const UIViewController).as_ref() })
            else {
                return;
            };
            if vc.presentedViewController().is_some() {
                return;
            }
            let Some(view) = vc.view() else {
                return;
            };
            // SAFETY: `window` und `windowScene` sind Eigenschaften von UIView bzw. UIWindow und liefern ein Objekt
            // oder nil; der Aufruf läuft auf dem Hauptfaden.
            let szene: Option<Retained<AnyObject>> = unsafe {
                let fenster: Option<Retained<AnyObject>> = msg_send![&*view, window];
                match fenster {
                    Some(f) => msg_send![&*f, windowScene],
                    None => None,
                }
            };
            let (Some(szene), Some(klasse)) = (szene, AnyClass::get(c"SKStoreReviewController"))
            else {
                return;
            };
            // SAFETY: Klassenmethode mit einer UIWindowScene als einzigem Argument, ohne Rückgabe.
            let _: () = unsafe { msg_send![klasse, requestReviewInScene: &*szene] };
        })
        .map_err(|e| e.to_string())
}

/// Öffnet die Bewertungsseite im App Store. Muss auf dem Hauptfaden laufen (synchroner Tauri-Befehl).
#[cfg(target_os = "ios")]
pub fn oeffnen() {
    use objc2::MainThreadMarker;
    use objc2_foundation::{NSDictionary, NSString, NSURL};
    use objc2_ui_kit::UIApplication;

    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    let Some(url) = NSURL::URLWithString(&NSString::from_str(SEITE)) else {
        return;
    };
    // SAFETY: gültige URL, leere Optionen, kein Rückruf.
    unsafe {
        UIApplication::sharedApplication(mtm).openURL_options_completionHandler(
            &url,
            &NSDictionary::new(),
            None,
        );
    }
}
