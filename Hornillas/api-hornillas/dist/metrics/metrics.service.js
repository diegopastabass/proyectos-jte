"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var SsrMetricsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SsrMetricsService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const config_1 = require("@nestjs/config");
const typeorm_2 = require("typeorm");
const errores_1 = require("../common/errores");
const sensores_config_1 = require("../config/sensores.config");
const TABLA = "ssr_hornillas";
const TIME_SQL = `mt_time_2 AT TIME ZONE 'America/Santiago'`;
const AHORA_CHILE_SQL = `(now() AT TIME ZONE 'America/Santiago')`;
const ES_NUMERO_SQL = `mt_value::TEXT ~ '^-?[0-9]+(\\.[0-9]+)?$'`;
const VENTANA_VACIADO_MIN = 60;
const MIN_MUESTRAS_VACIADO = 6;
const BANDA_MUERTA_M_POR_MIN = 0.001;
const MAX_TIEMPO_VACIADO_SEG = 7 * 86400;
const MAX_ANTIGUEDAD_NIVEL_MIN = 30;
const MAX_TRAMO_HOROMETRO = `INTERVAL '10 minutes'`;
const VENTANA_REFERENCIA = 6;
const DIAS_LECTURA_PREVIA = 3;
function mediana(valores) {
    if (valores.length === 0)
        return NaN;
    const ordenados = [...valores].sort((a, b) => a - b);
    const medio = Math.floor(ordenados.length / 2);
    return ordenados.length % 2
        ? ordenados[medio]
        : (ordenados[medio - 1] + ordenados[medio]) / 2;
}
function pendienteTheilSen(xs, ys) {
    const pendientes = [];
    for (let i = 0; i < xs.length; i++) {
        for (let j = i + 1; j < xs.length; j++) {
            if (xs[j] !== xs[i])
                pendientes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
        }
    }
    return mediana(pendientes);
}
function formatearDuracion(segundos) {
    const h = Math.floor(segundos / 3600);
    const m = Math.floor((segundos % 3600) / 60);
    const s = segundos % 60;
    return `${String(h).padStart(2, "0")} h ${String(m).padStart(2, "0")} m ${String(s).padStart(2, "0")} s`;
}
let SsrMetricsService = SsrMetricsService_1 = class SsrMetricsService {
    db;
    config;
    logger = new common_1.Logger(SsrMetricsService_1.name);
    constructor(db, config) {
        this.db = db;
        this.config = config;
    }
    async consultar(contexto, sql, parametros = []) {
        try {
            return await this.db.query(sql, parametros);
        }
        catch (error) {
            this.logger.error(`Falló la consulta de ${contexto} (${JSON.stringify(parametros).slice(0, 200)})\n${(0, errores_1.describirError)(error)}`);
            throw new common_1.InternalServerErrorException(`No se pudo consultar ${contexto}`, { cause: error });
        }
    }
    async onModuleInit() {
        try {
            const [info] = await this.db.query(`SELECT split_part(version(), ' ', 2) AS version,
                current_setting('TimeZone') AS zona,
                (now() AT TIME ZONE 'America/Santiago')::TEXT AS ahora`);
            const columnas = await this.db.query(`SELECT column_name, data_type FROM information_schema.columns
         WHERE table_name = $1 ORDER BY ordinal_position`, [TABLA]);
            this.logger.log(`BD OK: PostgreSQL ${info.version}, zona ${info.zona}, hora Chile ${info.ahora}. ` +
                `${TABLA}: ${columnas.map((c) => `${c.column_name} (${c.data_type})`).join(", ") || "NO ENCONTRADA"}`);
        }
        catch (error) {
            this.logger.error(`No se pudo verificar la BD al iniciar\n${(0, errores_1.describirError)(error)}`);
        }
    }
    umbral(nombre, defecto) {
        const valor = Number(this.config.get(nombre));
        return Number.isFinite(valor) && valor > 0 ? valor : defecto;
    }
    ultimasLecturas() {
        return this.consultar("últimas lecturas", `WITH ultimos AS (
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
       ORDER BY t.mt_name, t.mt_value DESC`, [Object.keys(sensores_config_1.NOMBRE_DE)]);
    }
    ultimoPorEquipo(filas) {
        return sensores_config_1.EQUIPOS.map((e) => {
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
        const snapshot = {};
        for (const fila of filas) {
            const nombre = sensores_config_1.NOMBRE_DE[fila.mt_name];
            snapshot[nombre] = {
                value: Number(fila.value) / sensores_config_1.SENSORES[nombre].divisor,
                time: new Date(fila.time).toISOString(),
            };
        }
        const ids = Object.keys(sensores_config_1.ESTANQUES);
        const vaciados = await Promise.all(ids.map((id) => this.calcularTiempoVaciadoSeguro(id, filas.find((f) => f.mt_name === sensores_config_1.SENSORES[sensores_config_1.ESTANQUES[id].nivel].mtName)
            ?.ts_local ?? null)));
        const estanques = Object.fromEntries(ids.map((id, i) => {
            const e = sensores_config_1.ESTANQUES[id];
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
                    volumen_m3: nivel === undefined
                        ? null
                        : Math.round((Math.max(0, nivel) / nivelMaximo) * capacidad * 10) / 10,
                    tiempo_vaciado: vaciados[i],
                },
            ];
        }));
        return {
            snapshot,
            equipos: this.ultimoPorEquipo(filas),
            estanques,
            tiempo_vaciado_est_1: estanques.est_1.tiempo_vaciado.tiempo,
            tiempo_vaciado_est_1_formatted: estanques.est_1.tiempo_vaciado.formatted,
            tiempo_vaciado_est_2: estanques.est_2.tiempo_vaciado.tiempo,
            tiempo_vaciado_est_2_formatted: estanques.est_2.tiempo_vaciado.formatted,
        };
    }
    async getEquipos() {
        const equipos = this.ultimoPorEquipo(await this.ultimasLecturas());
        const snapshot = {};
        for (const e of equipos) {
            snapshot[`${e.nombre} (${e.equipo})`] = { time: e.time };
        }
        return { snapshot };
    }
    async calcularTiempoVaciadoSeguro(id, ultimoLocal) {
        try {
            return await this.calcularTiempoVaciado(id, ultimoLocal);
        }
        catch (error) {
            this.logger.error(`Tiempo de vaciado de ${id}: ${error instanceof Error ? error.message : String(error)}`);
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
    async calcularTiempoVaciado(id, ultimoLocal) {
        const { mtName, divisor } = sensores_config_1.SENSORES[sensores_config_1.ESTANQUES[id].nivel];
        const filas = ultimoLocal
            ? await this.consultar(`vaciado ${id}`, `SELECT DISTINCT ON (mt_time_2) mt_value AS value, ${TIME_SQL} AS time
           FROM ${TABLA}
           WHERE mt_name = $1 AND ${ES_NUMERO_SQL}
             AND mt_time_2 >= $2::TIMESTAMP - make_interval(mins => $3)
             AND mt_time_2 <= $2::TIMESTAMP
           ORDER BY mt_time_2, mt_value DESC`, [mtName, ultimoLocal, VENTANA_VACIADO_MIN])
            : [];
        const base = { muestras: filas.length, ventana_min: VENTANA_VACIADO_MIN };
        const sinDatos = (formatted) => ({
            ...base,
            tiempo: 0,
            formatted,
            tendencia: "sin_datos",
            pendiente_m_h: null,
        });
        if (filas.length < MIN_MUESTRAS_VACIADO)
            return sinDatos("Sin datos");
        const ultimoMs = new Date(filas[filas.length - 1].time).getTime();
        if (Date.now() - ultimoMs > MAX_ANTIGUEDAD_NIVEL_MIN * 60000)
            return sinDatos("Sin datos recientes");
        const xs = filas.map((f) => new Date(f.time).getTime() / 1000);
        const ys = filas.map((f) => Number(f.value) / divisor);
        const pendiente = pendienteTheilSen(xs, ys);
        if (!Number.isFinite(pendiente))
            return sinDatos("Sin datos");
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
            formatted: tiempo > MAX_TIEMPO_VACIADO_SEG
                ? "Más de 7 días"
                : formatearDuracion(tiempo),
            tendencia: "vaciado",
            pendiente_m_h,
        };
    }
    exigirRango(dto) {
        if (!dto.start || !dto.end)
            throw new common_1.BadRequestException("start y end son obligatorios");
        if (dto.start > dto.end)
            throw new common_1.BadRequestException("start debe ser anterior o igual a end");
        return { start: dto.start, end: dto.end };
    }
    async serie(nombre, dto) {
        const { mtName, divisor } = sensores_config_1.SENSORES[nombre];
        const aMetrica = (fila) => ({
            time: new Date(fila.time).toISOString(),
            value: Number(fila.value) / divisor,
        });
        if (dto.start && dto.end) {
            const { start, end } = this.exigirRango(dto);
            const filas = await this.consultar(`serie ${nombre}`, `SELECT DISTINCT ON (mt_time_2) mt_value AS value, ${TIME_SQL} AS time
         FROM ${TABLA}
         WHERE mt_name = $1 AND ${ES_NUMERO_SQL}
           AND mt_time_2 >= $2::DATE AND mt_time_2 < $3::DATE + 1
         ORDER BY mt_time_2, mt_value DESC`, [mtName, start, end]);
            return filas.map(aMetrica);
        }
        const filas = await this.consultar(`serie ${nombre}`, `SELECT DISTINCT ON (mt_time_2) mt_value AS value, ${TIME_SQL} AS time
       FROM ${TABLA}
       WHERE mt_name = $1 AND ${ES_NUMERO_SQL}
       ORDER BY mt_time_2 DESC, mt_value DESC
       LIMIT $2`, [mtName, dto.limit ?? 100]);
        return filas.reverse().map(aMetrica);
    }
    incrementosSql() {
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
    async totalDiario(nombre, dto) {
        const { start, end } = this.exigirRango(dto);
        const { mtName, divisor } = sensores_config_1.SENSORES[nombre];
        const filas = await this.consultar(`total diario ${nombre}`, `WITH ${this.incrementosSql()},
       dias AS (
         SELECT d::DATE AS dia FROM generate_series($2::DATE, $3::DATE, INTERVAL '1 day') d
       )
       SELECT dias.dia::TEXT AS dia,
              CASE WHEN COUNT(i.ts) = 0 THEN NULL ELSE SUM(i.delta) END AS valor
       FROM dias
       LEFT JOIN incrementos i ON i.ts >= dias.dia AND i.ts < dias.dia + 1
       GROUP BY dias.dia
       ORDER BY dias.dia`, [mtName, start, end, sensores_config_1.CAUDAL_MAXIMO_M3_S * divisor]);
        return filas.map((f) => ({
            time: f.dia,
            value: f.valor === null
                ? null
                : Math.round((Number(f.valor) / divisor) * 100) / 100,
        }));
    }
    async getConsumoHora(dto) {
        const { start, end } = this.exigirRango(dto);
        const { mtName, divisor } = sensores_config_1.SENSORES[sensores_config_1.LINEAS[dto.linea].totalizador];
        const filas = await this.consultar(`consumo por hora ${dto.linea}`, `WITH ${this.incrementosSql()}
       SELECT SUM(delta) AS value,
              date_trunc('hour', ts) AT TIME ZONE 'America/Santiago' AS time
       FROM incrementos
       WHERE ts < $3::DATE + 1
       GROUP BY date_trunc('hour', ts)
       ORDER BY date_trunc('hour', ts)`, [mtName, start, end, sensores_config_1.CAUDAL_MAXIMO_M3_S * divisor]);
        return filas.map((f) => ({
            time: new Date(f.time).toISOString(),
            value: Math.round((Number(f.value) / divisor) * 100) / 100,
        }));
    }
    async horometroDiario(caudal, dto) {
        const { start, end } = this.exigirRango(dto);
        const { mtName, divisor } = sensores_config_1.SENSORES[caudal];
        const filas = await this.consultar(`horómetro ${caudal}`, `WITH unicas AS (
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
       ORDER BY dias.inicio`, [mtName, start, end, sensores_config_1.UMBRAL_CAUDAL_LS * divisor]);
        return filas.map((f) => ({
            time: f.dia,
            value: f.valor === null ? null : Number(f.valor),
        }));
    }
    getTotalizador_1(dto) {
        return this.totalDiario("totalizador_1", dto);
    }
    getTotalizador_2(dto) {
        return this.totalDiario("totalizador_2", dto);
    }
    getTotalizador_pozo(dto) {
        return this.totalDiario("totalizador_pozo", dto);
    }
    getHorometro_1(dto) {
        return this.horometroDiario("caudal_1", dto);
    }
    getHorometro_2(dto) {
        return this.horometroDiario("caudal_2", dto);
    }
    getHorometro_pozo(dto) {
        return this.horometroDiario("caudal_pozo", dto);
    }
    getNivel_1(dto) {
        return this.serie("nivel_1", dto);
    }
    getNivel_2(dto) {
        return this.serie("nivel_2", dto);
    }
    getCaudal_1(dto) {
        return this.serie("caudal_1", dto);
    }
    getCaudal_2(dto) {
        return this.serie("caudal_2", dto);
    }
    getCaudal_pozo(dto) {
        return this.serie("caudal_pozo", dto);
    }
    getPresion_1(dto) {
        return this.serie("presion_1", dto);
    }
    getPresion_2(dto) {
        return this.serie("presion_2", dto);
    }
    getFreatico(dto) {
        return this.serie("freatico", dto);
    }
};
exports.SsrMetricsService = SsrMetricsService;
exports.SsrMetricsService = SsrMetricsService = SsrMetricsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectDataSource)()),
    __metadata("design:paramtypes", [typeorm_2.DataSource,
        config_1.ConfigService])
], SsrMetricsService);
//# sourceMappingURL=metrics.service.js.map