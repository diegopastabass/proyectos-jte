# mtgate

Receptor propio para los equipos MT de Inventia, pensado para reemplazar a MT Data Provider (Windows). El diseño está en [../ARQUITECTURA.md](../ARQUITECTURA.md) y el protocolo en [../PROTOCOLO.md](../PROTOCOLO.md).

## Estado

| Crate | Estado |
|---|---|
| `mt-proto` | Cabecera, CRC, confirmaciones, Modbus RTU, evento y logger `'z'`, timestamp empaquetado y formatos de valor. Sin dependencias y sin `unsafe` |
| `mt-config` | Modelo `devices.toml`, importador de `sample.xml` + `mt_aliases`, expansión de tags y conversión de eventos a valores. CLI `mtcfg` |
| `mtgate` | Núcleo del servicio:<br>- receptor UDP con descarte de duplicados<br>- WAL en `mtgate.db` y confirmación después de guardar<br>- escritura en PostgreSQL con reintentos y aislamiento de tramas que fallan<br>- versiones de configuración aplicadas en caliente<br>- pausa de recepción y de escritura<br>- equipos detectados<br>- CLI y simulador de equipos |
| `mt-tools` (`decode/replay/diff/tee`) y panel web | Pendientes (ver `../ARQUITECTURA.md` §10 y `../ADMIN.md`) |

`mt-proto` está verificado contra `virtual_mt_3.exe`, el simulador oficial, bajo Wine. El evento y el logger `'z'` salen del pseudocódigo de dos programas de Inventia (`mt_opc.exe` y uMTDP para Linux, que coinciden) y quedan por confirmar con capturas reales. Los loggers van a `logger_table`, cada registro con su propia hora.

`mt-config` genera, a partir de la configuración de producción, los mismos 375 tags que MTDP registró en `mt_items.log`.

## Despliegue

`deploy/` tiene todo lo necesario para la prueba en un servidor:

| Archivo | Uso |
|---|---|
| `Dockerfile` | Imagen con binario estático (musl) |
| `docker-compose.yml` | `mtgate` + PostgreSQL de prueba |
| `mtgate.env.example` | Variables del servicio |
| `mtgate.service` | Instalación sin Docker, con systemd |
| `mtgate-capture.service` | Captura continua de UDP 7110 |
| `deploy.sh` + `remote-install.sh` | Despliegue sin Docker por SSH: compila aquí, sube el binario, instala el servicio, guarda la versión anterior y publica `devices.toml` si se indica |

Despliegue en un servidor (por ejemplo, el de pruebas `aws-linux02`). `devices.toml` se genera antes con `mtcfg import` y nunca se sube `sample.xml`:

```bash
deploy/deploy.sh aws-linux02 devices.toml
```

En el servidor, `mtg <comando>` ejecuta `mtgate <comando>` con el usuario del servicio (`mtg wal stats`, `mtg discovered`…).

La guía paso a paso está en [../PRUEBA_MVP.md](../PRUEBA_MVP.md).

## Servicio

```bash
cargo build --release -p mtgate
```

```bash
./target/release/mtgate --data /var/lib/mtgate config import-mtdp ../INVENTIA/MTopc2/sample.xml ../INVENTIA/MTopc2/mt_aliases
```

```bash
MTGATE_DATABASE_URL=postgres://usuario:clave@host/telemetria ./target/release/mtgate --data /var/lib/mtgate run
```

Otros comandos (todos aceptan `--data DIR`):

| Comando | Uso |
|---|---|
| `config publish devices.toml --comment "..."` | Publica una versión nueva. El servicio en marcha la aplica en menos de 5 s |
| `config versions` / `config activate <id>` / `config export` | Historial, volver atrás, versión activa |
| `wal stats` | Tramas pendientes, fallidas y no soportadas |
| `wal requeue-failed` / `wal requeue-unsupported` | Devuelve tramas a la cola (después de corregir una tabla o de agregar un decodificador) |
| `wal recent <serie> [n]` | Últimas tramas de un equipo, con estado, tipo, error y bytes en hex |
| `config tables` | SQL para crear las tablas de todos los equipos en una base de prueba |
| `discovered` | Equipos que envían datos sin estar configurados, con los bloques de su último evento |

En el directorio de datos quedan `mtgate.db` (configuración versionada, WAL y equipos detectados) y `devices.toml`, un respaldo legible de la versión activa.

- **Sin `MTGATE_DATABASE_URL`**, el servicio recibe, confirma y acumula en el WAL, pero no escribe en la base.
- **Inserciones:** se hacen con literales, igual que MTDP. Así funcionan con tablas cuyos tipos de columna varían.
- **Errores de datos:** una trama que falla, por ejemplo por un trigger, no bloquea a las demás. Se reintenta con espera creciente y, tras 10 intentos, queda como fallida.

### Simulador de equipos

```bash
cargo run -p mtgate --example sim -- 127.0.0.1:7110 /var/lib/mtgate/devices.toml --interval 5
```

Envía eventos `'z'` con valores al azar para todos los bloques de cada equipo y muestra si llegó la confirmación. Con la configuración de producción, 35 equipos generan los 375 tags. Con `--logger N` envía loggers `'z'` de N registros, uno por minuto hacia atrás.

### Pruebas con PostgreSQL

Las pruebas de `mtgate` usan un PostgreSQL desechable si se indica la URL:

```bash
MTGATE_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55432/postgres cargo test --workspace
```

Esas pruebas borran y vuelven a crear las tablas `ssr_ranguil`, `ssr_decimal` y `parc_57_zagal`. Sin la variable, la prueba con PostgreSQL se omite.

## Configuración

```bash
cargo run -p mt-config --bin mtcfg -- import ../INVENTIA/MTopc2/sample.xml ../INVENTIA/MTopc2/mt_aliases devices.toml
```

```bash
cargo run -p mt-config --bin mtcfg -- check devices.toml ../INVENTIA/MTopc2/mt_items.log
```

```bash
cargo run -p mt-config --bin mtcfg -- items devices.toml SSR_RANGUIL
```

- `import` descarta las credenciales ODBC; la base se configura con la variable `MTGATE_DATABASE_URL`.
- `check` compara los tags generados con los que MTDP registró.
- Una vez revisado, `devices.toml` se versiona en git.

## Uso

```bash
cargo test
```

```bash
cargo run --example decode -- "7f 00 00 01 97 16 28 42 12 34 00 00 00 00 ae f4"
```

```bash
cargo run --example probe -- 127.0.0.1:17110 151.22.40.66 100 4
```

`decode` también lee hex por la entrada estándar, una trama por línea. Sirve con capturas:

```bash
tshark -r mt.pcapng -Y udp.port==7110 -T fields -e data | cargo run --example decode
```
