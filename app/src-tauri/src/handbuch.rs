//! Anleitung als PDF (Backlog F13, Willi 2026-11-28): SETUP › MANUAL zeigt `TAKTKERN-Manual.pdf` aus den Ressourcen
//! der App in Apples PDF-Ansicht. Dort blättert, zoomt und sucht man; der Teilen-Knopf sichert in Dateien, schickt per
//! AirDrop oder Mail oder gibt die Datei an eine KI-App. „Fertig“ führt zurück zum Gerät.
//!
//! Der Weg ist `UIDocumentInteractionController presentPreviewAnimated:` aus UIKit: dieselbe Ansicht wie QuickLook,
//! aber ohne ein weiteres Framework, das in Xcode von Hand gelinkt werden müsste (`xcodegen generate` ist tabu). Die
//! Vorschau fragt ihren Delegate, von welchem View-Controller aus sie erscheint; das ist der der WebView.
//!
//! Das PDF entsteht aus `docs/handbuch/TAKTKERN-Manual.md` (in `app/`: `npm run handbuch`) und liegt über
//! `bundle.resources` in `tauri.conf.json` in der App.

/// Name der Datei in den Ressourcen der App.
#[cfg(target_os = "ios")]
pub const DATEI: &str = "TAKTKERN-Manual.pdf";

#[cfg(target_os = "ios")]
mod ios {
    use objc2::rc::Retained;
    use objc2::runtime::{NSObject, NSObjectProtocol, ProtocolObject};
    use objc2::{DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send};
    use objc2_ui_kit::{
        UIDocumentInteractionController, UIDocumentInteractionControllerDelegate, UIViewController,
    };
    use std::cell::RefCell;

    define_class!(
        // SAFETY: NSObject hat keine Anforderungen an Unterklassen; `Vorschau` implementiert kein `Drop`.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "TaktkernHandbuchVorschau"]
        #[ivars = Retained<UIViewController>]
        pub struct Vorschau;

        unsafe impl NSObjectProtocol for Vorschau {}

        unsafe impl UIDocumentInteractionControllerDelegate for Vorschau {
            #[unsafe(method_id(documentInteractionControllerViewControllerForPreview:))]
            fn vc_fuer_vorschau(
                &self,
                _controller: &UIDocumentInteractionController,
            ) -> Retained<UIViewController> {
                self.ivars().clone()
            }
        }
    );

    impl Vorschau {
        pub fn neu(vc: Retained<UIViewController>, mtm: MainThreadMarker) -> Retained<Self> {
            let this = Self::alloc(mtm).set_ivars(vc);
            // SAFETY: `init` von NSObject auf einem frisch angelegten Objekt mit gesetzten Ivars.
            unsafe { msg_send![super(this), init] }
        }
    }

    thread_local! {
        /// Controller und Delegate der offenen Vorschau: UIKit hält beide nur schwach, also hält die App sie, bis die
        /// nächste Vorschau sie ersetzt.
        pub static OFFEN: RefCell<Option<(Retained<UIDocumentInteractionController>, Retained<Vorschau>)>> =
            const { RefCell::new(None) };
    }

    pub fn delegate(v: &Vorschau) -> &ProtocolObject<dyn UIDocumentInteractionControllerDelegate> {
        ProtocolObject::from_ref(v)
    }
}

/// Zeigt das PDF unter `pfad` in Apples PDF-Ansicht, vom View-Controller der WebView aus (Hauptfaden über
/// `with_webview`).
#[cfg(target_os = "ios")]
pub fn zeigen(fenster: &tauri::WebviewWindow, pfad: std::path::PathBuf) -> Result<(), String> {
    if !pfad.is_file() {
        return Err(format!("{} fehlt in der App", pfad.display()));
    }
    fenster
        .with_webview(move |wv| {
            use objc2::{MainThreadMarker, Message};
            use objc2_foundation::{NSString, NSURL};
            use objc2_ui_kit::{UIDocumentInteractionController, UIViewController};

            let Some(mtm) = MainThreadMarker::new() else {
                return;
            };
            // SAFETY: Tauri gibt hier den lebenden UIViewController der WebView heraus (oder null).
            let Some(vc) = (unsafe { (wv.view_controller() as *const UIViewController).as_ref() })
            else {
                return;
            };
            let url = NSURL::fileURLWithPath(&NSString::from_str(&pfad.to_string_lossy()));
            let ctl = UIDocumentInteractionController::interactionControllerWithURL(&url, mtm);
            ctl.setName(Some(&NSString::from_str("TAKTKERN Manual")));
            let del = ios::Vorschau::neu(vc.retain(), mtm);
            ctl.setDelegate(Some(ios::delegate(&del)));
            ctl.presentPreviewAnimated(true);
            ios::OFFEN.with(|o| *o.borrow_mut() = Some((ctl, del)));
        })
        .map_err(|e| e.to_string())
}
