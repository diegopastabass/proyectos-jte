# uMTDP para Linux frente a mtgate

Revisión del 2026-12-04 del paquete `uMTDP_Linux64_0_0_7/` que envió el desarrollador. El protocolo está en [PROTOCOLO.md](PROTOCOLO.md) y el diseño de mtgate en [ARQUITECTURA.md](ARQUITECTURA.md).

## Qué es el paquete

- **No es un desarrollo independiente: es software de Inventia.** El `readme.txt` dice "uMTDP, (c) Inventia, 2011-2012", y el changelog va de la 0.01 (agosto de 2011) a la 0.07 (octubre de 2012). Inventia es una empresa polaca, de ahí el texto en polaco. Es una versión mínima de MT Data Provider para Linux.
- **Dos binarios x86-64 de 2012:** `uMTDP` (22 KB, sin símbolos) y `mtlib.so` (56 KB), la misma biblioteca de protocolo que `mtlib5.dll` de Windows. **`mtlib.so` conserva los nombres de las funciones** (`hdr_check`, `mt_confirm`, `test_repeated_id`, `crc16`…), lo que confirma muchas de las interpretaciones de la ingeniería inversa.
- **Qué hace:** escucha UDP 7110 (o el puerto que se le pase), decodifica eventos y loggers, y por cada trama crea un CSV en el directorio actual (`msg (<equipo>--<esclavo>) <fecha>.csv` o `log (...)`). No escribe en bases de datos, no usa la configuración de MTDP (`sample.xml`, alias, formatos), no registra nada en pantalla y no tiene configuración aparte de `msg_logger.cfg`.

Por todo eso **no sirve como reemplazo** de MTDP ni de mtgate: no reproduce los nombres de tag, los formatos ni las tablas que leen las APIs. Su valor es como **segunda referencia del protocolo**, compilada por separado de `mt_opc.exe`.

## Diferencias sustanciales

| Tema | uMTDP 0.0.7 | mt_opc.exe (MTDP actual) | mtgate |
|---|---|---|---|
| Destino | Un CSV por trama | PostgreSQL por ODBC, OPC, CSV | PostgreSQL (mismas tablas y filas que MTDP) |
| Nombres de tag | Fijos: `REG<n>`, `AI<n>`, `BI<n>`, `BO<n>`, más `CNT1-8`, `LAT`, `LON` | Según `sample.xml` y `mt_aliases` (`REGF832`, `AIB17:1`, alias) | Igual que mt_opc (375/375 tags verificados) |
| Formatos de valor | Solo enteros de 16 bits sin signo (y 32 bits en CNT, LAT y LON) | `int2`, `long4`, `float4`, `bool`, `signed`, `dreg_order` | Igual que mt_opc |
| Cuándo confirma | Después de escribir el CSV; no confirma lo que no sabe decodificar | Siempre, aunque falle el insert (pierde datos: `odbc_lost.log`) | Después de guardar la trama cruda en el WAL |
| Duplicados | No los descarta | Ventana de 8 ids | Ventana de 8 ids, equivalente a `test_repeated_id` |
| CRC Modbus | No lo valida | Lo valida | Lo valida |
| Largo declarado | No lo compara con el datagrama recibido | No verificado | Lo compara |
| Mensajes que decodifica | Evento y logger `'z'`, logger `'y'` (incluido MT-7x3), evento `'y'` 0/2, `'C'` | Los mismos más `'P'` y escritura hacia equipos | Evento y logger `'z'` (el resto queda en el WAL como `unsupported`, para reprocesarlo) |
| Hora | La de la trama; el logger `'y'` mezcla `mktime` (local) con `gmtime` (UTC) | Según `timestamp` | Según `timestamp`; el logger siempre con la hora del registro |
| Concurrencia | Un hilo; abre y cierra un archivo por trama | No verificado | tokio; WAL y escritura por lotes desacoplados |
| Operación | Sin registro, métricas ni salud | Registros en archivos | Métricas, equipos detectados, CLI de WAL y versiones de configuración |

## Lo que confirma

La lógica de uMTDP coincide byte a byte con lo que habíamos reconstruido de `mt_opc.exe`:

