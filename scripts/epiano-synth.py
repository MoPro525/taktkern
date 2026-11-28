#!/usr/bin/env python3
"""Tine E-Piano und Reed E-Piano aus eigener Synthese (Runde 27, Willi 2026-10-31).

Ersatz für das entfernte mda ePiano (MIT) und den Wurlitzer von Greg Sullivan (CC BY): kein fremdes Material, darum
ohne Lizenzfrage. Das Rezept stammt aus der Hörprobe vom 30.10.2026 (`docs/design/hoerproben/2026-10-30-epiano/`),
Willi fand den Klang gut, auch wenn er anders klingt als die Originale.

Schreibt je Instrument alle drei Halbtöne eine WAV nach `assets/originale/_Runde27-Synth/<instrument>/<midi>.wav`.
Danach baut `scripts/klaenge-bauen.py scripts/klaenge-runde27.json` daraus die Instrumente (Pegel, Ausklang, AAC).
Braucht numpy, soundfile und scipy.
"""
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

REPO = Path(__file__).resolve().parent.parent
ZIEL = REPO / "assets/originale/_Runde27-Synth"
SR = 44100
STAERKE = 0.8  # Anschlag wie in der Hörprobe


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def huelle(n, attack, tau_schnell, anteil_schnell, tau_lang):
    t = np.arange(n) / SR
    a = np.minimum(1, t / attack)
    d = anteil_schnell * np.exp(-t / tau_schnell) + (1 - anteil_schnell) * np.exp(-t / tau_lang)
    return a * d


def tiefpass(x, hz_grenze, ordnung=2):
    return sosfilt(butter(ordnung, hz_grenze, fs=SR, output="sos"), x)


def bandpass(x, unten, oben):
    return sosfilt(butter(2, [unten, oben], btype="band", fs=SR, output="sos"), x)


def rhodes_tau(midi):
    return 1.2 * (261.6 / hz(midi)) ** 0.6


def rhodes(midi, dauer, staerke=STAERKE):
    """Zinken-E-Piano: FM-Körper (1:1), unten obertonreicher als oben, leiser Glockenanteil der Zinke (1:14),
    asymmetrischer Tonabnehmer (gerade Obertöne, Bark bei hartem Anschlag), Hammerklopfen."""
    f = hz(midi)
    n = int(dauer * SR)
    t = np.arange(n) / SR
    tief = (261.6 / f) ** 0.95
    index = 0.6 * tief * (0.6 + 0.5 * staerke) + 0.5 * staerke * tief * np.exp(-t / 0.3)
    koerper = np.sin(2 * np.pi * f * t + index * np.sin(2 * np.pi * f * t))
    glocke = np.sin(2 * np.pi * f * t + 1.2 * np.exp(-t / 0.015) * np.sin(2 * np.pi * 14 * f * t))
    x = koerper + 0.06 * staerke * (glocke - koerper) * np.exp(-t / 0.06)
    k = 0.8 + 1.2 * staerke
    x = (np.tanh(k * (x + 0.3)) - np.tanh(k * 0.3)) / k
    x *= huelle(n, 0.0015, 0.1, 0.1, rhodes_tau(midi))
    hammer = tiefpass(np.random.default_rng(midi).standard_normal(n), 700) * np.exp(-t / 0.006) * 0.05 * staerke
    return tiefpass(x + hammer, min(8000, 1800 + f * 6))


def wurlitzer_tau(midi):
    # Bis C5 wie in der Hörprobe; darüber nicht kürzer als 0,25 s, sonst bliebe ganz oben nur ein Klick.
    return max(0.25, 1.8 * (261.6 / hz(midi)) ** 0.7 * (1 if midi <= 64 else 0.5 ** ((midi - 64) / 4)))


def wurlitzer(midi, dauer, staerke=STAERKE):
    """Zungen-E-Piano: fast sinusförmige Zunge, elektrostatischer Tonabnehmer als harte Kennlinie (näselnd, bellt bei
    hartem Anschlag), Resonanz des eingebauten Lautsprechers um 1 kHz und ein kurzer Klick. Oben schnell ausklingend."""
    f = hz(midi)
    n = int(dauer * SR)
    t = np.arange(n) / SR
    zunge = np.sin(2 * np.pi * f * t) + 0.15 * np.sin(2 * np.pi * 2 * f * t + 0.6)
    antrieb = (1.2 + 2.4 * staerke) * (261.6 / f) ** 0.8 * (1 + 1.6 * np.exp(-t / 0.15))
    x = np.tanh(antrieb * zunge + 0.3) - np.tanh(0.3)
    x = 0.5 * x + 2.0 * bandpass(x, 700, 1800)
    x *= huelle(n, 0.002, 0.06, 0.2, wurlitzer_tau(midi))
    klick = bandpass(np.random.default_rng(midi + 99).standard_normal(n), 1500, 5000) * np.exp(-t / 0.003) * 0.15 * staerke
    return tiefpass(x + klick, 6500)


# Tonumfang der Vorbilder: Zinken-E-Piano mit 73 Tasten (E1–E7), Zungen-E-Piano mit 64 Tasten (A1–C7).
INSTRUMENTE = {
    "tine": (rhodes, rhodes_tau, range(28, 101, 3)),
    "reed": (wurlitzer, wurlitzer_tau, range(33, 97, 3)),
}


def main():
    for name, (erzeuger, tau, toene) in INSTRUMENTE.items():
        ordner = ZIEL / name
        ordner.mkdir(parents=True, exist_ok=True)
        for midi in toene:
            # Lang genug, bis der Ton unter −60 dB fällt (≈ 7 Zeitkonstanten), höchstens 8 s.
            dauer = min(8.0, max(1.5, 7 * tau(midi)))
            x = erzeuger(midi, dauer)
            x *= 0.5 / np.abs(x).max()
            sf.write(ordner / f"{midi}.wav", x.astype(np.float32), SR, subtype="FLOAT")
        print(name, len(toene), "Töne")


if __name__ == "__main__":
    main()
