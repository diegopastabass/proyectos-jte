import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
} from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { ConfigService } from "@nestjs/config";
import { DataSource } from "typeorm";
import { describirError } from "../common/errores";
import { DateRangeDto, LineaQueryDto } from "./models/dto/date-range.dto";
import {
  DailyMetric,
  Metric,
  MetricSnapshot,
  TiempoVaciado,
} from "./models/types";
import {
  CAUDAL_MAXIMO_M3_S,
  EQUIPOS,
  ESTANQUES,
  EstanqueId,
  LINEAS,
  NOMBRE_DE,
  NombreSensor,
  SENSORES,
  UMBRAL_CAUDAL_LS,
} from "../config/sensores.config";

const TABLA = "ssr_hornillas";

// mt_time_2 guarda la hora de Chile sin zona (la pone la BD al insertar). Los
// filtros comparan esa hora local contra fechas AAAA-MM-DD, y al salir se
// convierte con AT TIME ZONE: el instante que llega al navegador no depende de
// la zona en que corra Node ni de la de la sesión de BD. Antes los rangos se
// armaban con `T00:00:00Z` y el "hoy" iba de 21:00 a 21:00 (20:00 en invierno).
const TIME_SQL = `mt_time_2 AT TIME ZONE 'America/Santiago'`;
const AHORA_CHILE_SQL = `(now() AT TIME ZONE 'America/Santiago')`;

// Solo se consideran lecturas numéricas. En ssr_hornillas mt_value es NUMERIC
// (en otras tablas ssr_* es texto): se compara como texto para que funcione con
// ambos tipos y descarte también un NaN o un texto inválido.
const ES_NUMERO_SQL = `mt_value::TEXT ~ '^-?[0-9]+(\\.[0-9]+)?$'`;

/** Ventana de lecturas de nivel con que se estima la tendencia del vaciado. */
const VENTANA_VACIADO_MIN = 60;
const MIN_MUESTRAS_VACIADO = 6;
/** Bajo esta pendiente (m/min) el estanque se considera estable: 1 mm/min = 6 cm/h. */
const BANDA_MUERTA_M_POR_MIN = 0.001;
const MAX_TIEMPO_VACIADO_SEG = 7 * 86400;
/** Si el último nivel es más antiguo que esto, no se informa tendencia. */
const MAX_ANTIGUEDAD_NIVEL_MIN = 30;

/** Tiempo máximo que vale una muestra de caudal para el horómetro (datos cada 5 min). */
const MAX_TRAMO_HOROMETRO = `INTERVAL '10 minutes'`;

/** Lecturas previas (~30 min) contra las que se mide cada incremento del totalizador. */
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
  return `${String(h).padStart(2, "0")} h ${String(m).padStart(2, "0")} m ${String(s).padStart(2, "0")} s`;
}

interface FilaLectura {
  mt_name: string;
  value: string;
  time: Date;
  /** mt_time_2 tal cual (hora de Chile sin zona), para filtrar por ventana. */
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
          `${TABLA}: ${columnas.map((c) => `${c.column_name} (${c.data_type})`).join(", ") || "NO ENCONTRADA"}`,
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

