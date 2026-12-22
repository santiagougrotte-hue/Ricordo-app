"""Encuentra la cara de Santi en el video para decidir el encuadre.

  python scripts/encuadre.py trabajo/IMG_1234/prep.mkv [--cada 0.5]

Guarda trabajo/<video>/caras.json con la posición de la cara cada medio segundo
(en proporción del cuadro: 0 = izquierda/arriba, 1 = derecha/abajo) y un resumen
con el centro sugerido para el recorte 9:16. Si no encuentra cara en un momento,
lo marca: puede ser una toma de producto o que Santi esté de costado.
"""
from __future__ import annotations

import argparse
import statistics
from pathlib import Path

from comun import escribir_json


def analizar(video: Path, cada: float) -> dict:
    import cv2

    detector = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    paso = max(1, int(round(fps * cada)))
    muestras = []
    for i in range(0, total, paso):
        cap.set(cv2.CAP_PROP_POS_FRAMES, i)
        ok, img = cap.read()
        if not ok:
            break
        alto, ancho = img.shape[:2]
        chica = cv2.resize(img, (ancho // 3, alto // 3))
        gris = cv2.equalizeHist(cv2.cvtColor(chica, cv2.COLOR_BGR2GRAY))
        # Estricto a propósito: una cara que habla a cámara ocupa al menos ~12% del ancho.
        # Mejor perder una cara que confundir un táper con una cara.
        caras = detector.detectMultiScale(gris, scaleFactor=1.08, minNeighbors=12,
                                          minSize=(int(chica.shape[1] * 0.12),) * 2)
        t = round(i / fps, 2)
        if len(caras):
            x, y, w, h = max(caras, key=lambda c: c[2] * c[3])
            cw, ch = chica.shape[1], chica.shape[0]
            muestras.append({"t": t, "cx": round((x + w / 2) / cw, 3), "cy": round((y + h / 2) / ch, 3),
                             "ancho": round(w / cw, 3)})
        else:
            muestras.append({"t": t, "cx": None})
    cap.release()

    # Una detección suelta (sin otra cerca en el tiempo y en el lugar) suele ser falsa.
    for i, m in enumerate(muestras):
        if m["cx"] is None:
            continue
        vecinos = [v for v in muestras[max(0, i - 2):i + 3] if v is not m and v["cx"] is not None
                   and abs(v["cx"] - m["cx"]) < 0.12 and abs(v["cy"] - m["cy"]) < 0.12]
        if not vecinos:
            muestras[i] = {"t": m["t"], "cx": None, "descartada": True}
    con_cara = [m for m in muestras if m["cx"] is not None]
    resumen = {"muestras": len(muestras), "con_cara": len(con_cara)}
    if con_cara:
        cx = float(statistics.median(m["cx"] for m in con_cara))
        cy = float(statistics.median(m["cy"] for m in con_cara))
        resumen.update({
            "centro_cara": [round(cx, 3), round(cy, 3)],
            # Regla de tercios: los ojos un poco arriba del centro -> centro del recorte algo más abajo.
            "centro_sugerido": [round(cx, 3), round(min(max(cy + 0.08, 0.3), 0.7), 3)],
            "tamano_cara": round(float(statistics.median(m["ancho"] for m in con_cara)), 3),
            "se_mueve": round(statistics.pstdev([m["cx"] for m in con_cara]), 3),
        })
    huecos, inicio = [], None
    for m in muestras:
        if m["cx"] is None and inicio is None:
            inicio = m["t"]
        if m["cx"] is not None and inicio is not None:
            huecos.append([inicio, m["t"]])
            inicio = None
    if inicio is not None:
        huecos.append([inicio, muestras[-1]["t"]])
    resumen["sin_cara"] = huecos
    return {"resumen": resumen, "muestras": muestras}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video", type=Path)
    ap.add_argument("--cada", type=float, default=0.5)
    a = ap.parse_args()
    datos = analizar(a.video, a.cada)
    destino = a.video.parent / "caras.json"
    escribir_json(destino, datos)
    r = datos["resumen"]
    print(destino)
    print(f"  Cara en {r['con_cara']} de {r['muestras']} muestras."
          + (f" Centro sugerido {r['centro_sugerido']}, tamaño {r['tamano_cara']}." if r.get("centro_sugerido") else "")
          + (f" Sin cara en: {r['sin_cara']}" if r["sin_cara"] else ""))


if __name__ == "__main__":
    main()
