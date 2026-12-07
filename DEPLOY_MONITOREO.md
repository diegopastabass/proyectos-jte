# Checklist de deploy: monitoreo unificado de estanques

Contexto y análisis completo en [HOMOGENEIZACION_MONITOREO.md](HOMOGENEIZACION_MONITOREO.md).

## Cómo funciona ahora

- **Un solo script**: [`MonitorEstanques/monitorEstanques.py`](MonitorEstanques/monitorEstanques.py). Se copia idéntico a cada sitio **con el nombre de archivo que ya tenía**, así que pm2, NSSM o el programador de tareas no cambian.
  - Después de editarlo: `python MonitorEstanques/sincronizar.py`
  - Para verificar que todas las copias son iguales: `python MonitorEstanques/sincronizar.py --verificar`
- **Lo propio de cada sitio** está en `<Sitio>/monitor_config.json` (estanques, endpoints, divisor, umbrales por defecto) y en el `.env` (credenciales y overrides). Ambos se releen en cada ciclo, así que no hace falta reiniciar para cambiar un umbral.
- **Overrides en `.env`**:
  - Umbrales: `NIVEL_ALERTA_<ID>`, `NIVEL_ALERTA`, `NIVEL_REBALSE_<ID>`. Se mantienen las claves que ya existían (`NIVEL_ALERTA`, `NIVEL_ALERTA_CERRO`, `NIVEL_ALERTA_50`, etc.).
  - Parámetros: `REPETIR_ALERTA_MINUTOS` (si no está, se usa el antiguo `INTERVALO_MINUTOS`), `UMBRAL_DESCONEXION_MINUTOS`, `VENTANA_VACIADO_MINUTOS`, `ALERTAR_NIVEL_ESTABLE`, etc. La lista completa está en `PARAMETROS_DEFECTO`, al inicio del script.
- **Credenciales**: acepta `API_TOKEN` o `TOKEN`, `API_TO` o `TO`, y `API_TO_ADMIN` o `TO_ADMIN`. Con eso se elimina el problema de nombres distintos entre el código y el `.env`.
- **Archivos que genera junto al script**: `logs_monitor.txt` (rotativo, 5 × 5 MB) y `estado_monitor.json` (estado de alertas y desconexiones, para no repetir avisos al reiniciar). Ambos están en `.gitignore`.
- **Nombres visibles en modo `sensor`** (v1.1.0): `conexion.nombres` en `monitor_config.json` mapea cada sensor a un nombre para los avisos (si falta, se usa `Sensor: <nombre>`). Es opcional, así que los sitios con la v1.0.0 no necesitan actualizarse.
- **Destino de la desconexión** (v1.2.0): `DESTINO_DESCONEXION` en `parametros` de `monitor_config.json` (o en `.env`) acepta `admin` (por defecto, grupo admin) o `cliente` (`API_TO`). Aplica a la alerta de desconexión y a la de conexión restablecida; las alertas de API y de reinicio siguen yendo al admin. Sitios que lo usan: **Idahue** (2026-11-28). Los demás sitios siguen en `admin` sin cambios.
- **Fuente MySQL para sitios sin API** (v1.4.0): con `"fuente": "mysql"` en `monitor_config.json` el script lee la tabla cruda (`mt_name`, `mt_value`, `mt_time_2`) directo de MySQL, con las credenciales `MY_HOST`, `MY_USER`, `MY_PASSWORD`, `MY_DATABASE` (y `MY_PORT`) del `.env`. Cada estanque lleva `sensor` (el `mt_name`) en vez de `endpoint`, y `conexion` lleva la lista `sensores` (se revisa la hora del último dato de cada uno). La hora sin zona se interpreta como hora de Chile (`mysql.zona_horaria`). Una base caída da **un** aviso "ALERTA BASE DE DATOS" al admin tras `UMBRAL_FALLOS_API` ciclos. Necesita `mysql-connector-python` (ya está en `requirements.txt`); los sitios con API no cambian. Sitios que lo usan: **Guindo** (2026-12-07).
- **Prueba sin enviar mensajes**: `python <script>.py --una-vez --sin-enviar` ejecuta un ciclo, imprime los mensajes que enviaría y no guarda estado.

### Pasos comunes para cada sitio (marcados como "pasos comunes" más abajo)

