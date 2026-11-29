#!/bin/zsh
# Rendert für die Handy-Layouts (iPhone hoch und quer) nur die Bilder neu, die eine Gravur tragen: Gehäuse (VIEW,
# Schieber-Beschriftung, SHIFT), die beiden Schieber-Griffe und SHIFT (ihre Ausschnitte zeigen die Gravur dahinter),
# die acht Funktionstasten, SET und das Referenzbild — in der Hauptvariante und beiden Skins. Anlass: größere Gravuren
# auf dem Handy (Willi 2026-11-29). Regler, Master, Rad, Pads, PLAY, REC und die Pfeiltasten bleiben, wie sie sind.
# Voraussetzung: Studie (build_study.py) und Querformat (build_layout.py -- quer) sind mit den neuen Größen gebaut.
# Außerhalb der Sandbox starten; rund 150 Bilder. Bricht Metal beim Shadercache ab (FEHLER G9), setzt --weiter fort.
# Aufruf aus dem Repo: zsh docs/design/app-bilder/gravuren_handy_rendern.sh   Danach: node scripts/app-bilder-uebernehmen.mjs
cd "${0:A:h}/../../.."
B=/Applications/Blender.app/Contents/MacOS/Blender
A=docs/design/app-bilder
TEILE=(gehaeuse fader-ansicht fader-seite shift-an shift-aus set-oben set-gedrueckt)
for t in akkord bearbeiten drums fx mix sound spiel stumm; do TEILE+=($t-oben $t-gedrueckt); done
for skin in haupt 02-pastellgelb-blau 03-grau-gruen; do
  for layout in hoch quer; do
    wurzel=$A/bilder
    [ $skin != haupt ] && wurzel=$wurzel/$skin
    [ $layout != hoch ] && wurzel=$wurzel/$layout
    for t in $TEILE; do rm -f $wurzel/3x/$t.png; done
    rm -f $wurzel/referenz.png
    opt=(--nur gehaeuse,fader,shift,tasten,referenz --weiter)
    [ $layout != hoch ] && opt+=(--layout $layout)
    [ $skin != haupt ] && opt+=(--skin $skin)
    log=$A/bilder/render-gravuren-$skin-$layout.log
    for versuch in 1 2 3 4; do
      $B --background --python $A/export_app_bilder.py -- $opt > $log 2>&1
      if grep -q APPBILDER_FERTIG $log; then echo "FERTIG $skin $layout $(date +%H:%M)"; break; fi
      echo "ABBRUCH $skin $layout Versuch $versuch"
    done
  done
done
echo GRAVUREN_HANDY_FERTIG
