-- ============================================================
-- Índice para api-hornillas.
-- Ejecutar manualmente en PostgreSQL (idealmente en horario de baja demanda).
-- CREATE INDEX CONCURRENTLY no puede ir dentro de una transacción (BEGIN/COMMIT).
-- Primero revisa si ya existe uno equivalente:
--   SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'ssr_hornillas';
-- ============================================================

-- Snapshot (último valor por sensor), series, totales diarios y horómetro
-- leen por (mt_name, mt_time_2) sin recorrer la tabla.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ssr_hornillas_name_time
ON ssr_hornillas (mt_name, mt_time_2 DESC);
