import { Controller, Get, Query } from '@nestjs/common';
import { SsrCarmenService } from './metrics.service';
import { DateRangeDto } from './models/dto/date-range.dto';

// Rutas públicas del dashboard y del monitor. snapshot, nivel_bajo,
// nivel_sentina, horometro_bajo y horometro_sentina conservan nombre, parámetros
// y unidades: el monitor de estanques depende de ellas.
@Controller('')
export class SsrCarmenController {
  constructor(private readonly service: SsrCarmenService) {}

  @Get('snapshot')
  getSnapshot() {
    return this.service.getSnapshot();
  }

  @Get('equipos')
  getEquipos() {
    return this.service.getEquipos();
  }

  // Series: start/end (días, end inclusivo) o limit (últimas N, 100 por defecto).
  @Get('nivel_bajo')
  getNivelBajo(@Query() dto: DateRangeDto) {
    return this.service.getSerie('nivel_bajo', dto);
  }

  @Get('nivel_sentina')
  getNivelSentina(@Query() dto: DateRangeDto) {
    return this.service.getSerie('nivel_sentina', dto);
  }

  @Get('freatico')
  getFreatico(@Query() dto: DateRangeDto) {
    return this.service.getSerie('freatico', dto);
  }

  @Get('presion')
  getPresion(@Query() dto: DateRangeDto) {
    return this.service.getSerie('presion', dto);
  }

  @Get('solar')
  getSolar(@Query() dto: DateRangeDto) {
    return this.service.getSerie('solar', dto);
  }

  // Minutos de operación por día. start y end obligatorios.
  @Get('horometro_bajo')
  getHorometroBajo(@Query() dto: DateRangeDto) {
    return this.service.getHorometro('pozo', dto);
  }

  @Get('horometro_sentina')
  getHorometroSentina(@Query() dto: DateRangeDto) {
    return this.service.getHorometro('sentina', dto);
  }
}
