// Sensores de ssr_hornillas. Todas las lecturas llegan del mismo equipo
// (SSR_HORNILLAS--slave.<variable>). Aquí se define el nombre público con que
// sale cada una y la división que la deja en unidades de ingeniería:
// niveles y freático en m, caudales en l/s, presiones en psi, totalizadores en m³.

export const EQUIPO = "SSR_HORNILLAS";
const PREFIJO = `${EQUIPO}--slave.`;

export const EQUIPOS = [
  { id: "planta", nombre: "Planta Hornillas", equipo: EQUIPO },
] as const;

export interface Sensor {
  mtName: string;
  divisor: number;
}

const sensor = (variable: string, divisor = 1): Sensor => ({
  mtName: `${PREFIJO}${variable}`,
  divisor,
});

export const SENSORES = {
  // Pozo: impulsión, totalizador y nivel freático. El freático llega en dm
  // (64 = 6,4 m), la escala que ya usaba el dashboard: confirmar con el cliente.
  caudal_pozo: sensor("caudal_pozo"),
  totalizador_pozo: sensor("totalizador_pozo"),
  freatico: sensor("freatico", 10),

  // Línea al Estanque 50 m³
  caudal_1: sensor("caudal_1"),
  presion_1: sensor("presion_1"),
  totalizador_1: sensor("totalizador_1"),
  nivel_1: sensor("nivel_1"),

  // Línea al Estanque 100 m³
  caudal_2: sensor("caudal_2"),
  presion_2: sensor("presion_2"),
  totalizador_2: sensor("totalizador_2"),
  nivel_2: sensor("nivel_2"),
} satisfies Record<string, Sensor>;

export type NombreSensor = keyof typeof SENSORES;

/** Inverso de SENSORES: mt_name en la tabla -> nombre público. */
export const NOMBRE_DE = Object.fromEntries(
  Object.entries(SENSORES).map(([nombre, s]) => [s.mtName, nombre]),
) as Record<string, NombreSensor>;

/**
 * Las tres líneas con caudalímetro y totalizador. `linea` es el valor del
 * parámetro ?linea= de las rutas nuevas (consumo_hora).
 */
export const LINEAS = {
  pozo: { caudal: "caudal_pozo", totalizador: "totalizador_pozo" },
  est1: { caudal: "caudal_1", totalizador: "totalizador_1" },
  est2: { caudal: "caudal_2", totalizador: "totalizador_2" },
} as const satisfies Record<
  string,
  { caudal: NombreSensor; totalizador: NombreSensor }
>;

export type Linea = keyof typeof LINEAS;
export const IDS_LINEA = Object.keys(LINEAS) as Linea[];

/**
 * `capacidad_m3` es el volumen con el estanque al nivel máximo (NIVEL_MAXIMO_*).
 * Se supone cilíndrico: volumen = nivel / nivel máximo × capacidad. Se puede
 * cambiar con CAPACIDAD_EST1/EST2 en el .env.
 */
export const ESTANQUES = {
  est_1: {
    nombre: "Estanque 50 m³",
    nivel: "nivel_1",
    env: "EST1",
    capacidad_m3: 50,
  },
  est_2: {
    nombre: "Estanque 100 m³",
    nivel: "nivel_2",
    env: "EST2",
    capacidad_m3: 100,
  },
} as const satisfies Record<
  string,
  { nombre: string; nivel: NombreSensor; env: string; capacidad_m3: number }
>;

export type EstanqueId = keyof typeof ESTANQUES;

/**
 * Caudal máximo creíble (m³/s) con que se filtran los saltos del totalizador:
 * un incremento mayor que este caudal por el tiempo transcurrido se descarta.
 * El pozo no ha pasado de 17 l/s; 100 l/s deja margen de sobra.
 */
export const CAUDAL_MAXIMO_M3_S = 0.1;

/** Caudal (l/s) sobre el que se considera que la línea está operando (horómetro). */
export const UMBRAL_CAUDAL_LS = 0;
