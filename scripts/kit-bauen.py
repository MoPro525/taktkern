#!/usr/bin/env python3
"""Baut ein Drum-Kit für `assets/klaenge/instrumente/` aus verlustfreien One-Shots (Runde 24 ff.).

Regeln aus der Übernahme-Liste: Kits aus verschiedenen Quellen bekommen Rollen-Abstände (P-11: Kick 0 dB, Snare −1,5,
Clap −2,5, Perc und Stabs −6, Hi-Hats −9), ausgerichtet an den bestehenden harten Kits (Kick ≈ −20 LUFS momentan, L5:
neue Klänge verschieben alte nicht), Spitzen unter −1 dBFS. Aus Loops wird ein einzelner Schlag geschnitten
(`schnitt` = [von, bis] in Sekunden). Kodiert wird wie in `klaenge-bauen.py` (Apple-AAC 192k). Ein Kit mit
`"category": "FX"` landet in den FX-Ordnern statt bei den Drums. Mit `"ersetzen": true` baut das Rezept nur seine Teile
neu und tauscht sie im bestehenden Kit aus; alle anderen Teile bleiben, wie sie sind.

Aufruf: python kit-bauen.py <rezept.json>     (braucht ffmpeg und numpy wie klaenge-bauen.py)
"""

import importlib.util
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

HIER = Path(__file__).resolve().parent
sys.dont_write_bytecode = True  # kein __pycache__ im Repo durch den Import von klaenge-bauen.py
_spec = importlib.util.spec_from_file_location("klaenge_bauen", HIER / "klaenge-bauen.py")
kb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(kb)

SR = kb.SR
# Zielwert der maximalen Momentan-Lautheit (EBU R128, 400 ms) je Rolle, gemessen an ht-industrial-kit und
# htk-hardtekk-kit (Kicks −20 … −21,4, Hats −29,2 … −32,6).
ZIEL = {"Kick": -20.0, "Snare": -21.5, "Clap": -22.5, "Perc": -26.0, "Hat": -29.0,
        # FX-Teile (Runde 25): gemessen an fx-modern, Backspin −21,8, Downlifter −21,8 … −20,7
        "Scratch": -22.0,
        # Runde 26: Mittel der zwei ersetzten Riser in fx-modern (−24,8 und −26,2)
        "Riser": -25.5,
        # XMAS-Update 1.2.0 (F20): Weihnachts-Effekte (Feuer, Glocken, Stimme), etwas leiser als die Riser-Spitzen
        "Xmas": -24.0}


def momentan_max(x: np.ndarray) -> float:
    teil = np.concatenate([x, np.zeros((int(0.5 * SR), 2), np.float32)])
    err = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                          "-af", "ebur128", "-f", "null", "-"], input=teil.astype(np.float32).tobytes(),
                         capture_output=True).stderr.decode()
    m = [float(v) for v in re.findall(r" M:\s*(-?[\d.]+)", err)]
    return max(m) if m else -70.0


def teil_bauen(t: dict, ordner: Path, quelle: Path, tmp: Path) -> dict:
    x = kb.lesen(quelle / t["datei"])
    x = x[kb.anfang(x, t.get("anfang_db", -45.0)):]  # Riser: tiefer, sonst fehlt der leise Beginn des Anstiegs
    if t.get("schnitt"):
        von, bis = t["schnitt"]
        x = x[int(von * SR): int(bis * SR)].copy()
        f = int(t.get("ausblenden_ms", 8) / 1000 * SR)  # Schnitt vor dem nächsten Schlag ausblenden, sonst knackt es
        x[-f:] *= np.linspace(1, 0, f)[:, None]
    # Ausklang ab −60 dB abschneiden, 10 ms ausblenden
    p = np.abs(x).max(axis=1)
    ende = len(x) - int(np.argmax(p[::-1] > p.max() * 10 ** (-60 / 20)))
    x = x[: max(ende, int(0.03 * SR))].copy()
    f = min(int(0.01 * SR), len(x) // 4)
    x[-f:] *= np.linspace(1, 0, f)[:, None]
    m = momentan_max(x)
    spitze = 20 * math.log10(np.abs(x).max() + 1e-12)
    gain = min(ZIEL[t["category"]] - m, kb.SPITZE_DB - spitze)
    x = x * 10 ** (gain / 20)
    ziel = ordner / f"{t['id']}.m4a"
    kb.kodieren(x, ziel, tmp)
    nach = momentan_max(kb.lesen(ziel))
    return {"id": t["id"], "datei": t["datei"], "laenge_s": round(len(x) / SR, 3), "gain_db": round(gain, 1),
            "momentan_vorher": round(m, 1), "momentan_nachher": round(nach, 1)}


def main():
    rz = json.loads(Path(sys.argv[1]).read_text())
    kit = rz["kit"]
    quelle = kb.ORIGINALE / rz["quelle"]
    ordner = kb.INSTRUMENTE / kit["id"]
    ordner.mkdir(parents=True, exist_ok=True)
    tmp = Path("/tmp") / "kit-bauen"
    tmp.mkdir(exist_ok=True)
    bericht, teile = [], []
    for t in rz["teile"]:
        print("…", t["id"], file=sys.stderr, flush=True)
        bericht.append(teil_bauen(t, ordner, quelle, tmp))
        stueck = {"id": t["id"], "name": t["name"], "category": t["category"]}
        if t.get("credit") and t["credit"] != kit["credit"]:
            stueck["credit"] = t["credit"]
        stueck["file"] = f"{kit['id']}/{t['id']}.m4a"
        teile.append(stueck)
    vz_pfad = kb.INSTRUMENTE / "instruments.json"
    vz = json.loads(vz_pfad.read_text())
    alt = [i for i, e in enumerate(vz["instruments"]) if e["id"] == kit["id"]]
    if rz.get("ersetzen"):
        neu = {t["id"]: t for t in teile}
        eintrag = vz["instruments"][alt[0]]
        eintrag["pieces"] = [neu.pop(t["id"], t) for t in eintrag["pieces"]]
        if neu:
            sys.exit(f"Teile nicht im Kit {kit['id']}: {', '.join(neu)}")
    else:
        eintrag = {"id": kit["id"], "name": kit["name"], "variant": kit["variant"], "kind": "sample",
                   "role": "percussive", "category": kit.get("category", "Drums"), "credit": kit["credit"],
                   "pieces": teile}
    if alt:
        vz["instruments"][alt[0]] = eintrag
    else:
        vz["instruments"].append(eintrag)
    vz_pfad.write_text(json.dumps(vz, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(bericht, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
