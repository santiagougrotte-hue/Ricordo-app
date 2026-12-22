"""Funciones compartidas por los scripts del editor."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
TRABAJO = RAIZ / "trabajo"
LISTOS = RAIZ / "listos"
FPS = 30
ANCHO, ALTO = 1080, 1920

# Palabras que nunca van en un texto y que hay que avisar si Santi las dice.
PROHIBIDAS = ("sin tacc", "certificado", "certificada", "apto celíacos", "apto celiacos", "apta celíacos")

# Ayuda a Whisper con nombres propios y palabras de la marca.
VOCABULARIO = ("Ricordo, Santi, Gutiérrez, Berazategui, sorrentinos, lasaña, ragú, muzzarella, "
               "osobuco, calabaza, jamón y queso, fugazza, pizza a la pala, masa, relleno.")


def chequear_ffmpeg() -> None:
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        sys.exit("Falta FFmpeg. En Windows: winget install Gyan.FFmpeg (y abrí una terminal nueva).")


def correr(cmd: list[str], verificar: bool = True) -> subprocess.CompletedProcess:
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if verificar and r.returncode != 0:
        sys.exit(f"Falló: {' '.join(cmd[:6])} ...\n{r.stderr[-2000:]}")
    return r


def probar(video: Path) -> dict:
    r = correr(["ffprobe", "-v", "error", "-show_entries",
                "format=duration:stream=index,codec_type,width,height,r_frame_rate,avg_frame_rate,"
                "color_transfer,duration:stream_side_data=rotation",
                "-of", "json", str(video)])
    d = json.loads(r.stdout)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), {})
    a = next((s for s in d["streams"] if s["codec_type"] == "audio"), None)
    rot = 0
    for sd in v.get("side_data_list", []) or []:
        if "rotation" in sd:
            rot = int(float(sd["rotation"]))
    w, h = v.get("width", 0), v.get("height", 0)
    if abs(rot) in (90, 270):
        w, h = h, w

    def fr(x: str) -> float:
        n, _, dd = (x or "0/1").partition("/")
        return float(n) / float(dd or 1) if float(dd or 1) else 0.0

    return {
        "duracion": float(d["format"].get("duration", 0)),
        "ancho": w, "alto": h, "rotacion": rot,
        "fps_nominal": fr(v.get("r_frame_rate")), "fps_promedio": fr(v.get("avg_frame_rate")),
        "hdr": v.get("color_transfer") in ("arib-std-b67", "smpte2084"),
        "dur_video": float(v.get("duration", 0) or 0),
        "dur_audio": float(a.get("duration", 0) or 0) if a else 0.0,
        "tiene_audio": a is not None,
    }


def tiene_zscale() -> bool:
    return " zscale " in correr(["ffmpeg", "-hide_banner", "-filters"]).stdout


def filtro_sdr() -> str:
    """HDR de iPhone (HLG/PQ) a color normal BT.709."""
    return ("zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,"
            "zscale=t=bt709:m=bt709:r=tv,format=yuv420p")


def carpeta_trabajo(nombre: str) -> Path:
    p = TRABAJO / nombre
    p.mkdir(parents=True, exist_ok=True)
    return p


def leer_json(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def escribir_json(p: Path, datos) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")


def mmss(t: float) -> str:
    return f"{int(t // 60)}:{t % 60:05.2f}"
