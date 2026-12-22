"""Paso 7. Control técnico del video terminado, antes de avisarle a Santi.

  python scripts/controlar.py trabajo/IMG_1234/edicion.json [--retranscribir] [--modelo medium]

Revisa y guarda en trabajo/<video>/control.json:
  - duración esperada y duración objetivo (30-45 s hablado, 7-15 s producto)
  - audio y video sincronizados al final
  - cuadros negros
  - volumen cerca de -14 LUFS y picos por debajo de -1 dB
  - cortes en medio de palabras y palabras prohibidas en lo que queda
  - con --retranscribir: transcribe el final y lo compara palabra por palabra con lo esperado
Además genera las imágenes que el revisor tiene que abrir (hoja, cortes, celular).
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

from comun import TRABAJO, PROHIBIDAS, chequear_ffmpeg, correr, escribir_json, leer_json, mmss, probar
from armar import ruta, validar

AQUI = Path(__file__).resolve().parent


def normal(w: str) -> str:
    w = unicodedata.normalize("NFKD", w.lower())
    return re.sub(r"[^a-z0-9ñ]", "", "".join(c for c in w if not unicodedata.combining(c)))


def palabras_esperadas(ed: dict, palabras: list[dict]) -> list[str]:
    salida = []
    for t in ed["tramos"]:
        salida += [w["palabra"] for w in palabras
                   if w["inicio"] >= t["inicio"] - 0.02 and w["fin"] <= t["fin"] + 0.02]
    return salida


def controlar(edicion: Path, retranscribir: bool, modelo: str) -> dict:
    ed = leer_json(edicion)
    final = ruta(ed["salida"])
    fuente = ruta(ed["fuente"])
    rep = {"video": str(final), "problemas": [], "avisos": [], "ok": [], "no_revisado": [], "imagenes": []}
    if not final.exists():
        rep["problemas"].append("No existe el video final.")
        return rep
    info = probar(final)

    # duración
    esperada = sum(t["fin"] - t["inicio"] for t in ed["tramos"])
    (rep["ok"] if abs(info["duracion"] - esperada) < 0.15 else rep["problemas"]).append(
        f"Duración {info['duracion']:.2f} s (esperada {esperada:.2f} s).")
    lo, hi = (30, 45) if ed.get("tipo", "hablado") == "hablado" else (7, 15)
    if not lo <= info["duracion"] <= hi:
        rep["avisos"].append(f"Dura {info['duracion']:.1f} s; para '{ed.get('tipo', 'hablado')}' se busca {lo}-{hi} s.")

    # sincronía al final
    if info["tiene_audio"]:
        d = abs(info["dur_video"] - info["dur_audio"])
        (rep["ok"] if d <= 0.05 else rep["problemas"]).append(f"Audio y video terminan con {d * 1000:.0f} ms de diferencia.")
    else:
        rep["avisos"].append("El video no tiene audio.")

    # negros
    r = correr(["ffmpeg", "-hide_banner", "-i", str(final), "-vf", "blackdetect=d=0.08:pix_th=0.10",
                "-an", "-f", "null", "-"], verificar=False)
    negros = re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", r.stderr)
    if negros:
        rep["problemas"].append("Cuadros negros en: " + ", ".join(f"{mmss(float(a))}-{mmss(float(b))}" for a, b in negros))
    else:
        rep["ok"].append("Sin cuadros negros.")

    # volumen
    if info["tiene_audio"]:
        r = correr(["ffmpeg", "-hide_banner", "-i", str(final), "-af", "loudnorm=print_format=json",
                    "-f", "null", "-"], verificar=False)
        m = json.loads(re.findall(r"\{[^{}]+\}", r.stderr)[-1])
        i_, tp = float(m["input_i"]), float(m["input_tp"])
        (rep["ok"] if abs(i_ + 14) <= 1.0 else rep["problemas"]).append(f"Volumen {i_:.1f} LUFS (objetivo -14).")
        (rep["ok"] if tp <= -1.0 else rep["problemas"]).append(f"Pico {tp:.1f} dBTP (máximo -1).")

    # cortes en palabras y palabras prohibidas
    trans = fuente.parent / "transcripcion.json"
    if trans.exists():
        errores = validar(ed, probar(fuente)["duracion"], trans)
        if errores:
            rep["problemas"] += errores
        else:
            rep["ok"].append("Ningún corte cae dentro de una palabra.")
        esperadas = palabras_esperadas(ed, leer_json(trans)["palabras"])
        texto = " ".join(esperadas).lower()
        for x in PROHIBIDAS:
            if x in texto:
                rep["avisos"].append(f'En el video dice "{x}". Avisar a Santi antes de exportar.')
    else:
        esperadas = []
        rep["no_revisado"].append("Cortes dentro de palabras y palabras prohibidas (no hay transcripción de la fuente).")

    # retranscribir y comparar
    if retranscribir and esperadas:
        sys.path.insert(0, str(AQUI))
        from transcribir import transcribir

        nuevo = transcribir(final, modelo, TRABAJO / ed["video"] / "transcripcion_final.json")
        dichas = [w["palabra"] for w in nuevo["palabras"]]
        a, b = [normal(w) for w in esperadas], [normal(w) for w in dichas]
        difs = []
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_opcodes():
            if op != "equal":
                difs.append(f"{op}: esperado '{' '.join(esperadas[i1:i2])}' / se oye '{' '.join(dichas[j1:j2])}'")
        if difs:
            rep["avisos"].append("La retranscripción difiere (puede ser error de Whisper: revisar con la lupa): "
                                 + " | ".join(difs[:12]))
        else:
            rep["ok"].append("La retranscripción coincide palabra por palabra.")
    elif retranscribir:
        rep["no_revisado"].append("Retranscripción (falta la transcripción de la fuente para comparar).")
    else:
        rep["no_revisado"].append("Retranscripción del final (correr con --retranscribir).")

    # imágenes para el revisor
    bordes, acum = [], 0.0
    for t in ed["tramos"][:-1]:
        acum += t["fin"] - t["inicio"]
        bordes.append(round(acum, 3))
    mirar = [sys.executable, str(AQUI / "mirar.py")]
    carpeta = TRABAJO / ed["video"] / "control"
    pedidos = [("hoja", []), ("celular", ["--t", "0", *[str(b + 0.1) for b in bordes[:3]], str(max(info["duracion"] - 0.1, 0))])]
    if bordes:
        pedidos.append(("cortes", ["--tiempos", *map(str, bordes)]))
    for tipo, extra in pedidos:
        destino = carpeta / f"{tipo}.jpg"
        r = subprocess.run(mirar + [tipo, str(final), "--salida", str(destino), *extra], capture_output=True, text=True)
        if r.returncode == 0:
            rep["imagenes"].append(str(destino))
        else:
            rep["no_revisado"].append(f"No pude generar la vista '{tipo}': {r.stderr.strip()[-300:]}")

    escribir_json(carpeta.parent / "control.json", rep)
    return rep


def main() -> None:
    chequear_ffmpeg()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("edicion", type=Path)
    ap.add_argument("--retranscribir", action="store_true")
    ap.add_argument("--modelo", default="medium")
    a = ap.parse_args()
    rep = controlar(a.edicion, a.retranscribir, a.modelo)
    for clave, titulo in (("problemas", "PROBLEMAS"), ("avisos", "Avisos"), ("ok", "Bien"),
                          ("no_revisado", "No revisado"), ("imagenes", "Abrir estas imágenes")):
        if rep[clave]:
            print(f"\n{titulo}:")
            for x in rep[clave]:
                print("  -", x)
    sys.exit(1 if rep["problemas"] else 0)


if __name__ == "__main__":
    main()
