#!/bin/zsh
# Rendert alle Gerätebilder der Skins (S1–S6) für alle Layouts. Lange Laufzeit (Stunden), außerhalb der Sandbox starten.
# Bricht Metal beim Shadercache ab (FEHLER G9), setzt --weiter den Lauf fort; bis zu 4 Versuche je Teil.
# Aufruf aus dem Repo: [LAYOUTS="hoch …"] docs/design/app-bilder/skins_rendern.sh [skin …]
cd "${0:A:h}/../../.."
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
SKINS=($@)
(( ${#SKINS} )) || SKINS=(02-pastellgelb-blau 03-grau-gruen)  # zsh zerlegt eine Vorgabe in ${@:-…} nicht in Wörter
for skin in $SKINS; do
  for layout in ${=LAYOUTS:-hoch quer ipadQuer ipadHoch}; do
    opt=(--skin $skin); [ $layout != hoch ] && opt+=(--layout $layout)
    log=docs/design/app-bilder/bilder/$skin/render-$layout.log; mkdir -p ${log:h}
    for versuch in 1 2 3 4; do
      $BLENDER --background --python docs/design/app-bilder/export_app_bilder.py -- $opt --weiter > $log 2>&1
      if grep -q APPBILDER_FERTIG $log; then echo "FERTIG $skin $layout"; break; fi
      echo "ABBRUCH $skin $layout Versuch $versuch"
    done
  done
done
echo ALLE_SKINS_FERTIG