1. Instalar dependencias en el servidor: `pip install -r requirements.txt` (copiar [`MonitorEstanques/requirements.txt`](MonitorEstanques/requirements.txt)). En Windows instala `tzdata` para mostrar la hora de Chile.
2. Copiar el script y `monitor_config.json` a la carpeta del servicio en el servidor.
3. Revisar que el `.env` **del servidor** tenga (plantilla en [`MonitorEstanques/env.example`](MonitorEstanques/env.example)) `API_URL`, `API_TOKEN`/`TOKEN`, `API_TO`/`TO` y `API_TO_ADMIN`. Los `.env` locales ya se actualizaron, pero no están en git, así que hay que replicarlos a mano.
4. Ejecutar `python <script>.py --una-vez --sin-enviar` en el servidor y revisar la salida.
5. Reiniciar el servicio y revisar `logs_monitor.txt` en los primeros minutos.
6. Desde el servidor puedes borrar el log antiguo (`logs_*.txt`, `logs.txt`), que ya no se escribe.

---

## Fase 0: tareas manuales de seguridad

- [x] **Cambiar la contraseña de MySQL** (usuario `INFORMATICO`, host `3.235.75.8`). Estaba escrita en `Marchigue/tankService.py` y sigue en el historial de git.
- [x] **Cambiar la contraseña de PostgreSQL RDS** (usuario `JTEanalytics`). Estaba en `Bucalemu/tankServiceBucalemu copy.py` (eliminado, pero sigue en el historial). Después hay que actualizar todos los `.env` y APIs que la usan.
- [x] **Regenerar el token de UltraMsg** (`instance79783`), que estaba en los dos archivos anteriores, y actualizar todos los `.env`.

## Fase 1: APIs (desplegar antes que los monitores que dependen de ellas)

Ninguno de estos cambios altera lo que reciben los dashboards cuando no se envía `?limit=`.

- [x] **Auquinco** (`Auquinco/api-auquinco`): `/nivel?limit=N` devuelve los N registros más recientes. Antes ignoraba `limit` y el monitor tomaba los 2 más antiguos de las últimas 6 h.
  - Verificar: `curl "https://app.jteanalytics.cl/auquinco/nivel?limit=3"` → 3 registros con la hora actual.
- [x] **Cocalan** (`Cocalan/api-cocalan`): `/nivel?limit=N` devuelve las N lecturas más recientes. Antes devolvía las más antiguas de las últimas 6 h.
  - **Corrección del 2026-10-27:** con `limit=3` llegaba 1 solo registro. La tabla repite cada lectura unas 10 veces con el mismo `mt_time_2`, que es la PK de la entidad, y TypeORM fusionaba esas filas después del `LIMIT`. Ahora usa SQL con `DISTINCT ON (mt_time_2)`. **Hay que volver a desplegarla.**
  - Verificar: `curl "https://app.jteanalytics.cl/cocalan/nivel?limit=3"` → 3 registros recientes con horas distintas.
- [x] **Carmen** (`Carmen/api-carmen`): `/nivel_bajo` y `/nivel_sentina` aceptan `?limit=` (100 por defecto).
- [x] **González** (`Gonzalez/api-gonzalez`): `/nivel` y `/nivel2` aceptan `?limit=` (100 por defecto).
- [x] **Aromos** (`Aromos/api-aromos`): `/nivel` y `/nivel2` aceptan `?limit=` (300 por defecto).
- [x] **Nerquihue** (`Nerquihue/api-nerquihue-pg`): ya respetaba `?limit=` (verificado en vivo: `limit=50` devuelve 50). Solo se agregó validación y el tope de 5000 filas, igual que en las demás APIs. **Desplegarla es opcional.** La versión antigua `api-nerquihue` se eliminó por estar en desuso.
- [x] **Bucalemu** (`Bucalemu/api-bucalemu-postgres`): endpoints nuevos `/metrics/nivel_nilahue`, `/nivel_casuto`, `/nivel_bucalemu_bajo` y `/nivel_bucalemu_alto`.
  - Aceptan `?limit=N` o `?start=YYYY-MM-DD&end=YYYY-MM-DD` (días completos, `end` inclusivo). Casuto se entrega en metros (÷100).
  - Son las mismas URLs que **ya usa el dashboard** (`DashboardBucalemuNuevo`), que hoy reciben 404, así que el filtro por fecha de esos gráficos también queda arreglado.
  - Verificar: `curl "https://app.jteanalytics.cl/bucalemu/metrics/nivel_casuto?limit=3"` → valores en metros.

## Fase 2: monitores por sitio

Al final de la Fase 2, ejecutar `python MonitorEstanques/sincronizar.py --verificar` → 25 ✓.

