# TAKTKERN · breite Layouts (Release-Schritt 3), Anordnungsentwurf

Stand 28.10.2026, vierter Entwurf zur Abnahme durch Willi, nach festen Regeln. Verlauf: Entwurf 1 teilte das
Hochformat nur in zwei Hälften; Entwurf 2 und 3 ordneten jedes Format für sich neu, ohne gemeinsame Ordnung (Willi:
„in jedem Layout sind Sachen ganz woanders … null Stringenz“). Jetzt gelten für alle Formate dieselben Regeln:

1. Zwei Einheiten mit überall derselben inneren Ordnung: **Anzeige** (Kopfzeile, PAGE | Display | VIEW, Regler,
   ◀ Rad ▶ SET; seit 27.11.2026 die Regler über der Rad-Zeile, Willi) und **Spiel** (SHIFT + Funktionstasten 2 × 4, Pads 4 × 4).
2. Hochformat: Spiel unter der Anzeige. Querformat: Spiel rechts daneben.
3. Kopfzeile: PLAY und REC links, Kopf-Display mittig, Master und Lautsprecher rechts, bündig mit der Anzeige-Einheit.
4. PAGE links und VIEW rechts flankieren das Display spiegelbildlich (Gravuren zum Display hin); darunter die Regler,
   jeder unter seiner Wertespalte im Display, dann die Rad-Zeile mittig.
5. Funktionstasten-Zeile so breit wie die Padwanne; beide Einheiten schließen bündig ab; gleiche Abstände.
6. Was übrig bleibt, wird gleichmäßiger Rand.

Ausnahme: iPhone hochkant (heute) hat keine Breite für die seitlichen Schieber; dort bleibt VIEW über dem Display und
PAGE neben dem Rad.

Zweite Ausnahme seit 27.11.2026 (Willi, Backlog F3): **iPad quer** baut die Anzeige wie im Hochformat (VIEW waagerecht
über dem Display, PAGE links neben Reglern und Rad). Mit flankierenden Schiebern war die Einheit so breit, dass die
Breite den Faktor begrenzte und oben und unten Platz blieb (k 1,38, von 766 pt Höhe 604 genutzt); so ist sie schmaler
und höher, k steigt auf 1,605 und alles wird 16 % größer. iPhone quer (durch die Höhe begrenzt) und iPad hoch behalten
die flankierenden Schieber.

Technik: Alle Maße einer Einheit hängen an einem Faktor k (1 = iPhone hochkant). Tasten (PLAY, REC, Funktionen, ◀ ▶,
SET) sind Kappen aus dem Pad-Bild der App mit gravierter Schrift und LED; PAGE und VIEW sind Schieber mit dem echten
Griffbild. Display, Kopf-Display, Regler, Rad, SHIFT, Master und Lautsprecher sind Ausschnitte der App-Aufnahme
(`teile/app-3x.png`). Blender baut danach je Layout ein Gehäuse in genau diesen Maßen.

| Bild | Gerät | Fläche (pt) | Faktor k | Padform (Breite : Höhe) |
|---|---|---|---|---|
| [01-iphone-quer.png](01-iphone-quer.png) | iPhone quer (14–16 Pro) | 852 × 393 | ≈ 0,8 | ≈ 1 : 1 |
| [02-ipad-quer.png](02-ipad-quer.png) | iPad quer (Pro/Air 11) | 1194 × 834 | ≈ 1,6 | etwas höher als breit |
| [03-ipad-hoch.png](03-ipad-hoch.png) | iPad hoch, iPhone-Duo innen | 834 × 1194 | ≈ 1,4 | ≈ 2 : 1 (wie heute) |

Warum drei: Seit iPadOS 26 lässt sich jedes iPad-Fenster frei in der Größe ziehen, Apple ignoriert dort
`UIRequiresFullScreen` (TN3192). Die App wählt darum künftig das Layout nach dem Seitenverhältnis des Fensters und
skaliert es hinein: schmal → Telefon hoch, fast quadratisch bis hoch → iPad hoch, breit → iPad quer, sehr breit →
iPhone quer.

## Blender (Stand 28.10.2026, nach Willis Abnahme der Regeln)

`build_layout.py` baut jedes Layout aus seinem Bauplan `plan-<layout>.json` (schreibt `rendern.mjs` aus `entwurf.html`)
mit denselben Bauteilen wie die Hochformat-Studie: Materialien und Teile liegen seit `5b1d754` in
`../materialstudie/werkstatt.py`, `build_study.py` nutzt sie ebenso (Hochformat dadurch unverändert, Vergleichsrender
vorher/nachher höchstens 1 Stufe Abweichung). Die Pläne stehen in pt; geteilt durch den Faktor k jedes Layouts sind
alle Teile der Anzeige-Einheit so groß wie im iPhone-Hochformat, Tiefen, Fasen und Gravuren bleiben also gleich. Die
Displays zeigen den Inhalt der App-Aufnahme. Licht wie in der Studie, gleichmäßig auf die Frontgröße skaliert.

    Blender -b -P docs/design/breite-layouts/build_layout.py -- quer|ipadQuer|ipadHoch [--samples 96]

Ergebnis: `blender-quer.png` (2556 × 1179), `blender-ipadQuer.png` (2388 × 1668), `blender-ipadHoch.png`
(1668 × 2388), Look „AgX – High Contrast“ wie die App-Bilder. Die .blend-Dateien (`blender/`) sind nicht eingecheckt.
## In der App (2026-10-29, `9729591`)

- **Bildebenen:** `export_app_bilder.py --layout <name>` liest `blender/taktkern-<name>.blend` und `bericht-<name>.json`
  (schreibt build_layout.py) und rendert Gehäuse, Tasten, Pads, beide Schieber und SHIFT nach
  `../app-bilder/bilder/<name>/3x` und `zuordnung-<name>.json` (je Layout etwa 25 min). Regler, Master und Rad sind
  in allen Layouts so groß wie hochkant; ihre Bilder kommen aus dem Hochformat (Licht dort minimal anders).
- **Übernahme:** `node scripts/app-bilder-uebernehmen.mjs` schreibt je Layout `app/src/geraet-<layout>.json` mit
  Bedienflächen (`flaechen`), Bilder nach `app/public/geraet/<layout>/`.
- **App:** `Rahmen.tsx` wählt das Layout mit dem nächsten Seitenverhältnis (`layoutFuer` in `geraet.ts`) und lädt
  seine Bilder vor dem Wechsel; `Maschine.tsx` setzt jede Bedienfläche absolut nach dem Manifest, die Zonen bleiben
  wie im Mockup verschachtelt (hochkant unverändert, E2E 56/56).
- **Nachweis:** `docs/nachweis/breite-layouts/` (Aufnahmen in vier Fenstergrößen, `aufnahmen.mjs` prüft VIEW, PAGE,
  Funktionstaste).

Dateien: `aufnahme.mjs` nimmt die App auf (Dev-Server auf 1420), `entwurf.html?layout=quer|ipadQuer|ipadHoch` setzt die
Teile, `rendern.mjs` schreibt die Bilder.

    node docs/design/breite-layouts/aufnahme.mjs
    node docs/design/breite-layouts/rendern.mjs
