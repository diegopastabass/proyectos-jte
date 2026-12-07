// Sensores de ssr_carmen_bajo. Reportan dos equipos: el del pozo
// (SSR_CARMEN_BAJO_POZO) y el de la sentina, que impulsa al estanque del cerro
// (SSR_CARMEN_BAJO_SENTINA). La API entrega los valores tal como llegan (las
// rutas y el monitor ya dependen de esas unidades); las conversiones del
// dashboard están en un solo archivo: DashboardCarmenReact/src/carmen.ts.

export const TABLA = 'ssr_carmen_bajo';

export type GrupoId = 'POZO' | 'SENTINA';

export const EQUIPOS = [
  { id: 'POZO', nombre: 'Pozo', equipo: 'SSR_CARMEN_BAJO_POZO' },
  {
    id: 'SENTINA',
    nombre: 'Sentina / Cerro',
    equipo: 'SSR_CARMEN_BAJO_SENTINA',
  },
] as const satisfies readonly { id: GrupoId; nombre: string; equipo: string }[];

const mt = (equipo: string, variable: string) => `${equipo}--slave.${variable}`;
const pozo = (v: string) => mt('SSR_CARMEN_BAJO_POZO', v);
const sentina = (v: string) => mt('SSR_CARMEN_BAJO_SENTINA', v);

/** Señales que entrega /snapshot, por grupo. */
export const VARIABLES: Record<GrupoId, string[]> = {
  POZO: ['nivel', 'freatico', 'bomba', 'falla', 'automatico', 'horometro'],
  SENTINA: ['nivel', 'AI23', 'solar', 'bomba', 'automatico', 'horometro'],
};

/** mt_name -> grupo y nombre de la variable en el snapshot. */
export const NOMBRE_DE: Record<string, { grupo: GrupoId; variable: string }> =
  Object.fromEntries(
    (Object.keys(VARIABLES) as GrupoId[]).flatMap((grupo) =>
      VARIABLES[grupo].map((variable) => [
        (grupo === 'POZO' ? pozo : sentina)(variable),
        { grupo, variable },
      ]),
    ),
  );

/** Series de lecturas: nombre de la ruta -> mt_name. */
export const SERIES = {
  nivel_bajo: pozo('nivel'), // m
  nivel_sentina: sentina('nivel'), // cm
  freatico: pozo('freatico'), // cm
  presion: sentina('AI23'), // bar x100
  solar: sentina('solar'), // mV
} as const;

export type NombreSerie = keyof typeof SERIES;

export const HOROMETROS = {
  pozo: pozo('horometro'),
  sentina: sentina('horometro'),
} as const;

export type NombreHorometro = keyof typeof HOROMETROS;

/**
 * `divisor` lleva el nivel a metros. Los valores por defecto de alerta y máximo
 * son los que usa monitor_config.json; se cambian en el .env de la API
 * (NIVEL_ALERTA_<ENV>, NIVEL_MAXIMO_<ENV>, M3_POR_METRO_<ENV>).
 */
export const ESTANQUES = {
  pozo: {
    nombre: 'Estanque Pozo',
    serie: 'nivel_bajo',
    divisor: 1,
    env: 'POZO',
    nivel_alerta: 1.5,
    nivel_maximo: 3.4,
  },
  cerro: {
    nombre: 'Estanque Cerro',
    serie: 'nivel_sentina',
    divisor: 100,
    env: 'CERRO',
    nivel_alerta: 1,
    nivel_maximo: 2.2,
  },
} as const;

export type EstanqueId = keyof typeof ESTANQUES;

/** Volumen por metro de nivel que ya mostraba el dashboard (60 m³ / 7 m). */
export const M3_POR_METRO = 60 / 7;

/**
 * El horómetro es un contador en minutos: no puede avanzar mucho más rápido que
 * el reloj. Un salto mayor que 2 min por cada minuto transcurrido es un valor
 * erróneo (unidades por segundo).
 */
export const HOROMETRO_MAX_POR_SEG = 2 / 60;
