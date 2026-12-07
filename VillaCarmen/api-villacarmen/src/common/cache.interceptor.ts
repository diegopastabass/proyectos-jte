import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable, of, tap } from 'rxjs';

const TTL_MS = 60_000;
const MAX_ENTRADAS = 200;

/**
 * Caché en memoria de las respuestas GET por URL (60 s). Reemplaza a
 * @nestjs/cache-manager, que arrastra keyv 6 (exige Node >= 22.19) junto con
 * el keyv 5 de cache-manager: si esa combinación falla en el servidor, todas
 * las rutas GET responden 500. Esta versión no tiene dependencias y, si algo
 * falla, sigue sin caché en vez de cortar la petición.
 */
@Injectable()
export class RespuestaCacheInterceptor implements NestInterceptor {
  private readonly entradas = new Map<
    string,
    { vence: number; valor: unknown }
  >();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    if (req.method !== 'GET') return next.handle();

    const clave = req.originalUrl ?? req.url;
    const ahora = Date.now();
    const guardada = this.entradas.get(clave);
    if (guardada && guardada.vence > ahora) return of(guardada.valor);

    return next.handle().pipe(
      tap((valor) => {
        try {
          if (this.entradas.size >= MAX_ENTRADAS) {
            for (const [k, v] of this.entradas) {
              if (v.vence <= ahora) this.entradas.delete(k);
            }
            if (this.entradas.size >= MAX_ENTRADAS) {
              const [masAntigua] = this.entradas.keys();
              if (masAntigua !== undefined) this.entradas.delete(masAntigua);
            }
          }
          this.entradas.set(clave, { vence: Date.now() + TTL_MS, valor });
        } catch {
          // Sin caché para esta respuesta.
        }
      }),
    );
  }
}
