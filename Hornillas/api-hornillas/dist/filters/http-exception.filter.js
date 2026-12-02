"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var HttpExceptionFilter_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.HttpExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
const errores_1 = require("../common/errores");
let HttpExceptionFilter = HttpExceptionFilter_1 = class HttpExceptionFilter {
    logger = new common_1.Logger(HttpExceptionFilter_1.name);
    catch(exception, host) {
        const ctx = host.switchToHttp();
        const req = ctx.getRequest();
        const res = ctx.getResponse();
        if (exception instanceof common_1.HttpException) {
            const status = exception.getStatus();
            const message = exception.getResponse();
            const linea = `${req.method} ${req.url} ${status} - ${JSON.stringify(message)}`;
            if (status >= 500) {
                const causa = exception.cause;
                this.logger.error(causa ? `${linea}\n${(0, errores_1.describirError)(causa)}` : linea);
            }
            else {
                this.logger.warn(linea);
            }
            res.status(status).json({ success: false, statusCode: status, message });
            return;
        }
        this.logger.error(`${req.method} ${req.url} 500\n${(0, errores_1.describirError)(exception)}`);
        res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Error interno del servidor",
            ...(process.env.MOSTRAR_ERRORES === "true" && {
                detalle: exception instanceof Error ? exception.message : String(exception),
            }),
        });
    }
};
exports.HttpExceptionFilter = HttpExceptionFilter;
exports.HttpExceptionFilter = HttpExceptionFilter = HttpExceptionFilter_1 = __decorate([
    (0, common_1.Catch)()
], HttpExceptionFilter);
//# sourceMappingURL=http-exception.filter.js.map