import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { DatabaseModule } from "./config/database.module";
import { DatabaseConfig } from "./config/database.config";
import { SsrMetricsModule } from "./metrics/metrics.module";
import { RespuestaCacheInterceptor } from "./common/cache.interceptor";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
    }),

    TypeOrmModule.forRootAsync({
      imports: [DatabaseModule],
      useExisting: DatabaseConfig,
    }),

    DatabaseModule,
    SsrMetricsModule,
  ],
  providers: [
    // Las respuestas GET se guardan 60 s: varios navegadores abiertos refrescando
    // cada minuto no multiplican las consultas a la BD.
    {
      provide: APP_INTERCEPTOR,
      useClass: RespuestaCacheInterceptor,
    },
  ],
})
export class AppModule {}
