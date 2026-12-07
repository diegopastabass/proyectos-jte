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
  EQUIPOS,
  ESTANQUES,
  EstanqueId,
  GrupoId,
  HOROMETROS,
  HOROMETRO_MAX_POR_SEG,
  M3_POR_METRO,
  NOMBRE_DE,
  NombreHorometro,
  NombreSerie,
  SERIES,
  TABLA,
} from '../config/sensores.config';

// mt_time_2 es la hora de Chile (la BD está en America/Santiago). Los filtros
// comparan esa hora contra fechas AAAA-MM-DD y al salir se convierte con
// AT TIME ZONE: el instante que llega al navegador no depende de la zona en que
// corra Node. El ::TIMESTAMP no cambia nada si la columna es "sin zona" y, si
// fuera timestamptz, la lleva a hora local con la zona de la sesión.
const TIME_SQL = `mt_time_2::TIMESTAMP AT TIME ZONE 'America/Santiago'`;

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

/** Lecturas previas (~30 min) contra las que se mide cada incremento del horómetro. */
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
export class SsrCarmenService implements OnModuleInit {
  private readonly logger = new Logger(SsrCarmenService.name);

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
   * de la tabla. No detiene la API si falla: el error queda registrado.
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
        { column_name: string; data_type: string }[]
      >(
        `SELECT column_name, data_type FROM information_schema.columns
         WHERE table_name = $1 ORDER BY ordinal_position`,
        [TABLA],
      );
      this.logger.log(
        `BD OK: PostgreSQL ${info.version}, zona ${info.zona}, hora Chile ${info.ahora}. ` +
          `${TABLA}: ${columnas.map((c) => `${c.column_name} (${c.data_type})`).join(', ') || 'NO ENCONTRADA'}`,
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
      [Object.keys(NOMBRE_DE)],
    );
  }

  private ultimoPorEquipo(filas: FilaLectura[]) {
    return EQUIPOS.map((e) => {
      const tiempos = filas
        .filter((f) => f.mt_name.startsWith(`${e.equipo}--`))
        .map((f) => new Date(f.time).getTime());
      return {
        ...e,
        time: tiempos.length
          ? new Date(Math.max(...tiempos)).toISOString()
          : null,
      };
    });
  }

  async getSnapshot() {
    const filas = await this.ultimasLecturas();

    const snapshot: Record<GrupoId, Record<string, Metric>> = {
      POZO: {},
      SENTINA: {},
    };
    for (const fila of filas) {
      const { grupo, variable } = NOMBRE_DE[fila.mt_name];
      snapshot[grupo][variable] = {
        value: Number(fila.value),
        time: new Date(fila.time).toISOString(),
      };
    }

    const estanque = async (id: EstanqueId) => {
      const e = ESTANQUES[id];
      const ultima = filas.find((f) => f.mt_name === SERIES[e.serie]);
      const nivel = ultima ? Number(ultima.value) / e.divisor : null;
      const m3PorMetro = this.umbral(`M3_POR_METRO_${e.env}`, M3_POR_METRO);
      return {
        nombre: e.nombre,
        nivel,
        nivel_alerta: this.umbral(`NIVEL_ALERTA_${e.env}`, e.nivel_alerta),
        nivel_maximo: this.umbral(`NIVEL_MAXIMO_${e.env}`, e.nivel_maximo),
        volumen_m3:
          nivel === null
            ? null
            : Math.round(Math.max(0, nivel) * m3PorMetro * 100) / 100,
        tiempo_vaciado: await this.calcularTiempoVaciadoSeguro(
          id,
          ultima?.ts_local ?? null,
        ),
      };
    };
    const [pozo, cerro] = await Promise.all([
      estanque('pozo'),
      estanque('cerro'),
    ]);

    return {
      snapshot,
      equipos: this.ultimoPorEquipo(filas),
      estanques: { pozo, cerro },
      // Campos anteriores, se mantienen para quien ya los lee.
      tiempo_vaciado_pozo: pozo.tiempo_vaciado.tiempo,
      tiempo_vaciado_formatted_pozo: pozo.tiempo_vaciado.formatted,
      tiempo_vaciado_sentina: cerro.tiempo_vaciado.tiempo,
      tiempo_vaciado_formatted_sentina: cerro.tiempo_vaciado.formatted,
    };
  }

  /** Último dato de cada equipo, con la forma que lee el monitor en modo sensor. */
  async getEquipos() {
    const snapshot: Record<string, { time: string | null }> = {};
    for (const e of this.ultimoPorEquipo(await this.ultimasLecturas())) {
      snapshot[`${e.nombre} (${e.equipo})`] = { time: e.time };
    }
    return { snapshot };
  }

  /** El snapshot se entrega aunque falle el cálculo del vaciado (queda en el log). */
  private async calcularTiempoVaciadoSeguro(
    id: EstanqueId,
    ultimoLocal: string | null,
  ): Promise<TiempoVaciado> {
    try {
      return await this.calcularTiempoVaciado(id, ultimoLocal);
    } catch (error) {
      this.logger.error(
        `Tiempo de vaciado de ${id}: ${error instanceof Error ? error.message : String(error)}`,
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
   * sensor daba tiempos erráticos.
   */
  private async calcularTiempoVaciado(
    id: EstanqueId,
    ultimoLocal: string | null,
  ): Promise<TiempoVaciado> {
    const { serie, divisor } = ESTANQUES[id];
    const mtName = SERIES[serie];
    // La ventana se cuenta desde la última lectura del estanque (la del snapshot)
    const filas: FilaSerie[] = ultimoLocal
      ? await this.consultar<FilaSerie[]>(
          `vaciado ${id}`,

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
    const ys = filas.map((f) => Number(f.value) / divisor);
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
   * Incremento de cada lectura del horómetro (contador acumulado):
   *  1. se deja una fila por hora (la mayor);
   *  2. se marca como pico la lectura que sube más de lo posible para el tiempo
   *     transcurrido;
   *  3. cada lectura se compara contra el mayor valor válido de las
   *     VENTANA_REFERENCIA previas, así una lectura repetida o atrasada aporta 0.
   * La referencia puede ser del día anterior: el tramo de medianoche no se pierde.
   */
  private incrementosSql(): string {
    return `
      unicas AS (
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
      )`;
  }

  /**
   * Minutos de operación por día de Chile, desde el horómetro acumulado.
   * Reemplaza a la caché ssr_carmen_daily_metrics, que calculaba "hoy" en UTC
   * (desde las 21:00 el día quedaba guardado a medias y no se recalculaba),
   * perdía el tramo de medianoche y daba negativos si el contador se reiniciaba.
   * Un día sin lecturas es null (sin datos), no 0.
   */
  async getHorometro(
    nombre: NombreHorometro,
    dto: DateRangeDto,
  ): Promise<DailyMetric[]> {
    const { start, end } = this.exigirRango(dto);
    const filas = await this.consultar<FilaDiaria[]>(
      `horómetro ${nombre}`,
      `WITH ${this.incrementosSql()},
       dias AS (
         SELECT d::DATE AS dia FROM generate_series($2::DATE, $3::DATE, INTERVAL '1 day') d
       )
       SELECT dias.dia::TEXT AS dia,
              CASE WHEN COUNT(i.ts) = 0 THEN NULL ELSE LEAST(SUM(i.delta), 1440) END AS valor
       FROM dias
       LEFT JOIN incrementos i ON i.ts >= dias.dia AND i.ts < dias.dia + 1
       GROUP BY dias.dia
       ORDER BY dias.dia`,
      [HOROMETROS[nombre], start, end, HOROMETRO_MAX_POR_SEG],
    );
    return filas.map((f) => ({
      time: f.dia,
      value: f.valor === null ? null : Math.round(Number(f.valor)),
    }));
  }
}
