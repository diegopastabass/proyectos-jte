r"""
arranque_pm2.py - Servicio (NSSM) que levanta con pm2, de a una, las APIs NestJS de C:\API.

Por cada carpeta de cliente con ecosystem.config.js:
  1. Lee el ecosystem con node (nombres de app, script, cwd, PORT).
  2. Verifica que el script exista (p. ej. dist\main.js). Si falta, lo omite.
  3. Si la app ya está online y estable en pm2, no la toca (YA_ACTIVO).
     Si existe pero está caída o inestable, la borra de pm2 y la crea de nuevo.
  4. Ejecuta "pm2 start ecosystem.config.js" DENTRO de la carpeta del cliente.
  5. Espera a que quede online, sin reinicios ni cambio de PID, durante
     VENTANA_ESTABILIDAD segundos, y con su puerto respondiendo (si se conoce).
  6. Si falla, registra la cola del log de errores, reintenta y, si sigue fallando,
     la detiene para que no quede en bucle de reinicios. Luego sigue con el siguiente.
  7. Pausa PAUSA_ENTRE_CLIENTES antes del próximo cliente.
Al terminar escribe un resumen y queda vivo vigilando: solo registra cambios de
estado en pm2, nunca actúa. Detener el servicio NO detiene las apps de pm2.

Instalación con NSSM (consola de administrador):
  nssm install ArranquePM2 "C:\Python312\python.exe" "C:\API\arranque_pm2.py"
  nssm set ArranquePM2 AppDirectory C:\API
  nssm set ArranquePM2 ObjectName .\Administrator <contraseña>
  nssm set ArranquePM2 Start SERVICE_DELAYED_AUTO_START
  nssm set ArranquePM2 AppKillProcessTree 0
  nssm set ArranquePM2 AppEnvironmentExtra PM2_HOME=C:\Users\Administrator\.pm2
  nssm set ArranquePM2 AppStdout C:\API\logs\arranque-pm2.nssm.log
  nssm set ArranquePM2 AppStderr C:\API\logs\arranque-pm2.nssm.log
  nssm start ArranquePM2

Prueba manual (corre la secuencia una vez y termina):
  python C:\API\arranque_pm2.py --una-vez
"""
import json
import logging
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
from logging.handlers import RotatingFileHandler
from typing import Dict, List, Optional, Tuple

# ============================== CONFIGURACIÓN ==============================

RUTA_APIS = r"C:\API"
EXCLUIR = {"pg"}            # carpetas que no se inician
SOLO = set()                # si no está vacío, solo estas carpetas

# El pm2 de las APIs corre con el usuario Administrator. Si el servicio corre con
# otra cuenta (p. ej. LocalSystem) y no se fija PM2_HOME, levanta OTRO pm2 aparte.
PM2_HOME = os.environ.get("PM2_HOME") or r"C:\Users\Administrator\.pm2"
NODE_EXE = None             # None = buscar node.exe automáticamente
PM2_JS = None               # None = buscar ...\npm\node_modules\pm2\bin\pm2

DIR_LOGS = r"C:\API\logs"
ARCHIVO_LOG = "arranque-pm2.log"

UPTIME_RECIENTE = 600               # s: si el equipo lleva menos que esto encendido...
ESPERA_SI_RECIEN_ENCENDIDO = 90     # ...espera esto antes de empezar
DEPENDENCIAS_TCP = []               # p. ej. [("127.0.0.1", 5432)] para esperar Postgres
TIMEOUT_DEPENDENCIAS = 900

TIMEOUT_INICIO = 180        # s máximos para que una app quede online y estable
VENTANA_ESTABILIDAD = 30    # s seguidos online, sin reinicios ni cambio de PID
VENTANA_YA_ACTIVO = 10      # s de observación para dar por buena una app ya corriendo
VERIFICAR_PUERTO = True     # exigir que el PORT (ecosystem o .env) acepte conexiones
REINTENTOS = 1              # reintentos por cliente tras el primer intento
ESPERA_REINTENTO = 20
DETENER_SI_FALLA = True     # pm2 stop si sigue fallando, para que no quede en bucle
PAUSA_ENTRE_CLIENTES = 30
GUARDAR_LISTA_PM2 = False   # pm2 save al terminar

