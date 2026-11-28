import { createContext, useEffect, useState } from 'react';
import { RAHMEN, SKIN_FARBEN, type Skin } from './design';
import { GeraetKontext, geraetIn, layoutFuer, vorladen, type LayoutName } from './geraet';

/** Skins (S2, S3): Die Logik meldet hierüber den gewählten Skin (App.tsx); der Rahmen wechselt, sobald dessen Bilder
 * dekodiert sind. */
export const SkinWahl = createContext<(skin: Skin) => void>(() => {});

// Das Gerät steht in dem Layout, dessen Front dem Fenster im Seitenverhältnis am nächsten kommt (hochkant 390×844 wie das
// Mockup, iPhone quer, iPad quer und hoch; breite Layouts 2026-10-28). Die Front wird als Ganzes skaliert, nie
// umgebrochen, damit Maße und Abstände stimmen; der Rand drumherum trägt die Gehäusefarbe.
const fenster = () => ({ breite: window.innerWidth, hoehe: window.innerHeight });

export function Rahmen({ start, startSkin, children }: { start: LayoutName; startSkin: Skin; children?: React.ReactNode }) {
  const [f, setF] = useState(fenster);
  const [stand, setStand] = useState({ layout: start, skin: startSkin });
  const [skinWunsch, setSkinWunsch] = useState(startSkin);
  useEffect(() => {
    // Die WebView des iPhones meldet ihre endgültige Größe erst nach dem ersten Zeichnen (im Simulator stand das
    // Gehäuse einmal verkleinert im sicheren Bereich); darum auch auf Größenänderungen des Dokuments hören.
    const neu = () => setF(fenster());
    window.addEventListener('resize', neu);
    window.visualViewport?.addEventListener('resize', neu);
    const beobachter = new ResizeObserver(neu);
    beobachter.observe(document.documentElement);
    return () => {
      window.removeEventListener('resize', neu);
      window.visualViewport?.removeEventListener('resize', neu);
      beobachter.disconnect();
    };
  }, []);
  // Ein anderes Layout oder einen anderen Skin erst zeigen, wenn die Bilder dekodiert sind (sonst flackert der Wechsel);
  // bis dahin steht das alte.
  const gewuenscht = layoutFuer(f.breite, f.hoehe);
  useEffect(() => {
    if (gewuenscht === stand.layout && skinWunsch === stand.skin) return;
    let gilt = true;
    vorladen(gewuenscht, skinWunsch)
      .catch((e: unknown) => console.error(e))
      .finally(() => { if (gilt) setStand({ layout: gewuenscht, skin: skinWunsch }); });
    return () => { gilt = false; };
  }, [gewuenscht, skinWunsch, stand]);
  const g = geraetIn(stand.layout, stand.skin);
  const m = Math.min(f.breite / g.breite, f.hoehe / g.hoehe);
  return (
    <div
      data-layout={stand.layout}
      data-skin={stand.skin}
      style={{
        ...SKIN_FARBEN[stand.skin],
        position: 'fixed',
        inset: 0,
        background: RAHMEN.hintergrund,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <div style={{ width: g.breite * m, height: g.hoehe * m }}>
        <div style={{ transform: `scale(${m})`, transformOrigin: '0 0' }}>
          <SkinWahl.Provider value={setSkinWunsch}>
            <GeraetKontext.Provider value={g}>{children}</GeraetKontext.Provider>
          </SkinWahl.Provider>
        </div>
      </div>
    </div>
  );
}
