import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions, TypeOrmOptionsFactory } from '@nestjs/typeorm';

@Injectable()
export class DatabaseConfig implements TypeOrmOptionsFactory {
  constructor(private config: ConfigService) {}

  createTypeOrmOptions(): TypeOrmModuleOptions {
    return {
      type: 'postgres',
      host: this.config.get<string>('DB_HOST'),
      port: Number(this.config.get<string>('DB_PORT') ?? 5432),
      username: this.config.get<string>('DB_USER'),
      // El .env de la API usa DB_PASS; el del monitor (carpeta superior), DB_PASSWORD.
      password:
        this.config.get<string>('DB_PASS') ??
        this.config.get<string>('DB_PASSWORD'),
      database: this.config.get<string>('DB_NAME'),
      // Sin entidades: el servicio consulta con SQL directo.
      autoLoadEntities: false,
      synchronize: false,
      ssl: {
        rejectUnauthorized: false,
      },
      extra: {
        max: 5,
        statement_timeout: 30000,
      },
    };
  }
}
