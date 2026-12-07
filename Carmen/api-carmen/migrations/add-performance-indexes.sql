-- Índice para api-carmen. Ejecutar a mano, fuera de una transacción
-- (CREATE INDEX CONCURRENTLY no admite BEGIN/COMMIT). Antes revisar si ya existe:
--   SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'ssr_carmen_bajo';
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ssr_carmen_bajo_name_time
ON ssr_carmen_bajo (mt_name, mt_time_2 DESC);

-- Opcional, después de desplegar la API nueva: ya no usa la caché diaria.
-- DROP TABLE ssr_carmen_daily_metrics;
