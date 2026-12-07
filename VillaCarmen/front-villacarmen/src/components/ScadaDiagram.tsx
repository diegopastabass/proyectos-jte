import React, { useLayoutEffect, useRef, useState } from "react";
import Tank from "./Tank";
import Pipe from "./Pipe";
import Pump from "./Pump";
import { FlowMeter } from "./Instruments";
import "./scada/scada.css";
import {
  DIV,
  formatMinutes,
  formatNumero,
  leer,
  valorDeHoy,
  type DailyMetric,
  type Datos,
} from "../villacarmen";
import { hoyChile } from "../lib/fechas";

interface ScadaDiagramProps {
  data: Datos;
  /** Series diarias: minutos de operación de la bomba y consumo (m³). */
  horometro?: DailyMetric[];
  totalizador?: DailyMetric[];
}

/* El diagrama se dibuja en un lienzo fijo y se escala al ancho disponible. */
const STAGE_W = 1200;
const STAGE_H = 630;

/*
 * Geometría (unidades del lienzo). Proceso, el mismo que dibujaba el diagrama
 * anterior: la bomba del pozo impulsa por el caudalímetro/totalizador hasta el
 * estanque de 70 m³, que entrega a la red.
 */
const POZO_X = 140;
const GROUND_Y = 400;
const WATER_Y = 450; // espejo de agua dibujado en el pozo (no es una medición)
const PUMP_TOP = 440;
const BOTTOM_Y = 625;
const IMPULSION_Y = 70;
const FIT_X = 500;

const T = { x: 680, y: 140, w: 260, h: 250, inletX: 70 };
const SALIDA_Y = T.y + T.h - 40;
const SALIDA_FIN_X = 1190;

// Velocidad visual del flujo proporcional al caudal (l/s)
const flowSpeed = (caudal: number) => Math.min(90, 16 + caudal * 2.5);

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

const horas = (min: number | null) => (min === null ? "--" : formatMinutes(min));
/** Contador acumulado: solo horas, con separador de miles. */
const horasTotales = (min: number | null) =>
  min === null ? "--" : `${formatNumero(Math.floor(min / 60), 0)} h`;
const num = (v: number | null, decimales: number, unidad: string) =>
  v === null ? "--" : `${formatNumero(v, decimales)} ${unidad}`;

const ScadaDiagram: React.FC<ScadaDiagramProps> = ({ data, horometro, totalizador }) => {
  const { ref, scale } = useStageScale();
  const { estanque } = data;
  const hoy = hoyChile();

  const bombaOn = leer(data, "bomba") === 1;
  const fallaOn = leer(data, "falla") === 1;
  const caudal = leer(data, "caudal", DIV.caudal);
  const freatico = leer(data, "freatico", DIV.freatico);
  const solar = leer(data, "solar", DIV.solar);
  const nivel = estanque.nivel ?? 0;
  const velocidad = flowSpeed(caudal ?? 0);
  const t = estanque.tiempo_vaciado;

  return (
    <div ref={ref} className="scada scada-viewport" style={{ height: STAGE_H * scale }}>
      <div className="scada-stage" style={{ transform: `scale(${scale})` }}>
        {/* Impulsión del pozo al estanque */}
        <Pipe
          points={[
            [POZO_X, PUMP_TOP],
            [POZO_X, IMPULSION_Y],
            [T.x + T.inletX, IMPULSION_Y],
            [T.x + T.inletX, T.y + 16],
          ]}
          flowing={bombaOn}
          speed={velocidad}
        />
        <FlowMeter x={FIT_X} y={IMPULSION_Y} value={caudal} active={bombaOn} tag="FIT-01" />
        <Pump
          x={POZO_X}
          groundY={GROUND_Y}
          waterY={WATER_Y}
          bottomY={BOTTOM_Y}
          pumpTop={PUMP_TOP}
          isActive={bombaOn}
          fault={fallaOn}
          freatico={freatico ?? undefined}
          tag="B-01"
        />

        <div className="scada-plate scada-plate--filas" style={{ left: 165, top: 125, width: 225 }}>
          <div className="pozo-plate__title" style={{ justifyContent: "space-between" }}>
            Pozo
            <span className={`pozo-plate__estado${bombaOn && !fallaOn ? " is-on" : ""}`}>
              {fallaOn ? "Con falla" : bombaOn ? "En marcha" : "Detenida"}
            </span>
          </div>
          <PlateRow label="Caudal:" value={num(caudal, 2, "l/s")} />
          <PlateRow label="Freático:" value={num(freatico, 2, "m")} />
          <PlateRow label="Horómetro hoy:" value={horas(valorDeHoy(horometro, hoy))} />
          <PlateRow label="Horómetro total:" value={horasTotales(leer(data, "horometro"))} />
          <PlateRow label="Consumo hoy:" value={num(valorDeHoy(totalizador, hoy), 0, "m³")} />
          <PlateRow label="Totalizador:" value={num(leer(data, "totalizador"), 0, "m³")} />
          <PlateRow label="Panel solar:" value={num(solar, 2, "V")} />
        </div>

        {/* Salida del estanque a la red */}
        <Pipe
          points={[
            [T.x + T.w, SALIDA_Y],
            [SALIDA_FIN_X, SALIDA_Y],
          ]}
          water={nivel > 0}
        />
        <div className="scada-tag" style={{ position: "absolute", left: 1122, top: SALIDA_Y + 18 }}>
          A RED →
        </div>

        <Tank
          x={T.x}
          y={T.y}
          width={T.w}
          height={T.h}
          level={nivel}
          volume={estanque.volumen_m3}
          maxLevel={estanque.nivel_maximo}
          alarmLevel={estanque.nivel === null ? undefined : estanque.nivel_alerta}
          name={estanque.nombre}
          tag="LIT-01"
          inletX={T.inletX}
          inflow={bombaOn}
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

      </div>
    </div>
  );
};

export default ScadaDiagram;
