import type { Linea } from "../../../config/sensores.config";
export declare class DateRangeDto {
    start?: string;
    end?: string;
    limit?: number;
}
export declare class LineaQueryDto extends DateRangeDto {
    linea: Linea;
}
