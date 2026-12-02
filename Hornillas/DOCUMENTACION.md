# SSR Hornillas

Actualizado: 2026-12-01. API `api-hornillas` (puerto 3031, tabla `ssr_hornillas`) y dashboard `front-hornillas` (`/hornillas/`). Un solo equipo reporta todo: `SSR_HORNILLAS--slave.<variable>`, una lectura cada ~5 min.

La tabla solo tiene `mt_name`, `mt_value` (**numeric**, no texto como en otras tablas `ssr_*`), `mt_time`, `mt_quality` y `mt_time_2` (hora de Chile sin zona): **no hay columna id**. Las consultas ordenan por `mt_time_2` y, cuando una lectura viene repetida con la misma hora, se quedan con una sola (la mayor).

## Señales

| Variable (`mt_name` sin prefijo) | Nombre en la API | Divisor | Unidad | Notas |
|---|---|---|---|---|
| `caudal_pozo` | `caudal_pozo` | 1 | l/s | Impulsión del pozo; bomba "en marcha" si > 0 |
| `totalizador_pozo` | `totalizador_pozo` | 1 | m³ | |
| `freatico` | `freatico` | 10 | m | Llega en dm (64 = 6,4 m), la escala que usaba el dashboard. **Confirmar** |
| `caudal_1`, `presion_1`, `totalizador_1` | igual | 1 | l/s, psi, m³ | Salida del Estanque 50 m³ |
| `nivel_1` | `nivel_1` | 1 | m | Estanque 50 m³ |
| `caudal_2`, `presion_2`, `totalizador_2` | igual | 1 | l/s, psi, m³ | Salida del Estanque 100 m³ |
| `nivel_2` | `nivel_2` | 1 | m | Estanque 100 m³ |

Desde la API nueva el snapshot entrega `freatico` ya en metros (antes el dashboard dividía por 10).

## Rutas

Las rutas existentes no cambiaron de nombre ni de parámetros.

| Ruta | Parámetros | Devuelve |
|---|---|---|
| `GET snapshot` | — | `{ snapshot, equipos, estanques: { est_1, est_2 }, tiempo_vaciado_est_1…_formatted }` |
| `GET equipos` | — | último dato por equipo (formato del monitor) |
| `GET nivel`, `nivel2`, `caudal`, `caudal2`, `caudal_pozo`, `presion`, `presion2`, `freatico` | `start`/`end` (días de Chile, `end` inclusivo) o `limit` (1–5000, 100 por defecto) | `[{ time: ISO, value }]` |
| `GET totalizador`, `totalizador2`, `totalizador_pozo` | `start`/`end` obligatorios | `[{ time: "AAAA-MM-DD", value: m³ \| null }]` |
| `GET horometro`, `horometro2`, `horometro_pozo` | `start`/`end` obligatorios | minutos con caudal > 0 por día (`null` = sin datos) |
| `GET consumo_hora` | `linea=pozo\|est1\|est2`, `start`, `end` | consumo por hora desde el totalizador |

## Valores derivados

- **Consumo diario:** cada lectura del totalizador suma lo que subió respecto al mayor valor válido de las 6 lecturas anteriores (~30 min), contando desde el día anterior para no perder el tramo de medianoche. Así no cuentan las lecturas repetidas ni los "ecos" del colector (ver abajo), y un salto mayor que 100 l/s × tiempo transcurrido se descarta como valor erróneo. Un reinicio del medidor deja de contar ~30 min. En los datos de prueba con ecos coincide exactamente con "máximo del día − máximo del día anterior". Sin caché en BD: `ssr_hornillas_daily_metrics` ya no se usa.
- **Horómetro:** cada lectura de caudal > 0 vale hasta la siguiente, con tope de 10 min; los tramos que cruzan medianoche se reparten.
- **Volumen:** `estanques.<id>.volumen_m3` = nivel / nivel máximo × capacidad (`capacidad_m3`). No se recorta si el nivel pasa del máximo.
- **Tiempo de vaciado:** pendiente Theil-Sen de los últimos 60 min de nivel (~12 lecturas), banda muerta 1 mm/min, sin tendencia si el último nivel tiene más de 30 min. Se informa también la pendiente en m/h.

## Errores corregidos (2026-12-01)