### Sitios que ya consultaban la API

- [ ] **Cuevas**: `Cuevas/tankService.py` + `monitor_config.json`
  - Pasos comunes. El `.env` del servidor está en `C:\AutomatizationServices\cuevas\.env`; la API lee `NIVEL_ALERTA` desde ahí y el monitor lo sigue respetando.
  - ⚠️ Hoy el estanque está en **0.19 m y estable**. No alerta porque no baja (igual que antes). Confirmar si es real.
- [ ] **Zuñiga**: `Zuniga/tankService.py` + `monitor_config.json`
  - Pasos comunes. Corrige el aviso de desconexión, que antes se repetía cada 5 min.
- [ ] **Puquillay**: `Puquillay/tankService.py` + `monitor_config.json`
  - Pasos comunes. Antes leía `TOKEN`/`TO`, pero el `.env` tiene `API_TOKEN`/`API_TO`, así que **probablemente nunca envió alertas**. Revisarlo en el servidor.
  - ⚠️ Al 2026-10-26 el equipo lleva **3 días sin datos**: va a llegar un aviso de desconexión apenas se despliegue.
- [ ] **Manzano**: `Manzano/tankService.py` + `monitor_config.json`
  - Pasos comunes. Mantiene la alerta aunque el nivel esté estable (`ALERTAR_NIVEL_ESTABLE: true`), como antes.
- [ ] **California**: `California/tankService.py` + `monitor_config.json`
  - Pasos comunes. Unidad `%`; umbrales `NIVEL_ALERTA_CERRO` y `NIVEL_ALERTA_METALICO`.
- [ ] **Compañía**: `Compania/tankService.py` + `monitor_config.json`
  - Pasos comunes. Revisa cada 1 min (antes cada 30) y repite la alerta cada 30 min, como antes.
- [ ] **Cumpeo**: `Cumpeo/tankService.py` + `monitor_config.json`
  - Pasos comunes. Su API entrega hora Chile sin zona horaria, y `zona_horaria_api: America/Santiago` lo interpreta bien. En Windows esto requiere `tzdata`; sin él usa la zona del servidor.
  - Mantiene la alerta con nivel estable, como antes.
- [ ] **Hornillas**: `Hornillas/tankServiceHornillas.py` + `monitor_config.json`
  - Pasos comunes. Umbrales `NIVEL_ALERTA_50` y `NIVEL_ALERTA_100`.
- [ ] **Villa Carmen**: `VillaCarmen/monitorEstanqueVillaCarmen.py` + `monitor_config.json`
  - Pasos comunes. **La API entrega cm**: ahora se divide por 100. Antes comparaba 336 contra 2, así que **la alerta de nivel nunca podía dispararse**.
- [ ] **Cocalán**: `Cocalan/monitorEstanqueCocalan.py` + `monitor_config.json`
  - **Requiere la Fase 1 (Cocalan)**. Sin ella, avisa que lleva unas 5 h desconectado.
  - Pasos comunes.
  - ⚠️ Confirmar el sensor: `/nivel` usa `SSR_COCALAN--slave.nivel`, pero el snapshot calcula el vaciado con `SSR_COCALAN--slave.estanque`.
- [ ] **Auquinco**: `Auquinco/monitorEstanqueAuquinco.py` + `monitor_config.json`
  - **Requiere la Fase 1 (Auquinco)**.
  - Pasos comunes. **La API entrega cm**: ahora se divide por 100 (antes nunca alertaba). También tenía el problema `TOKEN`/`API_TOKEN`.
- [ ] **Nerquihue**: `Nerquihue/monitorEstanqueNerquihue.py` + `monitor_config.json`
  - Pasos comunes.
- [ ] **Los Boldos**: `Boldos/monitorBoldos.py` + `monitor_config.json`
  - Pasos comunes. Ahora incluye la **desconexión por sensor** del snapshot (umbral de 10 min) que hacía `connectionMonitorBoldos.py`.
  - [ ] **Detener y eliminar** en el servidor el proceso de `connectionMonitorBoldos.py` (ya se eliminó del repo).
  - Reinicio automático de un servicio Windows: definir `REINICIO_SERVICIO_WINDOWS=<nombre exacto en services.msc>` en el `.env` **solo** si el monitor corre en el mismo servidor Windows. Antes tenía un nombre de ejemplo y siempre fallaba.

### Sitios migrados de base de datos a API

En estos sitios ya no se necesitan `mysql-connector-python` ni `psycopg2`.

