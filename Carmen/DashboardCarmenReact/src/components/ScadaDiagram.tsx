import React, { useLayoutEffect, useRef, useState } from "react";
import Tank from "./Tank";
import Pipe from "./Pipe";
import Pump from "./Pump";
import BoosterPump from "./BoosterPump";
import { PressureGauge } from "./Instruments";
import "./scada/scada.css";
import {
  DIV,
  formatMinutes,
  formatNumero,
  leer,
  valorDeHoy,
  type DailyMetric,
  type Datos,
  type EstanqueId,
} from "../carmen";
import { hoyChile } from "../lib/fechas";

interface ScadaDiagramProps {
  data: Datos;
  /** Series diarias de horómetro (minutos) por estanque/equipo. */
  horometro: Partial<Record<EstanqueId, DailyMetric[]>>;
}

/* El diagrama se dibuja en un lienzo fijo y se escala al ancho disponible. */
const STAGE_W = 1200;
const STAGE_H = 630;

/*
 * Geometría (unidades del lienzo). Proceso supuesto, el mismo que dibujaba el
 * diagrama anterior: el pozo llena el Estanque Pozo y la bomba de la sentina
 * impulsa desde él hasta el Estanque Cerro, que entrega a la red.
 */
const POZO_X = 120;
const GROUND_Y = 400;
const WATER_Y = 450; // espejo de agua dibujado en el pozo (no es una medición)
const PUMP_TOP = 440;
const BOTTOM_Y = 625;
const IMPULSION_Y = 70;

const T_POZO = { x: 390, y: 140, w: 200, h: 230, inletX: 60 };
const T_CERRO = { x: 910, y: 110, w: 190, h: 220, inletX: 60 };

const SUCCION_Y = T_POZO.y + T_POZO.h - 36;
const BOOSTER_X = 690;
const PI_X = 765;
const SUBIDA_X = 825;
const CERRO_Y = 55;
const SALIDA_Y = T_CERRO.y + T_CERRO.h - 40;
const PRESION_MAX_BAR = 10;

const useStageScale = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setScale(Math.min(1, entry.contentRect.width / STAGE_W));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, scale };
};

const PlateRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="scada-plate__row">
    <span className="scada-plate__label">{label}</span>
    <span className="scada-plate__value">{value}</span>
  </div>
);

const PlateTitle: React.FC<{ texto: string; encendida: boolean; falla?: boolean }> = ({
  texto,
  encendida,
  falla,
}) => (
  <div className="pozo-plate__title" style={{ justifyContent: "space-between" }}>
    {texto}
    <span className={`pozo-plate__estado${encendida && !falla ? " is-on" : ""}`}>
      {falla ? "Con falla" : encendida ? "En marcha" : "Detenida"}
    </span>
  </div>
);

const horas = (min: number | null) => (min === null ? "--" : formatMinutes(min));
/** Contador acumulado: solo horas, con separador de miles. */
const horasTotales = (min: number | null) => (min === null ? "--" : `${formatNumero(Math.floor(min / 60), 0)} h`);
const num = (v: number | null, decimales: number, unidad: string) =>
  v === null ? "--" : `${formatNumero(v, decimales)} ${unidad}`;

