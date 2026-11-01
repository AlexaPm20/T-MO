#!/usr/bin/env python3
"""Prepara e inicia el proyecto localmente."""
import os
import platform
import secrets
import shlex
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

# --- CONSTANTES GLOBALES ---
ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "Backend"
FRONTEND = ROOT / "Frontend"
VENV = BACKEND / ".venv"
DB_TIMEOUT = 90
PORT_LIMIT = 100
RELAUNCH_VAR = "TMO_DOCKER_GROUP_RELAUNCH"
DEFAULT_DB_PORT = 5434
DEFAULT_BACKEND_PORT = 8000
DEFAULT_FRONTEND_PORT = 5173


def ejecutar(cmd, cwd, **kw):
    print(f"\n$ {' '.join(map(str, cmd))}", flush=True)
    subprocess.run(cmd, cwd=cwd, check=True, **kw)


def seleccionar_sistema_operativo():
    if sys.platform == "darwin":
        return platform.system()
    sis = {"1": ("Windows", "nt"), "2": ("Linux", "linux")}
    print("\nSelecciona tu sistema operativo:")
    for k, (n, _) in sis.items():
        print(f"  {k}) {n}")
    while True:
        s = input("Opción [1-2]: ").strip()
        if s in sis:
            nom, plat = sis[s]
            actual = "nt" if os.name == "nt" else "linux" if sys.platform == "linux" else ""
            if actual != plat:
                raise RuntimeError(
                    f"Elegiste {nom}, pero Python corre en {'Windows' if os.name == 'nt' else platform.system()}."
                )
            return nom
        print("Opción inválida. Escribe 1 o 2.")


def comprobar_docker(docker, sis_op):
    res = subprocess.run([docker, "ps"], capture_output=True, text=True)
    if res.returncode == 0:
        return
    err = (res.stderr or res.stdout).strip()
    if "permission denied" in err.lower() and sys.platform == "linux":
        autorizar_acceso_docker(docker, sis_op, err)
    raise RuntimeError(f"Docker inaccesible. Revisa que esté activo.\n{err}")


def autorizar_acceso_docker(docker, sis_op, err):
    if os.environ.get(RELAUNCH_VAR):
        raise RuntimeError(f"Docker sigue denegando acceso. Cierra sesión y entra de nuevo.\n{err}")
    import grp
    import pwd

    sock = Path("/var/run/docker.sock")
    try:
        g_doc, g_sock = grp.getgrnam("docker"), grp.getgrgid(sock.stat().st_gid)
    except (KeyError, OSError) as e:
        raise RuntimeError(f"No se confirmó grupo docker en {sis_op}.\n{err}") from e
    if g_sock.gr_gid != g_doc.gr_gid:
        raise RuntimeError(f"El socket pertenece a {g_sock.gr_name}, no a docker.")
    
    user = pwd.getpwuid(os.getuid()).pw_name
    print(f"\nDocker denegó acceso. Se ejecutará: sudo usermod -aG docker {user}")
    if input("¿Autorizar cambio y reinicio? [s/N]: ").strip().lower() not in {"s", "si", "sí"}:
        raise RuntimeError("Permiso no concedido.")
    
    sudo, sg = shutil.which("sudo"), shutil.which("sg")
    if not sudo or not sg:
        raise RuntimeError("Se requieren `sudo` y `sg`.")
    
    ejecutar([sudo, "usermod", "-aG", "docker", user], cwd=ROOT)
    os.environ[RELAUNCH_VAR] = "1"
    cmd = [sys.executable, str(Path(sys.argv[0]).resolve()), *sys.argv[1:]]
    print("Permiso agregado. Reiniciando...")
    os.execvp(sg, [sg, "docker", "-c", shlex.join(cmd)])


def asegurar_env(dir_path):
    dest, ej = dir_path / ".env", dir_path / ".env.example"
    if not dest.exists():
        if not ej.is_file():
            raise FileNotFoundError(f"Falta el archivo de ejemplo: {ej}")
        shutil.copyfile(ej, dest)
        print(f"Creado {dest.relative_to(ROOT)}")


def leer_env(ruta):
    res = {}
    for l in ruta.read_text(encoding="utf-8").splitlines():
        k, sep, v = l.partition("=")
        if sep and k.strip():
            res[k.strip()] = v.strip().strip('"\'')
    return res


def actualizar_env(ruta, cambios):
    lineas = ruta.read_text(encoding="utf-8").splitlines()
    pend, escritas, actualizadas = dict(cambios), set(), []
    for l in lineas:
        k, sep, _ = l.partition("=")
        k = k.strip()
        if sep and k in pend:
            actualizadas.append(f"{k}={pend.pop(k)}")
            escritas.add(k)
        elif sep and k in escritas:
            continue
        else:
            actualizadas.append(l)
    if pend:
        if actualizadas and actualizadas[-1]:
            actualizadas.append("")
        actualizadas.extend(f"{k}={v}" for k, v in pend.items())
    ruta.write_text("\n".join(actualizadas) + "\n", encoding="utf-8")