  /**
   * Última lectura de cada sensor: máximo de mt_time_2 por sensor y luego esa
   * fila (una por sensor aunque la lectura venga repetida con la misma hora).
   * Es la forma que ya usaba la API anterior y funciona aunque no exista el
   * índice (mt_name, mt_time_2).
   */
  private ultimasLecturas(): Promise<FilaLectura[]> {
    return this.consultar<FilaLectura[]>(
      "últimas lecturas",

      `WITH ultimos AS (
         SELECT mt_name, MAX(mt_time_2) AS ts
         FROM ${TABLA}
         WHERE mt_name = ANY($1::TEXT[])
         GROUP BY mt_name
       )
       SELECT DISTINCT ON (t.mt_name)
              t.mt_name, t.mt_value AS value, ${TIME_SQL} AS time,
              t.mt_time_2::TEXT AS ts_local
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

    const snapshot: MetricSnapshot = {};
    for (const fila of filas) {
      const nombre = NOMBRE_DE[fila.mt_name];
      snapshot[nombre] = {
        value: Number(fila.value) / SENSORES[nombre].divisor,
        time: new Date(fila.time).toISOString(),
      };
    }

    const ids = Object.keys(ESTANQUES) as EstanqueId[];
    const vaciados = await Promise.all(
      ids.map((id) =>
        this.calcularTiempoVaciadoSeguro(
          id,
          filas.find((f) => f.mt_name === SENSORES[ESTANQUES[id].nivel].mtName)
            ?.ts_local ?? null,
        ),
      ),
    );
    const estanques = Object.fromEntries(
      ids.map((id, i) => {
        const e = ESTANQUES[id];
        const nivelMaximo = this.umbral(`NIVEL_MAXIMO_${e.env}`, 4);
        const capacidad = this.umbral(`CAPACIDAD_${e.env}`, e.capacidad_m3);
        const nivel = snapshot[e.nivel]?.value;
        return [
          id,
          {
            nombre: e.nombre,
            nivel_alerta: this.umbral(`NIVEL_ALERTA_${e.env}`, 1.5),
            nivel_maximo: nivelMaximo,
            capacidad_m3: capacidad,
            // Volumen actual (m³). Puede superar la capacidad si el nivel pasa
            // del máximo configurado: se muestra tal cual, no se recorta.
            volumen_m3:
              nivel === undefined
                ? null
                : Math.round(
                    (Math.max(0, nivel) / nivelMaximo) * capacidad * 10,
                  ) / 10,
            tiempo_vaciado: vaciados[i],
          },
        ];
      }),
    ) as Record<
      EstanqueId,
      {
        nombre: string;
        nivel_alerta: number;
        nivel_maximo: number;
        capacidad_m3: number;
        volumen_m3: number | null;
        tiempo_vaciado: TiempoVaciado;
      }
    >;

    return {
      snapshot,
      equipos: this.ultimoPorEquipo(filas),
      estanques,
      // Campos anteriores, se mantienen para clientes que ya los leen.
      tiempo_vaciado_est_1: estanques.est_1.tiempo_vaciado.tiempo,
      tiempo_vaciado_est_1_formatted: estanques.est_1.tiempo_vaciado.formatted,
      tiempo_vaciado_est_2: estanques.est_2.tiempo_vaciado.tiempo,
      tiempo_vaciado_est_2_formatted: estanques.est_2.tiempo_vaciado.formatted,
    };
  }

  /** Último dato de cada equipo, con la forma de /snapshot que lee el monitor. */
  async getEquipos() {
    const equipos = this.ultimoPorEquipo(await this.ultimasLecturas());
    const snapshot: Record<string, { time: string | null }> = {};
    for (const e of equipos) {
      snapshot[`${e.nombre} (${e.equipo})`] = { time: e.time };
    }
    return { snapshot };
  }

  /**
   * Tiempo de vaciado según la tendencia de los últimos VENTANA_VACIADO_MIN
   * minutos de nivel (unas 12 lecturas). Antes se usaban solo las dos últimas:
   * con una resolución de 1 cm, cualquier lectura igual o mayor daba
   * "Llenando..." y una bajada de 1 cm entre dos lecturas daba tiempos absurdos.
   * La pendiente es Theil-Sen (mediana de las pendientes entre pares), así que
   * una lectura atípica no la mueve.
   */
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
        formatted: "Sin datos",
        tendencia: "sin_datos",
        pendiente_m_h: null,
        muestras: 0,
        ventana_min: VENTANA_VACIADO_MIN,
      };
    }
  }

  private async calcularTiempoVaciado(
    id: EstanqueId,
    ultimoLocal: string | null,
  ): Promise<TiempoVaciado> {
    const { mtName, divisor } = SENSORES[ESTANQUES[id].nivel];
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
      tendencia: "sin_datos",
      pendiente_m_h: null,
    });

    if (filas.length < MIN_MUESTRAS_VACIADO) return sinDatos("Sin datos");
    const ultimoMs = new Date(filas[filas.length - 1].time).getTime();
    if (Date.now() - ultimoMs > MAX_ANTIGUEDAD_NIVEL_MIN * 60000)
      return sinDatos("Sin datos recientes");

    const xs = filas.map((f) => new Date(f.time).getTime() / 1000);
    const ys = filas.map((f) => Number(f.value) / divisor);
    const pendiente = pendienteTheilSen(xs, ys); // m/s
    if (!Number.isFinite(pendiente)) return sinDatos("Sin datos");
    const pendiente_m_h = Math.round(pendiente * 3600 * 1000) / 1000;

    if (Math.abs(pendiente) * 60 < BANDA_MUERTA_M_POR_MIN)
      return {
        ...base,
        tiempo: 0,
        formatted: "Estable",
        tendencia: "estable",
        pendiente_m_h,
      };
    if (pendiente > 0)
      return {
        ...base,
        tiempo: 0,
        formatted: "Llenando...",
        tendencia: "llenado",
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
          ? "Más de 7 días"
          : formatearDuracion(tiempo),
      tendencia: "vaciado",
      pendiente_m_h,
    };
  }

  private exigirRango(dto: DateRangeDto): { start: string; end: string } {
    if (!dto.start || !dto.end)
      throw new BadRequestException("start y end son obligatorios");
    if (dto.start > dto.end)
      throw new BadRequestException("start debe ser anterior o igual a end");
    return { start: dto.start, end: dto.end };
  }

  /** Serie de un sensor: por rango de días (hora Chile, end inclusivo) o los últimos `limit`. */
  private async serie(
    nombre: NombreSensor,
    dto: DateRangeDto,
  ): Promise<Metric[]> {
    const { mtName, divisor } = SENSORES[nombre];
    const aMetrica = (fila: FilaSerie): Metric => ({
      time: new Date(fila.time).toISOString(),
      value: Number(fila.value) / divisor,
    });

    if (dto.start && dto.end) {
      const { start, end } = this.exigirRango(dto);
      // Una fila por hora: el colector repite la misma lectura hasta 7 veces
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
   * Incremento de consumo de cada lectura del totalizador. En producción el
   * colector reinserta lecturas: la misma hora hasta 7 veces y, a veces, el
   * valor de la lectura anterior con una hora nueva (un "eco" unos 4,3 m³ más
   * bajo). Restar contra la lectura inmediatamente anterior sumaba ese tramo
   * dos veces (hasta +4 % en un día). Por eso:
   *  1. se deja una fila por hora (la mayor);
   *  2. se marca como pico la lectura que sube más que el caudal máximo creíble
   *     por el tiempo transcurrido (valor erróneo);
   *  3. cada lectura se compara contra el mayor valor válido de las
   *     VENTANA_REFERENCIA lecturas previas: un eco más bajo aporta 0 y la
   *     lectura siguiente cuenta solo lo que subió desde el valor real.
   * Un reinicio del medidor deja de contar unos 30 min y después sigue. La
   * referencia puede ser del día previo: el tramo de medianoche queda en el
   * día siguiente en vez de perderse.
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
   * Consumo diario (m³) del totalizador por día de Chile. Reemplaza al cálculo
   * con caché en ssr_hornillas_daily_metrics, que tenía tres problemas:
   *  - "hoy" se calculaba en UTC: desde las 21:00 (20:00 en invierno) el día en
   *    curso quedaba guardado con el valor parcial de esa hora y no se volvía a
   *    calcular (días con 30-50 % menos que la integral del caudal);
   *  - último menos primero del día perdía el consumo entre la última lectura de
   *    un día y la primera del siguiente;
   *  - un reinicio o un valor erróneo del medidor daba consumos negativos o enormes;
   *  - las lecturas repetidas o atrasadas del colector (ver incrementosSql).
   * Un día sin lecturas devuelve null (sin datos), no 0.
   */
  private async totalDiario(
    nombre: NombreSensor,
    dto: DateRangeDto,
  ): Promise<DailyMetric[]> {
    const { start, end } = this.exigirRango(dto);
    const { mtName, divisor } = SENSORES[nombre];
    const filas = await this.consultar<FilaDiaria[]>(
      `total diario ${nombre}`,

      `WITH ${this.incrementosSql()},
       dias AS (
         SELECT d::DATE AS dia FROM generate_series($2::DATE, $3::DATE, INTERVAL '1 day') d
       )
       SELECT dias.dia::TEXT AS dia,
              CASE WHEN COUNT(i.ts) = 0 THEN NULL ELSE SUM(i.delta) END AS valor
       FROM dias
       LEFT JOIN incrementos i ON i.ts >= dias.dia AND i.ts < dias.dia + 1
       GROUP BY dias.dia
       ORDER BY dias.dia`,
      [mtName, start, end, CAUDAL_MAXIMO_M3_S * divisor],
    );
    return filas.map((f) => ({
      time: f.dia,
      value:
        f.valor === null
          ? null
          : Math.round((Number(f.valor) / divisor) * 100) / 100,
    }));
  }

  /** Consumo por hora (m³) de una línea, desde su totalizador. */
  async getConsumoHora(dto: LineaQueryDto): Promise<Metric[]> {
    const { start, end } = this.exigirRango(dto);
    const { mtName, divisor } = SENSORES[LINEAS[dto.linea].totalizador];
    const filas = await this.consultar<FilaSerie[]>(
      `consumo por hora ${dto.linea}`,

      `WITH ${this.incrementosSql()}
       SELECT SUM(delta) AS value,
              date_trunc('hour', ts) AT TIME ZONE 'America/Santiago' AS time
       FROM incrementos
       WHERE ts < $3::DATE + 1
       GROUP BY date_trunc('hour', ts)
       ORDER BY date_trunc('hour', ts)`,
      [mtName, start, end, CAUDAL_MAXIMO_M3_S * divisor],
    );
    return filas.map((f) => ({
      time: new Date(f.time).toISOString(),
      value: Math.round((Number(f.value) / divisor) * 100) / 100,
    }));
  }

  /**
   * Minutos por día de Chile con caudal en la línea. Cada muestra vale hasta la
   * siguiente, con un tope (un corte de comunicación no cuenta como operación),
   * y los tramos que cruzan medianoche se reparten entre los dos días. Antes los
   * días se cortaban a medianoche UTC y un hueco de horas sin datos se contaba
   * completo si la última lectura tenía caudal.
   */
  private async horometroDiario(
    caudal: NombreSensor,
    dto: DateRangeDto,
  ): Promise<DailyMetric[]> {
    const { start, end } = this.exigirRango(dto);
    const { mtName, divisor } = SENSORES[caudal];
    const filas = await this.consultar<FilaDiaria[]>(
      `horómetro ${caudal}`,

      `WITH unicas AS (
         SELECT mt_time_2 AS ts, MAX(mt_value::NUMERIC) AS caudal
         FROM ${TABLA}
         WHERE mt_name = $1 AND ${ES_NUMERO_SQL}
           AND mt_time_2 >= $2::DATE - 1
           AND mt_time_2 < $3::DATE + 2
         GROUP BY mt_time_2
       ),
       muestras AS (
         SELECT ts, caudal, LEAD(ts) OVER (ORDER BY ts) AS siguiente
         FROM unicas
       ),
       dias AS (
         SELECT d::TIMESTAMP AS inicio FROM generate_series($2::DATE, $3::DATE, INTERVAL '1 day') d
       )
       SELECT dias.inicio::DATE::TEXT AS dia,
              CASE WHEN COUNT(m.ts) = 0 THEN NULL ELSE
                ROUND(EXTRACT(EPOCH FROM COALESCE(SUM(GREATEST(
                  LEAST(m.siguiente, m.ts + ${MAX_TRAMO_HOROMETRO}, dias.inicio + INTERVAL '1 day',
                        ${AHORA_CHILE_SQL})
                    - GREATEST(m.ts, dias.inicio),
                  INTERVAL '0'
                )) FILTER (WHERE m.caudal > $4), INTERVAL '0'))::NUMERIC / 60, 2)
              END AS valor
       FROM dias
       LEFT JOIN muestras m
         ON m.siguiente > dias.inicio AND m.ts < dias.inicio + INTERVAL '1 day'
       GROUP BY dias.inicio
       ORDER BY dias.inicio`,
      [mtName, start, end, UMBRAL_CAUDAL_LS * divisor],
    );
    return filas.map((f) => ({
      time: f.dia,
      value: f.valor === null ? null : Number(f.valor),
    }));
  }

  // --- Rutas (mismos nombres y parámetros que la versión anterior) ---

  getTotalizador_1(dto: DateRangeDto) {
    return this.totalDiario("totalizador_1", dto);
  }

  getTotalizador_2(dto: DateRangeDto) {
    return this.totalDiario("totalizador_2", dto);
  }

  getTotalizador_pozo(dto: DateRangeDto) {
    return this.totalDiario("totalizador_pozo", dto);
  }

  getHorometro_1(dto: DateRangeDto) {
    return this.horometroDiario("caudal_1", dto);
  }

  getHorometro_2(dto: DateRangeDto) {
    return this.horometroDiario("caudal_2", dto);
  }

  getHorometro_pozo(dto: DateRangeDto) {
    return this.horometroDiario("caudal_pozo", dto);
  }

  getNivel_1(dto: DateRangeDto) {
    return this.serie("nivel_1", dto);
  }

  getNivel_2(dto: DateRangeDto) {
    return this.serie("nivel_2", dto);
  }

  getCaudal_1(dto: DateRangeDto) {
    return this.serie("caudal_1", dto);
  }

  getCaudal_2(dto: DateRangeDto) {
    return this.serie("caudal_2", dto);
  }

  getCaudal_pozo(dto: DateRangeDto) {
    return this.serie("caudal_pozo", dto);
  }

  getPresion_1(dto: DateRangeDto) {
    return this.serie("presion_1", dto);
  }

  getPresion_2(dto: DateRangeDto) {
    return this.serie("presion_2", dto);
  }

  getFreatico(dto: DateRangeDto) {
    return this.serie("freatico", dto);
  }
}
