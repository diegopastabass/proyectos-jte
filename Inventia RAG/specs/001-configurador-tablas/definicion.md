# Documento de Definición: Configurador de tablas en el panel de mtgate

| Campo | Valor |
|-------|-------|
| Cliente | Inventia |
| Carpeta | `Inventia RAG/specs/001-configurador-tablas/` |
| Versión | 1.0 |
| Fecha | 2026-12-11 |
| Estado | **Aprobado** |
| Elaborado por | Desarrollo JTE, con apoyo de IA |
| Aprobado por | Diego Vilches (JTE) — 2026-12-11, por escrito en la sesión de trabajo |

> Complementa [ADMIN.md](../../ADMIN.md) (diseño del panel) y [ARQUITECTURA.md](../../ARQUITECTURA.md).

## 1. Problemática

Hoy, conectar un equipo nuevo a mtgate exige dos pasos fuera del panel web:

1. **Crear su tabla en PostgreSQL a mano**, entrando al servidor por SSH o con DBeaver. mtgate no crea tablas: solo genera el SQL con `mtgate config tables`.
2. **Revisar en el archivo de configuración** que el equipo quedó guardando sus datos.

Si alguno de los dos falla, el equipo transmite, mtgate le confirma cada trama y el panel lo muestra "en línea", pero **sus datos no llegan a la base y nadie se entera**.

Caso real, 2026-12-10 y 11: SSR_VINILLA se dio de alta desde el panel. El alta no definió qué eventos guardar (`msg_log`), así que el equipo quedó en "no guardar nada" y se descartó cada registro de su logger durante unas 21 horas. Además, su tabla nunca se creó en `telemetria_pruebas`. Como las tramas se descartaban antes de escribir, el panel tampoco mostró errores de escritura. Se corrigió a mano por SSH.

## 2. Objetivo

Que una persona con rol admin conecte un equipo o un cliente nuevo **de principio a fin desde el panel**, sin SSH, RDP ni DBeaver, y que el panel **avise en menos de 5 minutos** cuando un equipo transmite pero sus datos no se están guardando.

## 3. Alcance

**Incluye**

- Elegir o crear la tabla destino en el asistente de alta y al editar un equipo.
- Revisar las tablas antes de publicar una configuración.
- Una pantalla de tablas con su estado.
- Avisos cuando un equipo transmite y no se guarda.
- Reprocesar desde el panel las tramas descartadas de un equipo.

**No incluye**

- Borrar, renombrar o cambiar columnas de tablas existentes. El panel solo **crea** tablas.
- Copiar triggers, como el de riego en Zagal. Si una tabla nueva necesita uno, se hace aparte.
- Crear bases de datos o usuarios de PostgreSQL.
- Corregir la hora de los equipos (ver §8).

## 4. Requerimientos

| ID | Requerimiento | Prioridad |
|----|---------------|-----------|
| R01 | El asistente de alta propone una tabla destino: una **nueva** (con un nombre sugerido a partir del equipo) o una **existente** (elegida de la lista de tablas de la base). Lo mismo vale para la tabla del logger | Alta |
| R02 | Antes de publicar, el panel revisa cada tabla que usa la configuración: si existe, si tiene las columnas que escribe mtgate y si se puede escribir en ella. Muestra el resultado por equipo | Alta |
| R03 | Si falta una tabla, un admin la crea desde el panel con la estructura estándar o copiando la estructura de una tabla de referencia. La acción pide confirmación, muestra el SQL que se va a ejecutar y queda en la auditoría | Alta |
| R04 | El alta deja al equipo **guardando todos sus eventos** por defecto (`msg_log = "all"`, igual que los otros 35 equipos). El valor se ve y se puede cambiar en el asistente | Alta |
| R05 | Si un equipo transmite pero sus tramas se descartan por configuración o fallan al escribirse, el panel lo marca en Inicio, en Equipos y en el detalle del equipo, con el motivo | Alta |
| R06 | La pantalla **Tablas** lista cada tabla de la configuración con su estado, los equipos que escriben en ella y la hora del último insert. Ofrece crear las que faltan | Media |
| R07 | Desde el detalle de un equipo, un operador puede **reprocesar** sus tramas descartadas o fallidas que sigan en el WAL (hoy se guardan 7 días) | Media |