- [ ] **Ranguil**: `Ranguil/MonitoreoEstanqueRanguil.py` + `monitor_config.json`
  - Pasos comunes. Usa `/ranguil/nivel` (÷100) y `/nivel2`, más la desconexión del equipo por snapshot.
  - [ ] **Detener y eliminar** en el servidor el proceso de `ConnectionMonitorRanguil.py`. Ojo: ese avisaba al **grupo del cliente** y ahora la desconexión va al admin.
- [ ] **Carmen Bajo**: `Carmen/monitorEstanqueCarmen.py` + `monitor_config.json`
  - 2026-12-04: copiado a LINUX_02 (`~/compartido/monitores/carmen/`, `monitor-carmen.service`), activo con v1.3.0 (alerta de pérdida de señal: Cerro, 10 lecturas, a admin). Las copias del repo de los demás sitios quedaron en v1.3.0, compatible (la alerta viene desactivada); no desplegadas. Comandos en `Carmen/DOCUMENTACION.md`.
  - Recomendado tener antes la Fase 1 (Carmen). Sin ella funciona igual, pero con 100 muestras.
  - Pasos comunes. Antes **se caía con la primera alerta** (`NameError`) y leía `API_TOKEN` cuando el `.env` tiene `TOKEN`.
- [ ] **Los Aromos**: `Aromos/monitorAromos.py` + `monitor_config.json`
  - Pasos comunes.
- [ ] **Idahue**: `Idahue/monitorEstanqueIdahue.py` + `monitor_config.json`
  - Pasos comunes.
  - ⚠️ Al 2026-10-26 **Planta 1 lleva 20 días y Planta 2 lleva 11 días sin datos**: llegará un aviso de desconexión.
- [ ] **González**: `Gonzalez/monitorEstanqueGonzalez.py` + `monitor_config.json`
  - Pasos comunes.
- [ ] **Marchigüe**: `Marchigue/tankService.py` + `monitor_config.json`
  - Pasos comunes. Usa `https://app.jteanalytics.cl/trinidad/nivel` (÷100), verificado con datos reales.
  - [ ] Crear el `.env` en el servidor. Antes no tenía y las credenciales estaban en el código; el `.env` local ya tiene `API_URL`, `API_TOKEN`, `API_TO` y `API_TO_ADMIN`.
- [ ] **Bucalemu**: `Bucalemu/tankServiceBucalemu.py` + `monitor_config.json`
  - **Requiere la Fase 1 (Bucalemu)**. Sin ella recibe 404.
  - Pasos comunes. Mantiene sus umbrales: crítico 1 m (Alto y Casuto 2 m), rebalse 4.25/4.30 m, y repetición cada 30 min.
  - [ ] Agregar al `.env` del servidor `API_URL`, `API_TOKEN`, `API_TO` y `API_TO_ADMIN`. El `.env` local no los tenía: los valores salieron de la copia con credenciales que se eliminó.

- [ ] **APR Guindo Alto**: `Guindo/monitorEstanqueGuindo.py` + `monitor_config.json` (2026-12-07, v1.4.0, **sin API**: `"fuente": "mysql"`, tabla `apr_guindo_alto`)
  - Pasos comunes, con `mysql-connector-python` instalado. El `.env` necesita además `MY_HOST`, `MY_USER`, `MY_PASSWORD` y `MY_DATABASE` (los mismos que usaba el script anterior).
  - Estanque: `BOMBA_GUINDO_ALTO--slave.REG116` ÷100, crítico 1,5 m y rebalse 3,4 m (los del script anterior). Desconexión por sensor de los dos equipos: `BOMBA_GUINDO_ALTO--slave.bomba` y `TK_GUINDO_ALTO--slave.estanque`. Si cae el equipo bomba, el aviso agrupado lista el estanque y el equipo bomba.
  - Probado el 2026-12-07 contra la BD real (lecturas cada 2 min, nivel 2,88 m) y con un UltraMsg falso: desconexión, sin repetición, recuperación, BD caída (un aviso), BD recuperada y nivel crítico.
  - [ ] Agregar `API_TO_ADMIN` al `.env` del servidor (el local ya lo tiene). Antes la desconexión no existía y el script leía `API_TOKEN`/`API_TO` con un `.env` que tiene `TOKEN`/`TO`, así que **las alertas no salían**.
  - Corrige los bugs del script anterior: tiempo de vaciado que volvía a 0 a las 24 h, "Todo normal" justo después de alertar y alerta cada 5 min por una sola bajada entre dos lecturas (ahora usa regresión en 30 min).
  - El log pasa de `logs.txt` a `logs_monitor.txt`.