- Cabecera de 16 bytes, CRC con valor inicial = id de trama (`hdr_check`) y forma de la confirmación (`mt_confirm`).
- Despacho por función y subfunción: `'z'` 0/0 evento, `'z'` 0/K logger, `'y'` 0/0 logger, `'y'` 0/2 evento, `'C'`.
- Disposición del evento `'z'`: 0 = `AI`, otro valor = `REG`, cantidad menos uno, timestamp de 6 bytes.
- Fórmula del timestamp empaquetado, idéntica en ambos programas.
- La ventana de duplicados de 8 ids (`test_repeated_id`). mtgate ahora tiene una prueba que compara su regla con esta función en los 65.536 ids posibles.

En PROTOCOLO.md esas secciones pasan de [D] a **[D2]** (decompilado en dos programas).

## Lo que aporta de nuevo

1. **Formato del logger `'z'`**: el byte 19 trae la cantidad de registros, y cada registro tiene su propio timestamp. Antes solo sabíamos que existía. **Ya está implementado en mtgate.**
2. **Formato del logger `'y'`**: fecha base con segundos, período en décimas de segundo y contador por registro. Corrige y completa §5.2.
3. **Formatos del evento `'y'` 0/2 y de `'C'`**, más el logger fijo de los MT-7x3.
4. **Reloj del equipo sin configurar**: si `año-2000 > 37`, Inventia descarta los datos (`Set date and time in MT!`) pero confirma la trama.
5. **Tags de 32 bits del MT-101**: `CNT1-8` en `REG2-17` y `LAT`/`LON` en `AI28-31`, con la parte baja primero (`lo_hi`).

## Cambios hechos en mtgate

- `mt-proto`: `ZLogger`, `ZRecord` y `ZMessage`. Un solo parser para los dos tipos de `'z'`, con `encode_data` para pruebas y simulador. Pruebas en `tests/logger_z.rs`.
- `mtgate` (sink): los loggers `'z'` se escriben en `logger_table` con la hora de cada registro, si `msg_log` es `all` o `logger`. Antes quedaban como `unsupported`. Prueba sin red ni base en `tests/sink_decode.rs`.
- `mtgate` (receptor): el resumen de equipos detectados también describe los loggers (`"kind": "z-logger"` y cantidad de registros).
- Simulador: `--logger N` envía loggers de N registros.
- `shared.rs`: prueba exhaustiva de equivalencia con `test_repeated_id`.
- `tests/e2e.rs`: el orden de las filas ya no depende de la configuración regional de PostgreSQL (con `es_CL` fallaba).
- `.gitignore`: se excluye `uMTDP_Linux64_*/`. El repositorio es público y son binarios de Inventia, igual que `INVENTIA/`.

Verificado: `cargo test --workspace` (incluida la prueba e2e con un PostgreSQL local) y `cargo clippy` sin avisos. También se probó el flujo completo: simulador → mtgate → PostgreSQL, con un logger de 3 registros que quedó en 3 filas por tag, cada una con su hora.

**Si el servicio de LINUX_02 ya recibió loggers**, después de desplegar se recuperan con `mtg wal requeue-unsupported`.

## Qué conviene agregar después

Por prioridad:

1. **Logger `'y'` y evento `'y'` 0/2.** El formato ya está en PROTOCOLO.md, pero los nombres de tag y la tabla que usa mt_opc hay que leerlos en `FUN_00420b70` y `FUN_00425840` antes de escribir en la base. Conviene esperar a ver en las capturas si nuestros equipos los envían.
2. **Alerta de reloj desconfigurado o desfasado** por equipo: comparar la hora de la trama con la de recepción y mostrarlo en el panel y en el monitor de WhatsApp. Inventia solo lo detecta cuando el año es imposible.
3. **Sugerencias en el alta de equipos**: prellenar `CNT1-8` y `LAT`/`LON` como `long4` `lo_hi` cuando el equipo trae esos registros.
4. **`mt-tools decode`**, que lea un CSV de uMTDP o una captura y compare. Si alguna vez se corre uMTDP en paralelo, sus CSV sirven como segundo testigo independiente de MTDP.

No conviene copiar de uMTDP: confirmar solo lo que se sabe decodificar (con el WAL, mtgate guarda todo y lo reprocesa después), no descartar duplicados, no validar el CRC Modbus ni mezclar `mktime` con `gmtime`.
