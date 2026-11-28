import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/martian-mono/400.css';
import '@fontsource/martian-mono/600.css';
import { APP_CSS, GLOBAL_CSS, SKINS } from './design';
import { layoutFuer, vorladen } from './geraet';
import { ablageWaehlen } from './logik/projekt';
import { skinLesen } from './logik/speicherung';
import { Rahmen } from './Rahmen';
import { App } from './App';
import { Auffang } from './Auffang';

const stil = document.createElement('style');
stil.textContent = GLOBAL_CSS + APP_CSS;
document.head.appendChild(stil);

// Lauf 14 (T2): erst alle Gerätebilder des Layouts dekodieren, dann zeichnen — so flackert beim ersten Druck nichts.
// Fehlt ein Bild, startet das Gerät trotzdem und meldet es in der Konsole. Skins (S3): im gespeicherten Skin.
const wurzel = document.getElementById('root');
const start = layoutFuer(window.innerWidth, window.innerHeight);
if (wurzel) {
  void skinLesen(ablageWaehlen()).then((i) => {
    const skin = SKINS[i] ?? SKINS[0];
    vorladen(start, skin)
      .catch((e: unknown) => console.error(e))
      .finally(() =>
        createRoot(wurzel).render(
          <React.StrictMode>
            <Rahmen start={start} startSkin={skin}>
              <Auffang>
                <App />
              </Auffang>
            </Rahmen>
          </React.StrictMode>,
        ),
      );
  });
}