INTERVALO_VIGILANCIA = 600  # s entre revisiones pasivas; 0 = no vigilar
TIMEOUT_COMANDO = 120       # s máximos por comando de pm2/node

# ===========================================================================

log = logging.getLogger("arranque_pm2")
detener = threading.Event()
NODE = ""
PM2 = ""

ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
ECOSYSTEM_JS = " ".join(line.strip() for line in r"""
const path = require('path');
let c = require(path.resolve(process.argv[1]));
if (c && c.default) c = c.default;
const apps = Array.isArray(c) ? c : (c && c.apps ? [].concat(c.apps) : [c]);
console.log('__ECOSYSTEM__' + JSON.stringify(apps.map(a => ({
  name: a.name || null, script: a.script || null, cwd: a.cwd || null,
  port: (a.env && (a.env.PORT || a.env.port)) || a.port || null
}))));
""".strip().splitlines())


# ------------------------------- utilidades --------------------------------

def configurar_log() -> None:
    os.makedirs(DIR_LOGS, exist_ok=True)
    fmt = logging.Formatter("%(asctime)s [%(levelname)s] %(message)s", "%Y-%m-%d %H:%M:%S")
    log.setLevel(logging.INFO)
    fh = RotatingFileHandler(os.path.join(DIR_LOGS, ARCHIVO_LOG),
                             maxBytes=5 * 1024 * 1024, backupCount=10, encoding="utf-8")
    fh.setFormatter(fmt)
    log.addHandler(fh)
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    sh = logging.StreamHandler(sys.stdout)
    sh.setFormatter(fmt)
    log.addHandler(sh)


def _senal(signum, _frame) -> None:
    log.warning("Señal %s recibida: se detiene el servicio (las apps de pm2 siguen corriendo).", signum)
    detener.set()


def esperar(segundos: float) -> bool:
    """Duerme; devuelve False si el servicio se está deteniendo."""
    return not detener.wait(segundos)


def ejecutar(args: List[str], cwd: Optional[str] = None,
             timeout: int = TIMEOUT_COMANDO) -> Tuple[int, str]:
    """Ejecuta un comando. La salida va a un archivo temporal y no a un pipe:
    si pm2 deja un daemon heredando el pipe, la lectura no se cuelga."""
    env = os.environ.copy()
    env["PM2_HOME"] = PM2_HOME
    with tempfile.TemporaryFile() as salida:
        try:
            p = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                 stdout=salida, stderr=subprocess.STDOUT)
        except OSError as e:
            return -1, "no se pudo ejecutar %s: %s" % (args[0], e)
        try:
            codigo = p.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            p.kill()
            try:
                p.wait(10)
            except subprocess.TimeoutExpired:
                pass
            codigo = -2
        salida.seek(0)
        texto = ANSI.sub("", salida.read().decode("utf-8", errors="replace"))
    if codigo == -2:
        texto += "\n(timeout de %ds)" % timeout
    return codigo, texto


def pm2(*args: str, cwd: Optional[str] = None) -> Tuple[int, str]:
    return ejecutar([NODE, PM2] + list(args), cwd=cwd)


def lineas_pm2(texto: str) -> List[str]:
    """Solo las líneas [PM2] de la salida, sin la tabla."""
    return [l.strip() for l in texto.splitlines() if l.strip().startswith("[PM2")]


