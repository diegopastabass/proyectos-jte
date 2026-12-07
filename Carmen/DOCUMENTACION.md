# SSR El Carmen Bajo - La Media Luna

Actualizado: 2026-12-04. API `api-carmen` (puerto 3023, tabla `ssr_carmen_bajo`) y dashboard `DashboardCarmenReact` (`/carmen/`). **Cambios en el repo, sin desplegar.**

## Plan de actualización

| # | Paso | Estado |
|---|------|--------|
| 1 | API con la plantilla SSR (hora de Chile, validación, caché de 60 s, log de errores) | Hecho |
| 2 | Dashboard nuevo: indicadores, alertas, comunicación, gráficos por día, logo del cliente | Hecho |
| 3 | Diagrama SCADA en CSS (reemplaza los sprites PNG) | Hecho |
| 4 | Exportador a Excel (F1, `exceljs`) | Hecho |
| 5 | Monitor de estanques (F3), v1.3.0 con pérdida de señal | Corriendo en el servidor LINUX_02 desde el 2026-12-04 |
| 6 | Desplegar BD (índice) → API → dashboard | Pendiente |
| 7 | Confirmar con el cliente la tabla final y ajustar `.env` | Pendiente |

## Señales

La API entrega los valores como llegan; las conversiones están en `DashboardCarmenReact/src/carmen.ts`.

| Equipo (`mt_name`) | Variable | Divisor | Unidad |
|---|---|---|---|
| `SSR_CARMEN_BAJO_POZO` | `nivel` | 1 | m |
| | `freatico` | 100 | m |
| | `horometro` | 1 | minutos acumulados |
| | `bomba`, `falla`, `automatico` | — | 0/1 |
| `SSR_CARMEN_BAJO_SENTINA` | `nivel` (Estanque Cerro) | 100 | m |
| | `AI23` (presión) | 100 | bar |
| | `solar` | 1000 | V |
| | `horometro` | 1 | minutos acumulados |
| | `bomba`, `automatico` | — | 0/1 |

`AIB17:0`, `AIB18:0` y `REGB100:*` ya no salen en el snapshot (el dashboard no los usaba).

## Rutas

| Ruta | Parámetros | Devuelve |
|---|---|---|
| `GET snapshot` | — | lo anterior más `equipos` y `estanques.{pozo,cerro}` (nivel en m, umbrales, volumen, tiempo de vaciado) |
| `GET equipos` | — | último dato por equipo (formato del monitor) |
| `GET nivel_bajo`, `nivel_sentina`, `freatico`, `presion`, `solar` | `start`/`end` (días de Chile) o `limit` (1–5000) | `[{ time: ISO, value }]` |
| `GET horometro_bajo`, `horometro_sentina` | `start`/`end` obligatorios | `[{ time: "AAAA-MM-DD", value: minutos \| null }]` |

## Errores corregidos

| Error | Efecto que tenía |
|---|---|
| Rangos armados con `T00:00:00Z` | Pedir un día devolvía de 21:00 del día anterior a 21:00 (comprobado en la API pública) |
| `setDate` sobre fechas UTC en un servidor en hora de Chile | En el cambio de horario de septiembre se repetía un día y se perdía otro; pedir `end=2026-09-06` excluía ese día (reproducido con Node en `America/Santiago`) |
| "Hoy" de la caché diaria calculado en UTC | Desde las 21:00 el horómetro del día quedaba guardado a medias y no se recalculaba |
| Horómetro = último − primero del día | Perdía el tramo de medianoche y daba negativos si el contador se reiniciaba |
| Exportador pedía `/nivel` y `/horometro` | No existen: respondían 404, la exportación no funcionaba |
| Fecha por defecto del exportador en UTC | Desde las 21:00 proponía el día siguiente |
| Fecha final del dashboard calculada una sola vez | Con la pantalla abierta pasada la medianoche dejaba de traer el día nuevo |
| Horas mostradas en la zona del navegador | Fuera de Chile salían corridas |
| Sin `ValidationPipe` | Fechas inválidas o sin rango daban 500 |
| `package.json` sin `pg` (traía `mysql2`) | Una instalación limpia no podía conectar a PostgreSQL |
| Vistas definidas dentro de la página | Cada refresco remontaba todo |
| Una respuesta de error del snapshot se tomaba como datos | Pantalla en blanco |
| Tiempo de vaciado con las dos últimas lecturas | "Llenando..." con nivel estable, valores erráticos |
| Umbrales distintos en móvil (1,5 / 1) y escritorio (1,7 / 1,7) | Ahora salen de la API: 1,5 / 1, los del monitor |
| Logos importados que ya no estaban en `assets` | El dashboard no compilaba |

## Valores derivados

- **Horómetro diario:** suma de incrementos del contador respecto al mayor valor válido de las 6 lecturas previas, contando desde el día anterior; saltos imposibles se descartan; máximo 1440 min. Un día sin lecturas es `null`. Ya no usa `ssr_carmen_daily_metrics`.
- **Tiempo de vaciado:** pendiente Theil-Sen de los últimos 30 min, banda muerta de 1 mm/min.
- **Volumen:** nivel × 60/7 (la fórmula que ya mostraba el dashboard).

