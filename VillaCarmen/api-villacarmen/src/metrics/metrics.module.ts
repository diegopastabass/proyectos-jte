import { Module } from '@nestjs/common';
import { SsrMetricsService } from './metrics.service';
import { SsrMetricsController } from './metrics.controller';

@Module({
  providers: [SsrMetricsService],
  controllers: [SsrMetricsController],
})
export class SsrMetricsModule {}
