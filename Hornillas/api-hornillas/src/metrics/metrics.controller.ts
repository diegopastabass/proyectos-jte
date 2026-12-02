import { Controller, Get, Query } from "@nestjs/common";
import { SsrMetricsService } from "./metrics.service";
import { DateRangeDto, LineaQueryDto } from "./models/dto/date-range.dto";

// Rutas públicas del dashboard y del monitor. Los nombres y parámetros de las
// rutas existentes no cambian (totalizador, totalizador2, nivel2, caudal_pozo...).
@Controller("")
export class SsrMetricsController {
  constructor(private readonly service: SsrMetricsService) {}

  @Get("snapshot")
  getSnapshot() {
    return this.service.getSnapshot();
  }

  /** Último dato por equipo, con la forma que lee el monitor en modo sensor. */
  @Get("equipos")
  getEquipos() {
    return this.service.getEquipos();
  }

  // Consumo diario (m³). start y end obligatorios.
  @Get("totalizador")
  getTotalizador_1(@Query() dto: DateRangeDto) {
    return this.service.getTotalizador_1(dto);
  }

  @Get("totalizador2")
  getTotalizador_2(@Query() dto: DateRangeDto) {
    return this.service.getTotalizador_2(dto);
  }

  @Get("totalizador_pozo")
  getTotalizador_pozo(@Query() dto: DateRangeDto) {
    return this.service.getTotalizador_pozo(dto);
  }

  /** Consumo por hora (m³) de una línea: ?linea=pozo|est1|est2&start&end. */
  @Get("consumo_hora")
  getConsumoHora(@Query() dto: LineaQueryDto) {
    return this.service.getConsumoHora(dto);
  }

  // Minutos de operación por día (según caudal). start y end obligatorios.
  @Get("horometro")
  getHorometro_1(@Query() dto: DateRangeDto) {
    return this.service.getHorometro_1(dto);
  }

  @Get("horometro2")
  getHorometro_2(@Query() dto: DateRangeDto) {
    return this.service.getHorometro_2(dto);
  }

  @Get("horometro_pozo")
  getHorometro_pozo(@Query() dto: DateRangeDto) {
    return this.service.getHorometro_pozo(dto);
  }

  // Series crudas: start/end (días, end inclusivo) o limit (últimos N, 100 por defecto).
  @Get("nivel")
  getNivel(@Query() dto: DateRangeDto) {
    return this.service.getNivel_1(dto);
  }

  @Get("nivel2")
  getNivel2(@Query() dto: DateRangeDto) {
    return this.service.getNivel_2(dto);
  }

  @Get("caudal")
  getCaudal_1(@Query() dto: DateRangeDto) {
    return this.service.getCaudal_1(dto);
  }

  @Get("caudal2")
  getCaudal_2(@Query() dto: DateRangeDto) {
    return this.service.getCaudal_2(dto);
  }

  @Get("caudal_pozo")
  getCaudal_pozo(@Query() dto: DateRangeDto) {
    return this.service.getCaudal_pozo(dto);
  }

  @Get("presion")
  getPresion_1(@Query() dto: DateRangeDto) {
    return this.service.getPresion_1(dto);
  }

  @Get("presion2")
  getPresion_2(@Query() dto: DateRangeDto) {
    return this.service.getPresion_2(dto);
  }

  @Get("freatico")
  getFreatico(@Query() dto: DateRangeDto) {
    return this.service.getFreatico(dto);
  }
}
