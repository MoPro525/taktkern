#!/usr/bin/env python3
"""Baut gestimmte Instrumente für `assets/klaenge/instrumente/` aus verlustfreien Originalen (Runde 23 ff.).

Regeln aus der Übernahme-Liste: Raster und Stützstellen (P-1/P-2), Ausklang (P-5), Schleifen (P-6, L6), Stimmung in
Cent (P-10, L4), Pegel −20 LUFS über die ersten 1,5 s mit −2 dBFS Reserve vor dem Kodieren (P-11), Tonhöhe messen statt
dem Dateinamen glauben (L3), alte Dateien bleiben unangetastet (L5).

Ablauf je Instrument (Rezept in einer JSON-Datei, z. B. `scripts/klaenge-runde23.json`):
  1. Jede Quelldatei dekodieren, Grundton messen (YIN, Median über den eingeschwungenen Teil).
  2. Je Rasterton die Datei mit genau diesem gemessenen Ton wählen, Cent-Abweichung per Abtastraten-Änderung entfernen.
  3. Anfangsstille abschneiden, auf den Zielpegel bringen, Länge begrenzen, ausklingende Klänge am Ende ausblenden.
  4. AAC 192 kbit/s mit ffmpeg und Apples Encoder (aac_at) kodieren, wie der Bestand, die kodierte Datei wieder dekodieren und dort Schleifen suchen.
  5. Einträge in `instruments.json` schreiben (gleiche Kennung wird ersetzt) und einen Bericht ausgeben.

Braucht ffmpeg/ffprobe und numpy (z. B. `python3 -m venv /tmp/kb && /tmp/kb/bin/pip install numpy`).
Aufruf: python klaenge-bauen.py <rezepte.json> [--nur ID ...] [--messen]
"""

import argparse
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parent.parent
INSTRUMENTE = REPO / "assets/klaenge/instrumente"
ORIGINALE = REPO / "assets/originale"
SR = 44100
ZIEL_LUFS = -20.0
SPITZE_DB = -2.0


# ---------- Audio lesen und schreiben ----------

def lesen(pfad: Path) -> np.ndarray:
    """Dekodiert per ffmpeg zu float32 Stereo (Frames × 2) bei 44,1 kHz. Bei MP4 wertet ffmpeg die Edit-List aus
    (Kodier-Vorlauf weg) — wie `engine/src/dekoder.rs`."""
    roh = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(pfad), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True, check=True).stdout
    return np.frombuffer(roh, dtype=np.float32).reshape(-1, 2).copy()


def schreiben_wav(x: np.ndarray, pfad: Path):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-c:a", "pcm_f32le", str(pfad)], input=x.astype(np.float32).tobytes(), check=True)


def umstimmen(x: np.ndarray, cent: float) -> np.ndarray:
    """Verschiebt die Tonhöhe um `cent` durch Abtastraten-Änderung (Länge ändert sich mit, wie bei P-10)."""
    if abs(cent) < 0.5:
        return x
    faktor = 2 ** (cent / 1200)
    roh = subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
         "-af", f"asetrate={SR * faktor:.4f},aresample={SR}:filter_size=64:phase_shift=10:cutoff=0.97",
         "-f", "f32le", "-"], input=x.astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(roh, dtype=np.float32).reshape(-1, 2).copy()


def lufs(x: np.ndarray, sekunden: float = 1.5) -> float:
    """Lautheit (EBU R128, integriert) über die ersten `sekunden`, gemessen mit ffmpeg."""
    teil = x[: int(sekunden * SR)]
    if len(teil) < int(0.45 * SR):
        teil = np.concatenate([teil, np.zeros((int(0.45 * SR) - len(teil), 2), np.float32)])
    err = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                          "-af", "ebur128", "-f", "null", "-"],
                         input=teil.astype(np.float32).tobytes(), capture_output=True).stderr.decode()
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", err)
    return float(m[-1]) if m else -70.0


def kodieren(x: np.ndarray, ziel: Path, tmp: Path):
    wav = tmp / (ziel.stem + ".wav")
    schreiben_wav(x, wav)
    ziel.parent.mkdir(parents=True, exist_ok=True)
    # Apple-AAC über ffmpeg wie der Bestand: 2112 Frames Kodier-Vorlauf in der Edit-List (engine/tests/naht.rs prüft das)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-c:a", "aac_at", "-b:a", "192k", "-ar", str(SR),
                    "-ac", "2", str(ziel)], check=True)
    wav.unlink()


