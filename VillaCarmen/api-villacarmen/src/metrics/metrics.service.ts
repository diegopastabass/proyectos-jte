import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { describirError } from '../common/errores';
import { DateRangeDto } from './models/dto/date-range.dto';
import { DailyMetric, Metric, TiempoVaciado } from './models/types';
import {
  CONTADORES,
  EQUIPO,
  ESTANQUE,
  MT_NAMES,
  NombreContador,
  NombreSerie,
  PREFIJO,
  SERIES,
  TABLA,
  TABLA_DIARIA,
} from '../config/sensores.config';

// mt_time_2 es la hora de Chile (la BD está en America/Santiago). Los filtros
// comparan esa hora contra fechas AAAA-MM-DD y al salir se convierte con
// AT TIME ZONE: el instante que llega al navegador no depende de la zona en que
// corra Node. Antes Node interpretaba la hora sin zona con su zona local y los
// rangos se armaban con "T00:00:00Z" (un día pedido iba de 21:00 a 21:00).
const TIME_SQL = `mt_time_2::TIMESTAMP AT TIME ZONE 'America/Santiago'`;

/** Día de hoy en Chile, calculado por la BD (no depende de la zona del servidor). */
const HOY_SQL = `(now() AT TIME ZONE 'America/Santiago')::DATE`;

// Solo lecturas numéricas (sirve con mt_value de tipo texto o numérico).
const ES_NUMERO_SQL = `mt_value::TEXT ~ '^-?[0-9]+(\\.[0-9]+)?$'`;

/** Ventana de lecturas de nivel con que se estima la tendencia del vaciado. */
const VENTANA_VACIADO_MIN = 30;
const MIN_MUESTRAS_VACIADO = 5;
/** Bajo esta pendiente (m/min) el estanque se considera estable: 1 mm/min = 6 cm/h. */
const BANDA_MUERTA_M_POR_MIN = 0.001;
const MAX_TIEMPO_VACIADO_SEG = 7 * 86400;
/** Si el último nivel es más antiguo que esto, no se informa tendencia. */
const MAX_ANTIGUEDAD_NIVEL_MIN = 30;

/** Lecturas previas (~12 min) contra las que se mide cada incremento de un contador. */
const VENTANA_REFERENCIA = 6;

/** Días hacia atrás en que se busca la lectura anterior al inicio del rango. */
const DIAS_LECTURA_PREVIA = 3;

function mediana(valores: number[]): number {
  if (valores.length === 0) return NaN;
  const ordenados = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2
    ? ordenados[medio]
    : (ordenados[medio - 1] + ordenados[medio]) / 2;
}

/** Pendiente Theil-Sen: mediana de las pendientes entre todos los pares de puntos. */
function pendienteTheilSen(xs: number[], ys: number[]): number {
  const pendientes: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      if (xs[j] !== xs[i]) pendientes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
    }
  }
  return mediana(pendientes);
}

function formatearDuracion(segundos: number): string {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = segundos % 60;
  return `${String(h).padStart(2, '0')} h ${String(m).padStart(2, '0')} m ${String(s).padStart(2, '0')} s`;
}

interface FilaLectura {
  mt_name: string;
  value: string;
  time: Date;
  /** mt_time_2 tal cual (hora de Chile), para filtrar por ventana. */
  ts_local: string;
}

interface FilaSerie {
  value: string;
  time: Date;
}

interface FilaDiaria {
  dia: string;
  valor: string | null;
}

