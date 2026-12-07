import { Controller, Get, Query } from '@nestjs/common';
import { SsrMetricsService } from './metrics.service';
import { DateRangeDto } from './models/dto/date-range.dto';

// Rutas públicas del dashboard y del monitor. snapshot, nivel, caudal,
// totalizador y horometro conservan nombre, parámetros y unidades: el monitor de
// estanques lee /nivel?limit=N (valores en cm).
@Controller('')
export class SsrMetricsController {
  constructor(private readonly service: SsrMetricsService) {}

  @Get('snapshot')
  getSnapshot() {
    return this.service.getSnapshot();
  }

  @Get('equipos')
  getEquipos() {
    return this.service.getEquipos();
  }

  // Series: start/end (días de Chile, end inclusivo) o limit (últimas N, 100 por defecto).
  @Get('nivel')
  getNivel(@Query() dto: DateRangeDto) {
    return this.service.getSerie('nivel', dto);
  }

  @Get('caudal')
  getCaudal(@Query() dto: DateRangeDto) {
    return this.service.getSerie('caudal', dto);
  }

  @Get('freatico')
  getFreatico(@Query() dto: DateRangeDto) {
    return this.service.getSerie('freatico', dto);
  }

  @Get('solar')
  getSolar(@Query() dto: DateRangeDto) {
    return this.service.getSerie('solar', dto);
  }

  // Totales por día de Chile. start y end obligatorios.
  @Get('totalizador')
  getTotalizador(@Query() dto: DateRangeDto) {
    return this.service.getDiario('totalizador', dto);
  }

  @Get('horometro')
  getHorometro(@Query() dto: DateRangeDto) {
    return this.service.getDiario('horometro', dto);
  }
}
