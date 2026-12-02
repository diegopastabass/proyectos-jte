-- ============================================================
-- Revisión del totalizador de ssr_hornillas (solo lectura).
-- Ejecutar en psql o DBeaver. Cambia :linea por la línea a revisar:
--   'totalizador_pozo' + 'caudal_pozo'
--   'totalizador_1'    + 'caudal_1'      (Estanque 50 m³)
--   'totalizador_2'    + 'caudal_2'      (Estanque 100 m³)
-- Las fechas son días de Chile: mt_time_2 ya está en hora local sin zona.
-- ============================================================

-- 0. Zona horaria de la sesión y hora del último dato (deben coincidir con Chile).
SHOW timezone;
SELECT now() AT TIME ZONE 'America/Santiago' AS ahora_chile,
       MAX(mt_time_2) AS ultimo_dato
FROM ssr_hornillas
WHERE mt_name = 'SSR_HORNILLAS--slave.totalizador_pozo';


-- 1. Comparación por día (últimos 30 días):
--    cache_api       = lo que tenía guardado la API anterior (ssr_hornillas_daily_metrics)
--    ultimo_primero  = último - primero del día (pierde el tramo de medianoche)
--    max_vs_dia_ant  = máximo del día - máximo del día anterior: referencia del
--                      medidor, inmune a lecturas repetidas o atrasadas
--    simple          = suma de incrementos contra la lectura anterior (primera
--                      versión nueva: cuenta dos veces los "ecos" del colector)
--    api_nueva       = método actual de la API (incrementos contra el mayor valor
--                      válido de las 6 lecturas previas). Debe coincidir con
--                      max_vs_dia_ant salvo reinicios del medidor.
--    integral_caudal = volumen integrado desde el caudal; no integra los cortes
--                      de más de 15 min (minutos en huecos_min), así que esos
--                      días queda por debajo si la bomba estaba en marcha.
WITH params AS (
  SELECT 'SSR_HORNILLAS--slave.totalizador_pozo'::TEXT AS tot,
         'SSR_HORNILLAS--slave.caudal_pozo'::TEXT      AS cau,
         (now() AT TIME ZONE 'America/Santiago')::DATE - 30 AS desde
),
lect AS (
  SELECT t.mt_time_2 AS ts, t.mt_value::NUMERIC AS v,
         LAG(t.mt_value::NUMERIC) OVER w AS v_ant,
         LAG(t.mt_time_2) OVER w AS ts_ant
  FROM ssr_hornillas t, params p
  WHERE t.mt_name = p.tot AND t.mt_time_2 >= p.desde - 3
    AND t.mt_value::TEXT ~ '^-?[0-9]+(\.[0-9]+)?$'
  WINDOW w AS (ORDER BY t.mt_time_2)
),
por_dia AS (
  SELECT ts::DATE AS dia,
         COUNT(*) AS lecturas,
         (ARRAY_AGG(v ORDER BY ts))[1]       AS primero,
         (ARRAY_AGG(v ORDER BY ts DESC))[1]  AS ultimo,
         MAX(v)                              AS maximo,
         SUM(CASE WHEN v - v_ant >= 0
                   AND v - v_ant <= 0.1 * GREATEST(EXTRACT(EPOCH FROM ts - ts_ant), 60)
                  THEN v - v_ant ELSE 0 END) AS simple,
         COUNT(*) FILTER (WHERE v < v_ant)   AS bajadas,
         MIN(v - v_ant)                      AS menor_salto,
         MAX(v - v_ant)                      AS mayor_salto
  FROM lect
  WHERE v_ant IS NOT NULL
  GROUP BY ts::DATE
),
-- Método actual de la API (mismo SQL que incrementosSql en metrics.service.ts)
unicas AS (
  SELECT t.mt_time_2 AS ts, MAX(t.mt_value::NUMERIC) AS v
  FROM ssr_hornillas t, params p
  WHERE t.mt_name = p.tot AND t.mt_time_2 >= p.desde - 3
    AND t.mt_value::TEXT ~ '^-?[0-9]+(\.[0-9]+)?$'
  GROUP BY t.mt_time_2
),
marcadas AS (
  SELECT ts, v,
         COALESCE(v - LAG(v) OVER w > 0.1 * GREATEST(EXTRACT(EPOCH FROM ts - LAG(ts) OVER w), 60), FALSE) AS pico
  FROM unicas
  WINDOW w AS (ORDER BY ts)
),
referencia AS (
  SELECT ts, v, pico,
         MAX(v) FILTER (WHERE NOT pico) OVER (ORDER BY ts ROWS BETWEEN 6 PRECEDING AND 1 PRECEDING) AS ref
  FROM marcadas
),
api_nueva AS (
  SELECT ts::DATE AS dia,
         SUM(CASE WHEN NOT pico AND v > ref THEN v - ref ELSE 0 END) AS m3
  FROM referencia
  WHERE ref IS NOT NULL
  GROUP BY ts::DATE
),
caudal AS (
  SELECT t.mt_time_2 AS ts, t.mt_value::NUMERIC AS q,
         LEAD(t.mt_time_2) OVER w AS ts_sig,
         LEAD(t.mt_value::NUMERIC) OVER w AS q_sig
  FROM ssr_hornillas t, params p
  WHERE t.mt_name = p.cau AND t.mt_time_2 >= p.desde
    AND t.mt_value::TEXT ~ '^-?[0-9]+(\.[0-9]+)?$'
  WINDOW w AS (ORDER BY t.mt_time_2)
),
integral AS (
  -- trapecio entre lecturas; tramos de más de 15 min (cortes) no se integran
  SELECT ts::DATE AS dia,
         SUM((q + q_sig) / 2 * EXTRACT(EPOCH FROM ts_sig - ts) / 1000)
           FILTER (WHERE ts_sig - ts <= INTERVAL '15 minutes') AS m3,
         ROUND(EXTRACT(EPOCH FROM COALESCE(SUM(ts_sig - ts)
           FILTER (WHERE ts_sig - ts > INTERVAL '15 minutes'), INTERVAL '0')) / 60) AS huecos_min
  FROM caudal
  WHERE ts_sig IS NOT NULL
  GROUP BY ts::DATE
)
SELECT d.dia, d.lecturas,
       c.mt_value                                         AS cache_api,
       ROUND(GREATEST(d.ultimo - d.primero, 0), 2)        AS ultimo_primero,
       ROUND(d.maximo - LAG(d.maximo) OVER (ORDER BY d.dia), 2) AS max_vs_dia_ant,
       ROUND(d.simple, 2)                                 AS simple,
       ROUND(a.m3, 2)                                     AS api_nueva,
       ROUND(i.m3, 2)                                     AS integral_caudal,
       i.huecos_min,
       d.bajadas, d.menor_salto, d.mayor_salto