def puerto_abierto(puerto: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", puerto), timeout=3):
            return True
    except OSError:
        return False


def cola_archivo(ruta: Optional[str], n: int = 25) -> List[str]:
    if not ruta or not os.path.isfile(ruta):
        return []
    try:
        with open(ruta, "rb") as f:
            f.seek(0, os.SEEK_END)
            f.seek(max(0, f.tell() - 16384))
            return f.read().decode("utf-8", errors="replace").splitlines()[-n:]
    except OSError:
        return []


def segundos_encendido() -> Optional[float]:
    try:
        import ctypes
        k32 = ctypes.windll.kernel32
        k32.GetTickCount64.restype = ctypes.c_ulonglong
        return k32.GetTickCount64() / 1000.0
    except Exception:
        return None


def resolver_node_pm2() -> Tuple[str, str]:
    nodes = [NODE_EXE, shutil.which("node"),
             r"C:\Program Files\nodejs\node.exe", r"C:\Program Files (x86)\nodejs\node.exe"]
    node = next((n for n in nodes if n and os.path.isfile(n)), None)

    sufijo = os.path.join("node_modules", "pm2", "bin", "pm2")
    pm2s = [PM2_JS]
    pm2_cmd = shutil.which("pm2")
    if pm2_cmd:
        pm2s.append(os.path.join(os.path.dirname(pm2_cmd), sufijo))
    if os.environ.get("APPDATA"):
        pm2s.append(os.path.join(os.environ["APPDATA"], "npm", sufijo))
    # perfil del dueño de PM2_HOME: C:\Users\X\.pm2 -> C:\Users\X\AppData\Roaming\npm
    pm2s.append(os.path.join(os.path.dirname(PM2_HOME), "AppData", "Roaming", "npm", sufijo))
    pm2_js = next((p for p in pm2s if p and os.path.isfile(p)), None)

    if not node:
        raise RuntimeError("No se encontró node.exe. Probados: %s. Fije NODE_EXE." % nodes)
    if not pm2_js:
        raise RuntimeError("No se encontró pm2. Probados: %s. Fije PM2_JS." % pm2s)
    return node, pm2_js


# ----------------------------------- pm2 -----------------------------------

def pm2_procesos() -> Optional[Dict[str, List[dict]]]:
    """Apps registradas en pm2, agrupadas por nombre. None si pm2 no respondió."""
    codigo, texto = pm2("jlist")
    datos = None
    for linea in reversed(texto.splitlines()):
        linea = linea.strip()
        if linea.startswith("[{") or linea == "[]":
            try:
                datos = json.loads(linea)
                break
            except ValueError:
                continue
    if datos is None:
        log.warning("pm2 jlist no devolvió una lista válida (código %s): %s",
                    codigo, texto.strip()[-300:])
        return None
    res = {}  # type: Dict[str, List[dict]]
    for p in datos:
        env = p.get("pm2_env") or {}
        res.setdefault(p.get("name"), []).append({
            "pm_id": p.get("pm_id"),
            "pid": p.get("pid"),
            "status": env.get("status"),
            "restarts": env.get("restart_time", 0),
            "err_log": env.get("pm_err_log_path"),
            "script": env.get("pm_exec_path"),
        })
    return res


def esperar_estable(nombres: List[str], puerto: Optional[int],
                    ventana: int, timeout: int) -> Tuple[bool, str]:
    """Espera a que todas las apps estén online sin reinicios ni cambio de PID
    durante `ventana` segundos y, si hay puerto, que acepte conexiones."""
    limite = time.monotonic() + timeout
    firma_base = None
    desde = 0.0
    ultimo = "sin datos"
    while time.monotonic() < limite:
        if detener.is_set():
            return False, "servicio detenido"
        procs = pm2_procesos()
        if procs is None:
            ultimo = "pm2 no respondió"
        else:
            faltan = [n for n in nombres if n not in procs]
            entradas = [e for n in nombres for e in procs.get(n, [])]
            estados = sorted({str(e["status"]) for e in entradas})
            if faltan:
                ultimo = "no aparecen en pm2: %s" % ", ".join(faltan)
                firma_base = None
            elif "errored" in estados:
                return False, "estado errored en pm2"
            elif estados != ["online"]:
                ultimo = "estado %s" % "/".join(estados)
                firma_base = None
            else:
                firma = tuple(sorted((e["pm_id"], e["pid"], e["restarts"]) for e in entradas))
                if firma_base is None:
                    firma_base, desde = firma, time.monotonic()
                    log.info("    online (pid %s, reinicios %s); observando %ds...",
                             ",".join(str(e["pid"]) for e in entradas),
                             ",".join(str(e["restarts"]) for e in entradas), ventana)
                elif firma != firma_base:
                    return False, "se reinició durante la observación (pid %s -> %s, reinicios %s -> %s)" % (
                        ",".join(str(f[1]) for f in firma_base), ",".join(str(f[1]) for f in firma),
                        ",".join(str(f[2]) for f in firma_base), ",".join(str(f[2]) for f in firma))
                transcurrido = time.monotonic() - desde
                if transcurrido >= ventana:
                    if puerto is None:
                        return True, "online y estable %ds (sin verificación de puerto)" % transcurrido
                    if puerto_abierto(puerto):
                        return True, "online y estable %ds, puerto %s responde" % (transcurrido, puerto)
                    ultimo = "online pero el puerto %s no responde" % puerto
                else:
                    ultimo = "online hace %ds" % transcurrido
        if not esperar(3):
            return False, "servicio detenido"
    return False, "timeout de %ds: %s" % (timeout, ultimo)


def registrar_errores(nombres: List[str]) -> None:
    procs = pm2_procesos() or {}
    for n in nombres:
        for e in procs.get(n, []):
            lineas = cola_archivo(e["err_log"])
            if lineas:
                log.error("    últimas líneas de %s:", e["err_log"])
                for l in lineas:
                    log.error("    | %s", l)


# -------------------------------- clientes ---------------------------------

def leer_ecosystem(dir_cliente: str) -> Tuple[Optional[List[dict]], str]:
    codigo, texto = ejecutar([NODE, "-e", ECOSYSTEM_JS,
                              os.path.join(dir_cliente, "ecosystem.config.js")], cwd=dir_cliente)
    for linea in texto.splitlines():
        if linea.startswith("__ECOSYSTEM__"):
            try:
                return json.loads(linea[len("__ECOSYSTEM__"):]), ""
            except ValueError as e:
                return None, "JSON inválido: %s" % e
    return None, "node terminó con código %s: %s" % (codigo, texto.strip()[-400:])


def puerto_de(app: dict, cwd_app: str) -> Optional[int]:
    if app.get("port"):
        try:
            return int(app["port"])
        except (TypeError, ValueError):
            pass
    env = os.path.join(cwd_app, ".env")
    if os.path.isfile(env):
        try:
            with open(env, encoding="utf-8", errors="replace") as f:
                for l in f:
                    m = re.match(r"\s*PORT\s*=\s*[\"']?(\d+)", l)
                    if m:
                        return int(m.group(1))
        except OSError:
            pass
    return None


def iniciar_cliente(dir_cliente: str) -> Tuple[str, str]:
    """Devuelve (estado, detalle). Estado: INICIADO, YA_ACTIVO, OMITIDO o FALLO."""
    apps, error = leer_ecosystem(dir_cliente)
    if apps is None:
        return "OMITIDO", "no se pudo leer ecosystem.config.js: %s" % error
    if not apps or any(not a.get("name") for a in apps):
        return "OMITIDO", "el ecosystem tiene apps sin 'name'; no se puede vigilar su estado"
    nombres = [a["name"] for a in apps]

    puertos = []
    for a in apps:
        cwd_app = a.get("cwd") or dir_cliente
        if not os.path.isabs(cwd_app):
            cwd_app = os.path.join(dir_cliente, cwd_app)
        script = a.get("script") or ""
        ruta = script if os.path.isabs(script) else os.path.join(cwd_app, script)
        es_archivo = bool(re.search(r"[\\/]|\.(c|m)?js$|\.ts$", script))
        if not script:
            return "OMITIDO", "la app %s no define 'script'" % a["name"]
        if es_archivo and not os.path.isfile(ruta):
            return "OMITIDO", "no existe %s (¿falta npm run build?)" % ruta
        if not es_archivo:
            log.info("    %s usa script '%s' (no es archivo, no se verifica)", a["name"], script)
        puertos.append(puerto_de(a, cwd_app) if VERIFICAR_PUERTO else None)
    puerto = next((p for p in puertos if p), None)
    log.info("    apps: %s | puerto: %s", ", ".join(nombres), puerto or "desconocido")

    procs = pm2_procesos()
    if procs is None:
        return "FALLO", "pm2 no responde"
    existentes = [n for n in nombres if n in procs]
    if existentes and len(existentes) == len(nombres) and all(
            e["status"] == "online" for n in nombres for e in procs[n]):
        log.info("    ya está online en pm2; verificando que esté estable...")
        ok, det = esperar_estable(nombres, puerto, VENTANA_YA_ACTIVO, VENTANA_YA_ACTIVO + 60)
        if ok:
            return "YA_ACTIVO", det
        log.warning("    estaba en pm2 pero no está bien (%s); se recrea", det)

    ultimo = ""
    for intento in range(1, REINTENTOS + 2):
        if detener.is_set():
            return "FALLO", "servicio detenido"
        procs = pm2_procesos() or {}
        for n in nombres:
            if n in procs:
                log.info("    pm2 delete %s (estado previo: %s)", n,
                         "/".join(str(e["status"]) for e in procs[n]))
                pm2("delete", n)

        log.info("    intento %d/%d: pm2 start ecosystem.config.js (en %s)",
                 intento, REINTENTOS + 1, dir_cliente)
        codigo, salida = pm2("start", "ecosystem.config.js", cwd=dir_cliente)
        for l in lineas_pm2(salida):
            log.info("    %s", l)
        errores = [l for l in lineas_pm2(salida) if "[ERROR]" in l]

        if codigo != 0 or errores:
            ultimo = "pm2 start falló (código %s): %s" % (codigo, " | ".join(errores) or salida.strip()[-300:])
        else:
            ok, ultimo = esperar_estable(nombres, puerto, VENTANA_ESTABILIDAD, TIMEOUT_INICIO)
            if ok:
                return "INICIADO", ultimo + ("" if intento == 1 else " (intento %d)" % intento)

        log.error("    intento %d falló: %s", intento, ultimo)
        registrar_errores(nombres)
        if intento <= REINTENTOS:
            log.info("    reintento en %ds...", ESPERA_REINTENTO)
            if not esperar(ESPERA_REINTENTO):
                return "FALLO", "servicio detenido"

    if DETENER_SI_FALLA:
        procs = pm2_procesos() or {}
        for n in nombres:
            if n in procs:
                log.warning("    pm2 stop %s para que no quede en bucle de reinicios", n)
                pm2("stop", n)
    return "FALLO", ultimo


def listar_clientes() -> List[str]:
    excluir = {e.lower() for e in EXCLUIR}
    solo = {s.lower() for s in SOLO}
    res = []
    for nombre in sorted(os.listdir(RUTA_APIS), key=str.lower):
        ruta = os.path.join(RUTA_APIS, nombre)
        if not os.path.isdir(ruta) or nombre.lower() in excluir:
            continue
        if solo and nombre.lower() not in solo:
            continue
        if not os.path.isfile(os.path.join(ruta, "ecosystem.config.js")):
            log.info("Se omite %s: no tiene ecosystem.config.js", nombre)
            continue
        res.append(ruta)
    return res


# ------------------------------- secuencia ---------------------------------

def preparar() -> bool:
    encendido = segundos_encendido()
    if encendido is not None and encendido < UPTIME_RECIENTE:
        log.info("El equipo lleva %ds encendido; espera de %ds antes de empezar.",
                 encendido, ESPERA_SI_RECIEN_ENCENDIDO)
        if not esperar(ESPERA_SI_RECIEN_ENCENDIDO):
            return False

    for host, puerto in DEPENDENCIAS_TCP:
        log.info("Esperando dependencia %s:%s ...", host, puerto)
        limite = time.monotonic() + TIMEOUT_DEPENDENCIAS
        while True:
            try:
                with socket.create_connection((host, puerto), timeout=3):
                    log.info("Dependencia %s:%s disponible.", host, puerto)
                    break
            except OSError:
                pass
            if time.monotonic() > limite:
                log.error("Dependencia %s:%s no respondió en %ds; se continúa igual.",
                          host, puerto, TIMEOUT_DEPENDENCIAS)
                break
            if not esperar(5):
                return False

    for intento in range(1, 6):
        codigo, salida = pm2("ping")
        if codigo == 0:
            _, version = pm2("-v")
            log.info("Daemon de pm2 listo (pm2 %s).", (version.strip().splitlines() or ["?"])[-1])
            return True
        log.warning("pm2 ping falló (intento %d/5, código %s): %s",
                    intento, codigo, salida.strip()[-300:])
        if not esperar(15):
            return False
    log.critical("El daemon de pm2 no responde; no se inicia ningún cliente.")
    return False


def secuencia() -> None:
    clientes = listar_clientes()
    log.info("Clientes a iniciar (%d): %s", len(clientes),
             ", ".join(os.path.basename(c) for c in clientes))
    resumen = []
    for i, dir_cliente in enumerate(clientes, 1):
        if detener.is_set():
            break
        nombre = os.path.basename(dir_cliente)
        log.info("---- [%d/%d] %s ----", i, len(clientes), nombre)
        t0 = time.monotonic()
        try:
            estado, detalle = iniciar_cliente(dir_cliente)
        except Exception as e:  # un cliente nunca debe tumbar la secuencia
            log.exception("    error inesperado")
            estado, detalle = "FALLO", "error inesperado: %s" % e
        duracion = time.monotonic() - t0
        nivel = logging.INFO if estado in ("INICIADO", "YA_ACTIVO") else logging.ERROR
        log.log(nivel, "    => %s: %s (%.0fs)", estado, detalle, duracion)
        resumen.append((nombre, estado, detalle, duracion))

        if estado in ("INICIADO", "FALLO") and i < len(clientes):
            log.info("    pausa de %ds antes del siguiente cliente", PAUSA_ENTRE_CLIENTES)
            if not esperar(PAUSA_ENTRE_CLIENTES):
                break

    log.info("================ RESUMEN ================")
    for nombre, estado, detalle, duracion in resumen:
        log.info("%-28s %-10s %5.0fs  %s", nombre, estado, duracion, detalle)
    conteo = {}  # type: Dict[str, int]
    for _, estado, _, _ in resumen:
        conteo[estado] = conteo.get(estado, 0) + 1
    log.info("Total: %s", ", ".join("%s=%d" % kv for kv in sorted(conteo.items())) or "nada")
    if len(resumen) < len(clientes):
        log.warning("Secuencia interrumpida: quedaron %d clientes sin procesar.",
                    len(clientes) - len(resumen))

    if GUARDAR_LISTA_PM2 and not detener.is_set():
        codigo, salida = pm2("save")
        log.info("pm2 save (código %s): %s", codigo, " | ".join(lineas_pm2(salida)))


def vigilar() -> None:
    if INTERVALO_VIGILANCIA <= 0:
        detener.wait()
        return

    def foto() -> Optional[Dict[str, Tuple[str, int]]]:
        procs = pm2_procesos()
        if procs is None:
            return None
        return {n: ("/".join(sorted(str(e["status"]) for e in es)), sum(e["restarts"] or 0 for e in es))
                for n, es in procs.items()}

    previo = foto()
    log.info("Vigilancia pasiva cada %ds (solo registra cambios, no actúa).", INTERVALO_VIGILANCIA)
    while not detener.wait(INTERVALO_VIGILANCIA):
        actual = foto()
        if actual is None:
            continue
        if previo is not None:
            for n in sorted(set(actual) | set(previo), key=str):
                a, p = actual.get(n), previo.get(n)
                if a != p:
                    log.warning("Vigilancia: %s cambió de %s a %s", n,
                                "%s, %d reinicios" % p if p else "(no existía)",
                                "%s, %d reinicios" % a if a else "(ya no está en pm2)")
        previo = actual


def main() -> int:
    global NODE, PM2
    configurar_log()
    for nombre in ("SIGINT", "SIGTERM", "SIGBREAK"):
        if hasattr(signal, nombre):
            signal.signal(getattr(signal, nombre), _senal)

    una_vez = "--una-vez" in sys.argv
    log.info("===== Arranque pm2 iniciado (pid %s, usuario %s%s) =====", os.getpid(),
             os.environ.get("USERNAME", "?"), ", modo --una-vez" if una_vez else "")
    log.info("RUTA_APIS=%s  PM2_HOME=%s", RUTA_APIS, PM2_HOME)
    if not os.path.isdir(PM2_HOME):
        log.warning("PM2_HOME %s no existe: pm2 creará uno nuevo y vacío. "
                    "¿El servicio corre con el usuario correcto?", PM2_HOME)

    try:
        NODE, PM2 = resolver_node_pm2()
    except RuntimeError as e:
        log.critical("%s", e)
        log.critical("Corrija la configuración y reinicie el servicio. Queda en espera.")
        if not una_vez:
            detener.wait()
        return 1
    log.info("node=%s  pm2=%s", NODE, PM2)

    if preparar():
        secuencia()
    if una_vez:
        return 0
    vigilar()
    log.info("===== Arranque pm2 detenido =====")
    return 0


if __name__ == "__main__":
    sys.exit(main())
