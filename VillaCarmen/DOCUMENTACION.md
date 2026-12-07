# SSR Villa Carmen

Actualizado: 2026-12-07. API `api-villacarmen` (puerto 3030, tabla `ssr_villa_carmen`) y dashboard `front-villacarmen` (`/villacarmen/`). **Cambios en el repo, sin desplegar.**

## Plan de actualización

| # | Paso | Estado |
|---|------|--------|
| 1 | API con la plantilla SSR (hora de Chile, validación, caché de 60 s, log de errores) | Hecho |
| 2 | Totales diarios por incrementos con caché `ssr_villa_carmen_daily_metrics` corregida | Hecho |
| 3 | Dashboard nuevo: indicadores, alertas, comunicación, gráficos por día | Hecho |
| 4 | Diagrama SCADA en CSS (reemplaza los sprites PNG) | Hecho |
| 5 | Exportador a Excel (F1, `exceljs`) | Hecho |
| 6 | Desplegar BD (índice) → API → vaciar caché → dashboard | Pendiente |
| 7 | Confirmar con el cliente las unidades de caudal/totalizador y el nivel de alerta | Pendiente |

## Base de datos (revisada el 2026-12-07)

- Zona de la BD: `America/Santiago`. `mt_time_2` es `timestamp without time zone` en hora de Chile; `mt_value` es `integer`.
- Un equipo, `SSR_VILLA_CARMEN`, con lecturas cada 2 min (desde el 2026-01-16; ~2 millones de filas, 161 MB). El caudal se inserta 2–4 s antes que el resto.
- `ssr_villa_carmen` **no tenía índices**: cada consulta recorría la tabla completa.
- `ssr_villa_carmen_daily_metrics (mt_name, mt_day, mt_value)` ya existía (PK `(mt_name, mt_day)`, columnas `NOT NULL`), pero su `CREATE` no estaba en el repo. Ahora está en `api-villacarmen/migrations/001-indice-y-cache-diaria.sql`.

## Señales

La API entrega los valores como llegan; las conversiones están en `front-villacarmen/src/villacarmen.ts`.

| Variable (`SSR_VILLA_CARMEN--slave.*`) | Divisor | Unidad |
|---|---|---|
| `estanque` (nivel) | 100 | m |
| `caudal` | 1000 | l/s |
| `totalizador` | 1 | m³ acumulados (por confirmar, ver abajo) |
| `horometro` | 1 | minutos acumulados |
| `freatico` | 100 | m |
| `solar` | 1000 | V |
| `bomba`, `automatico`, `falla` | — | 0/1 |

## Rutas

| Ruta | Parámetros | Devuelve |
|---|---|---|
| `GET snapshot` | — | `snapshot` (igual que antes), `tiempo_vaciado`, `tiempo_vaciado_formatted` y, nuevos, `equipos` y `estanque` (nivel en m, umbrales, volumen, tendencia) |
| `GET equipos` | — | último dato del equipo (formato del monitor en modo sensor) |
| `GET nivel`, `caudal`, `freatico`, `solar` | `start`/`end` (días de Chile, `end` inclusivo) o `limit` (1–5000, 100 por defecto) | `[{ time: ISO, value }]` |
| `GET totalizador`, `horometro` | `start`/`end` obligatorios | `[{ time: "AAAA-MM-DD", value: m³ \| minutos \| null }]` |

`/nivel?limit=N` sigue igual: lo usa el monitor de estanques.

## Errores corregidos

