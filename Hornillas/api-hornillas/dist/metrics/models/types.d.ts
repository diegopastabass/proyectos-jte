export interface Metric {
    time: string;
    value: number;
}
export interface DailyMetric {
    time: string;
    value: number | null;
}
export type MetricSnapshot = Record<string, Metric>;
export type Tendencia = "vaciado" | "llenado" | "estable" | "sin_datos";
export interface TiempoVaciado {
    tiempo: number;
    formatted: string;
    tendencia: Tendencia;
    pendiente_m_h: number | null;
    muestras: number;
    ventana_min: number;
}
