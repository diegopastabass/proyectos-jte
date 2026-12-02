export declare const EQUIPO = "SSR_HORNILLAS";
export declare const EQUIPOS: readonly [{
    readonly id: "planta";
    readonly nombre: "Planta Hornillas";
    readonly equipo: "SSR_HORNILLAS";
}];
export interface Sensor {
    mtName: string;
    divisor: number;
}
export declare const SENSORES: {
    caudal_pozo: Sensor;
    totalizador_pozo: Sensor;
    freatico: Sensor;
    caudal_1: Sensor;
    presion_1: Sensor;
    totalizador_1: Sensor;
    nivel_1: Sensor;
    caudal_2: Sensor;
    presion_2: Sensor;
    totalizador_2: Sensor;
    nivel_2: Sensor;
};
export type NombreSensor = keyof typeof SENSORES;
export declare const NOMBRE_DE: Record<string, NombreSensor>;
export declare const LINEAS: {
    readonly pozo: {
        readonly caudal: "caudal_pozo";
        readonly totalizador: "totalizador_pozo";
    };
    readonly est1: {
        readonly caudal: "caudal_1";
        readonly totalizador: "totalizador_1";
    };
    readonly est2: {
        readonly caudal: "caudal_2";
        readonly totalizador: "totalizador_2";
    };
};
export type Linea = keyof typeof LINEAS;
export declare const IDS_LINEA: Linea[];
export declare const ESTANQUES: {
    readonly est_1: {
        readonly nombre: "Estanque 50 m³";
        readonly nivel: "nivel_1";
        readonly env: "EST1";
        readonly capacidad_m3: 50;
    };
    readonly est_2: {
        readonly nombre: "Estanque 100 m³";
        readonly nivel: "nivel_2";
        readonly env: "EST2";
        readonly capacidad_m3: 100;
    };
};
export type EstanqueId = keyof typeof ESTANQUES;
export declare const CAUDAL_MAXIMO_M3_S = 0.1;
export declare const UMBRAL_CAUDAL_LS = 0;
