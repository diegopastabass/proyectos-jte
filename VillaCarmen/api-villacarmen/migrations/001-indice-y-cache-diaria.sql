-- Villa Carmen: índice de lecturas y caché de totales diarios.
-- Ejecutar fuera de una transacción (CREATE INDEX CONCURRENTLY no la admite),
-- por ejemplo con psql. Es idempotente.

-- 1. Índice para las consultas por sensor y hora. ssr_villa_carmen (~2 millones
--    de filas, 161 MB al 2026-12-07) no tenía ninguno: cada consulta recorría la
--    tabla completa. No bloquea las inserciones mientras se crea.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ssr_villa_carmen_name_time
  ON ssr_villa_carmen (mt_name, mt_time_2);

-- 2. Caché de totales diarios (totalizador en m³, horómetro en minutos). Ya
--    existe en producción con esta forma; queda aquí para poder recrearla.
CREATE TABLE IF NOT EXISTS ssr_villa_carmen_daily_metrics (
  mt_name  VARCHAR NOT NULL,
  mt_day   DATE    NOT NULL,
  mt_value NUMERIC NOT NULL,
  CONSTRAINT pk_ssr_villa_carmen_daily PRIMARY KEY (mt_name, mt_day)
);
