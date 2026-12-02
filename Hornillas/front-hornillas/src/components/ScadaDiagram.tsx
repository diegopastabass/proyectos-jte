import React, { useLayoutEffect, useRef, useState } from "react";
import Tank from "./Tank";
import Pipe, { PipeTee, TEE_HALF } from "./Pipe";
import Pump from "./Pump";
import { FlowMeter, PressureGauge } from "./Instruments";
import "./scada/scada.css";
import {
  LINEAS,
  formatMinutes,
  formatNumero,
  todayInChile,
  valorDeHoy,
  type DailyMetric,
  type Datos,
  type EstanqueId,
  type LineaId,
  psiABar,
} from "../hornillas";

interface ScadaDiagramProps {
  data: Datos;
  /** Series diarias por línea: consumo (m³) y horómetro (minutos). */
  consumo: Partial<Record<LineaId, DailyMetric[]>>;
  horometro: Partial<Record<LineaId, DailyMetric[]>>;
}

/* El diagrama se dibuja en un lienzo fijo y se escala al ancho disponible. */
const STAGE_W = 1200;
const STAGE_H = 630;

/*
 * Geometría (unidades del lienzo). Proceso supuesto a partir de los datos: el
 * pozo llena ambos estanques y cada estanque entrega a la red por su salida con
 * caudalímetro, manómetro y totalizador (caudal_1/presion_1 y caudal_2/presion_2
 * siguen con el pozo detenido, así que no pueden ser la impulsión del pozo).
 * Confirmar con el cliente.
 */
const POZO_X = 110;
const GROUND_Y = 400;
const WATER_Y = 450; // espejo de agua dibujado en el pozo (no es una medición)
const PUMP_TOP = 440;
const BOTTOM_Y = 625;
const HEADER_Y = 60; // colector superior que entra a los estanques por el techo
const FIT_POZO_X = 250;

const TANKS: Record<EstanqueId, { x: number; y: number; w: number; h: number; inletX: number; tag: string }> = {
  est_1: { x: 390, y: 150, w: 170, h: 220, inletX: 60, tag: "LIT-01" },
  est_2: { x: 700, y: 150, w: 210, h: 220, inletX: 70, tag: "LIT-02" },
};

const SALIDA_FIN_X = 1190;
// Salida del Estanque 50 m³: baja por detrás y pasa bajo el Estanque 100 m³
const SALIDA_1 = { y: TANKS.est_1.y + TANKS.est_1.h - 34, bajadaX: 640, redY: 596, fitX: 985, piX: 1085 };
const SALIDA_2 = { y: TANKS.est_2.y + TANKS.est_2.h - 70, fitX: 985, piX: 1085 };
const PRESION_MAX_BAR = 5;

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

const m3 = (v: number | null) => (v === null ? "--" : `${formatNumero(v)} m³`);

