import { DIAS_GRAFICO, apiUrl, type DailyMetric } from "../villacarmen";
import { sumarDias } from "../lib/fechas";

export const fetchApi = async <T,>(
  endpoint: string,
  params: Record<string, string> = {},
): Promise<T> => {
  const res = await fetch(apiUrl(endpoint, params));
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${endpoint}`);
  return res.json();
};

// Caché local de series diarias (totalizador y horómetro). La clave lleva el
// cliente porque todos los dashboards comparten origen (app.jteanalytics.cl) y,
// por lo tanto, localStorage. "v2": la API anterior entregaba días calculados con
// la hora UTC (valores parciales); con otra clave esos valores se descartan.
const PREFIJO = "jte_cache_v2_villacarmen_";

const leer = (clave: string): DailyMetric[] => {
  try {
    const crudo = localStorage.getItem(clave);
    return crudo ? (JSON.parse(crudo) as DailyMetric[]) : [];
  } catch {
    return [];
  }
};

const guardar = (clave: string, datos: DailyMetric[]) => {
  try {
    localStorage.setItem(clave, JSON.stringify(datos));
  } catch {
    // Sin almacenamiento disponible: se sigue sin caché.
  }
};

/**
 * Últimos DIAS_GRAFICO días (incluido hoy) de una serie diaria. Solo se guardan
 * días cerrados y nunca más de DIAS_GRAFICO; el día anterior se vuelve a pedir
 * siempre, porque pudo guardarse antes de que llegaran todas sus lecturas.
 */
export const fetchWithCache = async (
  endpoint: string,
  hoy: string,
  dias = DIAS_GRAFICO,
): Promise<DailyMetric[]> => {
  const clave = `${PREFIJO}${endpoint}`;
  const desde = sumarDias(hoy, -(dias - 1));
  const ayer = sumarDias(hoy, -1);

  const cacheados = leer(clave).filter((d) => d.time >= desde && d.time < ayer);
  const ultimo = cacheados.at(-1)?.time;
  const start = ultimo ? sumarDias(ultimo, 1) : desde;

  const res = await fetch(apiUrl(endpoint, { start, end: hoy }));
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${endpoint}`);
  const nuevos: DailyMetric[] = await res.json();

  const fechasNuevas = new Set(nuevos.map((d) => d.time));
  const todos = [...cacheados.filter((d) => !fechasNuevas.has(d.time)), ...nuevos]
    .filter((d) => d.time >= desde && d.time <= hoy)
    .sort((a, b) => a.time.localeCompare(b.time));

  guardar(
    clave,
    todos.filter((d) => d.time < hoy),
  );
  return todos;
};

/** Borra las claves de la versión anterior de la caché (jte_cache_villacarmen*). */
export const limpiarCacheAntigua = () => {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("jte_cache_villacarmen"))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // Sin acceso a localStorage.
  }
};