@Injectable()
export class SsrMetricsService implements OnModuleInit {
  private readonly logger = new Logger(SsrMetricsService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {}

  /**
   * Consulta con registro de errores: si falla, deja en el log qué se estaba
   * consultando, con qué parámetros y el error de PostgreSQL, y responde un
   * 500 con ese contexto en vez de un "Internal server error" sin explicación.
   */
  private async consultar<T>(
    contexto: string,
    sql: string,
    parametros: unknown[] = [],
  ): Promise<T> {
    try {
      return await this.db.query<T>(sql, parametros);
    } catch (error) {
      this.logger.error(
        `Falló la consulta de ${contexto} (${JSON.stringify(parametros).slice(0, 200)})\n${describirError(error)}`,
      );
      throw new InternalServerErrorException(
        `No se pudo consultar ${contexto}`,
        { cause: error },
      );
    }
  }

  /**
   * Al iniciar deja en el log si la BD responde, su zona horaria y las columnas
   * de las tablas. No detiene la API si falla: el error queda registrado.
   */
  async onModuleInit() {
    try {
      const [info] = await this.db.query<
        { version: string; zona: string; ahora: string }[]
      >(
        `SELECT split_part(version(), ' ', 2) AS version,
                current_setting('TimeZone') AS zona,
                (now() AT TIME ZONE 'America/Santiago')::TEXT AS ahora`,
      );
      const columnas = await this.db.query<
        { table_name: string; column_name: string; data_type: string }[]
      >(
        `SELECT table_name, column_name, data_type FROM information_schema.columns
         WHERE table_name = ANY($1::TEXT[]) ORDER BY table_name, ordinal_position`,
        [[TABLA, TABLA_DIARIA]],
      );
      const describir = (tabla: string) =>
        columnas
          .filter((c) => c.table_name === tabla)
          .map((c) => `${c.column_name} (${c.data_type})`)
          .join(', ') || 'NO ENCONTRADA';
      this.logger.log(
        `BD OK: PostgreSQL ${info.version}, zona ${info.zona}, hora Chile ${info.ahora}. ` +
          `${TABLA}: ${describir(TABLA)}. ${TABLA_DIARIA}: ${describir(TABLA_DIARIA)}`,
      );
    } catch (error) {
      this.logger.error(
        `No se pudo verificar la BD al iniciar\n${describirError(error)}`,
      );
    }
  }

  private umbral(nombre: string, defecto: number): number {
    const valor = Number(this.config.get<string>(nombre));
    return Number.isFinite(valor) && valor > 0 ? valor : defecto;
  }

  /** Última lectura de cada señal del snapshot. */
  private ultimasLecturas(): Promise<FilaLectura[]> {
    return this.consultar<FilaLectura[]>(
      'últimas lecturas',
      `WITH ultimos AS (
         SELECT mt_name, MAX(mt_time_2) AS ts
         FROM ${TABLA}
         WHERE mt_name = ANY($1::TEXT[])
         GROUP BY mt_name
       )
       SELECT DISTINCT ON (t.mt_name)
              t.mt_name, t.mt_value AS value, ${TIME_SQL} AS time,
              t.mt_time_2::TIMESTAMP::TEXT AS ts_local
       FROM ${TABLA} t
       JOIN ultimos u ON u.mt_name = t.mt_name AND u.ts = t.mt_time_2
       ORDER BY t.mt_name, t.mt_value DESC`,
      [MT_NAMES],
    );
  }

  private ultimoDelEquipo(filas: FilaLectura[]) {
    const tiempos = filas.map((f) => new Date(f.time).getTime());
    return {
      ...EQUIPO,
      time: tiempos.length
        ? new Date(Math.max(...tiempos)).toISOString()
        : null,
    };
  }

  /**
   * Última lectura de cada señal. Conserva los campos anteriores (`snapshot`
   * sin prefijo, `tiempo_vaciado`, `tiempo_vaciado_formatted`) y agrega
   * `equipos` y `estanque` (nivel en m, umbrales, volumen y tendencia).
   */
  async getSnapshot() {
    const filas = await this.ultimasLecturas();

    const snapshot: Record<string, Metric> = {};
    for (const fila of filas) {
      snapshot[fila.mt_name.replace(PREFIJO, '')] = {
        value: Number(fila.value),
        time: new Date(fila.time).toISOString(),
      };
    }

    const ultima = filas.find((f) => f.mt_name === SERIES[ESTANQUE.serie]);
    const nivel = ultima ? Number(ultima.value) / ESTANQUE.divisor : null;
    const m3PorMetro = this.umbral('M3_POR_METRO', ESTANQUE.m3_por_metro);
    const tiempoVaciado = await this.calcularTiempoVaciadoSeguro(
      ultima?.ts_local ?? null,
    );

    return {
      snapshot,
      equipos: [this.ultimoDelEquipo(filas)],
      estanque: {
        nombre: ESTANQUE.nombre,
        nivel,
        nivel_alerta: this.umbral('NIVEL_ALERTA', ESTANQUE.nivel_alerta),
        nivel_maximo: this.umbral('NIVEL_MAXIMO', ESTANQUE.nivel_maximo),
        volumen_m3:
          nivel === null
            ? null
            : Math.round(Math.max(0, nivel) * m3PorMetro * 100) / 100,
        tiempo_vaciado: tiempoVaciado,
      },
      // Campos anteriores, se mantienen para quien ya los lee.
      tiempo_vaciado: tiempoVaciado.tiempo,
      tiempo_vaciado_formatted: tiempoVaciado.formatted,
    };
  }

  /** Último dato del equipo, con la forma que lee el monitor en modo sensor. */
  async getEquipos() {
    const e = this.ultimoDelEquipo(await this.ultimasLecturas());
    return { snapshot: { [`${e.nombre} (${e.equipo})`]: { time: e.time } } };
  }

  /** El snapshot se entrega aunque falle el cálculo del vaciado (queda en el log). */
  private async calcularTiempoVaciadoSeguro(
    ultimoLocal: string | null,
  ): Promise<TiempoVaciado> {
    try {
      return await this.calcularTiempoVaciado(ultimoLocal);
    } catch (error) {
      this.logger.error(
        `Tiempo de vaciado: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        tiempo: 0,
        formatted: 'Sin datos',
        tendencia: 'sin_datos',
        pendiente_m_h: null,
        muestras: 0,
        ventana_min: VENTANA_VACIADO_MIN,
      };
    }
  }

  /**
   * Tiempo de vaciado según la tendencia de los últimos VENTANA_VACIADO_MIN
   * minutos (pendiente Theil-Sen). Antes se usaban solo las dos últimas
   * lecturas: un nivel repetido daba "Llenando..." y un paso de resolución del
   * sensor (1 cm) daba tiempos erráticos.
   */
  private async calcularTiempoVaciado(
    ultimoLocal: string | null,
  ): Promise<TiempoVaciado> {
    const mtName = SERIES[ESTANQUE.serie];
    // La ventana se cuenta desde la última lectura del estanque (la del snapshot)
    const filas: FilaSerie[] = ultimoLocal
      ? await this.consultar<FilaSerie[]>(
          'vaciado',
          `SELECT DISTINCT ON (mt_time_2) mt_value AS value, ${TIME_SQL} AS time
           FROM ${TABLA}
           WHERE mt_name = $1 AND ${ES_NUMERO_SQL}
             AND mt_time_2 >= $2::TIMESTAMP - make_interval(mins => $3)
             AND mt_time_2 <= $2::TIMESTAMP
           ORDER BY mt_time_2, mt_value DESC`,
          [mtName, ultimoLocal, VENTANA_VACIADO_MIN],
        )
      : [];

    const base = { muestras: filas.length, ventana_min: VENTANA_VACIADO_MIN };
    const sinDatos = (formatted: string): TiempoVaciado => ({
      ...base,
      tiempo: 0,
      formatted,
      tendencia: 'sin_datos',
      pendiente_m_h: null,
    });

    if (filas.length < MIN_MUESTRAS_VACIADO) return sinDatos('Sin datos');
    const ultimoMs = new Date(filas[filas.length - 1].time).getTime();
    if (Date.now() - ultimoMs > MAX_ANTIGUEDAD_NIVEL_MIN * 60000)
      return sinDatos('Sin datos recientes');

    const xs = filas.map((f) => new Date(f.time).getTime() / 1000);
    const ys = filas.map((f) => Number(f.value) / ESTANQUE.divisor);
    const pendiente = pendienteTheilSen(xs, ys); // m/s
    if (!Number.isFinite(pendiente)) return sinDatos('Sin datos');
    const pendiente_m_h = Math.round(pendiente * 3600 * 1000) / 1000;

    if (Math.abs(pendiente) * 60 < BANDA_MUERTA_M_POR_MIN)
      return {
        ...base,
        tiempo: 0,
        formatted: 'Estable',
        tendencia: 'estable',
        pendiente_m_h,
      };
    if (pendiente > 0)
      return {
        ...base,
        tiempo: 0,
        formatted: 'Llenando...',
        tendencia: 'llenado',
        pendiente_m_h,
      };

    const intercepto = mediana(ys.map((y, i) => y - pendiente * xs[i]));
    const nivelActual = Math.max(0, intercepto + pendiente * xs[xs.length - 1]);
    const tiempo = Math.round(nivelActual / -pendiente);
    return {
      ...base,
      tiempo,
      formatted:
        tiempo > MAX_TIEMPO_VACIADO_SEG
          ? 'Más de 7 días'
          : formatearDuracion(tiempo),
      tendencia: 'vaciado',
      pendiente_m_h,
    };
  }

  private exigirRango(dto: DateRangeDto): { start: string; end: string } {
    if (!dto.start || !dto.end)
      throw new BadRequestException('start y end son obligatorios');
    if (dto.start > dto.end)
      throw new BadRequestException('start debe ser anterior o igual a end');
    return { start: dto.start, end: dto.end };
  }

  /**
   * Lecturas de una señal: por rango de días (hora Chile, end inclusivo) o los
   * últimos `limit` (100 por defecto). Una fila por hora.
   */
  async getSerie(nombre: NombreSerie, dto: DateRangeDto): Promise<Metric[]> {
    const mtName = SERIES[nombre];
    const aMetrica = (fila: FilaSerie): Metric => ({
      time: new Date(fila.time).toISOString(),
      value: Number(fila.value),
    });

    if (dto.start || dto.end) {
      const { start, end } = this.exigirRango(dto);
      const filas = await this.consultar<FilaSerie[]>(
        `serie ${nombre}`,
        `SELECT DISTINCT ON (mt_time_2) mt_value AS value, ${TIME_SQL} AS time
         FROM ${TABLA}
         WHERE mt_name = $1 AND ${ES_NUMERO_SQL}
           AND mt_time_2 >= $2::DATE AND mt_time_2 < $3::DATE + 1
         ORDER BY mt_time_2, mt_value DESC`,
        [mtName, start, end],
      );
      return filas.map(aMetrica);
    }

    const filas = await this.consultar<FilaSerie[]>(
      `serie ${nombre}`,
      `SELECT DISTINCT ON (mt_time_2) mt_value AS value, ${TIME_SQL} AS time
       FROM ${TABLA}
       WHERE mt_name = $1 AND ${ES_NUMERO_SQL}
       ORDER BY mt_time_2 DESC, mt_value DESC
       LIMIT $2`,
      [mtName, dto.limit ?? 100],
    );
    return filas.reverse().map(aMetrica);
  }

  /**
   * Total por día de Chile de un contador acumulado (totalizador o horómetro):
   *  1. se deja una fila por hora (la mayor);
   *  2. se marca como pico la lectura que sube más de lo posible para el tiempo
   *     transcurrido (maxPorSeg);
   *  3. cada lectura se compara contra el mayor valor válido de las
   *     VENTANA_REFERENCIA previas, así una lectura repetida, reinsertada o
   *     atrasada aporta 0 y una bajada del contador no resta.
   * La referencia puede ser del día anterior: el tramo de medianoche no se
   * pierde. Un día sin lecturas es NULL (sin datos), no 0.
   */
  private calcularDias(
    nombre: NombreContador,
    start: string,
    end: string,
  ): Promise<FilaDiaria[]> {
    const c = CONTADORES[nombre];
    return this.consultar<FilaDiaria[]>(
      `${nombre} diario`,
      `WITH unicas AS (
         SELECT mt_time_2 AS ts, MAX(mt_value::NUMERIC) AS v
         FROM ${TABLA}
         WHERE mt_name = $1 AND ${ES_NUMERO_SQL}
           AND mt_time_2 >= $2::DATE - ${DIAS_LECTURA_PREVIA}
           AND mt_time_2 < $3::DATE + 1
         GROUP BY mt_time_2
       ),
       marcadas AS (
         SELECT ts, v,
                COALESCE(v - LAG(v) OVER w > $4 * GREATEST(EXTRACT(EPOCH FROM ts - LAG(ts) OVER w), 60), FALSE) AS pico
         FROM unicas
         WINDOW w AS (ORDER BY ts)
       ),
       lecturas AS (
         SELECT ts, v, pico,
                MAX(v) FILTER (WHERE NOT pico) OVER (
                  ORDER BY ts ROWS BETWEEN ${VENTANA_REFERENCIA} PRECEDING AND 1 PRECEDING
                ) AS ref
         FROM marcadas
       ),
       incrementos AS (
         SELECT ts,
                CASE WHEN NOT pico AND v > ref THEN v - ref ELSE 0 END AS delta
         FROM lecturas
         WHERE ref IS NOT NULL AND ts >= $2::DATE
       ),
       dias AS (
         SELECT d::DATE AS dia FROM generate_series($2::DATE, $3::DATE, INTERVAL '1 day') d
       )
       SELECT dias.dia::TEXT AS dia,
              CASE WHEN COUNT(i.ts) = 0 THEN NULL ELSE SUM(i.delta) END AS valor
       FROM dias
       LEFT JOIN incrementos i ON i.ts >= dias.dia AND i.ts < dias.dia + 1
       GROUP BY dias.dia
       ORDER BY dias.dia`,
      [c.mtName, start, end, c.maxPorSeg],
    );
  }

  /**
   * Totales diarios con caché en ssr_villa_carmen_daily_metrics. Reglas (§3.12
   * del catálogo): solo se guardan días cerrados con datos; hoy y ayer (días de
   * Chile, calculados por la BD) se recalculan siempre, porque ayer pudo
   * guardarse antes de que llegaran todas sus lecturas. Antes "hoy" se calculaba
   * en UTC: desde las 21:00 el día en curso quedaba guardado a medias y no se
   * recalculaba nunca (había días con un tercio del valor real).
   */
  async getDiario(
    nombre: NombreContador,
    dto: DateRangeDto,
  ): Promise<DailyMetric[]> {
    const { start, end } = this.exigirRango(dto);
    const c = CONTADORES[nombre];

    const [{ ayer }] = await this.consultar<{ ayer: string }[]>(
      'día de hoy',
      `SELECT (${HOY_SQL} - 1)::TEXT AS ayer`,
    );

    const cacheados = await this.consultar<FilaDiaria[]>(
      `caché ${nombre}`,
      `SELECT mt_day::TEXT AS dia, mt_value AS valor
       FROM ${TABLA_DIARIA}
       WHERE mt_name = $1 AND mt_day BETWEEN $2::DATE AND $3::DATE
         AND mt_day < $4::DATE`,
      [c.mtName, start, end, ayer],
    );
    const valores = new Map<string, number | null>(
      cacheados.map((f) => [f.dia, Number(f.valor)]),
    );

    const dias = await this.consultar<{ dia: string }[]>(
      'días del rango',
      `SELECT d::DATE::TEXT AS dia FROM generate_series($1::DATE, $2::DATE, INTERVAL '1 day') d`,
      [start, end],
    );
    const faltantes = dias.map((d) => d.dia).filter((d) => !valores.has(d));

    if (faltantes.length > 0) {
      const calculados = await this.calcularDias(
        nombre,
        faltantes[0],
        faltantes[faltantes.length - 1],
      );
      const guardar: { dia: string; valor: number }[] = [];
      for (const fila of calculados) {
        if (valores.has(fila.dia)) continue;
        let valor = fila.valor === null ? null : Number(fila.valor);
        if (valor !== null && c.maxPorDia !== null)
          valor = Math.min(valor, c.maxPorDia);
        valores.set(fila.dia, valor);
        if (valor !== null && fila.dia < ayer)
          guardar.push({ dia: fila.dia, valor });
      }
      await this.guardarCache(c.mtName, guardar);
    }

    const factor = 10 ** c.decimales;
    return dias.map(({ dia }) => {
      const valor = valores.get(dia) ?? null;
      return {
        time: dia,
        value: valor === null ? null : Math.round(valor * factor) / factor,
      };
    });
  }

  /** Si la caché no se puede escribir, la respuesta sale igual (queda en el log). */
  private async guardarCache(
    mtName: string,
    filas: { dia: string; valor: number }[],
  ) {
    if (filas.length === 0) return;
    try {
      await this.db.query(
        `INSERT INTO ${TABLA_DIARIA} (mt_name, mt_day, mt_value)
         SELECT $1, d::DATE, v
         FROM UNNEST($2::TEXT[], $3::NUMERIC[]) AS u(d, v)
         ON CONFLICT (mt_name, mt_day) DO UPDATE SET mt_value = EXCLUDED.mt_value`,
        [mtName, filas.map((f) => f.dia), filas.map((f) => f.valor)],
      );
    } catch (error) {
      this.logger.error(
        `No se pudo guardar la caché diaria de ${mtName}\n${describirError(error)}`,
      );
    }
  }
}
