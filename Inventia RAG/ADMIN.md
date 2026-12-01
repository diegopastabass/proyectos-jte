# Panel de administración de mtgate

Diseño, 2026-12-01. Complementa [ARQUITECTURA.md](ARQUITECTURA.md).

## 1. Objetivo

Administrar `mtgate` desde el navegador, sin entrar al servidor:

- Dar de alta equipos nuevos (detectados automáticamente) y editar los existentes, con sus bloques, formatos y alias.
- Pausar, reanudar, recargar y reiniciar el servicio.
- Revisar el estado: equipos en línea, últimas tramas, errores, cola pendiente.
- Ver métricas de uso: tramas e inserts por minuto, latencia de la base, CPU, memoria y disco del proceso y del servidor.
- Todo con usuarios, roles y registro de auditoría.

Decisiones tomadas:

- La API del panel vive **dentro de `mtgate`** (Rust/axum), que también sirve el frontend compilado. Es un solo binario.
- La configuración se guarda en **SQLite local** (`mtgate.db`), con versiones, y se exporta a `devices.toml` como respaldo.

## 2. Un proceso, dos planos

```mermaid
flowchart LR
  subgraph mtgate
    direction TB
    subgraph datos[Plano de datos]
      RX[receptor UDP] --> WAL[(WAL)] --> SINK[escritura PostgreSQL]
    end
    subgraph control[Plano de control]
      API[API REST + SSE<br/>axum] --- WEB[frontend React<br/>embebido]
      CFG[(configuración<br/>versionada)]
      MET[métricas]
    end
    API -- pausar / reanudar / recargar --> RX
    API -- pausar / reanudar --> SINK
    CFG -- versión activa --> RX
    RX -. contadores .-> MET
    SINK -. contadores .-> MET
  end
  NAV[navegador] -- HTTPS --> NGINX[nginx] -- 127.0.0.1:7180 --> API
  MT[equipos MT] -- UDP 7110 --> RX
  SINK --> PG[(RDS)]
```

El plano de control **nunca se detiene desde el panel**, porque detenerlo dejaría el panel sin acceso. Lo que se controla es el plano de datos:

| Acción | Efecto | Riesgo | Rol mínimo |
|---|---|---|---|
| **Pausar escritura** | Se sigue recibiendo y confirmando, y las tramas se acumulan en el WAL. Sirve para mantenciones de RDS o de las tablas | Ninguno: al reanudar se escribe todo lo pendiente | operador |
| **Reanudar escritura** | Vacía el WAL hacia PostgreSQL | — | operador |
| **Recargar configuración** | Aplica la versión publicada sin cortar la recepción (cambio atómico) | Ninguno | operador |
| **Pausar recepción** | Cierra el socket UDP: no se reciben ni confirman tramas | **Alto.** Los equipos reintentan y después pueden descartar eventos. Pide confirmación escribiendo el nombre del servicio y un motivo | admin |
| **Reanudar recepción** | Vuelve a abrir el socket | — | admin |
| **Reiniciar proceso** | El proceso termina con un código acordado y systemd (o Docker) lo vuelve a levantar. El panel muestra "reconectando" | Corte de unos segundos. El WAL conserva lo pendiente | admin |

Para detener el proceso por completo hay que entrar al servidor (`systemctl stop mtgate`). Es a propósito.

## 3. Almacenamiento local (`mtgate.db`, SQLite en modo WAL)

| Tabla | Contenido |
|---|---|
| `config_versions` | `id, created_at, user_id, comment, toml, published_at`. Cada publicación es una versión completa. Volver atrás es activar una versión anterior |
| `config_draft` | Borrador en edición por usuario, con validación antes de publicar |
| `wal_frames` | Tramas crudas pendientes y entregadas: hora, IP:puerto, bytes, estado, intentos |
| `discovered_devices` | Series que envían tramas y no están configuradas: primera y última vez, IP:puerto, cantidad, bloques y valores de su último evento |
| `metrics_minute` | Serie por minuto (tramas, inserts, errores, latencia, CPU, memoria, disco, por equipo cuando aplica). Se conserva 30 días |
| `users` | `username, password_hash (argon2id), role, active, created_at, last_login` |
| `sessions` | Hash del token, usuario, vencimiento, IP y navegador |
| `audit_log` | Quién hizo qué, cuándo y desde dónde: acción y detalle en JSON |

**`devices.toml` sigue existiendo como respaldo.** Cada publicación lo reescribe junto a la base, y se puede importar o exportar desde el panel. Así la configuración puede seguir respaldándose en git.

