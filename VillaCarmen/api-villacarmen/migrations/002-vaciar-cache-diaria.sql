-- Villa Carmen: descarta la caché diaria escrita por la API anterior.
-- Ejecutar DESPUÉS de reiniciar la API nueva (si se ejecuta antes, la API
-- anterior la vuelve a llenar con valores erróneos).
--
-- La API anterior calculaba "hoy" en UTC: desde las 21:00 (20:00 en invierno)
-- el día en curso quedaba guardado con un valor parcial y no se recalculaba.
-- Además restaba primera y última lectura del día (perdía el tramo de
-- medianoche y contaba lecturas reinsertadas). Al 2026-12-07 había días con
-- un tercio del valor real (06-12: 639 m³ guardados frente a 1.773 m³).
-- La API nueva recalcula y vuelve a guardar los días cerrados en la primera
-- consulta.

-- Para revisar antes de borrar (compara la caché con el cálculo por incrementos
-- de la API nueva: GET /totalizador y /horometro).
-- SELECT mt_name, mt_day, mt_value FROM ssr_villa_carmen_daily_metrics
-- WHERE mt_day >= CURRENT_DATE - 30 ORDER BY 1, 2;

DELETE FROM ssr_villa_carmen_daily_metrics;