def valor_env(ruta, nombre, pred):
    return leer_env(ruta).get(nombre, pred)


def puerto_libre(desde, excluidos):
    for p in range(desde, min(desde + PORT_LIMIT, 65536)):
        if p in excluidos:
            continue
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                s.bind(("127.0.0.1", p))
            return p
        except OSError:
            continue
    return None


def puerto_disponible(pref, excluidos, servicio, forzar=False):
    if not 1 <= pref <= 65535:
        raise RuntimeError(f"Puerto inválido para {servicio}: {pref}")
    exc = excluidos | ({pref} if forzar else set())
    if not forzar and puerto_libre(pref, excluidos) == pref:
        return pref
    
    sug = puerto_libre(pref + 1, exc)
    print(f"Puerto {pref} para {servicio} {'no disponible' if forzar else 'ocupado'}.")
    while True:
        ind = f"Enter = {sug}; otro = elegir" if sug else "Puerto libre"
        ent = input(f"{ind} (1-65535): ").strip()
        if not ent and sug:
            return sug
        try:
            el = int(ent)
            if 1 <= el <= 65535 and (el not in exc and puerto_libre(el, exc) == el):
                return el
            print("Puerto no disponible o inválido.")
        except ValueError:
            print("Escribe un número válido.")


def actualizar_puerto_url(url, puerto):
    p = urlsplit(url)
    h = p.hostname or "localhost"
    if ":" in h and not h.startswith("["):
        h = f"[{h}]"
    return urlunsplit((p.scheme or "http", f"{h}:{puerto}", p.path, p.query, p.fragment))


def configurar_entorno():
    b_env, f_env = BACKEND / ".env", FRONTEND / ".env"
    b = leer_env(b_env)
    
    sec = b.get("DJANGO_SECRET_KEY", "")
    if sec in {"", "cambia-esta-clave-secreta"}:
        sec = secrets.token_urlsafe(50)
    pwd_db = b.get("DB_PASSWORD", "")
    if pwd_db in {"", "cambia_esta_clave"}:
        pwd_db = secrets.token_urlsafe(32)
        
    try:
        db_p = int(b.get("DB_PORT", str(DEFAULT_DB_PORT)))
        b_p = urlsplit(b.get("BACKEND_URL", "http://localhost:8000")).port or DEFAULT_BACKEND_PORT
        f_p = urlsplit(b.get("FRONTEND_URL", "http://localhost:5173")).port or DEFAULT_FRONTEND_PORT
    except ValueError as e:
        raise RuntimeError(f"Puerto inválido en Backend/.env: {e}") from e

    usados = set()
    db_p = puerto_disponible(db_p, usados, "PostgreSQL")
    usados.add(db_p)
    b_p = puerto_disponible(b_p, usados, "backend")
    usados.add(b_p)
    f_p = puerto_disponible(f_p, usados, "frontend")

    b_url = actualizar_puerto_url(b.get("BACKEND_URL", "http://localhost:8000"), b_p)
    f_url = actualizar_puerto_url(b.get("FRONTEND_URL", "http://localhost:5173"), f_p)
    
    cors = [o.strip() for o in b.get("CORS_ALLOWED_ORIGINS", "").split(",") if o.strip() and o.strip() != "http://localhost:5173"]
    cors.append(f_url)
    
    actualizar_env(b_env, {
        "DJANGO_SECRET_KEY": sec,
        "DB_PASSWORD": pwd_db,
        "DB_PORT": str(db_p),
        "BACKEND_URL": b_url,
        "FRONTEND_URL": f_url,
        "CORS_ALLOWED_ORIGINS": ",".join(dict.fromkeys(cors))
    })
    actualizar_env(f_env, {"BACKEND_URL": b_url})
    
    if os.name != "nt":
        b_env.chmod(0o600) 
        
    print(f"Configuración lista: PostgreSQL {db_p}, backend {b_p}, frontend {f_p}.")
    return db_p, b_p, f_p


def levantar_base_datos(docker, excluidos):
    a_env = BACKEND / ".env"
    while True:
        res = subprocess.run([docker, "compose", "up", "-d"], cwd=BACKEND, capture_output=True, text=True)
        if res.stdout:
            print(res.stdout, end="")
        if res.returncode == 0:
            return
        err = res.stderr or res.stdout
        if not any(f in err.lower() for f in ("port is already allocated", "address already in use", "failed to bind", "bind:")):
            raise RuntimeError(f"Docker Compose falló:\n{err}")
        p_act = int(valor_env(a_env, "DB_PORT", str(DEFAULT_DB_PORT)))
        nuevo_p = puerto_disponible(p_act, excluidos, "PostgreSQL", forzar=True)
        actualizar_env(a_env, {"DB_PORT": str(nuevo_p)})
        print(f"Reintentando PostgreSQL en puerto {nuevo_p}...")