### Solo desconexión

- [ ] **Araucarias**: `Araucarias/connectionService.py` + `monitor_config.json`
  - Pasos comunes. Compara en UTC: se eliminó el `DESFASE_BACKEND = 3h` fijo, que fallaba con el cambio de horario de abril.
  - Ya no necesita la librería `schedule`. Puedes borrar el `connection_state.json` antiguo.
- [ ] **Viña Montes**: `Montes/monitorMontes.py` + `monitor_config.json` (agregado 2026-11-12, script v1.1.0)
  - Pasos comunes. Vigila `/montes/latest` en modo `sensor`, solo los caudales (uno por equipo: Riles y General); los totalizadores llegan en el mismo mensaje MQTT y se ignoran para no duplicar avisos.
  - **Requiere el `providerMontes.py` nuevo**: el antiguo reinsertaba el último valor cada 10 min aunque el MQTT estuviera caído, así que la hora de `/latest` seguía avanzando y la desconexión no se notaba. El nuevo ya no envía alertas propias (las reemplaza este monitor).
  - Usa el mismo `.env` del provider (carpeta `Montes`); hay que agregarle `API_TO_ADMIN` en el servidor (el local ya lo tiene).
- [ ] **Undurraga**: `Undurraga/monitorUndurraga.py` + `monitor_config.json` (agregado 2026-11-18)
  - Pasos comunes. Vigila `/undurraga/snapshot` en modo `sensor`: caudales 1 y 2 (uno por equipo) y la piscina; ignora los totalizadores 3 y 4 y el sensor 6 (prueba).
  - ⚠️ Al 2026-11-18 los equipos 1 y 2 llevan **329 días** y la piscina **176 días** sin datos: el aviso llega apenas se despliegue.
  - El `.env` local (`Undurraga/.env`) ya tiene `API_URL`, `API_TOKEN` y `API_TO_ADMIN`; hay que replicarlo en el servidor.
