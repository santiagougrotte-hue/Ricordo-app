"""Paso 1. Convierte cada crudo a una copia de trabajo pareja. El original no se toca.

  python scripts/preparar.py crudos/2027-01-08            (todos los videos del día)
  python scripts/preparar.py crudos/2027-01-08/IMG_1234.MOV

Por qué: los celulares graban con cuadros por segundo variables y a veces en HDR.
Eso desincroniza el audio o lava los colores. La copia queda en
trabajo/<video>/prep.mkv: 30 cuadros por segundo constantes, color normal (BT.709),
rotación aplicada y audio sin comprimir a 48 kHz.

- Si el crudo es vertical 9:16, queda en 1080x1920.
- Si no, se escala a 1920 de alto sin recortar: el encuadre lo decide armar.py con la cara.
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

from comun import (ALTO, ANCHO, FPS, carpeta_trabajo, chequear_ffmpeg, correr, escribir_json,
                   filtro_sdr, probar, tiene_zscale)

EXTENSIONES = {".mov", ".mp4", ".m4v", ".mkv"}


def preparar(crudo: Path) -> Path:
    info = probar(crudo)
    destino = carpeta_trabajo(crudo.stem) / "prep.mkv"
    filtros = []
    if info["hdr"]:
        if tiene_zscale():
            filtros.append(filtro_sdr())
        else:
            print("  Aviso: es HDR y tu FFmpeg no tiene zscale: los colores pueden verse lavados.")
    vertical_916 = abs(info["ancho"] / max(info["alto"], 1) - 9 / 16) < 0.01
    filtros.append(f"scale={ANCHO}:{ALTO}:flags=lanczos" if vertical_916
                   else f"scale=-2:{ALTO}:flags=lanczos")
    filtros += [f"fps={FPS}", "setsar=1", "format=yuv420p"]

    cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(crudo), "-map", "0:v:0"]
    if info["tiene_audio"]:
        cmd += ["-map", "0:a:0"]
    cmd += ["-vf", ",".join(filtros), "-fps_mode", "cfr",
            "-c:v", "libx264", "-preset", "fast", "-crf", "16",
            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]
    if info["tiene_audio"]:
        cmd += ["-af", "aresample=48000:async=1:first_pts=0", "-c:a", "pcm_s16le", "-ac", "2"]
    cmd.append(str(destino))

    t0 = time.time()
    correr(cmd)
    final = probar(destino)
    escribir_json(destino.parent / "prep.json", {"crudo": str(crudo), "original": info, "preparado": final})
    desfase = abs(final["dur_video"] - final["dur_audio"]) if final["tiene_audio"] else 0
    print(f"  {crudo.name}: {info['ancho']}x{info['alto']}"
          f"{' HDR' if info['hdr'] else ''}, {info['fps_promedio']:.2f} fps -> "
          f"{final['ancho']}x{final['alto']} {FPS} fps  ({time.time() - t0:.0f} s)"
          + (f"  AVISO: audio y video difieren {desfase:.2f} s" if desfase > 0.1 else ""))
    return destino


def main() -> None:
    chequear_ffmpeg()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ruta", type=Path, help="un crudo o una carpeta de crudos/AAAA-MM-DD")
    a = ap.parse_args()
    crudos = ([a.ruta] if a.ruta.is_file()
              else sorted(p for p in a.ruta.iterdir() if p.suffix.lower() in EXTENSIONES))
    if not crudos:
        raise SystemExit(f"No encontré videos en {a.ruta}")
    for c in crudos:
        preparar(c)


if __name__ == "__main__":
    main()
