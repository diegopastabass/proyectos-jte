import { CallHandler, ExecutionContext, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
export declare class RespuestaCacheInterceptor implements NestInterceptor {
    private readonly entradas;
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown>;
}