| Error | Efecto que tenía |
|---|---|
| Rangos armados con `T00:00:00Z` | Pedir un día devolvía de 21:01 del día anterior a 20:59 (comprobado en la API pública con el 06-12) |
| `setDate` sobre fechas UTC | En el cambio de horario de septiembre se repetía un día y se perdía otro |
| Hora de salida interpretada en la zona de Node | Correcta solo si el servidor está en hora de Chile; ahora se convierte en SQL (`AT TIME ZONE`) y se probó con Node en UTC |
| "Hoy" de la caché diaria calculado en UTC | Desde las 21:00 el día en curso quedaba guardado a medias y no se recalculaba. En la BD: 06-12 guardado con 639 m³ / 279 min frente a 1.773 m³ / 875 min reales; también 23–27-11, 01-12 y 04-12 |
| La caché guardaba también el día de hoy | Un día se podía congelar con el valor de la última consulta |
| Total diario = última − primera lectura del día | Perdía el tramo de medianoche y sumaba lecturas reinsertadas (23-11: 1.825 m³ por subidas y bajadas repetidas; real 1.353) |
| Dashboard: fecha final calculada una sola vez | Con la pantalla abierta pasada la medianoche dejaba de traer el día nuevo |
| Dashboard: horas en la zona del navegador | Fuera de Chile salían corridas (gráficos, barra superior, exportador) |
| Exportador: fecha por defecto en UTC | Desde las 21:00 proponía el día siguiente |
| Exportador: un solo día de nivel pedía `/nivel` sin rango | Devolvía las últimas 100 lecturas, no las del día elegido |
| Umbral de alerta distinto: dashboard 1,5 m, monitor 2 m | Ahora sale de la API (2 m, el del monitor) |
| Sin `ValidationPipe` | Fechas inválidas o sin rango daban 500 (ahora 400) |
| Entidad TypeORM con `@PrimaryGeneratedColumn` en `mt_name` | Se quitó: el servicio usa SQL directo |
| Tiempo de vaciado con las dos últimas lecturas | "Llenando..." con nivel estable; ahora Theil-Sen de 30 min, banda muerta 1 mm/min |
| Paquetes `botstrap`, `common`, `config`, `xlsx`, `file-saver` | Sin uso o abandonados; quitados |

## Valores derivados

- **Totales diarios (totalizador y horómetro):** suma de incrementos del contador respecto al mayor valor válido de las 6 lecturas previas, contando desde el día anterior; los saltos imposibles (más de 0,5 m³/s o 2 min/min) se descartan; el horómetro tiene tope 1.440 min. Un día sin lecturas es `null`.
- **Caché diaria:** solo se guardan días cerrados con datos; hoy y ayer (días de Chile, calculados por la BD) se recalculan siempre. Si la caché no se puede escribir, la respuesta sale igual y queda en el log.
- **Tiempo de vaciado:** pendiente Theil-Sen de los últimos 30 min.
- **Volumen:** nivel × 70/3,6 m³/m (la fórmula que ya usaba el dashboard).

## Por confirmar con el cliente

| Tema | Valor provisorio | Dónde se cambia |
|---|---|---|
| **Unidad del totalizador o del caudal** | Con la bomba en marcha el totalizador sube ~2 unidades/min (≈ 33 l/s si son m³), pero el caudal marca 2–15 l/s. Una de las dos escalas no es la que se muestra | `src/villacarmen.ts` (`DIV`) |
| Nivel de alerta | 2 m (el de `monitor_config.json`; el dashboard usaba 1,5 m) | `.env` de la API (`NIVEL_ALERTA`) y `monitor_config.json` |
| Nivel máximo y volumen | 3,6 m y 70 m³ | `.env` (`NIVEL_MAXIMO`, `M3_POR_METRO`) |
| Caudal con la bomba apagada | Se ven ~2 l/s con `bomba = 0` | Revisar en terreno |
| Proceso: pozo → caudalímetro → estanque → red | Así se dibuja | `components/ScadaDiagram.tsx` |

## Despliegue

1. **BD:** `api-villacarmen/migrations/001-indice-y-cache-diaria.sql` con psql, fuera de una transacción.
2. **API:** en el servidor borrar `src` antes de copiar (cambió la estructura: `database/` pasó a `config/`), copiar `src`, `package.json`, `package-lock.json` y `ecosystem.config.js`; `npm ci`; `npm run build`; reiniciar en pm2 (revisar con `pm2 list` el nombre actual). Puerto 3030. Al iniciar, el log debe mostrar `BD OK: … zona America/Santiago …`. El `.env` debe tener `DB_PASS` (o `DB_PASSWORD`).
3. **Vaciar la caché diaria:** `api-villacarmen/migrations/002-vaciar-cache-diaria.sql`, **después** de reiniciar la API (antes, la API anterior la vuelve a llenar con valores erróneos). La API nueva recalcula los días en la primera consulta.
4. **Dashboard:** `npm ci && npm run build` y publicar `dist/`. Después del paso 3: si se publica antes, los navegadores guardan en su caché local (`jte_cache_v2_villacarmen_*`) los días erróneos.
5. Desarrollo local: `VITE_API_URL=http://localhost:3030 npm run dev` y abrir `/villacarmen/`.

## Limpieza pendiente

- `api-villacarmen.zip` (junio, sin `.env`) sigue versionado en git: sacarlo del repo.
- El test e2e de plantilla (`api-villacarmen/test/app.e2e-spec.ts`) no compila con la versión actual de `supertest` (ya fallaba antes).