## Por confirmar con el cliente

| Tema | Valor provisorio | Dónde se cambia |
|---|---|---|
| Proceso: pozo → Estanque Pozo → bomba sentina → Estanque Cerro → red | Así se dibuja | `components/ScadaDiagram.tsx` |
| Nivel máximo | Pozo 3,4 m; Cerro 2,2 m. El Cerro ha marcado hasta 2,92 m | `.env` de la API (`NIVEL_MAXIMO_*`) y `monitor_config.json` |
| Nivel de alerta | Pozo 1,5 m; Cerro 1 m | idem (`NIVEL_ALERTA_*`) |
| Volumen por metro | 60/7 m³ en ambos | `.env` (`M3_POR_METRO_*`) |
| Presión | `AI23` ÷ 100 en bar; se ha visto fija en 7,00 con la bomba detenida | `src/carmen.ts` |
| **Sensor de nivel del Cerro** | Fijo en 2,00 m del 28 al 30-11; cae a 0,01 m en lecturas del 11, 12-11 y 01-12 | Revisar en terreno |
| Nombre en alertas | El monitor dice "Sentina" y el dashboard "Estanque Cerro" | `monitor_config.json` |

## Despliegue

1. BD (recomendado): `api-carmen/migrations/add-performance-indexes.sql`, fuera de una transacción.
2. API: en el servidor borrar `src` antes de copiar (cambió la estructura), copiar `src`, `package.json` y `package-lock.json`; `npm ci`; `npm run build`; `pm2 restart api-carmen`. Puerto 3023. Al iniciar, el log debe mostrar `BD OK: … zona America/Santiago … mt_time_2 (timestamp without time zone)`.
3. Dashboard: `npm ci && npm run build` y publicar `dist/`. Desplegar después de la API.
4. Desarrollo local: `VITE_API_URL=http://localhost:3023 npm run dev` y abrir `/carmen/`.

## Monitor en LINUX_02

Carpeta `/home/ubuntu/compartido/monitores/carmen/` (desde el PC: `proyectoEduardo/servidor-linux02/monitores/carmen/`), servicio `monitor-carmen.service`. El servidor está en UTC; el monitor maneja las horas con zona y escribe los avisos en hora de Chile.

Operación (desde el PC):

| Acción | Comando |
|---|---|
| Estado | `ssh aws-linux02 'systemctl status monitor-carmen --no-pager'` |
| Log en vivo (salir con Ctrl+C) | `ssh -t aws-linux02 'journalctl -u monitor-carmen -f'` |
| Reiniciar | `ssh aws-linux02 'sudo systemctl restart monitor-carmen'` |
| Parar | `ssh aws-linux02 'sudo systemctl stop monitor-carmen'` |
| Iniciar | `ssh aws-linux02 'sudo systemctl start monitor-carmen'` |
| No arrancar con el servidor | `ssh aws-linux02 'sudo systemctl disable --now monitor-carmen'` |
| Volver a arrancar con el servidor | `ssh aws-linux02 'sudo systemctl enable --now monitor-carmen'` |
| Probar sin enviar | `ssh aws-linux02 'cd compartido/monitores/carmen && python3 monitorEstanqueCarmen.py --una-vez --sin-enviar'` |

`.env` y `monitor_config.json` se releen en cada ciclo (1 min): **un cambio de umbral con el servicio activo puede enviar mensajes reales al grupo del cliente**. Una variable borrada del `.env` sigue vigente hasta reiniciar.

### Alerta de pérdida de señal (desde el 2026-12-04)

El Estanque Cerro envía su nivel al equipo principal; si ese enlace se corta, el equipo repite el último valor y el estanque puede vaciarse sin que se note. El monitor avisa cuando las **10 últimas lecturas (~20 min) son idénticas**, recuerda cada 60 min y avisa la recuperación. Por ahora va **solo al grupo admin**.

| Cambio | Dónde |
|---|---|
| Número de lecturas | `monitor_config.json`, `lecturas_iguales_alerta` del estanque `sentina` |
| Enviar al cliente | `monitor_config.json`, `parametros.DESTINO_SENAL`: `"cliente"` |

Mientras el valor está congelado la tendencia es "Estable", por lo que la alerta de nivel crítico no salta aunque el último valor esté bajo el umbral.

La configuración del servidor se editó allí (nombres "Metálico" y "Cerro"); la del repo quedó igualada. El dashboard todavía dice "Estanque Pozo".

## Pendientes de seguridad y limpieza

- `api-carmen.zip` está versionado en git e incluye un `.env`: sacar el zip del repo y considerar cambiar la clave de la BD.
- Assets sin uso tras el SCADA en CSS: `newTank.png`, `newTank2.png`, `lilTank.png`, `newPipe.png`, `newElbow.png`, `newPump.png`, `sentina.png`, `menu.png`, `react.svg`.
