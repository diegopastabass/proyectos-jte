"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SsrMetricsController = void 0;
const common_1 = require("@nestjs/common");
const metrics_service_1 = require("./metrics.service");
const date_range_dto_1 = require("./models/dto/date-range.dto");
let SsrMetricsController = class SsrMetricsController {
    service;
    constructor(service) {
        this.service = service;
    }
    getSnapshot() {
        return this.service.getSnapshot();
    }
    getEquipos() {
        return this.service.getEquipos();
    }
    getTotalizador_1(dto) {
        return this.service.getTotalizador_1(dto);
    }
    getTotalizador_2(dto) {
        return this.service.getTotalizador_2(dto);
    }
    getTotalizador_pozo(dto) {
        return this.service.getTotalizador_pozo(dto);
    }
    getConsumoHora(dto) {
        return this.service.getConsumoHora(dto);
    }
    getHorometro_1(dto) {
        return this.service.getHorometro_1(dto);
    }
    getHorometro_2(dto) {
        return this.service.getHorometro_2(dto);
    }
    getHorometro_pozo(dto) {
        return this.service.getHorometro_pozo(dto);
    }
    getNivel(dto) {
        return this.service.getNivel_1(dto);
    }
    getNivel2(dto) {
        return this.service.getNivel_2(dto);
    }
    getCaudal_1(dto) {
        return this.service.getCaudal_1(dto);
    }
    getCaudal_2(dto) {
        return this.service.getCaudal_2(dto);
    }
    getCaudal_pozo(dto) {
        return this.service.getCaudal_pozo(dto);
    }
    getPresion_1(dto) {
        return this.service.getPresion_1(dto);
    }
    getPresion_2(dto) {
        return this.service.getPresion_2(dto);
    }
    getFreatico(dto) {
        return this.service.getFreatico(dto);
    }
};
exports.SsrMetricsController = SsrMetricsController;
__decorate([
    (0, common_1.Get)("snapshot"),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getSnapshot", null);
__decorate([
    (0, common_1.Get)("equipos"),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getEquipos", null);
__decorate([
    (0, common_1.Get)("totalizador"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getTotalizador_1", null);
__decorate([
    (0, common_1.Get)("totalizador2"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getTotalizador_2", null);
__decorate([
    (0, common_1.Get)("totalizador_pozo"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getTotalizador_pozo", null);
__decorate([
    (0, common_1.Get)("consumo_hora"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.LineaQueryDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getConsumoHora", null);
__decorate([
    (0, common_1.Get)("horometro"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getHorometro_1", null);
__decorate([
    (0, common_1.Get)("horometro2"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getHorometro_2", null);
__decorate([
    (0, common_1.Get)("horometro_pozo"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getHorometro_pozo", null);
__decorate([
    (0, common_1.Get)("nivel"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getNivel", null);
__decorate([
    (0, common_1.Get)("nivel2"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getNivel2", null);
__decorate([
    (0, common_1.Get)("caudal"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getCaudal_1", null);
__decorate([
    (0, common_1.Get)("caudal2"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getCaudal_2", null);
__decorate([
    (0, common_1.Get)("caudal_pozo"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getCaudal_pozo", null);
__decorate([
    (0, common_1.Get)("presion"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getPresion_1", null);
__decorate([
    (0, common_1.Get)("presion2"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getPresion_2", null);
__decorate([
    (0, common_1.Get)("freatico"),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_range_dto_1.DateRangeDto]),
    __metadata("design:returntype", void 0)
], SsrMetricsController.prototype, "getFreatico", null);
exports.SsrMetricsController = SsrMetricsController = __decorate([
    (0, common_1.Controller)(""),
    __metadata("design:paramtypes", [metrics_service_1.SsrMetricsService])
], SsrMetricsController);
//# sourceMappingURL=metrics.controller.js.map