# ---------- Messen ----------

def _cmnd_frames(x: np.ndarray, start_s: float, dauer_s: float, tau_max: int):
    """YIN-Differenzfunktion (kumulativ normiert) je Analysefenster über den eingeschwungenen Teil."""
    m = x.mean(axis=1).astype(np.float64)
    a = int(start_s * SR)
    b = min(len(m), a + int(dauer_s * SR))
    if b - a < int(0.3 * SR):
        a, b = 0, len(m)
    sig = m[a:b]
    fenster, schritt = 4096, 1024
    ts = np.arange(1, tau_max + 1)
    for s in range(0, len(sig) - fenster - tau_max, schritt):
        f = sig[s: s + fenster + tau_max]
        w = f[:fenster]
        if np.sqrt((w ** 2).mean()) < 1e-4:
            continue
        n = 1 << int(np.ceil(np.log2(len(f) + fenster)))
        ak = np.fft.irfft(np.fft.rfft(f, n) * np.conj(np.fft.rfft(w, n)), n)[: tau_max + 1]
        e = np.concatenate([[0.0], np.cumsum(f ** 2)])
        e0 = e[fenster]
        et = e[np.arange(tau_max + 1) + fenster] - e[np.arange(tau_max + 1)]
        d = np.maximum(e0 + et - 2 * ak, 0.0)
        cm = np.ones(tau_max + 1)
        cm[1:] = d[1:] * ts / np.maximum(np.cumsum(d[1:]), 1e-12)
        yield cm


def _verfeinern(cm: np.ndarray, t: int) -> float:
    if 1 <= t < len(cm) - 1:
        y0, y1, y2 = cm[t - 1], cm[t], cm[t + 1]
        den = y0 - 2 * y1 + y2
        korr = 0.5 * (y0 - y2) / den if den else 0.0
        return t + (korr if abs(korr) < 1 else 0.0)
    return float(t)


def _midi(tau: float) -> float:
    return 69 + 12 * math.log2(SR / tau / 440)


def grundton(x: np.ndarray, start_s: float = 0.15, dauer_s: float = 1.6, fmin=27.0, fmax=2200.0):
    """YIN ohne Erwartung; liefert (MIDI als Kommazahl, Streuung in Cent, Anteil sicherer Frames)."""
    tau_max, tau_min = int(SR / fmin), int(SR / fmax)
    werte = []
    for cm in _cmnd_frames(x, start_s, dauer_s, tau_max):
        kand = np.where(cm[tau_min:] < 0.15)[0]
        if not len(kand):
            continue
        t = kand[0] + tau_min
        while t + 1 <= tau_max and cm[t + 1] < cm[t]:
            t += 1
        werte.append(_midi(_verfeinern(cm, t)))
    if not werte:
        return None, None, 0.0
    w = np.array(werte)
    med = float(np.median(w))
    nah = w[np.abs(w - med) < 0.5]
    return float(np.median(nah)), float(np.std(nah) * 100), len(nah) / len(w)


