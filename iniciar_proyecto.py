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
BACKEND_ENV, FRONTEND_ENV = BACKEND / ".env", FRONTEND / ".env"
MANAGE = "manage.py"
DB_TIMEOUT = 90
PORT_LIMIT = 100
RELAUNCH_VAR = "TMO_DOCKER_GROUP_RELAUNCH"
DEFAULT_DB_PORT = 5434
DEFAULT_BACKEND_PORT = 8000
DEFAULT_FRONTEND_PORT = 5173
LOCALHOST_URL = "http://localhost"
DEFAULT_BACKEND_URL = f"{LOCALHOST_URL}:{DEFAULT_BACKEND_PORT}"
DEFAULT_FRONTEND_URL = f"{LOCALHOST_URL}:{DEFAULT_FRONTEND_PORT}"
DOCKER_PORT_ERRORS = (
    "port is already allocated",
    "ports are not available",
    "address already in use",
    "only one usage of each socket address",
    "failed to bind",
    "bind:",
    "access permissions",
)

def ejecutar(cmd, cwd, **kw):
    print(f"\n$ {' '.join(map(str, cmd))}", flush=True)
    programa = Path(str(cmd[0])).name
    try:
        subprocess.run(cmd, cwd=cwd, check=True, **kw)
    except subprocess.CalledProcessError as e:
        if len(cmd) >= 3 and str(cmd[1]) == "manage.py":
            detalle = f"Falló la tarea de Django: {cmd[2]}."
        elif len(cmd) >= 3 and str(cmd[1]) == "-m" and str(cmd[2]) == "pip":
            detalle = "No se pudieron instalar las dependencias de Python."
        elif programa.lower() in {"npm", "npm.cmd", "npm.exe"}:
            detalle = "No se pudieron instalar las dependencias del frontend."
        else:
            detalle = f"Falló el comando: {programa}."
        raise RuntimeError(detalle) from e
    except OSError as e:
        raise RuntimeError(f"No se pudo ejecutar {programa}. Verifica que esté instalado.") from e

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
                    f"Elegiste {nom}, pero el sistema detectado es "
                    f"{'Windows' if os.name == 'nt' else platform.system()}."
                )
            return nom
        print("Opción inválida. Escribe 1 o 2.")

def comprobar_docker(docker, sis_op):
    try:
        res = subprocess.run([docker, "ps"], capture_output=True, text=True)
    except OSError as e:
        raise RuntimeError("No se pudo iniciar Docker. Verifica que esté instalado.") from e
    if res.returncode == 0:
        return
    err = (res.stderr or res.stdout).strip()
    if "permission denied" in err.lower() and sys.platform == "linux":
        autorizar_acceso_docker(docker, sis_op, err)
    raise RuntimeError("Docker no responde. Ábrelo y vuelve a intentar.")

def autorizar_acceso_docker(docker, sis_op, err):
    if os.environ.get(RELAUNCH_VAR):
        raise RuntimeError("Docker aún deniega el acceso. Cierra sesión y vuelve a entrar.")
    import grp
    import pwd
    sock = Path("/var/run/docker.sock")
    try:
        g_doc, g_sock = grp.getgrnam("docker"), grp.getgrgid(sock.stat().st_gid)
    except (KeyError, OSError) as e:
        raise RuntimeError(f"No se pudo verificar el permiso de Docker en {sis_op}.") from e
    if g_sock.gr_gid != g_doc.gr_gid:
        raise RuntimeError("El permiso del socket de Docker no corresponde al grupo docker.")
    user = pwd.getpwuid(os.getuid()).pw_name
    print(f"\nDocker denegó acceso. Se ejecutará: sudo usermod -aG docker {user}")
    if input("¿Autorizar cambio y reinicio? [s/N]: ").strip().lower() not in {"s", "si", "sí"}:
        raise RuntimeError("No se autorizó el cambio de permisos.")
    
    sudo, sg = shutil.which("sudo"), shutil.which("sg")
    if not sudo or not sg:
        raise RuntimeError("Instala sudo y sg para habilitar el acceso a Docker.")
    ejecutar([sudo, "usermod", "-aG", "docker", user], cwd=ROOT)
    os.environ[RELAUNCH_VAR] = "1"
    cmd = [sys.executable, str(Path(sys.argv[0]).resolve()), *sys.argv[1:]]
    print("Permiso agregado. Reiniciando...")
    os.execvp(sg, [sg, "docker", "-c", shlex.join(cmd)])

