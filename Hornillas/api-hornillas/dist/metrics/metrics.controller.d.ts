import { SsrMetricsService } from "./metrics.service";
import { DateRangeDto, LineaQueryDto } from "./models/dto/date-range.dto";
export declare class SsrMetricsController {
    private readonly service;
    constructor(service: SsrMetricsService);
    getSnapshot(): Promise<{
        snapshot: import("./models/types").MetricSnapshot;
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
            tiempo_vaciado: import("./models/types").TiempoVaciado;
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
    getTotalizador_1(dto: DateRangeDto): Promise<import("./models/types").DailyMetric[]>;
    getTotalizador_2(dto: DateRangeDto): Promise<import("./models/types").DailyMetric[]>;
    getTotalizador_pozo(dto: DateRangeDto): Promise<import("./models/types").DailyMetric[]>;
    getConsumoHora(dto: LineaQueryDto): Promise<import("./models/types").Metric[]>;
    getHorometro_1(dto: DateRangeDto): Promise<import("./models/types").DailyMetric[]>;
    getHorometro_2(dto: DateRangeDto): Promise<import("./models/types").DailyMetric[]>;
    getHorometro_pozo(dto: DateRangeDto): Promise<import("./models/types").DailyMetric[]>;
    getNivel(dto: DateRangeDto): Promise<import("./models/types").Metric[]>;
    getNivel2(dto: DateRangeDto): Promise<import("./models/types").Metric[]>;
    getCaudal_1(dto: DateRangeDto): Promise<import("./models/types").Metric[]>;
    getCaudal_2(dto: DateRangeDto): Promise<import("./models/types").Metric[]>;
    getCaudal_pozo(dto: DateRangeDto): Promise<import("./models/types").Metric[]>;
    getPresion_1(dto: DateRangeDto): Promise<import("./models/types").Metric[]>;
    getPresion_2(dto: DateRangeDto): Promise<import("./models/types").Metric[]>;
    getFreatico(dto: DateRangeDto): Promise<import("./models/types").Metric[]>;
}