**Condiciones**

| ID | Condición |
|----|-----------|
| C01 | Nada de lo anterior requiere entrar al servidor |
| C02 | Solo admin crea tablas. Operador y lector ven el estado |
| C03 | La creación de tablas se puede desactivar con un ajuste del servidor, por ejemplo en producción, si no se quiere que el panel haga cambios en la base. Desactivada, el panel muestra el SQL para que lo ejecute quien administre la base |
| C04 | El panel nunca muestra la URL ni las credenciales de la base (igual que hoy, ADMIN.md §3) |
| C05 | Crear una tabla nunca borra ni modifica datos existentes (`CREATE TABLE IF NOT EXISTS`) |

## 5. Casos de uso

### CU-01: Conectar un equipo nuevo con tabla nueva

- **Actor:** admin
- **Objetivo:** que el equipo quede guardando datos sin salir del panel
- **Pasos:**
  1. En **Detectados**, elige la serie y pulsa **Dar de alta**.
  2. El asistente prellena el nombre, los bloques y los alias, propone la tabla `ssr_nuevo` (marcada "no existe") y deja "guardar todos los eventos".
  3. Pulsa **Revisar**: el panel indica que falta la tabla y muestra el SQL.
  4. Confirma **Crear tabla y publicar**. El panel crea la tabla, publica la versión y registra ambas acciones en la auditoría.
  5. En menos de un minuto, el detalle del equipo muestra el primer insert.
- **Alternativas:**
  - Si la creación está desactivada (C03) o el usuario de la base no tiene permiso, el panel no publica ese equipo y ofrece copiar el SQL.
  - Si la tabla existe con columnas distintas, el panel muestra cuáles faltan y no publica.
- **Requerimientos:** R01, R02, R03, R04

### CU-02: Conectar un equipo a una tabla que ya existe

- **Actor:** admin
- **Pasos:** igual que CU-01, pero en el paso 2 elige una tabla existente. La revisión confirma que es compatible y se publica sin crear nada.
- **Requerimientos:** R01, R02

### CU-03: Detectar un equipo que no está guardando

- **Actor:** operador
- **Pasos:**
  1. En Inicio aparece "1 equipo transmite sin guardar".
  2. En el detalle ve el motivo, por ejemplo "la configuración no guarda loggers" o "la tabla no existe".
  3. Corrige el equipo, o pide a un admin que cree la tabla, y pulsa **Reprocesar** para recuperar lo que sigue en el WAL.
- **Requerimientos:** R05, R07

## 6. Solución propuesta

Todo vive dentro de mtgate, igual que el resto del panel (ADMIN.md §1).

**Revisión de tablas.** mtgate ya tiene la conexión a PostgreSQL. Agrega una consulta a `information_schema` que, para cada tabla de la configuración, comprueba si existe, si tiene las columnas `mt_name`, `mt_value`, `mt_time` y `mt_quality`, y si el usuario de mtgate puede insertar en ella. Se usa en la revisión antes de publicar, en la pantalla Tablas y cada vez que se aplica una configuración nueva.

**Creación.** Hay dos plantillas:

- **Estándar:** la que ya genera `mtgate config tables` (las columnas de MTDP más `mt_time_2` y un índice).
- **Copiar de otra tabla:** `CREATE TABLE … (LIKE <referencia> INCLUDING DEFAULTS INCLUDING INDEXES)`. Respeta los tipos de cada cliente, que en RDS no son iguales para todos.

La creación corre en una transacción, solo con nombres validados, y queda en `audit_log` con el SQL ejecutado. Un ajuste del servidor (por ejemplo `[database] allow_create_tables`) la habilita: activado en `telemetria_pruebas` y por decidir en producción.

**Avisos.** Hoy, una trama que se descarta por configuración queda como `ignored` y no se cuenta como error. Se agrega un contador por equipo de tramas ignoradas y fallidas en la última hora, que alimenta Inicio y Equipos. Cuando falta una tabla, el insert ya falla y la trama queda como `failed` (se conserva siempre), pero el motivo debe verse en el panel y no solo en `journalctl`.