def asegurar_env(dir_path):
    dest = dir_path / ".env"
    ej = dir_path / ".env.example"
    if not dest.exists():
        if not ej.is_file():
            raise FileNotFoundError(f"No se encontró la plantilla de configuración: {ej.name}.")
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
    pend, actualizadas = dict(cambios), []
    for l in lineas:
        k, sep, _ = l.partition("=")
        k = k.strip()
        if sep and k in pend:
            actualizadas.append(f"{k}={pend.pop(k)}")
        elif not (sep and k in cambios):
            actualizadas.append(l)
    if pend:
        if actualizadas and actualizadas[-1]:
            actualizadas.append("")
        actualizadas.extend(f"{k}={v}" for k, v in pend.items())
    ruta.write_text("\n".join(actualizadas) + "\n", encoding="utf-8")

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
        raise RuntimeError(f"El puerto de {servicio} no es válido: {pref}.")
    exc = excluidos | ({pref} if forzar else set())
    if not forzar and puerto_libre(pref, excluidos) == pref:
        return pref
    sug = puerto_libre(pref + 1, exc)
    print(f"El puerto {pref} de {servicio} está ocupado.")
    while True:
        ind = f"Enter = {sug}; otro = elegir manualmente" if sug else "Elige un puerto"
        ent = input(f"{ind} (1-65535): ").strip()
        if not ent and sug:
            return sug
        try:
            el = int(ent)
            if 1 <= el <= 65535 and (el not in exc and puerto_libre(el, exc) == el):
                return el
            print("Ese puerto no está disponible. Elige otro.")
        except ValueError:
            print("Escribe un número de puerto válido.")

def actualizar_puerto_url(url, puerto):
    p = urlsplit(url)
    h = p.hostname or "localhost"
    h = f"[{h}]" if ":" in h and not h.startswith("[") else h
    return urlunsplit((p.scheme or "http", f"{h}:{puerto}", p.path, p.query, p.fragment))

def configurar_entorno():
    b = leer_env(BACKEND_ENV)
    sec = b.get("DJANGO_SECRET_KEY", "")
    if sec in {"", "cambia-esta-clave-secreta"}:
        sec = secrets.token_urlsafe(50)
    pwd_db = b.get("DB_PASSWORD", "")
    if pwd_db in {"", "cambia_esta_clave"}:
        pwd_db = secrets.token_urlsafe(32)   
    try:
        db_p = int(b.get("DB_PORT", str(DEFAULT_DB_PORT)))
        b_p = urlsplit(b.get("BACKEND_URL", DEFAULT_BACKEND_URL)).port or DEFAULT_BACKEND_PORT
        f_p = urlsplit(b.get("FRONTEND_URL", DEFAULT_FRONTEND_URL)).port or DEFAULT_FRONTEND_PORT
    except ValueError as e:
        raise RuntimeError("Hay un puerto inválido en Backend/.env.") from e

    usados = set()
    db_p = puerto_disponible(db_p, usados, "PostgreSQL")
    usados.add(db_p)
    b_p = puerto_disponible(b_p, usados, "backend")
    usados.add(b_p)
    f_p = puerto_disponible(f_p, usados, "frontend")
    b_url = actualizar_puerto_url(b.get("BACKEND_URL", DEFAULT_BACKEND_URL), b_p)
    f_url = actualizar_puerto_url(b.get("FRONTEND_URL", DEFAULT_FRONTEND_URL), f_p)
    cors = [origen.strip() for origen in b.get("CORS_ALLOWED_ORIGINS", "").split(",") if origen.strip() and origen.strip() != DEFAULT_FRONTEND_URL]
    cors.append(f_url)
    
    actualizar_env(BACKEND_ENV, {
        "DJANGO_SECRET_KEY": sec,
        "DB_PASSWORD": pwd_db,
        "DB_PORT": str(db_p),
        "BACKEND_URL": b_url,
        "FRONTEND_URL": f_url,
        "CORS_ALLOWED_ORIGINS": ",".join(dict.fromkeys(cors))
    })
    actualizar_env(FRONTEND_ENV, {"BACKEND_URL": b_url})
    
    if os.name != "nt":
        BACKEND_ENV.chmod(0o600)
        
    print(f"Configuración lista: PostgreSQL {db_p}, backend {b_p}, frontend {f_p}.")
    return db_p, b_p, f_p