1. **Desfase horario:** los rangos se armaban con `T00:00:00Z`, así que el "hoy" de los gráficos iba de 21:00 a 21:00 (20:00 a 20:00 en invierno) y desde las 21:00 los datos nuevos aparecían como del día siguiente. Ahora los filtros comparan `mt_time_2` (hora de Chile) contra la fecha local y la salida usa `AT TIME ZONE 'America/Santiago'`, sin depender de la zona de Node.
2. **Totalizador diario incompleto:** la caché diaria calculaba "hoy" en UTC: desde las 21:00 el día en curso quedaba guardado con el valor parcial y nunca se recalculaba. En la API pública, 23, 24 y 30 de noviembre tenían entre 20 y 53 % menos que la integral del caudal; los demás días coincidían. La query `api-hornillas/migrations/revisar-totalizador.sql` compara por día la caché anterior, último − primero, el método nuevo y la integral del caudal.
3. **Lecturas repetidas y atrasadas del colector** (revisión en producción del 2026-12-02): la misma lectura llega hasta 7 veces con la misma hora (días con 340 lecturas en vez de 288) y a veces vuelve a llegar el valor de la lectura anterior con una hora nueva o repetida, unos 4,3 m³ más bajo. Restar contra la lectura inmediatamente anterior contaba ese tramo dos veces (hasta +4 % en el día). La API ya no se ve afectada y las series devuelven una fila por hora, pero conviene revisar el colector: es la condición del monitor de desconexión (F3) que la ingesta no reinserte datos viejos.
4. El horómetro cortaba los días a medianoche UTC y contaba completo un hueco de horas si la última lectura tenía caudal.

## Por confirmar con el cliente

| Tema | Valor provisorio | Dónde se cambia |
|---|---|---|
| Proceso: el pozo llena ambos estanques y `caudal_1`/`caudal_2` son salidas a la red (siguen con el pozo detenido) | Así se dibuja el SCADA | `front-hornillas/src/components/ScadaDiagram.tsx` |
| Escala del freático | dm (÷10) | `api-hornillas/src/config/sensores.config.ts` |
| Unidad de presión | psi | idem |
| Nivel máximo de cada estanque | 4 m (el 100 m³ ha llegado a 4,12 m) | `.env` de la API: `NIVEL_MAXIMO_EST1/EST2` |
| Volumen: 50 y 100 m³ corresponden al nivel máximo y los estanques son cilíndricos (volumen = nivel / máximo × capacidad) | 50 m³ y 100 m³ a 4 m | `.env` de la API: `CAPACIDAD_EST1/EST2` |
| Nivel de alerta | 1,5 m en el dashboard; **3,8 y 3,5 m** en `monitor_config.json` | `.env` de la API (`NIVEL_ALERTA_EST1/EST2`) y `monitor_config.json`: dejar iguales |

## Despliegue

1. BD (opcional, recomendado): `migrations/add-performance-indexes.sql` fuera de una transacción.
2. API: copiar `src`, `package.json` y `package-lock.json`; `npm ci` (dependencia nueva: `class-transformer`; la caché de respuestas es propia, `src/common/cache.interceptor.ts`, sin `cache-manager`); `npm run build`; `pm2 restart api-hornillas`. Puerto 3031.
3. Dashboard: `npm ci && npm run build` y publicar `dist/` (dependencias nuevas: `exceljs`, `react-bootstrap`; se quitaron `xlsx`, `file-saver` y `botstrap`).
4. Al iniciar, el log de pm2 muestra `BD OK: PostgreSQL …, zona …, ssr_hornillas: <columnas>` o el error de conexión. Cada consulta que falla deja en el log el contexto, el error de PostgreSQL (código y sugerencia), la consulta y los parámetros. Con `MOSTRAR_ERRORES=true` en el `.env` la respuesta 500 incluye además el motivo (solo para diagnosticar).
5. Desarrollo local: `VITE_API_URL=http://localhost:3031 npm run dev` y abrir `/hornillas/`.

Assets sin uso tras el SCADA en CSS (no se borraron): `newTank.png`, `newTank1.png`, `newTank2.png`, `lilTank.png`, `newPipe.png`, `newElbow.png`, `newPump.png`, `menu.png`, `qq.png`, `react.svg`.