La URL de PostgreSQL **no se guarda ni se muestra en el panel**: viene de la variable de entorno `MTGATE_DATABASE_URL`. El panel solo informa si la conexión está bien.

## 4. Autenticación y seguridad

- **Usuarios locales** con contraseña en argon2id. El primer administrador se crea en el servidor con `mtgate user add <usuario> --role admin` (la contraseña se pide por consola), como el `npm run crear-admin` de las otras apps.
- **Roles**, con la misma convención de la casa:
  - **lector**: ve todo.
  - **operador**: edita alias, pausa y reanuda la escritura, recarga la configuración y publica cambios de bloques y alias.
  - **admin**: además da de alta y elimina equipos, pausa la recepción, reinicia el proceso, cambia la configuración del servidor y administra usuarios.
- **Sesión en cookie `HttpOnly; Secure; SameSite=Strict`**, con un token opaco que se guarda hasheado en `sessions` y vence a las 8 h.
  - Es distinto del JWT en `localStorage` de las otras apps: un XSS no puede robar la sesión, y cerrar sesión o desactivar un usuario la invalida al instante.
  - En las peticiones que modifican algo se exige además el encabezado `X-Requested-With` y que el `Origin` coincida.
- **Login:** máximo 5 intentos por minuto por IP y por usuario. Los fallos quedan en la auditoría.
- **Exposición:** la API escucha solo en `127.0.0.1:7180` y se publica por nginx con TLS en `https://app.jteanalytics.cl/mtgate/`. Opcionalmente, nginx puede restringirla a una lista de IP.
- **Auditoría:** toda acción que cambia algo (publicar, volver atrás, pausar, reiniciar, usuarios) pide confirmación y queda registrada. Pausar la recepción y reiniciar exigen además un motivo.

## 5. Pantallas

| Pantalla | Contenido |
|---|---|
| **Inicio** | Estado del receptor y de la escritura, tiempo en marcha, versión de la configuración activa. Tarjetas: equipos en línea/fuera de línea, tramas/min, inserts/min, errores/h, pendientes en el WAL, latencia de RDS, CPU y memoria del proceso y del servidor, disco libre. Gráfico de las últimas 24 h |
| **Equipos** | Tabla con nombre, serie, última trama ("hace 3 min"), IP:puerto, tramas en 24 h, errores y estado según un umbral de inactividad configurable. Búsqueda y filtros |
| **Detalle de equipo** | Bloques y tags con **valor en vivo**, alias editables en la misma tabla, últimas tramas crudas decodificadas, gráfico de actividad, deshabilitar o eliminar |
| **Detectados** | Series que envían datos sin estar configuradas, con los bloques que traen sus eventos. El botón **Dar de alta** abre un asistente con todo prellenado: nombre, tabla destino, formato por bloque y alias. Así se "conectan equipos nuevos" |
| **Configuración** | Borrador frente a versión activa, diferencias, publicar con comentario, historial y volver atrás. Importar `sample.xml` + `mt_aliases` o un TOML; exportar TOML |
| **Servicio** | Botones de §2 con su confirmación. Parámetros del servidor (`ack_policy`, `timestamp`, umbral de inactividad). Registro reciente del proceso con filtro por nivel y por equipo |
| **Métricas** | Históricos de hasta 30 días: inserts/min, tramas/min (total y por equipo), errores por tipo, latencia de RDS, CPU, memoria, disco. Exportar CSV |
| **Usuarios** y **Auditoría** | Solo admin |

Para validar los tags antes de publicar, el panel aplica la misma lógica de `mt-config` (`DeviceTags`) y muestra los nombres resultantes y su valor con el último evento recibido.

## 6. API

Toda la API vive bajo `/api` y usa JSON. Las actualizaciones en vivo van por **Server-Sent Events**, que funcionan sin configuración extra a través de nginx.