def levantar_base_datos(docker, excluidos):
    while True:
        res = subprocess.run([docker, "compose", "up", "-d"], cwd=BACKEND, capture_output=True, text=True)
        if res.returncode == 0:
            if res.stdout:
                print(res.stdout, end="")
            return
        err = res.stderr or res.stdout
        err_lower = err.lower()
        if not any(error in err_lower for error in DOCKER_PORT_ERRORS):
            raise RuntimeError("Docker no pudo iniciar PostgreSQL. Revisa Docker y Backend/.env.")
        p_act = int(leer_env(BACKEND_ENV).get("DB_PORT", str(DEFAULT_DB_PORT)))
        nuevo_p = puerto_disponible(p_act, excluidos, "PostgreSQL", forzar=True)
        actualizar_env(BACKEND_ENV, {"DB_PORT": str(nuevo_p)})
        print(f"Reintentando PostgreSQL en el puerto {nuevo_p}...")

def sincronizar_password_postgres(docker):
    env = leer_env(BACKEND_ENV)
    usuario = env.get("DB_USER", "")
    base = env.get("DB_NAME", "")
    password = env.get("DB_PASSWORD", "")
    if not usuario or not base or not password:
        raise RuntimeError("Configura DB_USER, DB_NAME y DB_PASSWORD en Backend/.env.")

    rol_sql = '"' + usuario.replace('"', '""') + '"'
    password_sql = "'" + password.replace("'", "''") + "'"
    sql = f"ALTER ROLE {rol_sql} WITH PASSWORD {password_sql};\n"
    res = subprocess.run(
        [docker, "compose", "exec", "-T", "db", "psql", "-X","-v", "ON_ERROR_STOP=1", "-U", usuario, "-d", base,],
        cwd=BACKEND,
        input=sql,
        capture_output=True,
        text=True,
    )
    if res.returncode:
        raise RuntimeError(
            "No se pudo actualizar la contraseña de PostgreSQL. "
            "Verifica DB_USER y DB_NAME en Backend/.env."
        )

def esperar_base_datos(python, host, puerto, docker):
    limite = time.monotonic() + DB_TIMEOUT
    password_sincronizada = False
    print(f"\nEsperando PostgreSQL en {host}:{puerto} (máx {DB_TIMEOUT}s)...")
    q = "from django.db import connection; connection.ensure_connection(); print('PROYECTO_DB_DISPONIBLE')"
    cmd = [str(python), MANAGE, "shell", "-c", q]
    while time.monotonic() < limite:
        try:
            res = subprocess.run(cmd, cwd=BACKEND, check=True, capture_output=True, text=True, timeout=10)
            if "PROYECTO_DB_DISPONIBLE" in res.stdout:
                print("PostgreSQL conectado.")
                return
        except subprocess.CalledProcessError as e:
            error = (e.stderr or e.stdout or str(e)).strip()
            if "password authentication failed" in error.lower():
                if password_sincronizada:
                    raise RuntimeError(
                        "PostgreSQL rechazó la contraseña. Verifica las credenciales en Backend/.env."
                    ) from e
                print("Actualizando la contraseña de PostgreSQL...")
                sincronizar_password_postgres(docker)
                password_sincronizada = True
        except subprocess.TimeoutExpired:
            pass
        time.sleep(2)
    raise TimeoutError(f"PostgreSQL no respondió en {host}:{puerto} en {DB_TIMEOUT} segundos.")

def cargar_datos_si_vacia(python):
    q = "from usuarios.models import Usuario; print('CON_DATOS' if Usuario.objects.exists() else 'VACIA')"
    try:
        res = subprocess.run(
            [str(python), MANAGE, "shell", "-c", q],
            cwd=BACKEND, check=True, capture_output=True, text=True,
        )
    except subprocess.CalledProcessError as e:
        raise RuntimeError("No se pudo consultar la base de datos.") from e
    if "CON_DATOS" in res.stdout:
        print("\nBase con datos; omitiendo carga.")
    elif "VACIA" in res.stdout:
        ejecutar([str(python), MANAGE, "cargar_datos_prueba"], cwd=BACKEND)
    else:
        raise RuntimeError("No se pudo verificar si PostgreSQL tiene datos.")

