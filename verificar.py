#!/usr/bin/env python3
"""Verificación antes de integrar a dev: versiones, pruebas del backend, lint y build del frontend.

Uso: python verificar.py  (todo)  ·  python verificar.py --solo-versiones  (lo que corre el CI)
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "Backend"
FRONTEND = ROOT / "Frontend"
PYTHON = BACKEND / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def versiones():
    """La versión de package.json debe coincidir con la API y tener entrada en el CHANGELOG."""
    v = json.loads((FRONTEND / "package.json").read_text(encoding="utf-8"))["version"]
    api = re.search(r"'VERSION':\s*'([^']+)'", (BACKEND / "config" / "settings.py").read_text(encoding="utf-8"))
    errores = []
    if not api or api.group(1) != v:
        errores.append(f"La versión de la API ({api.group(1) if api else '?'}) no coincide con package.json ({v}).")
    if f"## [{v}]" not in (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"):
        errores.append(f"CHANGELOG.md no tiene la sección ## [{v}].")
    for e in errores:
        print(e)
    return not errores


def comando(cmd, cwd):
    print(f"$ {' '.join(map(str, cmd))}", flush=True)
    op = {}
    if os.name == "nt" and Path(str(cmd[0])).suffix.lower() in {".cmd", ".bat"}:
        op["shell"], cmd = True, " ".join(f'"{c}"' for c in cmd)  # npm.cmd en Windows
    try:
        return subprocess.run(cmd, cwd=cwd, **op).returncode == 0
    except OSError as e:
        print(f"No se pudo ejecutar: {e}")
        return False


def main():
    # El CI corre solo la comparación de versiones: pruebas, lint y build van en sus propios pasos
    if "--solo-versiones" in sys.argv[1:]:
        ok = versiones()
        print("Versiones: OK" if ok else "Versiones: FALLA")
        return 0 if ok else 1
    npm = shutil.which("npm")
    if not PYTHON.is_file() or not npm:
        print("Falta el entorno: ejecuta primero iniciar_proyecto.py.")
        return 1
    pasos = [
        ("Versiones", versiones),
        ("Pruebas del backend (requiere PostgreSQL activo)", lambda: comando([PYTHON, "manage.py", "test"], BACKEND)),
        ("Lint del frontend", lambda: comando([npm, "run", "lint"], FRONTEND)),
        ("Build del frontend", lambda: comando([npm, "run", "build"], FRONTEND)),
    ]
    resultados = []
    for nombre, paso in pasos:
        print(f"\n== {nombre} ==", flush=True)
        resultados.append((nombre, paso()))
    print("\nResumen:")
    for nombre, ok in resultados:
        print(f"  {'OK   ' if ok else 'FALLA'} {nombre}")
    return 0 if all(ok for _, ok in resultados) else 1


if __name__ == "__main__":
    sys.exit(main())