| Método y ruta | Uso | Rol |
|---|---|---|
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Sesión | — |
| `GET /api/status` | Estado de los planos, versión activa, contadores | lector |
| `GET /api/events` (SSE) | Estado, métricas cada 5 s, tramas y valores nuevos | lector |
| `GET /api/devices`, `GET /api/devices/{serial}` | Lista y detalle con últimos valores | lector |
| `GET /api/devices/{serial}/frames?limit=` | Últimas tramas crudas decodificadas | lector |
| `GET /api/discovered` | Equipos detectados sin configurar | lector |
| `GET/PUT /api/config/draft`, `POST /api/config/draft/validate` | Edición del borrador y validación (tags resultantes, errores) | operador |
| `POST /api/config/publish`, `GET /api/config/versions`, `POST /api/config/versions/{id}/activate` | Publicar, historial, volver atrás | operador (equipos: admin) |
| `POST /api/config/import`, `GET /api/config/export` | `sample.xml` + `mt_aliases` o TOML | admin / lector |
| `POST /api/service/{receiver,sink}/{pause,resume}`, `POST /api/service/reload`, `POST /api/service/restart` | Control del servicio | §2 |
| `GET /api/metrics?from=&to=&keys=&device=` | Series históricas | lector |
| `GET /api/logs?level=&device=` | Registro reciente | lector |
| `GET/POST/PATCH /api/users`, `GET /api/audit` | Administración | admin |
| `GET /metrics` | Prometheus, solo desde localhost | — |

## 7. Métricas

- **Del servicio**, con contadores atómicos en memoria:
  - Tramas recibidas, válidas, duplicadas y con error (de CRC o de formato).
  - Confirmaciones enviadas, filas insertadas y fallidas, lotes, latencia de inserción.
  - Tramas pendientes en el WAL y equipos activos.
  - Por equipo: tramas, errores y última trama.
- **Del proceso y del servidor**, con el crate `sysinfo` cada 5 s:
  - CPU y memoria (RSS) del proceso.
  - CPU, memoria y carga del servidor.
  - Disco libre en el directorio de datos.
- **Historia:** cada minuto se guarda una fila agregada en `metrics_minute`, con 30 días de retención, que alimenta los gráficos. El estado en vivo va por SSE.
- **Alertas** (etapa posterior): equipo sin datos por más del umbral, WAL creciendo o RDS caído. Se notifican por el canal de WhatsApp que ya usa el monitor de desconexión.

## 8. Frontend

- **Stack de la casa:** React 19 + Vite + TypeScript + Bootstrap 5 + bootstrap-icons + Chart.js (`react-chartjs-2`) + react-router. Va en `mtgate/web/`.
- **Base configurable** (`/mtgate/`), con el mismo patrón de `base` en `vite.config.ts` que usan los dashboards.
- **Compilación:** `web/dist` se **embebe en el binario** con `rust-embed`, así que el despliegue sigue siendo un solo archivo. En desarrollo, Vite corre con un proxy a `localhost:7180`.
- **Sin estado global pesado:** un cliente `api.ts` con `fetch` (cookies incluidas), un hook para SSE y páginas por ruta.

## 9. Crates nuevos en `mtgate`

`axum` (HTTP), `tower-http` (estáticos, compresión, límites), `tokio`, `sqlx` (SQLite y PostgreSQL), `argon2`, `rand` (tokens), `sysinfo`, `rust-embed`, `arc-swap` (cambio atómico de la configuración), `tracing` + capa propia con buffer circular para `/api/logs`, `metrics-exporter-prometheus`.

## 10. Orden de desarrollo

1. **Núcleo de `mtgate`:** receptor UDP, WAL, confirmación, escritura PostgreSQL, `mtgate.db` con versiones de configuración, control de pausa y recarga. Todavía sin panel.
2. **Plano de control:** API, usuarios, sesiones, roles, auditoría, `mtgate user add`, métricas y SSE.
3. **Frontend**, por pantallas: login → inicio → equipos y detalle (alias) → detectados y alta → configuración y versiones → servicio → métricas → usuarios y auditoría.
4. **Despliegue:** unidad systemd, ruta en nginx y Docker.

Cada etapa se prueba con el simulador oficial y con un emisor de eventos `'z'` (`mt-tools sim`), antes de tener capturas reales.

## 11. Riesgos

- **El panel es una puerta de entrada al servicio.** Se mitiga con TLS, cookie estricta, roles, límite de intentos, auditoría, API solo en localhost detrás de nginx y, opcionalmente, una lista de IP permitidas.
- **Pausar la recepción puede perder eventos**, según cuánto reintenten los equipos. Por eso solo puede hacerlo admin y con confirmación, y se recomienda pausar la escritura en su lugar. El comportamiento real de los MT sin confirmación hay que medirlo con el simulador o en terreno.
- **Cambios de configuración que rompan nombres de tags** afectan a las APIs de los clientes. El panel muestra las diferencias de nombres antes de publicar y se puede volver atrás con un clic.
