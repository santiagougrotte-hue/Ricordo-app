"""Paso 6. Arma el video desde trabajo/<video>/edicion.json.

  python scripts/armar.py trabajo/IMG_1234/edicion.json

Formato de edicion.json (rutas relativas a la carpeta del proyecto):
{
  "video": "IMG_1234",
  "tipo": "hablado",                      # o "producto": cambia la duración esperada
  "fuente": "trabajo/IMG_1234/prep.mkv",
  "salida": "listos/2027-01-08 lasaña.mp4",
  "encuadre": {"centro": [0.5, 0.55], "zoom": 1.0},   # por defecto para todos los tramos
  "tramos": [
    {"inicio": 1.32, "fin": 4.90, "motivo": "arranque: 'esta es la lasaña...'"},
    {"inicio": 9.10, "fin": 13.4, "motivo": "segunda toma, más natural", "zoom": 1.08}
  ]
}

Cada tramo lleva un micro fundido de audio de 15 ms en cada punta para que no haga "clic",
y el último baja en 0,25 s ("fundido_final" en edicion.json para cambiarlo).
El volumen final queda cerca de -14 LUFS (medido en dos pasadas). Sale en H.264 + AAC.
Antes de armar revisa que ningún corte caiga en medio de una palabra.
"""
from __future__ import annotations

import argparse
import json
import re
import tempfile
from pathlib import Path

from comun import (ALTO, ANCHO, FPS, RAIZ, chequear_ffmpeg, correr, leer_json, mmss, probar)

FUNDIDO = 0.015
FUNDIDO_FINAL = 0.25  # que el final no corte seco (y que el loop no haga "clic")
MARGEN_PALABRA = 0.02


def ruta(p: str) -> Path:
    q = Path(p)
    return q if q.is_absolute() else RAIZ / q


def validar(ed: dict, dur_fuente: float, transcripcion: Path) -> list[str]:
    errores = []
    palabras = leer_json(transcripcion)["palabras"] if transcripcion.exists() else []
    for i, t in enumerate(ed["tramos"], 1):
        if not 0 <= t["inicio"] < t["fin"] <= dur_fuente + 0.01:
            errores.append(f"Tramo {i}: tiempos fuera del video ({t['inicio']}-{t['fin']}, dura {dur_fuente:.2f}).")
        if not t.get("motivo"):
            errores.append(f"Tramo {i}: falta el motivo.")
        z = t.get("zoom", ed.get("encuadre", {}).get("zoom", 1.0))
        if not 1.0 <= z <= 1.15:
            errores.append(f"Tramo {i}: zoom {z} fuera de 1.00-1.15.")
        if t.get("forzar"):
            continue
        for borde in (t["inicio"], t["fin"]):
            for w in palabras:
                if w["inicio"] + MARGEN_PALABRA < borde < w["fin"] - MARGEN_PALABRA:
                    errores.append(f"Tramo {i}: el corte en {mmss(borde)} cae dentro de "
                                   f"\"{w['palabra']}\" ({w['inicio']:.2f}-{w['fin']:.2f}).")
    if not palabras:
        print("  Aviso: no hay transcripcion.json, no pude revisar cortes en medio de palabras.")
    return errores


def recorte(z: float, cx: float, cy: float) -> str:
    """Recorte 9:16 con zoom, centrado en (cx, cy) sin salirse del cuadro."""
    w = f"min(iw\\,ih*9/16)/{z}"
    return (f"crop=w='{w}':h='{w}*16/9':"
            f"x='max(0\\,min(iw-ow\\,{cx}*iw-ow/2))':y='max(0\\,min(ih-oh\\,{cy}*ih-oh/2))',"
            f"scale={ANCHO}:{ALTO}:flags=lanczos,setsar=1")


def armar(edicion: Path) -> Path:
    ed = leer_json(edicion)
    fuente = ruta(ed["fuente"])
    info = probar(fuente)
    errores = validar(ed, info["duracion"], fuente.parent / "transcripcion.json")
    if errores:
        raise SystemExit("No armo el video:\n  - " + "\n  - ".join(errores))

    base = ed.get("encuadre", {})
    partes, etiquetas = [], []
    total_cuadros = 0
    for i, t in enumerate(ed["tramos"]):
        z = t.get("zoom", base.get("zoom", 1.0))
        cx, cy = t.get("centro", base.get("centro", [0.5, 0.5]))
        # Inicio y fin en un cuadro exacto: si no, cada corte corre el video unos ms respecto del audio.
        c_ini, c_fin = round(t["inicio"] * FPS), round(t["fin"] * FPS)
        ini, fin = c_ini / FPS, c_fin / FPS
        dur = fin - ini
        total_cuadros += c_fin - c_ini
        f_out = ed.get("fundido_final", FUNDIDO_FINAL) if i == len(ed["tramos"]) - 1 else FUNDIDO
        f_out = min(max(f_out, FUNDIDO), dur / 2)
        partes.append(f"[0:v]trim=start_frame={c_ini}:end_frame={c_fin},setpts=PTS-STARTPTS,"
                      f"{recorte(z, cx, cy)},fps={FPS}[v{i}]")
        if info["tiene_audio"]:
            partes.append(f"[0:a]atrim=start_sample={round(ini * 48000)}:end_sample={round(fin * 48000)},asetpts=PTS-STARTPTS,"
                          f"afade=t=in:d={FUNDIDO},afade=t=out:st={max(dur - f_out, 0):.3f}:d={f_out:.3f}[a{i}]")
            etiquetas.append(f"[v{i}][a{i}]")
        else:
            etiquetas.append(f"[v{i}]")
    n = len(ed["tramos"])
    partes.append("".join(etiquetas) + f"concat=n={n}:v=1:a={1 if info['tiene_audio'] else 0}"
                  + ("[v][a]" if info["tiene_audio"] else "[v]"))

    salida = ruta(ed["salida"])
    salida.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        script = Path(tmp) / "grafo.txt"
        script.write_text(";\n".join(partes), encoding="utf-8")
        intermedio = Path(tmp) / "armado.mkv"
        cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(fuente), "-filter_complex_script", str(script),
               "-map", "[v]", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p",
               "-profile:v", "high", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]
        if info["tiene_audio"]:
            cmd += ["-map", "[a]", "-c:a", "pcm_s16le"]
        correr(cmd + [str(intermedio)])

        final = ["ffmpeg", "-v", "error", "-y", "-i", str(intermedio), "-c:v", "copy"]
        if info["tiene_audio"]:
            medida = correr(["ffmpeg", "-hide_banner", "-i", str(intermedio), "-af",
                             "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"])
            m = json.loads(re.findall(r"\{[^{}]+\}", medida.stderr)[-1])
            ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
                  f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:"
                  f"offset={m['target_offset']}:linear=true,aresample=48000")
            final += ["-af", ln, "-c:a", "aac", "-b:a", "192k"]
        # Mismo largo exacto para audio y video (el AAC si no agrega relleno al final).
        correr(final + ["-t", f"{total_cuadros / FPS:.4f}", "-movflags", "+faststart", str(salida)])

    dur = total_cuadros / FPS
    print(f"{salida}\n  {n} tramos, {dur:.1f} s.")
    return salida


def main() -> None:
    chequear_ffmpeg()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("edicion", type=Path)
    armar(ap.parse_args().edicion)


if __name__ == "__main__":
    main()
