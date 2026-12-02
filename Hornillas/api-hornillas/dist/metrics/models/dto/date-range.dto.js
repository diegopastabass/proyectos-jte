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
Object.defineProperty(exports, "__esModule", { value: true });
exports.LineaQueryDto = exports.DateRangeDto = void 0;
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const sensores_config_1 = require("../../../config/sensores.config");
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
class DateRangeDto {
    start;
    end;
    limit;
}
exports.DateRangeDto = DateRangeDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(DAY_FORMAT, { message: "start debe tener formato YYYY-MM-DD" }),
    (0, class_validator_1.IsDateString)({ strict: true }, { message: "start no es una fecha válida" }),
    __metadata("design:type", String)
], DateRangeDto.prototype, "start", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(DAY_FORMAT, { message: "end debe tener formato YYYY-MM-DD" }),
    (0, class_validator_1.IsDateString)({ strict: true }, { message: "end no es una fecha válida" }),
    __metadata("design:type", String)
], DateRangeDto.prototype, "end", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(5000),
    __metadata("design:type", Number)
], DateRangeDto.prototype, "limit", void 0);
class LineaQueryDto extends DateRangeDto {
    linea;
}
exports.LineaQueryDto = LineaQueryDto;
__decorate([
    (0, class_validator_1.IsIn)(sensores_config_1.IDS_LINEA, {
        message: `linea debe ser una de: ${sensores_config_1.IDS_LINEA.join(", ")}`,
    }),
    __metadata("design:type", String)
], LineaQueryDto.prototype, "linea", void 0);
//# sourceMappingURL=date-range.dto.js.map