const ScadaDiagram: React.FC<ScadaDiagramProps> = ({ data, horometro }) => {
  const { ref, scale } = useStageScale();
  const { estanques } = data;
  const hoy = hoyChile();

  const bombaPozo = leer(data, "POZO", "bomba") === 1;
  const fallaPozo = leer(data, "POZO", "falla") === 1;
  const autoPozo = leer(data, "POZO", "automatico");
  const bombaSentina = leer(data, "SENTINA", "bomba") === 1;
  const autoSentina = leer(data, "SENTINA", "automatico");
  const freatico = leer(data, "POZO", "freatico", DIV.freatico);
  const presion = leer(data, "SENTINA", "AI23", DIV.presion);
  const solar = leer(data, "SENTINA", "solar", DIV.solar);
  const modo = (v: number | null) => (v === null ? "--" : v === 1 ? "Automático" : "Apagado");

  const tanque = (id: EstanqueId, tag: string, inflow: boolean) => {
    const e = estanques[id];
    const g = id === "pozo" ? T_POZO : T_CERRO;
    const t = e.tiempo_vaciado;
    return (
      <Tank
        x={g.x}
        y={g.y}
        width={g.w}
        height={g.h}
        level={e.nivel ?? 0}
        volume={e.volumen_m3}
        maxLevel={e.nivel_maximo}
        alarmLevel={e.nivel === null ? undefined : e.nivel_alerta}
        name={e.nombre}
        tag={tag}
        inletX={g.inletX}
        inflow={inflow}
        scaleStep={0.2}
        labelStep={1}
      >
        <div className="scada-plate scada-plate--info" style={{ position: "static", marginTop: 8, minWidth: 190 }}>
          <span className="scada-plate__label">Tiempo de vaciado</span>
          <span className="scada-plate__value">{t.tiempo > 0 ? `Ø ${t.formatted}` : t.formatted}</span>
          {t.pendiente_m_h !== null && (
            <span className="scada-plate__label">
              {t.pendiente_m_h > 0 ? "+" : ""}
              {(t.pendiente_m_h * 100).toFixed(0)} cm/h · últimos {t.ventana_min} min
            </span>
          )}
        </div>
      </Tank>
    );
  };

  return (
    <div ref={ref} className="scada scada-viewport" style={{ height: STAGE_H * scale }}>
      <div className="scada-stage" style={{ transform: `scale(${scale})` }}>
        {/* Impulsión del pozo al Estanque Pozo */}
        <Pipe
          points={[
            [POZO_X, PUMP_TOP],
            [POZO_X, IMPULSION_Y],
            [T_POZO.x + T_POZO.inletX, IMPULSION_Y],
            [T_POZO.x + T_POZO.inletX, T_POZO.y + 16],
          ]}
          flowing={bombaPozo}
        />
        <Pump
          x={POZO_X}
          groundY={GROUND_Y}
          waterY={WATER_Y}
          bottomY={BOTTOM_Y}
          pumpTop={PUMP_TOP}
          isActive={bombaPozo}
          fault={fallaPozo}
          freatico={freatico ?? undefined}
          tag="B-01"
        />

        <div className="scada-plate scada-plate--filas" style={{ left: 132, top: 220, width: 214 }}>
          <PlateTitle texto="Pozo" encendida={bombaPozo} falla={fallaPozo} />
          <PlateRow label="Modo:" value={modo(autoPozo)} />
          <PlateRow label="Freático:" value={num(freatico, 2, "m")} />
          <PlateRow label="Horómetro hoy:" value={horas(valorDeHoy(horometro.pozo, hoy))} />
          <PlateRow label="Horómetro total:" value={horasTotales(leer(data, "POZO", "horometro"))} />
        </div>

        {/* Succión desde el Estanque Pozo e impulsión al Estanque Cerro */}
        <Pipe
          points={[
            [T_POZO.x + T_POZO.w, SUCCION_Y],
            [BOOSTER_X, SUCCION_Y],
          ]}
          water={(estanques.pozo.nivel ?? 0) > 0}
          flowing={bombaSentina}
        />
        <Pipe
          points={[
            [BOOSTER_X, SUCCION_Y],
            [SUBIDA_X, SUCCION_Y],
            [SUBIDA_X, CERRO_Y],
            [T_CERRO.x + T_CERRO.inletX, CERRO_Y],
            [T_CERRO.x + T_CERRO.inletX, T_CERRO.y + 16],
          ]}
          flowing={bombaSentina}
        />
        <BoosterPump x={BOOSTER_X} y={SUCCION_Y} isActive={bombaSentina} tag="B-02" />
        <PressureGauge x={PI_X} y={SUCCION_Y} value={presion ?? 0} max={PRESION_MAX_BAR} unit="bar" tag="PI-01" />

        {/* Salida del Estanque Cerro a la red */}
        <Pipe
          points={[
            [T_CERRO.x + T_CERRO.w, SALIDA_Y],
            [1190, SALIDA_Y],
          ]}
          water={(estanques.cerro.nivel ?? 0) > 0}
        />
        <div className="scada-tag" style={{ position: "absolute", left: 1122, top: SALIDA_Y + 18 }}>
          A RED →
        </div>

        {tanque("pozo", "LIT-01", bombaPozo)}
        {tanque("cerro", "LIT-02", bombaSentina)}

        <div className="scada-plate scada-plate--filas" style={{ left: 640, top: 440, width: 220 }}>
          <PlateTitle texto="Sentina" encendida={bombaSentina} />
          <PlateRow label="Modo:" value={modo(autoSentina)} />
          <PlateRow label="Presión:" value={num(presion, 2, "bar")} />
          <PlateRow label="Panel solar:" value={num(solar, 2, "V")} />
          <PlateRow label="Horómetro hoy:" value={horas(valorDeHoy(horometro.cerro, hoy))} />
          <PlateRow label="Horómetro total:" value={horasTotales(leer(data, "SENTINA", "horometro"))} />
        </div>
      </div>
    </div>
  );
};

export default ScadaDiagram;
