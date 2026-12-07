export interface Metric {
  time: string;
  value: number;
}

/** Valor diario: `null` cuando el día no tiene lecturas (sin datos, no cero). */
export interface DailyMetric {
  time: string;
  value: number | null;
}

export type MetricSnapshot = Record<string, Metric>;

export type Tendencia = 'vaciado' | 'llenado' | 'estable' | 'sin_datos';

export interface TiempoVaciado {
  /** Segundos hasta vaciarse al ritmo actual; 0 si no se está vaciando. */
  tiempo: number;
  formatted: string;
  tendencia: Tendencia;
  /** Pendiente del nivel en m/h (negativa al vaciarse); null sin datos. */
  pendiente_m_h: number | null;
  /** Lecturas y minutos usados en la estimación. */
  muestras: number;
  ventana_min: number;
}