def instalar_frontend(npm):
    cmd, op = [npm, "install"], {}
    if os.name == "nt" and Path(npm).suffix.lower() in {".cmd", ".bat"}:
        op["shell"], cmd = True, f'"{npm}" install'  # con shell=True en Windows el comando va como texto
    ejecutar(cmd, cwd=FRONTEND, **op)

def activar_hooks():
    # Hook commit-msg con los prefijos del plan de versionamiento
    git = shutil.which("git")
    if git and (ROOT / ".git").exists():
        subprocess.run([git, "config", "core.hooksPath", ".githooks"], cwd=ROOT, check=False)

def abrir_servidores(python, node, vite, b_p, f_p):
    servs = [
        ("Backend", [str(python), MANAGE, "runserver", "--noreload", f"127.0.0.1:{b_p}"], BACKEND),
        ("Frontend", [node, str(vite), "--host", "127.0.0.1", "--port", str(f_p), "--strictPort"], FRONTEND)
 ]
    procs = []
    try:
        for nom, cmd, dir_p in servs:
            print(f"\nIniciando {nom}...")
            procs.append((nom, subprocess.Popen(cmd, cwd=dir_p)))
        print(f"\nFrontend: http://localhost:{f_p}\nBackend:  http://localhost:{b_p}\nPresiona Ctrl+C para detener.")
        while True:
            for nom, p in procs:
                if p.poll() is not None:
                    raise RuntimeError(f"El servidor de {nom} se detuvo.")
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
        raise RuntimeError("Se requiere Python 3.12 o superior.")
    
    sis_op = seleccionar_sistema_operativo()
    activar_hooks()
    docker, npm, node = shutil.which("docker"), shutil.which("npm"), shutil.which("node")
    if not docker:
        raise RuntimeError("No se encontró Docker. Instálalo y vuelve a intentar.")
    comprobar_docker(docker, sis_op)
    
    if not npm or not node:
        raise RuntimeError("Se requieren Node.js y npm. Instálalos y vuelve a intentar.")
        
    try:
        v_node = subprocess.run(
            [node, "--version"], check=True, capture_output=True, text=True
        ).stdout.strip().removeprefix("v")
        v = tuple(map(int, v_node.split(".")[:3])) + (0,) * (3 - len(v_node.split(".")))
    except (ValueError, subprocess.CalledProcessError, OSError) as e:
        raise RuntimeError("No se pudo detectar la versión de Node.js.") from e
        
    if not ((v[0] == 20 and v >= (20, 19, 0)) or (v[0] == 22 and v >= (22, 12, 0)) or v[0] >= 24):
        raise RuntimeError(f"Node.js {v_node} no es compatible. Instala 20.19+, 22.12+ o 24+.")
    
    asegurar_env(BACKEND)
    asegurar_env(FRONTEND)
    _, b_p, f_p = configurar_entorno()
    
    python = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.is_file():
        ejecutar([sys.executable, "-m", "venv", str(VENV)], cwd=BACKEND)
        
    ejecutar([str(python), "-m", "pip", "install", "-r", "requirements.txt"], cwd=BACKEND)
    levantar_base_datos(docker, {b_p, f_p})
    db_env = leer_env(BACKEND_ENV)
    db_host = db_env.get("DB_HOST", "localhost")
    db_port = int(db_env.get("DB_PORT", str(DEFAULT_DB_PORT)))
    esperar_base_datos(python, db_host, db_port, docker)
    ejecutar([str(python), MANAGE, "migrate"], cwd=BACKEND)
    cargar_datos_si_vacia(python)
    instalar_frontend(npm)
    
    vite = FRONTEND / "node_modules" / "vite" / "bin" / "vite.js"
    if not vite.is_file():
        raise FileNotFoundError("No se encontró Vite. Reinstala las dependencias del frontend.")
        
    abrir_servidores(python, node, vite, b_p, f_p)

if __name__ == "__main__":
    try:
        main()
    except OSError:
        print("\nError: No se pudo acceder a un archivo o ejecutar un programa.", file=sys.stderr)
        sys.exit(1)
    except Exception:
        print("\nError: Falló el inicio del proyecto. Revisa la configuración y las dependencias.", file=sys.stderr)
        sys.exit(1)
