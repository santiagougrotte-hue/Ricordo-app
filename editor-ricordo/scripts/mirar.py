"""Los ojos y los oídos del editor.

Genera imágenes para que Claude pueda "ver" un video antes de decidir:

  python scripts/mirar.py hoja    VIDEO [--cada 1] [--columnas 6]
  python scripts/mirar.py lupa    VIDEO --t 12.4 [--cuadros 8]
  python scripts/mirar.py cortes  VIDEO [--tiempos 3.2 7.9 ...]
  python scripts/mirar.py celular VIDEO [--t 0 5 10]
  python scripts/mirar.py onda    VIDEO [--palabras trabajo/x/transcripcion.json] [--desde 12 --hasta 16]

Cada comando guarda un JPG en trabajo/mirar/ (o donde diga --salida) e imprime
la ruta. Funciona en Windows, macOS y Linux. Necesita FFmpeg en el PATH y Pillow.
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent.parent
SALIDA_POR_DEFECTO = RAIZ / "trabajo" / "mirar"

# Zonas que tapan los botones, en un cuadro de 1080x1920 (aprox., 2026).
ZONAS = {
    "Instagram": {"arriba": 220, "abajo": 420, "derecha": 140, "color": (255, 60, 60)},
    "TikTok": {"arriba": 160, "abajo": 480, "derecha": 160, "color": (60, 200, 255)},
}


# ---------------------------------------------------------------- utilidades
def fuente(tam: int) -> ImageFont.ImageFont:
    for ruta in (
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ):
        if Path(ruta).exists():
            return ImageFont.truetype(ruta, tam)
    return ImageFont.load_default(size=tam)


def correr(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, check=False)


def info(video: Path) -> dict:
    r = correr([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,color_transfer:format=duration",
        "-of", "json", str(video),
    ])
    d = json.loads(r.stdout or "{}")
    s = (d.get("streams") or [{}])[0]
    return {
        "duracion": float(d.get("format", {}).get("duration", 0) or 0),
        "hdr": s.get("color_transfer") in ("arib-std-b67", "smpte2084"),
    }


def filtro_color(video: Path) -> str:
    """Pasa HDR (iPhone) a color normal para que las imágenes no se vean lavadas."""
    if not info(video)["hdr"]:
        return ""
    return ("zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,"
            "tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,")


def cuadro(video: Path, t: float, ancho: int) -> Image.Image:
    """Un fotograma en el segundo t (respeta la rotación del celular)."""
    t = max(0.0, t)
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "f.png"
        cmd = ["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", str(video),
               "-frames:v", "1", "-vf", f"{filtro_color(video)}scale={ancho}:-2", str(out)]
        r = correr(cmd)
        if not out.exists() and filtro_color(video):  # FFmpeg sin zscale
            cmd[cmd.index("-vf") + 1] = f"scale={ancho}:-2"
            r = correr(cmd)
        if not out.exists():
            raise RuntimeError(f"No pude sacar el cuadro {t:.2f}s: {r.stderr.strip()}")
        return Image.open(out).convert("RGB")


def etiqueta(img: Image.Image, texto: str, tam: int = 20) -> None:
    d = ImageDraw.Draw(img)
    f = fuente(tam)
    x0, y0, x1, y1 = d.textbbox((6, 4), texto, font=f)
    d.rectangle((x0 - 4, y0 - 3, x1 + 4, y1 + 3), fill=(0, 0, 0))
    d.text((6, 4), texto, fill=(255, 230, 0), font=f)


def mmss(t: float) -> str:
    return f"{int(t // 60)}:{t % 60:05.2f}"


def grilla(imgs: list[Image.Image], columnas: int, fondo=(20, 20, 20), sep=4) -> Image.Image:
    w, h = imgs[0].size
    filas = math.ceil(len(imgs) / columnas)
    hoja = Image.new("RGB", (columnas * w + (columnas + 1) * sep, filas * h + (filas + 1) * sep), fondo)
    for i, im in enumerate(imgs):
        f, c = divmod(i, columnas)
        hoja.paste(im, (sep + c * (w + sep), sep + f * (h + sep)))
    return hoja


def guardar(img: Image.Image, video: Path, tipo: str, salida: Path | None) -> Path:
    nombre = video.parent.name if video.stem == "prep" else video.stem
    destino = salida or SALIDA_POR_DEFECTO / f"{nombre}_{tipo}.jpg"
    destino.parent.mkdir(parents=True, exist_ok=True)
    img.save(destino, quality=88)
    print(destino)
    return destino


# ---------------------------------------------------------------- comandos
def hoja(video: Path, cada: float, columnas: int, salida: Path | None) -> Path:
    dur = info(video)["duracion"]
    tiempos = [i * cada for i in range(int(dur / cada) + 1) if i * cada < dur]
    imgs = []
    for t in tiempos:
        im = cuadro(video, t, 220)
        etiqueta(im, mmss(t), 18)
        imgs.append(im)
    return guardar(grilla(imgs, columnas), video, "hoja", salida)


def lupa(video: Path, t: float, n: int, salida: Path | None) -> Path:
    paso = 1 / 30
    # Sin cuadros antes del 0 ni después del último (antes daba "-1:60" o se caía al final).
    ultimo = info(video)["duracion"] - 2.5 * paso  # la duración incluye el audio, que a veces sigue un poco
    t = min(max(t, (n // 2) * paso), max(ultimo - (n - 1 - n // 2) * paso, 0))
    imgs = []
    for i in range(n):
        ti = min(max(t + (i - n // 2) * paso, 0), ultimo)
        im = cuadro(video, ti, 300)
        etiqueta(im, f"{mmss(ti)}  ({i - n // 2:+d})", 18)
        imgs.append(im)
    return guardar(grilla(imgs, min(n, 4)), video, f"lupa_{t:.2f}", salida)


def detectar_cortes(video: Path, umbral: float = 0.3) -> list[float]:
    r = correr(["ffmpeg", "-v", "info", "-i", str(video), "-an", "-vf",
                f"select='gt(scene,{umbral})',showinfo", "-f", "null", "-"])
    tiempos = []
    for linea in r.stderr.splitlines():
        if "pts_time:" in linea:
            tiempos.append(float(linea.split("pts_time:")[1].split()[0]))
    return tiempos


def cortes(video: Path, tiempos: list[float] | None, salida: Path | None) -> Path:
    tiempos = tiempos or detectar_cortes(video)
    if not tiempos:
        raise SystemExit("No encontré cortes. Pasalos con --tiempos.")
    pares = []
    for t in tiempos:
        antes, despues = cuadro(video, t - 1 / 30, 240), cuadro(video, t + 1 / 30, 240)
        etiqueta(antes, f"antes {mmss(t)}", 16)
        etiqueta(despues, "después", 16)
        par = Image.new("RGB", (antes.width * 2 + 4, antes.height), (255, 230, 0))
        par.paste(antes, (0, 0))
        par.paste(despues, (antes.width + 4, 0))
        pares.append(par)
    return guardar(grilla(pares, 3, sep=10), video, "cortes", salida)


def celular(video: Path, tiempos: list[float] | None, salida: Path | None) -> Path:
    dur = info(video)["duracion"]
    tiempos = tiempos or [0.0, dur * 0.33, dur * 0.66, max(0.0, dur - 0.1)]
    vistas = []
    for t in tiempos:
        im = cuadro(video, t, 540).convert("RGBA")
        esc = im.width / 1080
        capa = Image.new("RGBA", im.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(capa)
        for relleno in (True, False):  # primero los rellenos, después todos los bordes encima
            for z in ZONAS.values():
                c = z["color"]
                cajas = ((0, 0, im.width, z["arriba"] * esc),
                         (0, im.height - z["abajo"] * esc, im.width, im.height),
                         (im.width - z["derecha"] * esc, 0, im.width, im.height))
                for caja in cajas:
                    if relleno:
                        d.rectangle(caja, fill=c + (35,))
                    else:
                        d.rectangle(caja, outline=c + (255,), width=3)
        im = Image.alpha_composite(im, capa).convert("RGB")
        etiqueta(im, f"{mmss(t)}  rojo=IG  celeste=TikTok", 16)
        vistas.append(im)
    return guardar(grilla(vistas, len(vistas), sep=8), video, "celular", salida)


def onda(video: Path, palabras: Path | None, salida: Path | None,
         desde: float = 0.0, hasta: float | None = None) -> Path:
    import numpy as np

    sr = 16000
    rango = ["-ss", f"{desde:.3f}"] + (["-t", f"{hasta - desde:.3f}"] if hasta else [])
    r = subprocess.run(["ffmpeg", "-v", "error", *rango, "-i", str(video), "-ac", "1", "-ar", str(sr),
                        "-f", "s16le", "-"], capture_output=True, check=False)
    if not r.stdout:
        raise SystemExit("El video no tiene audio.")
    x = np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32) / 32768
    dur = len(x) / sr
    ventana = int(sr * 0.02)
    n = len(x) // ventana
    rms = np.sqrt((x[: n * ventana].reshape(n, ventana) ** 2).mean(axis=1) + 1e-12)
    db = 20 * np.log10(rms)

    ancho = max(1200, int(dur * (60 if dur > 20 else 200)))
    alto_onda, alto_txt = 260, 130
    img = Image.new("RGB", (ancho, alto_onda + alto_txt), (18, 18, 18))
    d = ImageDraw.Draw(img)
    f = fuente(14)
    piso = -60.0

    def y(v: float) -> float:
        return alto_onda - (max(v, piso) - piso) / -piso * (alto_onda - 20)

    for ref, nombre in ((-14, "-14"), (-35, "-35 silencio")):
        d.line((0, y(ref), ancho, y(ref)), fill=(70, 70, 70))
        d.text((4, y(ref) - 16), f"{nombre} dB", fill=(140, 140, 140), font=f)
    for i, v in enumerate(db):
        px = i / n * ancho
        color = (90, 200, 120) if v > -35 else (90, 90, 90)
        d.line((px, alto_onda, px, y(float(v))), fill=color)
    paso_marca = 1.0 if dur > 20 else 0.1
    for k in range(int(dur / paso_marca) + 1):
        px = k * paso_marca / dur * ancho
        larga = dur <= 20 and k % 10 == 0
        d.line((px, alto_onda, px, alto_onda + (12 if larga else 6)), fill=(200, 200, 200))
        if dur > 20 or larga or k % 5 == 0:
            d.text((px + 2, alto_onda + 6), f"{desde + k * paso_marca:.1f}s" if dur <= 20 else f"{desde + k:.0f}s",
                   fill=(200, 200, 200), font=f)

    if palabras and palabras.exists():
        datos = json.loads(palabras.read_text(encoding="utf-8"))
        lista = datos.get("palabras", datos) if isinstance(datos, dict) else datos
        fila = 0
        for p in lista:
            if not desde <= float(p["inicio"]) <= desde + dur:
                continue
            px = (float(p["inicio"]) - desde) / dur * ancho
            d.text((px, alto_onda + 30 + fila * 22), p["palabra"], fill=(255, 230, 0), font=f)
            fila = (fila + 1) % 4
    else:
        d.text((8, alto_onda + 40), "(sin transcripción: pasá --palabras para ver las palabras)",
               fill=(150, 150, 150), font=f)
    return guardar(img, video, "onda" if not desde and not hasta else f"onda_{desde:.1f}-{desde + dur:.1f}", salida)


# ---------------------------------------------------------------- CLI
def main() -> None:
    if not shutil.which("ffmpeg"):
        sys.exit("Falta FFmpeg. En Windows: winget install Gyan.FFmpeg")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for nombre in ("hoja", "lupa", "cortes", "celular", "onda"):
        p = sub.add_parser(nombre)
        p.add_argument("video", type=Path)
        p.add_argument("--salida", type=Path)
        if nombre == "hoja":
            p.add_argument("--cada", type=float, default=1.0)
            p.add_argument("--columnas", type=int, default=6)
        if nombre == "lupa":
            p.add_argument("--t", type=float, required=True)
            p.add_argument("--cuadros", type=int, default=8)
        if nombre in ("cortes",):
            p.add_argument("--tiempos", type=float, nargs="*")
        if nombre == "celular":
            p.add_argument("--t", type=float, nargs="*")
        if nombre == "onda":
            p.add_argument("--palabras", type=Path)
            p.add_argument("--desde", type=float, default=0.0, help="segundo inicial (para hacer zoom)")
            p.add_argument("--hasta", type=float, help="segundo final")
    a = ap.parse_args()
    if not a.video.exists():
        sys.exit(f"No existe: {a.video}")
    if a.cmd == "hoja":
        hoja(a.video, a.cada, a.columnas, a.salida)
    elif a.cmd == "lupa":
        lupa(a.video, a.t, a.cuadros, a.salida)
    elif a.cmd == "cortes":
        cortes(a.video, a.tiempos, a.salida)
    elif a.cmd == "celular":
        celular(a.video, a.t, a.salida)
    elif a.cmd == "onda":
        onda(a.video, a.palabras, a.salida, a.desde, a.hasta)


if __name__ == "__main__":
    main()
