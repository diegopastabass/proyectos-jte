"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UMBRAL_CAUDAL_LS = exports.CAUDAL_MAXIMO_M3_S = exports.ESTANQUES = exports.IDS_LINEA = exports.LINEAS = exports.NOMBRE_DE = exports.SENSORES = exports.EQUIPOS = exports.EQUIPO = void 0;
exports.EQUIPO = "SSR_HORNILLAS";
const PREFIJO = `${exports.EQUIPO}--slave.`;
exports.EQUIPOS = [
    { id: "planta", nombre: "Planta Hornillas", equipo: exports.EQUIPO },
];
const sensor = (variable, divisor = 1) => ({
    mtName: `${PREFIJO}${variable}`,
    divisor,
});
exports.SENSORES = {
    caudal_pozo: sensor("caudal_pozo"),
    totalizador_pozo: sensor("totalizador_pozo"),
    freatico: sensor("freatico", 10),
    caudal_1: sensor("caudal_1"),
    presion_1: sensor("presion_1"),
    totalizador_1: sensor("totalizador_1"),
    nivel_1: sensor("nivel_1"),
    caudal_2: sensor("caudal_2"),
    presion_2: sensor("presion_2"),
    totalizador_2: sensor("totalizador_2"),
    nivel_2: sensor("nivel_2"),
};
exports.NOMBRE_DE = Object.fromEntries(Object.entries(exports.SENSORES).map(([nombre, s]) => [s.mtName, nombre]));
exports.LINEAS = {
    pozo: { caudal: "caudal_pozo", totalizador: "totalizador_pozo" },
    est1: { caudal: "caudal_1", totalizador: "totalizador_1" },
    est2: { caudal: "caudal_2", totalizador: "totalizador_2" },
};
exports.IDS_LINEA = Object.keys(exports.LINEAS);
exports.ESTANQUES = {
    est_1: {
        nombre: "Estanque 50 m³",
        nivel: "nivel_1",
        env: "EST1",
        capacidad_m3: 50,
    },
    est_2: {
        nombre: "Estanque 100 m³",
        nivel: "nivel_2",
        env: "EST2",
        capacidad_m3: 100,
    },
};
exports.CAUDAL_MAXIMO_M3_S = 0.1;
exports.UMBRAL_CAUDAL_LS = 0;
//# sourceMappingURL=sensores.config.js.map