- [ ] **Viveros**: `Viveros/services/monitorConexionViveros.py` + `Viveros/services/monitor_config.json` (agregado 2026-11-18)
  - Pasos comunes, en `C:\AutomatizationServices\Viveros\` (comparte el `.env` con `brokerViverosTempHumedad.py` y `monitorUnificado.py`). Vigila `/viveros/latest` en modo `sensor`: T de calor (5), T de frío (6) y exterior (7); ignora las humedades (llegan en el mismo mensaje) y los estados 1 y 2 (sin datos desde el 2026-07-31, pendiente de confirmar con el cliente).
  - El `.env` local (`Viveros/services/.env`) ya tiene `API_TO_ADMIN`; hay que agregarlo en el servidor.
  - Convive con `monitorUnificado.py` v2.0.0 (alarmas de rango con estado, sensor sin variación). Ese monitor ya no avisa caídas de la API ni datos viejos: lo hace este. **Detener y borrar** del servidor `monitorTemperatura.py`, `monitorHumedad.py` y `monitorTemperaturaAmbiental.py` si siguen corriendo.

## Fase 3: servicios corregidos sin migrar

- [ ] **Olivar Bajo**: `Olivar_Bajo/services/MonitoreoEstanqueOlivarBajo.py`
  - Sigue leyendo PostgreSQL porque no encontré la ruta pública de `api-olivar`.
  - Correcciones:
    - `.env` y log con ruta absoluta;
    - log rotativo;
    - timeout al enviar;
    - el ciclo ya no muere ante un error inesperado;
    - **nueva alerta al admin si el equipo deja de escribir más de 30 min**: antes solo detectaba el sensor en 0;
    - `sensor_id = '1'`: la columna es `varchar`, y comparar contra el número `1` falla en PostgreSQL.
  - [ ] Agregar `API_TO_ADMIN` al `.env` del servidor (el local ya lo tiene) y reiniciar.
- [ ] **Zuñiga, latido diario**: `Zuniga/healthCheckService.py`
  - Solo cambió la carga del `.env`, que ahora usa ruta absoluta.
  - Sigue enviando el "todo OK" al **grupo del cliente** (decisión pendiente, ver abajo).

## Fuera de esta implementación

- **Guindo** ya está en el monitor unificado con `"fuente": "mysql"` (v1.4.0, ver Fase 2). Queda la copia antigua `Llaveria/monitorEstanqueGuindo.py`, que se puede borrar.
- **Llaveria** (`Llaveria/monitorEstanqueLlaveria.py`): sin API. **No se tocó**; se puede migrar igual que Guindo (`"fuente": "mysql"`, tabla `apr_llaveria`, sondajes 1 y 2).
  - Llaveria conserva estos bugs:
    - el tiempo de vaciado vuelve a cero a las 24 h;
    - la desconexión compara la hora local con la de la BD.

## Decisiones pendientes

- [ ] **Nivel bajo pero estable**: hoy solo alertan Manzano y Cumpeo (`ALERTAR_NIVEL_ESTABLE: true` en su `monitor_config.json`). Para cambiarlo en otro sitio, agregar `ALERTAR_NIVEL_ESTABLE=true` a su `.env`.
- [ ] **Repetición de alertas de nivel**: 5 min por defecto (30 en Compañía y Bucalemu). Se cambia con `REPETIR_ALERTA_MINUTOS`.
- [ ] **Recordatorio de desconexión**: cada 24 h (`RECORDATORIO_DESCONEXION_HORAS`, 0 lo desactiva).
- [ ] **Nombres de estanques**: en los sitios con un solo estanque se cambió "Estanque Nuevo" por "Estanque". Ajustar `nombre` en `monitor_config.json` si se prefiere otro.
- [ ] **Segundos estanques sin monitorear**: `/cuevas/nivel2`, `/zuniga/nivel2` y `/cumpeo/nivel2`. Para monitorearlos, basta con agregar un estanque al `monitor_config.json`.
- [ ] **Latido de Zuñiga**: ¿enviarlo al admin en vez de al cliente?
- [ ] **Aromos `/nivel2`**: consulta el mismo sensor que `/nivel` y Aromos tiene un solo estanque. ¿Eliminar el endpoint?

## Bugs del análisis y su estado

| Bug | Estado |
|-----|--------|
| B1 Auquinco con datos de 6 h | ✅ API (Fase 1) + el monitor toma siempre los más recientes |
| B2 Cocalan con datos de 6 h | ✅ API (Fase 1), incluye la corrección por filas duplicadas |
| B3 Sensor de Cocalan | ⏳ Confirmar (ver Cocalán) |
| B4 Vaciado vuelve a 0 a las 24 h | ✅ Formato `1 d HH:MM:SS`, con tope "más de 7 días" |
| B5 `.env` y código con nombres distintos | ✅ El monitor acepta ambos nombres |
| B6 Carmen se cae al alertar | ✅ Reemplazado |
| B7 Configuración "dinámica" falsa | ✅ `.env` y json se releen en cada ciclo |
| B8 Zonas horarias mezcladas | ✅ Todo en UTC, con `zona_horaria_api` para Cumpeo y aviso si llegan datos "del futuro" |
| B9 Desfase fijo en Araucarias | ✅ |
| B10 Spam de desconexión en Zuñiga | ✅ Aviso único + recuperación + recordatorio 24 h |
| B11 Proceso muere por error de BD | ✅ Ya no se usa la BD; el ciclo captura cualquier excepción |
| B12 `load_dotenv()` sin ruta | ✅ En todos los servicios tocados |
| B13 Reinicio de Boldos siempre falla | ✅ Configurable y desactivado por defecto |
| Nuevo: Auquinco y Villa Carmen en cm | ✅ Divisor 100 |
| Nuevo: endpoints de nivel de Bucalemu con 404 en el dashboard | ✅ Creados |
| Nuevo: `sensor_id = 1` en Olivar | ✅ |
| S1 Credenciales en git | ✅ Movidas a `.env` y copia eliminada · ⏳ Cambiar claves (Fase 0) |
| Nuevo: lecturas duplicadas por timestamp | ✅ El monitor guarda un valor por timestamp · ✅ Cocalan con `DISTINCT ON` · ⏳ Ver nota abajo |

### Nota: lecturas duplicadas en las tablas

Medido el 2026-10-27, pidiendo `?limit=50`:

- **Cocalan:** llegaban 5 registros, es decir, unas 10 filas por lectura. Ya corregido en la API.
- **Trinidad/Marchigüe:** llegan 50 filas con solo 30 timestamps distintos.
- **Cuevas (45), Hornillas (46), Idahue Planta 2 (43) y Puquillay (28):** se pierden algunas filas por el mismo efecto.

El monitor ya tolera los duplicados. El problema de fondo está en los proveedores de datos, que insertan la misma lectura varias veces y hacen crecer las tablas: conviene revisarlos, empezando por el de Cocalan.