def ton_nahe(x: np.ndarray, erwartet: float, start_s: float = 0.15, dauer_s: float = 1.6):
    """Gezielte Prüfung an der Erwartung (L3): sucht das Minimum der YIN-Funktion in den Fenstern erwartet−1,
    erwartet und erwartet+1 Halbton (je ±0,5) und wählt das tiefste. Zusätzlich: ist die Oktave darüber ebenso
    periodisch (dann wäre der Ton eine Oktave höher)? Liefert dict mit ton, streuung_cent, guete, oktave_hoeher."""
    def tau(midi):
        return SR / (440 * 2 ** ((midi - 69) / 12))
    tau_max = int(tau(erwartet - 1.6)) + 2
    je_k = {k: [] for k in (-1, 0, 1, 12)}
    guete = {k: [] for k in je_k}
    for cm in _cmnd_frames(x, start_s, dauer_s, tau_max):
        for k in je_k:
            lo, hi = int(tau(erwartet + k + 0.5)), int(math.ceil(tau(erwartet + k - 0.5)))
            lo, hi = max(lo, 2), min(hi, tau_max - 1)
            if hi <= lo:
                continue
            t = lo + int(np.argmin(cm[lo: hi + 1]))
            je_k[k].append(_midi(_verfeinern(cm, t)))
            guete[k].append(cm[t])
    if not je_k[0]:
        return None
    med_g = {k: float(np.median(v)) if v else 9.0 for k, v in guete.items()}
    best = min((-1, 0, 1), key=lambda k: med_g[k])
    w = np.array(je_k[best])
    g = np.array(guete[best])
    gut = w[g <= np.percentile(g, 60)]
    ton = float(np.median(gut))
    return {"ton": ton, "streuung_cent": float(np.std(gut) * 100), "guete": med_g[best],
            "abweichung": best, "oktave_hoeher": med_g[12] < 0.2 and med_g[12] < med_g[best] * 1.5}


def anfang(x: np.ndarray, schwelle_db=-50.0) -> int:
    """Erstes Frame über der Schwelle (relativ zur Spitze), 2 ms Vorlauf."""
    p = np.abs(x).max(axis=1)
    grenze = p.max() * 10 ** (schwelle_db / 20)
    i = int(np.argmax(p > grenze))
    return max(0, i - int(0.002 * SR))


def haelt(x: np.ndarray) -> bool:
    """Hält der Klang (Pad, Lead, Bass mit Sustain)? Pegel im letzten Viertel höchstens 18 dB unter der ersten Sekunde."""
    if len(x) < 2 * SR:
        return False
    def rms(t):
        return float(np.sqrt((t ** 2).mean()) + 1e-12)
    vorne = rms(x[: SR])
    hinten = rms(x[int(len(x) * 0.7): int(len(x) * 0.9)])
    return 20 * math.log10(hinten / vorne) > -18


