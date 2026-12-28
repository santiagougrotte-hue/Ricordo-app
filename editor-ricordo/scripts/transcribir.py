"""Paso 2. Transcribe en la compu, con el tiempo de cada palabra.

  python scripts/transcribir.py trabajo/IMG_1234/prep.mkv [--modelo medium]

Guarda junto al video:
  transcripcion.json  palabras con inicio, fin y confianza; frases; pausas entre palabras
  transcripcion.txt   la misma transcripción para leer, con tiempos y pausas marcadas

El modelo se baja la primera vez (small ~0,5 GB, medium ~1,5 GB, large-v3 ~3 GB).
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

from comun import PROHIBIDAS, VOCABULARIO, escribir_json, mmss, probar


def cargar_modelo(nombre: str):
    from faster_whisper import WhisperModel

    try:
        return WhisperModel(nombre, device="cuda", compute_type="float16"), "placa de video"
    except Exception:  # sin NVIDIA o sin CUDA
        return WhisperModel(nombre, device="cpu", compute_type="int8"), "procesador"


def audio_16k(video: Path):
    """Lee el audio con FFmpeg (mono, 16 kHz) para no depender de PyAV."""
    import subprocess

    import numpy as np

    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-ac", "1", "-ar", "16000",
                        "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32)


def transcribir(video: Path, modelo_nombre: str, salida: Path | None = None) -> dict:
    modelo, donde = cargar_modelo(modelo_nombre)
    t0 = time.time()
    segmentos, info = modelo.transcribe(
        audio_16k(video), language="es", word_timestamps=True, vad_filter=False,
        initial_prompt=VOCABULARIO, condition_on_previous_text=False,
    )
    palabras, frases = [], []
    for s in segmentos:
        frases.append({"inicio": round(s.start, 3), "fin": round(s.end, 3), "texto": s.text.strip()})
        for w in s.words or []:
            palabras.append({"palabra": w.word.strip(), "inicio": round(w.start, 3),
                             "fin": round(w.end, 3), "prob": round(w.probability, 3)})
    tardo = time.time() - t0
    dur = probar(video)["duracion"]

    pausas = []
    for a, b in zip(palabras, palabras[1:]):
        hueco = b["inicio"] - a["fin"]
        if hueco >= 0.25:
            pausas.append({"desde": a["fin"], "hasta": b["inicio"], "dura": round(hueco, 2),
                           "despues_de": a["palabra"]})

    texto = " ".join(p["palabra"] for p in palabras).lower()
    avisos = [f'Dice "{x}" en cámara: avisar a Santi antes de exportar.' for x in PROHIBIDAS if x in texto]

    datos = {"video": str(video), "modelo": modelo_nombre, "donde": donde,
             "segundos_video": round(dur, 2), "segundos_proceso": round(tardo, 1),
             "palabras": palabras, "frases": frases, "pausas": pausas, "avisos": avisos}
    destino = salida or video.parent / "transcripcion.json"
    escribir_json(destino, datos)

    # versión legible
    lineas = [f"# {video.name}  ({mmss(dur)})  modelo {modelo_nombre} en {donde}, tardó {tardo:.0f} s", ""]
    for f in frases:
        lineas.append(f"[{mmss(f['inicio'])} - {mmss(f['fin'])}] {f['texto']}")
    lineas += ["", "## Pausas de 0,25 s o más"]
    lineas += [f"{mmss(p['desde'])}  {p['dura']:.2f} s  (después de \"{p['despues_de']}\")" for p in pausas]
    dudosas = [p for p in palabras if p["prob"] < 0.5]
    if dudosas:
        lineas += ["", "## Palabras con baja confianza (revisar)"]
        lineas += [f"{mmss(p['inicio'])}  {p['palabra']}  ({p['prob']:.2f})" for p in dudosas]
    if avisos:
        lineas += ["", "## AVISOS"] + avisos
    destino.with_suffix(".txt").write_text("\n".join(lineas), encoding="utf-8")

    print(f"{destino}\n  {len(palabras)} palabras, {len(pausas)} pausas. "
          f"Tardó {tardo:.0f} s para {dur:.0f} s de video ({tardo / max(dur, 1):.1f}x) en {donde}.")
    for av in avisos:
        print("  AVISO:", av)
    return datos


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video", type=Path)
    ap.add_argument("--modelo", default="medium", help="small, medium o large-v3")
    ap.add_argument("--salida", type=Path)
    a = ap.parse_args()
    transcribir(a.video, a.modelo, a.salida)


if __name__ == "__main__":
    main()
