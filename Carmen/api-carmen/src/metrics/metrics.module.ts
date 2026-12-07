import { Module } from '@nestjs/common';
import { SsrCarmenService } from './metrics.service';
import { SsrCarmenController } from './metrics.controller';

@Module({
  providers: [SsrCarmenService],
  controllers: [SsrCarmenController],
})
export class SsrCarmenModule {}