const ScadaDiagram: React.FC<ScadaDiagramProps> = ({ data, consumo, horometro }) => {
  const { ref, scale } = useStageScale();
  const { snapshot, estanques } = data;
  const hoy = todayInChile();
  const valor = (clave?: string) => (clave ? (snapshot[clave]?.value ?? null) : null);

  const caudalPozo = valor("caudal_pozo") ?? 0;
  const bombaOn = caudalPozo > 0;
  const freatico = valor("freatico");
  const horometroPozo = valorDeHoy(horometro.pozo, hoy);

  const salida = (id: "est1" | "est2") => {
    const l = LINEAS[id];
    const caudal = valor(l.snap.caudal);
    return {
      caudal,
      presion: psiABar(valor(l.snap.presion) ?? 0),
      activa: (caudal ?? 0) > 0,
      hoy: valorDeHoy(consumo[id], hoy),
      total: valor(l.snap.totalizador),
    };
  };
  const s1 = salida("est1");
  const s2 = salida("est2");

  const tanques = (Object.keys(TANKS) as EstanqueId[]).map((id) => ({
    id,
    ...TANKS[id],
    ...estanques[id],
    nivel: valor(id === "est_1" ? "nivel_1" : "nivel_2") ?? 0,
  }));
  const [t1, t2] = tanques;
  const inlet1 = t1.x + t1.inletX;
  const inlet2 = t2.x + t2.inletX;
  const velocidadPozo = flowSpeed(caudalPozo);

  return (
    <div ref={ref} className="scada scada-viewport" style={{ height: STAGE_H * scale }}>
      <div className="scada-stage" style={{ transform: `scale(${scale})` }}>
        {/* Impulsión del pozo y colector superior hasta el Estanque 100 m³ */}
        <Pipe
          points={[
            [POZO_X, PUMP_TOP],
            [POZO_X, HEADER_Y],
            [inlet2, HEADER_Y],
            [inlet2, t2.y + 16],
          ]}
          flowing={bombaOn}
          speed={velocidadPozo}
        />
        {/* Derivación al Estanque 50 m³ */}
        <Pipe
          points={[
            [inlet1, HEADER_Y + TEE_HALF],
            [inlet1, t1.y + 16],
          ]}
          flowing={bombaOn}
          speed={velocidadPozo}
        />
        <PipeTee x={inlet1} y={HEADER_Y} branch="down" />
        <FlowMeter x={FIT_POZO_X} y={HEADER_Y} value={valor("caudal_pozo")} active={bombaOn} tag="FIT-01" />

        <Pump
          x={POZO_X}
          groundY={GROUND_Y}
          waterY={WATER_Y}
          bottomY={BOTTOM_Y}
          pumpTop={PUMP_TOP}
          isActive={bombaOn}
          freatico={freatico ?? undefined}
          tag="B-01"
        />

        <div className="scada-plate scada-plate--filas" style={{ left: 150, top: 150, width: 210 }}>
          <div className="pozo-plate__title" style={{ justifyContent: "space-between" }}>
            Pozo
            <span className={`pozo-plate__estado${bombaOn ? " is-on" : ""}`}>
              {bombaOn ? "En marcha" : "Detenida"}
            </span>
          </div>
          <PlateRow label="Caudal:" value={`${caudalPozo.toFixed(2)} l/s`} />
          <PlateRow label="Freático:" value={freatico === null ? "--" : `${freatico.toFixed(2)} m`} />
          <PlateRow label="Horómetro hoy:" value={horometroPozo === null ? "--" : formatMinutes(horometroPozo)} />
          <PlateRow label="Consumo hoy:" value={m3(valorDeHoy(consumo.pozo, hoy))} />
          <PlateRow label="Totalizador:" value={m3(valor("totalizador_pozo"))} />
        </div>

        {/* Salida del Estanque 50 m³ a la red */}
        <Pipe
          points={[
            [t1.x + t1.w, SALIDA_1.y],
            [SALIDA_1.bajadaX, SALIDA_1.y],
            [SALIDA_1.bajadaX, SALIDA_1.redY],
            [SALIDA_FIN_X, SALIDA_1.redY],
          ]}
          water={t1.nivel > 0}
          flowing={s1.activa}
          speed={flowSpeed(s1.caudal ?? 0)}
        />
        <FlowMeter x={SALIDA_1.fitX} y={SALIDA_1.redY} value={s1.caudal} active={s1.activa} tag="FIT-02" />
        <PressureGauge x={SALIDA_1.piX} y={SALIDA_1.redY} value={s1.presion} max={PRESION_MAX_BAR} unit="bar" tag="PI-01" />
        <div className="scada-tag" style={{ position: "absolute", left: 1100, top: SALIDA_1.redY + 16 }}>
          A RED →
        </div>

        {/* Salida del Estanque 100 m³ a la red */}
        <Pipe
          points={[
            [t2.x + t2.w, SALIDA_2.y],
            [SALIDA_FIN_X, SALIDA_2.y],
          ]}
          water={t2.nivel > 0}
          flowing={s2.activa}
          speed={flowSpeed(s2.caudal ?? 0)}
        />
        <FlowMeter x={SALIDA_2.fitX} y={SALIDA_2.y} value={s2.caudal} active={s2.activa} tag="FIT-03" />
        <PressureGauge x={SALIDA_2.piX} y={SALIDA_2.y} value={s2.presion} max={PRESION_MAX_BAR} unit="bar" tag="PI-02" />
        <div className="scada-tag" style={{ position: "absolute", left: 1100, top: SALIDA_2.y + 16 }}>
          A RED →
        </div>

        {tanques.map((t) => (
          <Tank
            key={t.id}
            x={t.x}
            y={t.y}
            width={t.w}
            height={t.h}
            level={t.nivel}
            volume={t.volumen_m3}
            maxLevel={t.nivel_maximo}
            alarmLevel={t.nivel_alerta}
            name={t.nombre}
            tag={t.tag}
            inletX={t.inletX}
            inflow={bombaOn}
            scaleStep={0.5}
            labelStep={1}
          >
            <div className="scada-plate scada-plate--info" style={{ position: "static", marginTop: 8, minWidth: 190 }}>
              <span className="scada-plate__label">Tiempo de vaciado</span>
              <span className="scada-plate__value">
                {t.tiempo_vaciado.tiempo > 0 ? `Ø ${t.tiempo_vaciado.formatted}` : t.tiempo_vaciado.formatted}
              </span>
              {t.tiempo_vaciado.pendiente_m_h !== null && (
                <span className="scada-plate__label">
                  {t.tiempo_vaciado.pendiente_m_h > 0 ? "+" : ""}
                  {(t.tiempo_vaciado.pendiente_m_h * 100).toFixed(0)} cm/h · últimos {t.tiempo_vaciado.ventana_min} min
                </span>
              )}
            </div>
          </Tank>
        ))}

        {/* Placas de las salidas */}
        <div className="scada-plate scada-plate--filas" style={{ left: 955, top: 55, width: 230 }}>
          <div className="scada-plate__title">Salida Estanque 100 m³</div>
          <PlateRow label="Caudal:" value={s2.caudal === null ? "--" : `${s2.caudal.toFixed(2)} l/s`} />
          <PlateRow label="Presión:" value={`${s2.presion.toFixed(2)} bar`} />
          <PlateRow label="Consumo hoy:" value={m3(s2.hoy)} />
          <PlateRow label="Totalizador:" value={m3(s2.total)} />
        </div>

        <div className="scada-plate scada-plate--filas" style={{ left: 955, top: 355, width: 230 }}>
          <div className="scada-plate__title">Salida Estanque 50 m³</div>
          <PlateRow label="Caudal:" value={s1.caudal === null ? "--" : `${s1.caudal.toFixed(2)} l/s`} />
          <PlateRow label="Presión:" value={`${s1.presion.toFixed(2)} bar`} />
          <PlateRow label="Consumo hoy:" value={m3(s1.hoy)} />
          <PlateRow label="Totalizador:" value={m3(s1.total)} />
        </div>
      </div>
    </div>
  );
};

export default ScadaDiagram;
