"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SsrMetricsModule = void 0;
const common_1 = require("@nestjs/common");
const metrics_service_1 = require("./metrics.service");
const metrics_controller_1 = require("./metrics.controller");
let SsrMetricsModule = class SsrMetricsModule {
};
exports.SsrMetricsModule = SsrMetricsModule;
exports.SsrMetricsModule = SsrMetricsModule = __decorate([
    (0, common_1.Module)({
        providers: [metrics_service_1.SsrMetricsService],
        controllers: [metrics_controller_1.SsrMetricsController],
    })
], SsrMetricsModule);
//# sourceMappingURL=metrics.module.js.map