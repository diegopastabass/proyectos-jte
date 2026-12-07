import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { describirError } from '../common/errores';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const message = exception.getResponse();
      const linea = `${req.method} ${req.url} ${status} - ${JSON.stringify(message)}`;
      // Los 4xx son errores del cliente (fecha inválida...): sin stack
      if (status >= 500) {
        const causa = (exception as { cause?: unknown }).cause;
        this.logger.error(causa ? `${linea}\n${describirError(causa)}` : linea);
      } else {
        this.logger.warn(linea);
      }
      res.status(status).json({ success: false, statusCode: status, message });
      return;
    }

    // Error no controlado: antes solo se veía "Internal server error". Ahora
    // queda en el log el tipo, el mensaje, el error de PostgreSQL (código,
    // detalle, consulta) y el stack.
    this.logger.error(
      `${req.method} ${req.url} 500\n${describirError(exception)}`,
    );

    res.status(500).json({
      success: false,
      statusCode: 500,
      message: 'Error interno del servidor',
      // MOSTRAR_ERRORES=true en el .env agrega el motivo a la respuesta (solo
      // para diagnosticar: puede exponer nombres de tablas y columnas).
      ...(process.env.MOSTRAR_ERRORES === 'true' && {
        detalle:
          exception instanceof Error ? exception.message : String(exception),
      }),
    });
  }
}
