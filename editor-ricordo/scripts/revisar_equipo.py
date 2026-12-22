"""Revisa qué tiene la computadora y qué falta para el editor. No instala nada.

  python scripts/revisar_equipo.py
"""
from __future__ import annotations

import importlib.util
import os
import platform
import shutil
import subprocess
import sys

FALTA: list[str] = []


def ok(nombre: str, detalle: str) -> None:
    print(f"  [OK]    {nombre}: {detalle}")


def falta(nombre: str, como: str) -> None:
    print(f"  [FALTA] {nombre}  ->  {como}")
    FALTA.append(f"{nombre}: {como}")


def salida(cmd: list[str]) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=20).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return ""


def ram_gb() -> float | None:
    if platform.system() == "Windows":
        import ctypes

        class Mem(ctypes.Structure):
            _fields_ = [("l", ctypes.c_ulong), ("load", ctypes.c_ulong), ("total", ctypes.c_ulonglong),
                        ("avail", ctypes.c_ulonglong), ("a", ctypes.c_ulonglong), ("b", ctypes.c_ulonglong),
                        ("c", ctypes.c_ulonglong), ("d", ctypes.c_ulonglong), ("e", ctypes.c_ulonglong)]
        m = Mem()
        m.l = ctypes.sizeof(Mem)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
        return m.total / 1024**3
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 1024**3
    except (ValueError, OSError, AttributeError):
        return None


def main() -> None:
    print(f"\nSistema: {platform.system()} {platform.release()}  |  CPU: {platform.processor() or platform.machine()}"
          f"  |  núcleos: {os.cpu_count()}")
    ram = ram_gb()
    print(f"RAM: {ram:.1f} GB" if ram else "RAM: no pude leerla")
    libre = shutil.disk_usage(".").free / 1024**3
    print(f"Disco libre en esta carpeta: {libre:.0f} GB\n")

    print("Programas:")
    v = sys.version_info
    if v >= (3, 11):
        ok("Python", platform.python_version())
    else:
        falta("Python 3.11+", "winget install Python.Python.3.12")
    if shutil.which("ffmpeg"):
        linea = salida(["ffmpeg", "-version"]).splitlines()[:1]
        filtros = salida(["ffmpeg", "-hide_banner", "-filters"])
        ok("FFmpeg", (linea[0] if linea else "instalado") + ("" if " zscale " in filtros else "  (sin zscale: el HDR se verá lavado)"))
    else:
        falta("FFmpeg", "winget install Gyan.FFmpeg")

    gpu = salida(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"])
    print(f"  [INFO]  Placa de video NVIDIA: {gpu}" if gpu else "  [INFO]  Sin placa NVIDIA: Whisper va a usar el procesador")

    print("\nLibrerías de Python:")
    for mod, pip in (("faster_whisper", "faster-whisper"), ("cv2", "opencv-python"),
                     ("PIL", "pillow"), ("numpy", "numpy")):
        if importlib.util.find_spec(mod):
            ok(pip, "instalada")
        else:
            falta(pip, f"pip install {pip}")

    print("\nModelo de Whisper sugerido:")
    if gpu:
        print("  large-v3 (placa NVIDIA: rápido y el más preciso)")
    elif ram and ram >= 12:
        print("  medium en procesador (buen español; el tiempo real se mide con el primer video)")
    else:
        print("  small en procesador (más liviano; revisar tildes y nombres a mano)")

    print("\nResumen:", "todo listo." if not FALTA else f"faltan {len(FALTA)} cosas:")
    for f in FALTA:
        print("  -", f)


if __name__ == "__main__":
    main()
