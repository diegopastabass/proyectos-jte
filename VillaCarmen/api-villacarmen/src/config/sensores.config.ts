// Sensores de ssr_villa_carmen. Reporta un solo equipo (SSR_VILLA_CARMEN): pozo
// con bomba sumergible que llena el estanque de 70 m³. La API entrega los valores
// tal como llegan (el monitor de estanques lee /nivel en cm); las conversiones del
// dashboard están en un solo archivo: front-villacarmen/src/villacarmen.ts.

export const TABLA = 'ssr_villa_carmen';
/** Caché de totales diarios (solo días cerrados). */
export const TABLA_DIARIA = 'ssr_villa_carmen_daily_metrics';

export const EQUIPO = {
  id: 'SSR_VILLA_CARMEN',
  nombre: 'Villa Carmen',
  equipo: 'SSR_VILLA_CARMEN',
} as const;

export const PREFIJO = `${EQUIPO.equipo}--slave.`;
const mt = (variable: string) => `${PREFIJO}${variable}`;

/** Señales que entrega /snapshot (sin prefijo de equipo). */
export const VARIABLES = [
  'estanque', // nivel, cm
  'caudal', // l/s x1000
  'totalizador', // m³ acumulados (unidad por confirmar, ver DOCUMENTACION.md)
  'horometro', // minutos acumulados
  'freatico', // cm
  'solar', // mV
  'bomba', // 0/1
  'automatico', // 0/1
  'falla', // 0/1
] as const;

export const MT_NAMES = VARIABLES.map(mt);

/** Series de lecturas: nombre de la ruta -> mt_name. */
export const SERIES = {
  nivel: mt('estanque'),
  caudal: mt('caudal'),
  freatico: mt('freatico'),
  solar: mt('solar'),
} as const;

export type NombreSerie = keyof typeof SERIES;

/**
 * Contadores acumulados que se entregan como total por día. `maxPorSeg` es el
 * avance máximo creíble por segundo: un salto mayor es un valor erróneo y no se
 * suma. El horómetro avanza 1 min por minuto (se deja el doble de margen); el
 * totalizador sube ~2 m³/min con la bomba en marcha y 0,5 m³/s (30 m³/min)
 * queda muy por sobre lo posible.
 */
export const CONTADORES = {
  totalizador: {
    mtName: mt('totalizador'),
    maxPorSeg: 0.5,
    maxPorDia: null,
    decimales: 2,
  },
  horometro: {
    mtName: mt('horometro'),
    maxPorSeg: 2 / 60,
    maxPorDia: 1440,
    decimales: 0,
  },
} as const;

export type NombreContador = keyof typeof CONTADORES;

/**
 * Estanque. `divisor` lleva el nivel de cm a metros. Los umbrales por defecto
 * son los de monitor_config.json (nivel_alerta 2 m) y se cambian en el .env de
 * la API (NIVEL_ALERTA, NIVEL_MAXIMO, M3_POR_METRO). Si se cambia el de alerta,
 * cambiarlo también en monitor_config.json.
 */
export const ESTANQUE = {
  nombre: 'Estanque 70 m³',
  serie: 'nivel',
  divisor: 100,
  nivel_alerta: 2,
  nivel_maximo: 3.6,
  /** Volumen por metro que ya usaba el dashboard: 70 m³ en 3,6 m. */
  m3_por_metro: 70 / 3.6,
} as const;
