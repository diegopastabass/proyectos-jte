import { OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DataSource } from "typeorm";
import { DateRangeDto, LineaQueryDto } from "./models/dto/date-range.dto";
import { DailyMetric, Metric, MetricSnapshot, TiempoVaciado } from "./models/types";
export declare class SsrMetricsService implements OnModuleInit {
    private readonly db;
    private readonly config;
    private readonly logger;
    constructor(db: DataSource, config: ConfigService);
    private consultar;
    onModuleInit(): Promise<void>;
    private umbral;
    private ultimasLecturas;
    private ultimoPorEquipo;
    getSnapshot(): Promise<{
        snapshot: MetricSnapshot;
        equipos: {
            time: string | null;
            id: "planta";
            nombre: "Planta Hornillas";
            equipo: "SSR_HORNILLAS";
        }[];
        estanques: Record<"est_1" | "est_2", {
            nombre: string;
            nivel_alerta: number;
            nivel_maximo: number;
            capacidad_m3: number;
            volumen_m3: number | null;
            tiempo_vaciado: TiempoVaciado;
        }>;
        tiempo_vaciado_est_1: number;
        tiempo_vaciado_est_1_formatted: string;
        tiempo_vaciado_est_2: number;
        tiempo_vaciado_est_2_formatted: string;
    }>;
    getEquipos(): Promise<{
        snapshot: Record<string, {
            time: string | null;
        }>;
    }>;
    private calcularTiempoVaciadoSeguro;
    private calcularTiempoVaciado;
    private exigirRango;
    private serie;
    private incrementosSql;
    private totalDiario;
    getConsumoHora(dto: LineaQueryDto): Promise<Metric[]>;
    private horometroDiario;
    getTotalizador_1(dto: DateRangeDto): Promise<DailyMetric[]>;
    getTotalizador_2(dto: DateRangeDto): Promise<DailyMetric[]>;
    getTotalizador_pozo(dto: DateRangeDto): Promise<DailyMetric[]>;
    getHorometro_1(dto: DateRangeDto): Promise<DailyMetric[]>;
    getHorometro_2(dto: DateRangeDto): Promise<DailyMetric[]>;
    getHorometro_pozo(dto: DateRangeDto): Promise<DailyMetric[]>;
    getNivel_1(dto: DateRangeDto): Promise<Metric[]>;
    getNivel_2(dto: DateRangeDto): Promise<Metric[]>;
    getCaudal_1(dto: DateRangeDto): Promise<Metric[]>;
    getCaudal_2(dto: DateRangeDto): Promise<Metric[]>;
    getCaudal_pozo(dto: DateRangeDto): Promise<Metric[]>;
    getPresion_1(dto: DateRangeDto): Promise<Metric[]>;
    getPresion_2(dto: DateRangeDto): Promise<Metric[]>;
    getFreatico(dto: DateRangeDto): Promise<Metric[]>;
}
