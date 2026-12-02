"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RespuestaCacheInterceptor = void 0;
const common_1 = require("@nestjs/common");
const rxjs_1 = require("rxjs");
const TTL_MS = 60_000;
const MAX_ENTRADAS = 200;
let RespuestaCacheInterceptor = class RespuestaCacheInterceptor {
    entradas = new Map();
    intercept(context, next) {
        const req = context.switchToHttp().getRequest();
        if (req.method !== "GET")
            return next.handle();
        const clave = req.originalUrl ?? req.url;
        const ahora = Date.now();
        const guardada = this.entradas.get(clave);
        if (guardada && guardada.vence > ahora)
            return (0, rxjs_1.of)(guardada.valor);
        return next.handle().pipe((0, rxjs_1.tap)((valor) => {
            try {
                if (this.entradas.size >= MAX_ENTRADAS) {
                    for (const [k, v] of this.entradas) {
                        if (v.vence <= ahora)
                            this.entradas.delete(k);
                    }
                    if (this.entradas.size >= MAX_ENTRADAS) {
                        const [masAntigua] = this.entradas.keys();
                        if (masAntigua !== undefined)
                            this.entradas.delete(masAntigua);
                    }
                }
                this.entradas.set(clave, { vence: Date.now() + TTL_MS, valor });
            }
            catch {
            }
        }));
    }
};
exports.RespuestaCacheInterceptor = RespuestaCacheInterceptor;
exports.RespuestaCacheInterceptor = RespuestaCacheInterceptor = __decorate([
    (0, common_1.Injectable)()
], RespuestaCacheInterceptor);
//# sourceMappingURL=cache.interceptor.js.map