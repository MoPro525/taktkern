//! B75 (Willi 2026-11-17, Regel 5): das Feld auf dem Sperrbildschirm und in der Dynamic Island. iOS zeigt es für die
//! App, die gerade Ton spielt, sobald sie sagt, was läuft („Now Playing“) und auf PLAY und STOP hört. Titel = Projekt,
//! darunter der Interpret, links das Icon; ohne Zeitleiste (ein Loop hat kein Ende). Auf dem Mac gibt es das Feld nicht.
//!
//! UIKit und MediaPlayer gehören dem Hauptfaden: `zeigen` und `tasten` von dort aufrufen.

/// Was das Feld zeigt.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Anzeige {
    pub titel: String,
    pub interpret: String,
    pub laeuft: bool,
}

/// Der Wächter fragt zweimal je Sekunde: Muss das Feld neu gesetzt werden? Es erscheint erst, wenn der Beat in dieser
/// Sitzung einmal lief (vorher gibt es nichts, was „läuft“), und bleibt danach mit PLAY stehen, auch im Stand.
pub fn neu_zu_zeigen(gezeigt: &Option<Anzeige>, jetzt: &Anzeige) -> bool {
    match gezeigt {
        None => jetzt.laeuft,
        Some(alt) => alt != jetzt,
    }
}

#[cfg(target_os = "ios")]
mod ios {
    use std::path::Path;
    use std::ptr::NonNull;
    use std::sync::Arc;

    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{AnyThread, msg_send};
    use objc2_core_foundation::CGSize;
    use objc2_foundation::{NSDictionary, NSNumber, NSString};
    use objc2_media_player::{
        MPMediaItemArtwork, MPMediaItemPropertyArtist, MPMediaItemPropertyArtwork,
        MPMediaItemPropertyTitle, MPNowPlayingInfoCenter, MPNowPlayingInfoPropertyIsLiveStream,
        MPNowPlayingInfoPropertyPlaybackRate, MPRemoteCommandCenter, MPRemoteCommandEvent,
        MPRemoteCommandHandlerStatus,
    };
    use objc2_ui_kit::UIImage;

    use super::Anzeige;
    use crate::Fern;

    /// PLAY, PAUSE, STOP und die Kopfhörer-Taste (Wechsel) melden; `f` gibt zurück, ob etwas geschah.
    pub fn tasten(f: impl Fn(Fern) -> bool + Send + Sync + 'static) {
        let f = Arc::new(f);
        // SAFETY: Die Befehle gehören der globalen Zentrale; der Block ruft nur `f` (Send + Sync) auf und lebt so lange wie
        // die App (die Marke wird nie zurückgegeben).
        unsafe {
            let zentrale = MPRemoteCommandCenter::sharedCommandCenter();
            for (befehl, was) in [
                (zentrale.playCommand(), Fern::Start),
                (zentrale.pauseCommand(), Fern::Stopp),
                (zentrale.stopCommand(), Fern::Stopp),
                (zentrale.togglePlayPauseCommand(), Fern::Wechsel),
            ] {
                let f = f.clone();
                let block = RcBlock::new(move |_e: NonNull<MPRemoteCommandEvent>| {
                    if f(was) {
                        MPRemoteCommandHandlerStatus::Success
                    } else {
                        MPRemoteCommandHandlerStatus::CommandFailed
                    }
                });
                befehl.setEnabled(true);
                std::mem::forget(befehl.addTargetWithHandler(&block));
            }
        }
    }

    /// Das Icon als Bild des Felds; `None`, wenn die Datei fehlt (dann zeigt iOS sein Platzhalter-Bild).
    fn bild(datei: &Path) -> Option<Retained<MPMediaItemArtwork>> {
        let bild = UIImage::imageWithContentsOfFile(&NSString::from_str(datei.to_str()?))?;
        // SAFETY: reine Abfrage an einem eben geladenen, gültigen Bild.
        let groesse: CGSize = unsafe { bild.size() };
        // Der Block gibt immer dasselbe Bild zurück (iOS skaliert selbst); er hält es fest, solange das Feld es braucht.
        let block =
            RcBlock::new(move |_g: CGSize| -> *mut UIImage { Retained::as_ptr(&bild).cast_mut() });
        // SAFETY: `initWithBoundsSize:requestHandler:` mit der Größe des Bilds und einem Block `UIImage *(^)(CGSize)`; die
        // Bindung erzeugt diese Methode nur für den Mac (dort mit NSImage), darum von Hand.
        unsafe {
            msg_send![
                MPMediaItemArtwork::alloc(),
                initWithBoundsSize: groesse,
                requestHandler: &*block
            ]
        }
    }

    /// Setzt das Feld: Titel, Interpret, Icon, läuft oder steht.
    pub fn zeigen(a: &Anzeige, icon: Option<&Path>) {
        let titel = NSString::from_str(&a.titel);
        let interpret = NSString::from_str(&a.interpret);
        let tempo = NSNumber::new_f64(if a.laeuft { 1.0 } else { 0.0 });
        let ohne_ende = NSNumber::new_bool(true);
        let bild = icon.and_then(bild);
        // SAFETY: Die Schlüssel sind die globalen Konstanten von MediaPlayer; jeder Wert hat den Typ, den sein Schlüssel
        // verlangt (NSString, NSNumber, MPMediaItemArtwork).
        unsafe {
            let mut schluessel: Vec<&NSString> = vec![
                MPMediaItemPropertyTitle,
                MPMediaItemPropertyArtist,
                MPNowPlayingInfoPropertyPlaybackRate,
                MPNowPlayingInfoPropertyIsLiveStream,
            ];
            let mut werte: Vec<&AnyObject> = vec![&titel, &interpret, &tempo, &ohne_ende];
            if let Some(b) = bild.as_ref() {
                schluessel.push(MPMediaItemPropertyArtwork);
                werte.push(b);
            }
            let info = NSDictionary::from_slices(&schluessel, &werte);
            MPNowPlayingInfoCenter::defaultCenter().setNowPlayingInfo(Some(&info));
        }
    }
}

#[cfg(target_os = "ios")]
pub use ios::{tasten, zeigen};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn das_feld_erscheint_erst_wenn_der_beat_einmal_lief_und_bleibt_dann() {
        let steht = Anzeige {
            titel: "BEAT 01".into(),
            interpret: "WILLI".into(),
            laeuft: false,
        };
        let laeuft = Anzeige {
            laeuft: true,
            ..steht.clone()
        };
        assert!(
            !neu_zu_zeigen(&None, &steht),
            "noch nie gelaufen: kein Feld"
        );
        assert!(
            neu_zu_zeigen(&None, &laeuft),
            "erster Start: Feld erscheint"
        );
        assert!(
            neu_zu_zeigen(&Some(laeuft.clone()), &steht),
            "gestoppt: das Feld zeigt PLAY"
        );
        assert!(
            !neu_zu_zeigen(&Some(steht.clone()), &steht),
            "unverändert: nichts tun"
        );
        let anderes = Anzeige {
            titel: "BEAT 02".into(),
            ..steht.clone()
        };
        assert!(
            neu_zu_zeigen(&Some(steht), &anderes),
            "anderes Projekt: neuer Titel"
        );
    }
}