def esperar_base_datos(python, host, puerto):
    limite = time.monotonic() + DB_TIMEOUT
    print(f"\nEsperando PostgreSQL en {host}:{puerto} (máx {DB_TIMEOUT}s)...")
    q = "from django.db import connection; connection.ensure_connection(); print('PROYECTO_DB_DISPONIBLE')"
    while time.monotonic() < limite:
        try:
            res = subprocess.run([str(python), "manage.py", "shell", "-c", q], cwd=BACKEND, check=True, capture_output=True, text=True, timeout=10)
            if "PROYECTO_DB_DISPONIBLE" in res.stdout:
                print("PostgreSQL conectado.")
                return
        except Exception:
            time.sleep(2)
    raise TimeoutError(f"Sin conexión a PostgreSQL en {host}:{puerto}.")


def cargar_datos_si_vacia(python):
    q = "from usuarios.models import Usuario; print('CON_DATOS' if Usuario.objects.exists() else 'VACIA')"
    res = subprocess.run([str(python), "manage.py", "shell", "-c", q], cwd=BACKEND, check=True, capture_output=True, text=True)
    if "CON_DATOS" in res.stdout:
        print("\nBase con datos; omitiendo carga.")
    elif "VACIA" in res.stdout:
        ejecutar([str(python), "manage.py", "cargar_datos_prueba"], cwd=BACKEND)
    else:
        raise RuntimeError(f"Error determinando estado DB:\n{res.stdout}")


def instalar_frontend(npm):
    cmd, op = [npm, "install"], {}
    if os.name == "nt" and Path(npm).suffix.lower() in {".cmd", ".bat"}:
        #op["shell"], cmd = True, [f'"{npm}" install']
        op["shell"], cmd = True, f'"{npm}" install'     # ← string directo
    ejecutar(cmd, cwd=FRONTEND, **op)


def abrir_servidores(python, node, vite, b_p, f_p):
    servs = [
        ("Backend", [str(python), "manage.py", "runserver", "--noreload", f"127.0.0.1:{b_p}"], BACKEND),
        ("Frontend", [node, str(vite), "--host", "127.0.0.1", "--port", str(f_p), "--strictPort"], FRONTEND)
    ]
    procs = []
    try:
        for nom, cmd, dir_p in servs:
            print(f"\nIniciando {nom}...")
            procs.append((nom, subprocess.Popen(cmd, cwd=dir_p)))
        print(f"\nFrontend: http://localhost:{f_p}\nBackend:  http://localhost:{b_p}\nPresiona Ctrl+C para salir.")
        while True:
            for nom, p in procs:
                if p.poll() is not None:
                    raise RuntimeError(f"{nom} terminó inesperadamente.")
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nDeteniendo servidores...")
    finally:
        for _, p in reversed(procs):
            if p.poll() is None:
                p.terminate()
        for _, p in reversed(procs):
            if p.poll() is None:
                try:
                    p.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait()


def main():
    if sys.version_info < (3, 12):
        raise RuntimeError("Se requiere Python 3.12+.")
    
    sis_op = seleccionar_sistema_operativo()
    docker, npm, node = shutil.which("docker"), shutil.which("npm"), shutil.which("node")
    if not docker:
        raise RuntimeError("Docker no encontrado.")
    comprobar_docker(docker, sis_op)
    
    if not npm or not node:
        raise RuntimeError("Node.js y npm requeridos.")
        
    v_node = subprocess.run([node, "--version"], check=True, capture_output=True, text=True).stdout.strip().removeprefix("v")
    try:
        v = tuple(map(int, v_node.split(".")[:3])) + (0,) * (3 - len(v_node.split(".")))
    except ValueError:
        raise RuntimeError(f"Versión de Node inválida: {v_node}")
        
    if not ((v[0] == 20 and v >= (20, 19, 0)) or (v[0] == 22 and v >= (22, 12, 0)) or v[0] >= 24):
        raise RuntimeError(f"Node.js {v_node} incompatible. Usa 20.19+, 22.12+ o 24+.")
    
    asegurar_env(BACKEND)
    asegurar_env(FRONTEND)
    _, b_p, f_p = configurar_entorno()
    
    python = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.is_file():
        ejecutar([sys.executable, "-m", "venv", str(VENV)], cwd=BACKEND)
        
    ejecutar([str(python), "-m", "pip", "install", "-r", "requirements.txt"], cwd=BACKEND)
    levantar_base_datos(docker, {b_p, f_p})
    esperar_base_datos(python, valor_env(BACKEND / ".env", "DB_HOST", "localhost"), int(valor_env(BACKEND / ".env", "DB_PORT", str(DEFAULT_DB_PORT))))
    ejecutar([str(python), "manage.py", "migrate"], cwd=BACKEND)
    cargar_datos_si_vacia(python)
    instalar_frontend(npm)
    
    vite = FRONTEND / "node_modules" / "vite" / "bin" / "vite.js"
    if not vite.is_file():
        raise FileNotFoundError(f"Falta Vite: {vite}")
        
    abrir_servidores(python, node, vite, b_p, f_p)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"\nError: {e}", file=sys.stderr)
        sys.exit(1)