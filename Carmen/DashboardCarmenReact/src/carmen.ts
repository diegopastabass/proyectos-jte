// Configuración, tipos y unidades de SSR El Carmen Bajo - La Media Luna.
// api-carmen entrega los valores tal como llegan del PLC (la API y el monitor ya
// dependen de esas unidades): todas las conversiones están en este archivo.

/** Se puede apuntar a una API local en desarrollo con VITE_API_URL. */
export const API_BASE: string =
  import.meta.env.VITE_API_URL ?? "https://app.jteanalytics.cl/carmen";

export const SITIO = "El Carmen Bajo - La Media Luna";

/** Divisores a unidades de ingeniería. */
export const DIV = {
  nivelPozo: 1, // ya viene en m
  nivelCerro: 100, // cm -> m
  freatico: 100, // cm -> m
  presion: 100, // bar x100 -> bar
  solar: 1000, // mV -> V
} as const;

export interface Metric {
  value: number;
  time: string;
}

/** Serie diaria: `null` es un día sin lecturas (sin datos), no un cero. */
export interface DailyMetric {
  value: number | null;
  time: string;
}

export type GrupoId = "POZO" | "SENTINA";

export interface Equipo {
  id: GrupoId;
  nombre: string;
  equipo: string;
  time: string | null;
}

export type Tendencia = "vaciado" | "llenado" | "estable" | "sin_datos";

export interface TiempoVaciado {
  tiempo: number;
  formatted: string;
  tendencia: Tendencia;
  /** m/h, negativa al vaciarse. */
  pendiente_m_h: number | null;
  muestras: number;
  ventana_min: number;
}

export type EstanqueId = "pozo" | "cerro";

export interface EstadoEstanque {
  nombre: string;
  /** Nivel en m; null sin lecturas. */
  nivel: number | null;
  nivel_alerta: number;
  nivel_maximo: number;
  volumen_m3: number | null;
  tiempo_vaciado: TiempoVaciado;
}

export interface Datos {
  snapshot: Record<GrupoId, Partial<Record<string, Metric>>>;
  equipos: Equipo[];
  estanques: Record<EstanqueId, EstadoEstanque>;
}

export const ORDEN_ESTANQUES: EstanqueId[] = ["pozo", "cerro"];

export const ESTANQUES: Record<
  EstanqueId,
  { grupo: GrupoId; endpoint: string; divisor: number; horometro: string; bomba: string }
> = {
  pozo: {
    grupo: "POZO",
    endpoint: "nivel_bajo",
    divisor: DIV.nivelPozo,
    horometro: "horometro_bajo",
    bomba: "Bomba pozo",
  },
  cerro: {
    grupo: "SENTINA",
    endpoint: "nivel_sentina",
    divisor: DIV.nivelCerro,
    horometro: "horometro_sentina",
    bomba: "Bomba sentina",
  },
};

/** Valor del snapshot en unidades de ingeniería; null si no hay lectura. */
export const leer = (data: Datos, grupo: GrupoId, variable: string, divisor = 1) => {
  const m = data.snapshot[grupo]?.[variable];
  return m === undefined ? null : m.value / divisor;
};

/** Puntos que se muestran en los gráficos diarios. */
export const DIAS_GRAFICO = 15;

/** Minutos sin datos. SIN_DATOS_MIN es el mismo umbral con que alerta el monitor. */
export const RETRASO_MIN = 10;
export const SIN_DATOS_MIN = 30;

export type EstadoComunicacion = "ok" | "retrasado" | "sin_datos";

export const minutosDesde = (time: string | null, ahora: number) =>
  time === null ? null : Math.floor((ahora - new Date(time).getTime()) / 60000);

export const estadoComunicacion = (
  time: string | null,
  ahora: number,
): EstadoComunicacion => {
  const minutos = minutosDesde(time, ahora);
  if (minutos === null || minutos > SIN_DATOS_MIN) return "sin_datos";
  return minutos > RETRASO_MIN ? "retrasado" : "ok";
};

export const formatMinutes = (total: number) => {
  const minutes = Math.max(0, Math.floor(total));
  return `${Math.floor(minutes / 60)} h ${minutes % 60} m`;
};

export const formatDuracion = (minutos: number) => {
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 1440) return `${Math.floor(minutos / 60)} h ${minutos % 60} min`;
  return `${Math.floor(minutos / 1440)} d ${Math.floor((minutos % 1440) / 60)} h`;
};

/** Número con separador de miles chileno: 97.386,2 */
export const formatNumero = (valor: number, decimales = 1) =>
  valor.toLocaleString("es-CL", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });

/** Arma una URL de la API agregando parámetros. */
export const apiUrl = (path: string, params: Record<string, string> = {}) => {
  const url = new URL(`${API_BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
};

/** Valor del día de hoy en una serie diaria (AAAA-MM-DD); null si no hay dato. */
export const valorDeHoy = (serie: DailyMetric[] | undefined, hoy: string) =>
  serie?.find((m) => m.time.slice(0, 10) === hoy)?.value ?? null;