def schleife_suchen(x: np.ndarray, von: float, bis: float, min_s: float, max_s: float):
    """Sucht eine nahtlose Schleife in [von, bis] (Anteile der Länge). Liefert (Start, Ende, Naht in dB) in Frames oder
    None. Naht = Abweichung des Übergangs gegenüber dem Signal (RMS über ±64 Frames, beide Kanäle)."""
    n = len(x)
    m = x.mean(axis=1).astype(np.float64)
    a, b = int(von * n), int(bis * n)
    lmin, lmax = int(min_s * SR), int(max_s * SR)
    if b - a < lmin * 2:
        return None
    lmax = min(lmax, (b - a) // 2)
    bestes = None
    # Kandidaten-Starts gleichmäßig im Bereich, je Start die beste Länge über die normierte Korrelation
    for s0 in np.linspace(a, b - lmax - 2048, 12).astype(int):
        w = min(4096, lmax)
        ref = m[s0: s0 + w]
        if len(ref) < w or np.sqrt((ref ** 2).mean()) < 1e-4:
            continue
        seg = m[s0: s0 + lmax + w]
        n2 = 1 << int(np.ceil(np.log2(len(seg) + w)))
        kor = np.fft.irfft(np.fft.rfft(seg, n2) * np.conj(np.fft.rfft(ref, n2)), n2)[: lmax + 1]
        e = np.cumsum(np.concatenate([[0], seg ** 2]))
        en = np.sqrt(np.maximum(e[w: w + lmax + 1] - e[: lmax + 1], 1e-12) * (ref ** 2).sum())
        nk = kor / en
        nk[:lmin] = -1
        for lag in np.argsort(nk)[::-1][:6]:
            # Start auf einen steigenden Nulldurchgang legen, Ende so, dass die Werte zusammenpassen
            s = s0
            for k in range(s0, min(s0 + 2000, n - 2)):
                if m[k] <= 0 < m[k + 1]:
                    s = k + 1
                    break
            beste_e, beste_f = None, 1e9
            for e_ in range(s + lag - 40, s + lag + 41):
                if e_ + 64 >= n:
                    break
                f = np.abs(x[e_ - 2: e_ + 2] - x[s - 2: s + 2]).sum()
                if f < beste_f:
                    beste_f, beste_e = f, e_
            if beste_e is None:
                continue
            naht = naht_db(x, s, beste_e)
            if bestes is None or naht < bestes[2]:
                bestes = (s, beste_e, naht)
    return bestes


def naht_db(x: np.ndarray, s: int, e: int, k: int = 64) -> float:
    """Wie stark weicht das Signal am Schleifenübergang (Ende → Start) von einem ungeschnittenen Verlauf ab? Verglichen
    wird mit dem Original um das Ende und um den Anfang; das bessere zählt (nach eingebackener Überblendung gleicht
    das Ende dem Bereich vor dem Anfang)."""
    if e + k >= len(x) or s - k < 0:
        return 0.0
    gespielt = np.concatenate([x[e - k: e], x[s: s + k]])
    sig = np.sqrt((x[s: e] ** 2).mean()) + 1e-12
    besser = min(np.sqrt(((gespielt - x[e - k: e + k]) ** 2).mean()),
                 np.sqrt(((gespielt - x[s - k: s + k]) ** 2).mean()))
    return 20 * math.log10(besser / sig + 1e-12)


def ueberblenden(x: np.ndarray, von: float, bis: float, min_s: float, max_s: float):
    """Eingebackene Schleifen-Überblendung für Klänge, die sich bis zum Ende verändern (Filterfahrt, Wobble): Länge aus
    der besten Korrelation, dann die letzte Hälfte vor dem Schleifenende gleichleistungs-überblendet mit dem Bereich vor
    dem Schleifenanfang. Ändert `x` und liefert (Start, Ende) in Frames oder None."""
    n = len(x)
    m = x.mean(axis=1).astype(np.float64)
    a, b = int(von * n), int(bis * n)
    lmin, lmax = int(min_s * SR), int(max_s * SR)
    lmax = min(lmax, (b - a) // 2)
    if lmax <= lmin:
        return None
    w = 4096
    s0 = a + (b - a - lmax - w) // 2
    ref = m[s0: s0 + w]
    seg = m[s0: s0 + lmax + w]
    n2 = 1 << int(np.ceil(np.log2(len(seg) + w)))
    kor = np.fft.irfft(np.fft.rfft(seg, n2) * np.conj(np.fft.rfft(ref, n2)), n2)[: lmax + 1]
    e_ = np.cumsum(np.concatenate([[0], seg ** 2]))
    nk = kor / np.sqrt(np.maximum(e_[w: w + lmax + 1] - e_[: lmax + 1], 1e-12) * (ref ** 2).sum())
    nk[:lmin] = -1
    lag = int(np.argmax(nk))
    s = s0
    for k in range(s0, min(s0 + 2000, n - 2)):
        if m[k] <= 0 < m[k + 1]:
            s = k + 1
            break
    e = s + lag
    nb = min(lag // 2, s)
    if e >= n or nb < 64:
        return None
    t = np.linspace(0, 1, nb)[:, None]
    x[e - nb: e] = x[e - nb: e] * np.cos(t * np.pi / 2) + x[s - nb: s] * np.sin(t * np.pi / 2)
    # Hinter dem Schleifenende (wird nie gespielt) geht es wie ab dem Schleifenanfang weiter: der Übergang ist dann in
    # beide Richtungen stetig, auch für Leser, die über das Ende hinaus interpolieren.
    nach = min(n - e, nb, n - s)
    x[e: e + nach] = x[s: s + nach]
    return s, e


# ---------- Bauen ----------

def quellen(rz: dict):
    """Liste (nominaler Ton, Pfad) aus dem Rezept."""
    ordner = ORIGINALE / rz["quelle"]
    tasten = rz.get("tasten")  # optional: Datei → Taste (z. B. aus einer SFZ der Bibliothek)
    if tasten:
        tasten = json.loads((REPO / tasten).read_text()) if isinstance(tasten, str) else tasten
    aus = []
    for p in sorted(ordner.iterdir()):
        if p.suffix.lower() not in (".wav", ".aif", ".aiff", ".flac"):
            continue
        if tasten:
            if p.name in tasten:
                aus.append((int(tasten[p.name]), p))
        elif rz.get("muster"):
            mm = re.search(rz["muster"], p.name)
            if mm:
                aus.append((int(mm.group(1)), p))
        else:
            aus.append((None, p))
    return aus


def bauen(rz: dict, messen_nur: bool, tmp: Path) -> dict:
    iid = rz["id"]
    versatz = rz.get("versatz", 0)  # erwartete Abweichung gemessen − nominal in Halbtönen
    gemessen = []
    for nom, p in quellen(rz):
        x = lesen(p)
        x = x[anfang(x):]
        erwartet = nom + versatz if nom is not None else None
        if rz.get("fester_ton") is not None:
            # Akkord- oder Geräuschklang ohne eindeutigen Grundton: Ton aus dem Rezept, keine Stimmkorrektur
            ton, streu, anteil, hinweis = float(rz["fester_ton"]), None, None, "Ton aus dem Rezept"
        elif rz.get("nach_name") and erwartet is not None:
            # Glocken (XMAS, Röhrenglocken): YIN greift bei unharmonischen Teiltönen daneben; gestimmte Sätze nach Name
            ton, streu, anteil, hinweis = float(erwartet), None, None, "Ton nach Name (Glocke)"
        elif erwartet is not None:
            r = ton_nahe(x, erwartet, **rz.get("yin", {}))
            ton = r["ton"] if r else None
            streu, anteil = (r["streuung_cent"], r["guete"]) if r else (None, 0.0)
            hinweis = None
            if r and r["abweichung"] and abs(r["ton"] - erwartet) > 0.5:
                hinweis = f"klingt {r['abweichung']:+d} Halbton gegenüber Name+Versatz"
            if r and r["guete"] > 0.5:
                # Filter- oder Wobble-Bewegung: YIN findet keine stabile Periode. Dann gilt Name + Versatz, ohne
                # Stimmkorrektur; der Versatz selbst ist an den sicher messbaren Tönen desselben Pakets belegt.
                ton, streu = float(erwartet), None
                hinweis = f"Messung unsicher (Güte {r['guete']:.2f}), Ton nach Name + Versatz"
            elif r and r["oktave_hoeher"]:
                hinweis = (hinweis + "; " if hinweis else "") + "Oktave darüber ebenso periodisch"
        else:
            ton, streu, anteil = grundton(x, **rz.get("yin", {}))
            hinweis = "ohne Erwartung gemessen"
        gemessen.append({"datei": p.name, "nominal": nom, "erwartet": erwartet, "ton": ton,
                         "streuung_cent": streu, "guete": anteil, "hinweis": hinweis, "_pfad": p, "_x": x})
    bericht = {"id": iid, "dateien": [{k: v for k, v in g.items() if not k.startswith("_")} for g in gemessen]}
    if messen_nur:
        return bericht

    lo, hi, schritt = rz["raster"]
    noten, auswahl = [], []
    for ziel in range(lo, hi + 1, schritt):
        kand = [g for g in gemessen if g["ton"] is not None and abs(g["ton"] - ziel) < 0.6]
        if not kand:
            continue
        g = min(kand, key=lambda k: abs(k["ton"] - ziel))
        cent = (ziel - g["ton"]) * 100
        x = umstimmen(g["_x"], cent)
        x = x[: int(rz.get("max_s", 12) * SR)]
        laut = lufs(x)
        gain = ZIEL_LUFS - laut
        spitze = 20 * math.log10(np.abs(x).max() + 1e-12)
        gain = min(gain, SPITZE_DB - spitze)
        x = x * 10 ** (gain / 20)
        halten = rz.get("schleife", "auto")
        halten = haelt(x) if halten == "auto" else bool(halten)
        if not halten:
            # Ausklang: Ende ab −60 dB abschneiden, 250 ms ausblenden (L6)
            p = np.abs(x).max(axis=1)
            ende = len(x) - int(np.argmax(p[::-1] > np.abs(x).max() * 10 ** (-60 / 20)))
            x = x[: max(ende, int(0.3 * SR))]
            f = min(int(0.25 * SR), len(x) // 3)
            x[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
        ziel_datei = INSTRUMENTE / iid / f"{ziel}.m4a"
        kodieren(x, ziel_datei, tmp)
        note = {"midi": ziel, "file": f"{iid}/{ziel}.m4a"}
        info = {"midi": ziel, "datei": g["datei"], "gemessen": round(g["ton"], 3), "cent": round(cent, 1),
                "lufs_vorher": round(laut, 1), "gain_db": round(gain, 1), "schleife": None}
        if halten:
            y = lesen(ziel_datei)  # an der ausgelieferten Datei messen (L6)
            sl = schleife_suchen(y, *rz.get("schleife_bereich", (0.55, 0.92)),
                                 rz.get("schleife_min_s", 0.05), rz.get("schleife_max_s", 1.2))
            if sl and sl[2] < -20:
                note["loopStart"] = round(sl[0] / SR, 6)
                note["loopEnd"] = round(sl[1] / SR, 6)
                info["schleife"] = {"start": note["loopStart"], "ende": note["loopEnd"], "naht_db": round(sl[2], 1)}
            else:
                gut = False
                ub = ueberblenden(x, *rz.get("schleife_bereich", (0.55, 0.92)),
                                  max(0.25, rz.get("schleife_min_s", 0.05)), max(0.6, rz.get("schleife_max_s", 1.2)))
                if ub:
                    kodieren(x, ziel_datei, tmp)
                    y = lesen(ziel_datei)
                    naht = naht_db(y, *ub)
                    if naht < -20:
                        gut = True
                        note["loopStart"] = round(ub[0] / SR, 6)
                        note["loopEnd"] = round(ub[1] / SR, 6)
                        info["schleife"] = {"start": note["loopStart"], "ende": note["loopEnd"], "naht_db": round(naht, 1),
                                            "ueberblendet": True}
                if not gut:
                    # Keine saubere Schleife: wie ein ausklingender Klang am Dateiende ausblenden (L6)
                    info["schleife"] = {"fehlgeschlagen": True, "naht_db": round(sl[2], 1) if sl else None}
                    f = min(int(0.3 * SR), len(x) // 3)
                    x[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
                    kodieren(x, ziel_datei, tmp)
        # Nachweis der Stimmung an der fertigen Datei
        y = lesen(ziel_datei)
        r = ton_nahe(y, ziel, **rz.get("yin", {})) if rz.get("fester_ton") is None and not rz.get("nach_name") else None
        nach = r["ton"] if r else None
        info["nachher_cent"] = round((nach - ziel) * 100, 1) if nach is not None else None
        noten.append(note)
        auswahl.append(info)
    eintrag = {"id": iid, "name": rz["name"], "variant": rz["variant"], "kind": "sample", "role": "pitched",
               "category": rz["category"], "credit": rz["credit"], "release": rz["release"]}
    if rz.get("defaults"):
        eintrag["defaults"] = rz["defaults"]
    eintrag["notes"] = noten
    bericht["noten"] = auswahl
    bericht["eintrag"] = eintrag
    return bericht


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("rezepte")
    ap.add_argument("--nur", nargs="*")
    ap.add_argument("--messen", action="store_true", help="nur Tonhöhen messen, nichts schreiben")
    ap.add_argument("--bericht", help="Bericht als JSON hierhin schreiben")
    a = ap.parse_args()
    rezepte = json.loads(Path(a.rezepte).read_text())
    tmp = Path("/tmp") / "klaenge-bauen"
    tmp.mkdir(exist_ok=True)
    berichte = []
    for rz in rezepte["instrumente"]:
        if a.nur and rz["id"] not in a.nur:
            continue
        print("…", rz["id"], file=sys.stderr, flush=True)
        berichte.append(bauen(rz, a.messen, tmp))
    if not a.messen:
        vz_pfad = INSTRUMENTE / "instruments.json"
        vz = json.loads(vz_pfad.read_text())
        for b in berichte:
            neu = b["eintrag"]
            alt = [i for i, e in enumerate(vz["instruments"]) if e["id"] == neu["id"]]
            if alt:
                vz["instruments"][alt[0]] = neu
            else:
                vz["instruments"].append(neu)
        vz_pfad.write_text(json.dumps(vz, ensure_ascii=False, indent=2) + "\n")
    text = json.dumps(berichte, ensure_ascii=False, indent=1, default=str)
    if a.bericht:
        Path(a.bericht).write_text(text)
    else:
        print(text)


if __name__ == "__main__":
    main()
