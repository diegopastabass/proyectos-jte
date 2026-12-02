// Configuración y tipos de SSR Hornillas. Los nombres coinciden con los que sirve
// api-hornillas (src/config/sensores.config.ts), ya en unidades de ingeniería:
// niveles y freático en m, caudales en l/s, presiones en psi (la UI las muestra en bar), totalizadores en m³.

/** Los sensores entregan la presión en psi; la UI la muestra en bar (psi / 14,7). */
export const PSI_POR_BAR = 14.7;
export const psiABar = (psi: number): number => psi / PSI_POR_BAR;

/** Se puede apuntar a una API local en desarrollo con VITE_API_URL. */
export const API_BASE: string =
  import.meta.env.VITE_API_URL ?? "https://app.jteanalytics.cl/hornillas";

export const SITIO = "SSR Hornillas";

export interface Metric {
  value: number;
  time: string;
}

/** Serie diaria: `null` es un día sin lecturas (sin datos), no un cero. */
export interface DailyMetric {
  value: number | null;
  time: string;
}

export type Snapshot = Partial<Record<string, Metric>>;

export interface Equipo {
  id: string;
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

export type EstanqueId = "est_1" | "est_2";

export interface EstadoEstanque {
  nombre: string;
  nivel_alerta: number;
  nivel_maximo: number;
  /** Volumen (m³) al nivel máximo. */
  capacidad_m3: number;
  /** Volumen actual (m³); null sin lectura de nivel. */
  volumen_m3: number | null;
  tiempo_vaciado: TiempoVaciado;
}

export interface Datos {
  snapshot: Snapshot;
  equipos: Equipo[];
  estanques: Record<EstanqueId, EstadoEstanque>;
}

/**
 * Las tres líneas con caudalímetro y totalizador, con las rutas de la API de
 * cada serie. `linea` es el parámetro de /consumo_hora.
 */
export type LineaId = "pozo" | "est1" | "est2";

export interface Linea {
  id: LineaId;
  nombre: string;
  /** Nombre corto para hojas de Excel (máx. 31 caracteres con el prefijo). */
  corto: string;
  caudal: string;
  totalizador: string;
  horometro: string;
  presion?: string;
  nivel?: string;
  /** Clave del snapshot de cada señal. */
  snap: { caudal: string; totalizador: string; presion?: string; nivel?: string };
}

export const LINEAS: Record<LineaId, Linea> = {
  pozo: {
    id: "pozo",
    nombre: "Pozo",
    corto: "Pozo",
    caudal: "caudal_pozo",
    totalizador: "totalizador_pozo",
    horometro: "horometro_pozo",
    snap: { caudal: "caudal_pozo", totalizador: "totalizador_pozo" },
  },
  est1: {
    id: "est1",
    nombre: "Estanque 50 m³",
    corto: "Est 50",
    caudal: "caudal",
    totalizador: "totalizador",
    horometro: "horometro",
    presion: "presion",
    nivel: "nivel",
    snap: { caudal: "caudal_1", totalizador: "totalizador_1", presion: "presion_1", nivel: "nivel_1" },
  },
  est2: {
    id: "est2",
    nombre: "Estanque 100 m³",
    corto: "Est 100",
    caudal: "caudal2",
    totalizador: "totalizador2",
    horometro: "horometro2",
    presion: "presion2",
    nivel: "nivel2",
    snap: { caudal: "caudal_2", totalizador: "totalizador_2", presion: "presion_2", nivel: "nivel_2" },
  },
};

export const ORDEN_LINEAS: LineaId[] = ["pozo", "est1", "est2"];

/** Puntos que se muestran en los gráficos diarios (totalizador y horómetro). */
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

export const todayInChile = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

/** Arma una URL de la API agregando parámetros. */
export const apiUrl = (path: string, params: Record<string, string> = {}) => {
  const url = new URL(`${API_BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
};

/** Valor del día de hoy en una serie diaria (AAAA-MM-DD); null si no hay dato. */
export const valorDeHoy = (serie: DailyMetric[] | undefined, hoy: string) =>
  serie?.find((m) => m.time.slice(0, 10) === hoy)?.value ?? null;