FROM por_dia d
CROSS JOIN params p
LEFT JOIN api_nueva a ON a.dia = d.dia
LEFT JOIN integral i ON i.dia = d.dia
LEFT JOIN ssr_hornillas_daily_metrics c
       ON c.mt_name = p.tot AND c.mt_day = d.dia
WHERE d.dia >= p.desde - 1
ORDER BY d.dia;


-- 2. Bajadas y saltos sospechosos del totalizador (reinicios, valores erróneos).
--    Un salto mayor que 0,1 m³/s × segundos transcurridos no es físicamente posible.
WITH lect AS (
  SELECT mt_time_2 AS ts, mt_value::NUMERIC AS v,
         LAG(mt_value::NUMERIC) OVER w AS v_ant,
         LAG(mt_time_2) OVER w AS ts_ant
  FROM ssr_hornillas
  WHERE mt_name = 'SSR_HORNILLAS--slave.totalizador_pozo'
    AND mt_time_2 >= now() AT TIME ZONE 'America/Santiago' - INTERVAL '60 days'
    AND mt_value::TEXT ~ '^-?[0-9]+(\.[0-9]+)?$'
  WINDOW w AS (ORDER BY mt_time_2)
)
SELECT ts_ant, v_ant, ts, v, v - v_ant AS salto,
       EXTRACT(EPOCH FROM ts - ts_ant)::INT AS segundos
FROM lect
WHERE v < v_ant
   OR v - v_ant > 0.1 * GREATEST(EXTRACT(EPOCH FROM ts - ts_ant), 60)
ORDER BY ts DESC
LIMIT 100;


-- 3. Lecturas repetidas (misma hora y sensor) y huecos de más de 15 min, últimos 7 días.
SELECT mt_name, mt_time_2, COUNT(*) AS repeticiones
FROM ssr_hornillas
WHERE mt_time_2 >= now() AT TIME ZONE 'America/Santiago' - INTERVAL '7 days'
GROUP BY mt_name, mt_time_2
HAVING COUNT(*) > 1
ORDER BY mt_time_2 DESC
LIMIT 50;

WITH t AS (
  SELECT mt_time_2, LAG(mt_time_2) OVER (ORDER BY mt_time_2) AS anterior
  FROM ssr_hornillas
  WHERE mt_name = 'SSR_HORNILLAS--slave.totalizador_pozo'
    AND mt_time_2 >= now() AT TIME ZONE 'America/Santiago' - INTERVAL '7 days'
)
SELECT anterior AS desde, mt_time_2 AS hasta, mt_time_2 - anterior AS hueco
FROM t
WHERE mt_time_2 - anterior > INTERVAL '15 minutes'
ORDER BY desde DESC;


-- 4. (Opcional, después de desplegar la API nueva) La API ya no usa la caché
--    ssr_hornillas_daily_metrics. Se puede conservar como respaldo o borrar:
-- DROP TABLE ssr_hornillas_daily_metrics;