**Reprocesar.** Hoy existen `wal requeue-failed` y `requeue-unsupported`, que actúan sobre todos los equipos. Se agregan la opción por equipo y el estado `ignored`, con un botón en el detalle del equipo.

**Rutas nuevas de la API** (completan ADMIN.md §6):

| Método y ruta | Uso | Rol |
|---|---|---|
| `GET /api/tables` | Estado de cada tabla de la configuración activa o del borrador | lector |
| `GET /api/tables/catalog` | Tablas existentes en la base, para elegir en el asistente | operador |
| `POST /api/tables` | Crear una tabla (plantilla estándar o `like`) | admin |
| `POST /api/devices/{serial}/requeue` | Reprocesar tramas `ignored` o `failed` de un equipo | operador |

`POST /api/config/draft/validate` incluye además la revisión de tablas.

## 7. Criterios de aceptación

| Requerimiento | Se considera terminado cuando… |
|---------------|--------------------------------|
| R01 | En el asistente se puede elegir una tabla existente de la lista o escribir una nueva, y el nombre se valida (solo letras, números y `_`) |
| R02 | Con una configuración que apunta a una tabla inexistente, la revisión la marca y la publicación de ese equipo se bloquea |
| R03 | En `telemetria_pruebas`, un admin crea una tabla desde el panel, aparece en `\dt` y la auditoría registra quién lo hizo y el SQL. Un operador no ve el botón |
| R04 | Un equipo dado de alta con los valores por defecto guarda tanto los eventos como los loggers |
| R05 | Si se repite el caso SSR_VINILLA (equipo sin `msg_log` o sin tabla), Inicio muestra el aviso en menos de 5 minutos |
| R06 | La pantalla Tablas coincide con lo que muestra `\dt` y con los equipos de la configuración |
| R07 | Tras corregir un equipo, **Reprocesar** escribe sus tramas pendientes de los últimos 7 días y el contador de descartadas vuelve a 0 |

## 8. Supuestos y dudas

| Tipo | Detalle | Estado |
|------|---------|--------|
| Duda | **El código fuente del panel no está en el repo.** El binario desplegado (`mtgate-67eea5f-20261209144349`) incluye `crates/mtgate/src/panel/{api,db,mod}.rs` y el frontend, pero el commit `67eea5f` no los tiene. Hay que ubicarlo antes de programar | Abierta: **bloquea** |
| Duda | En el RDS de producción, ¿el usuario de mtgate tendrá permiso para crear tablas, o se usará un rol aparte o se mantendrá el SQL manual? | Abierta |
| Duda | Para un cliente nuevo en producción, ¿qué estructura se usa: la estándar (`varchar`) o la copia de una tabla de referencia de ese cliente? | Abierta |
| Duda | ¿Una tabla por equipo (como hoy) o una tabla por cliente compartida por varios equipos? | Abierta |
| Duda | Las APIs y dashboards que leen estas tablas usan otro usuario de base. ¿Hay que dar `GRANT SELECT` a ese usuario al crear la tabla, y a cuál? | Abierta |
| Supuesto | Las tablas viven en el esquema `public`, como en `telemetria_pruebas` | Por confirmar |
| Supuesto | En `telemetria_pruebas` se puede activar la creación desde ya: el usuario de administración es dueño de las 29 tablas y tiene permiso `CREATE` | Por confirmar (falta comprobarlo con el usuario de mtgate) |
| Fuera de alcance | La hora del equipo (`mt_time`) de SSR_VINILLA y SSR_ZUNIGA va adelantada respecto de la recepción (19:17 y 18:39 contra 17:48 UTC). Es el reloj del equipo, no mtgate. Se registra aparte | — |

## 9. Historial de versiones

| Versión | Fecha | Cambios | Origen |
|---------|-------|---------|--------|
| 0.1 | 2026-12-11 | Primera versión | Incidente de SSR_VINILLA del 2026-12-10/11 y pedido interno: configurar tablas desde el panel, sin RDP |
| 1.0 | 2026-12-11 | Aprobada sin cambios. Las dudas de §8 siguen abiertas y se resuelven antes de la tarea que dependa de cada una | Aprobación escrita del 2026-12-11 |
