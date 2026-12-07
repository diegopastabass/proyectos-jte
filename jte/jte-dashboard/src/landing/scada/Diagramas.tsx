// Diagramas SCADA de muestra para la landing, armados con los componentes de la skill
// scada-css-diagrams (Tank, Pipe, Pump, Instruments y scada.css, copiados sin cambios).
// Los valores son simulados: un ciclo de vaciado y llenado que pasa por la alarma de
// nivel bajo, para mostrar cómo se ve un panel real.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import Tank from './Tank';
import Pipe from './Pipe';
import Pump from './Pump';
import { FlowMeter, GateValve, PressureGauge } from './Instruments';
import './scada.css';

/* ---------- Escenario escalado al ancho del contenedor ---------- */

function useStageScale(stageW: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setScale(Math.min(1, entry.contentRect.width / stageW));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [stageW]);
  return { ref, scale };
}

function Stage({ w, h, children, label }: { w: number; h: number; children: ReactNode; label: string }) {
  const { ref, scale } = useStageScale(w);
  return (
    <div ref={ref} className="scada scada-viewport" style={{ height: h * scale }} role="img" aria-label={label}>
      <div className="scada-stage" style={{ width: w, height: h, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

/* ---------- Simulación del ciclo del estanque ---------- */

export interface Ciclo {
  nivel: number;
  bomba: boolean;
  alarma: boolean;
  /** Último aviso que se "enviaría" por WhatsApp. */
  aviso: 'bajo' | 'recuperado' | null;
}

interface OpcionesCiclo {
  inicial: number;
  min: number;
  max: number;
  alarma: number;
  baja: number;
  sube: number;
  pasoMs: number;
}

/**
 * Baja el nivel con la bomba detenida; al cruzar la alarma se "envía" el aviso y
 * arranca la bomba; al llegar arriba se detiene. Se pausa fuera de pantalla.
 */
export function useCicloEstanque(o: OpcionesCiclo, activo: boolean) {
  const [c, setC] = useState<Ciclo>({ nivel: o.inicial, bomba: false, alarma: false, aviso: null });
  const opts = useRef(o);
  useEffect(() => {
    if (!activo) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setC((prev) => {
        const { min, max, alarma, baja, sube } = opts.current;
        let { nivel, bomba, aviso } = prev;
        nivel = bomba ? Math.min(max, nivel + sube) : Math.max(min, nivel - baja);
        const enAlarma = nivel < alarma;
        if (enAlarma && !prev.alarma) aviso = 'bajo';
        if (!enAlarma && prev.alarma) aviso = 'recuperado';
        if (nivel <= min + 0.05) bomba = true;
        if (nivel >= max - 0.05) bomba = false;
        return { nivel, bomba, alarma: enAlarma, aviso };
      });
    }, opts.current.pasoMs);
    return () => window.clearInterval(id);
  }, [activo]);
  return c;
}

/** true mientras el elemento está cerca del viewport. */
export function useEnPantalla<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([en]) => setVisible(en.isIntersecting), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, visible };
}

const velocidad = (caudal: number) => Math.min(90, 16 + caudal * 1.1);

/* ---------- Diagrama compacto del hero: pozo → estanque ---------- */

const H_STAGE = { w: 760, h: 420 };
const H_PIPE_Y = 172;
const H_WELL_X = 92;
const H_GROUND_Y = 200;
const H_PUMP_TOP = 252;
const H_TANK = { x: 500, y: 62, w: 170, h: 206, inletX: 52 };

export function ScadaHero({ ciclo, caudal }: { ciclo: Ciclo; caudal: number }) {
  const inlet = H_TANK.x + H_TANK.inletX;
  return (
    <Stage w={H_STAGE.w} h={H_STAGE.h} label="Diagrama de ejemplo: pozo con bomba sumergible que impulsa agua a un estanque">
      <Pump
        x={H_WELL_X}
        groundY={H_GROUND_Y}
        waterY={232}
        bottomY={H_STAGE.h - 8}
        pumpTop={H_PUMP_TOP}
        isActive={ciclo.bomba}
        freatico={23.6}
      />
      <Pipe
        points={[
          [H_WELL_X, H_PUMP_TOP],
          [H_WELL_X, H_PIPE_Y],
          [420, H_PIPE_Y],
          [420, 30],
          [inlet, 30],
          [inlet, H_TANK.y + 14],
        ]}
        flowing={ciclo.bomba}
        speed={velocidad(caudal)}
      />
      <PressureGauge x={160} y={H_PIPE_Y} value={ciclo.bomba ? 4.2 : 0.3} tag="PI-01" />
      <GateValve x={222} y={H_PIPE_Y} tag="V-01" />
      <FlowMeter x={330} y={H_PIPE_Y} value={caudal} active={ciclo.bomba} tag="FIT-01" />
      <Tank
        x={H_TANK.x}
        y={H_TANK.y}
        width={H_TANK.w}
        height={H_TANK.h}
        level={ciclo.nivel}
        maxLevel={6}
        alarmLevel={1.8}
        name="Estanque 100 m³"
        tag="LIT-01"
        inletX={H_TANK.inletX}
        inflow={ciclo.bomba}
        scaleStep={0.5}
        labelStep={1}
      />
    </Stage>
  );
}

/* ---------- Diagrama completo: pozo → estanque principal → estanque de cola ---------- */

const F_STAGE = { w: 1200, h: 600 };
const F_PIPE_Y = 312;
const F_WELL_X = 140;
const F_GROUND_Y = 340;
const F_PUMP_TOP = 392;
const F_TANK1 = { x: 640, y: 56, w: 200, h: 244, inletX: 60 };
const F_TANK2 = { x: 970, y: 120, w: 170, h: 136, inletX: 62 };

const PlateRow = ({ label, value }: { label: string; value: string }) => (
  <div className="scada-plate__row">
    <span className="scada-plate__label">{label}</span>
    <span className="scada-plate__value">{value}</span>
  </div>
);

export function ScadaCompleto() {
  const { ref, visible } = useEnPantalla<HTMLDivElement>();
  const ciclo = useCicloEstanque({ inicial: 3.4, min: 1.4, max: 6.2, alarma: 2, baja: 0.22, sube: 0.38, pasoMs: 1400 }, visible);
  const caudal = ciclo.bomba ? 6.3 : 0;
  const nivel2 = Math.min(1.9, 0.6 + ciclo.nivel * 0.2);
  const in1 = F_TANK1.x + F_TANK1.inletX;
  const in2 = F_TANK2.x + F_TANK2.inletX;
  return (
    <div ref={ref}>
      <Stage w={F_STAGE.w} h={F_STAGE.h} label="Diagrama de ejemplo: pozo, impulsión con instrumentos y dos estanques">
        <Pump
          x={F_WELL_X}
          groundY={F_GROUND_Y}
          waterY={372}
          bottomY={F_STAGE.h - 10}
          pumpTop={F_PUMP_TOP}
          isActive={ciclo.bomba}
          freatico={18.4}
        />
        <Pipe
          points={[
            [F_WELL_X, F_PUMP_TOP],
            [F_WELL_X, F_PIPE_Y],
            [570, F_PIPE_Y],
            [570, 24],
            [in1, 24],
            [in1, F_TANK1.y + 16],
          ]}
          flowing={ciclo.bomba}
          speed={velocidad(caudal)}
        />
        <PressureGauge x={205} y={F_PIPE_Y} value={ciclo.bomba ? 4.6 : 0.4} tag="PI-01" />
        <GateValve x={268} y={F_PIPE_Y} tag="V-01" />
        <FlowMeter x={450} y={F_PIPE_Y} value={caudal} active={ciclo.bomba} tag="FIT-01" />
        <Pipe
          points={[
            [F_TANK1.x + F_TANK1.w, 272],
            [895, 272],
            [895, 92],
            [in2, 92],
            [in2, F_TANK2.y + 14],
          ]}
          water={ciclo.nivel > 0.4}
          flowing={ciclo.nivel > 0.4}
          speed={24}
        />
        <Tank
          x={F_TANK1.x}
          y={F_TANK1.y}
          width={F_TANK1.w}
          height={F_TANK1.h}
          level={ciclo.nivel}
          maxLevel={7}
          alarmLevel={2}
          name="Estanque 350 m³"
          tag="LIT-01"
          inletX={F_TANK1.inletX}
          inflow={ciclo.bomba}
          scaleStep={0.5}
          labelStep={1}
        />
        <Tank
          x={F_TANK2.x}
          y={F_TANK2.y}
          width={F_TANK2.w}
          height={F_TANK2.h}
          level={nivel2}
          maxLevel={2}
          name="Estanque 20 m³"
          tag="LIT-02"
          inletX={F_TANK2.inletX}
          inflow={ciclo.nivel > 0.4}
          scaleStep={0.25}
          labelStep={0.5}
        />
        <div className="scada-plate" style={{ left: 300, top: 70, width: 196 }}>
          <PlateRow label="Caudal de impulsión" value={`${caudal.toFixed(1)} l/s`} />
          <PlateRow label="Totalizador del día" value="214,7 m³" />
        </div>
        <div className="scada-plate" style={{ left: 262, top: 356, width: 190 }}>
          <PlateRow label="Freático" value="18,40 m" />
          <PlateRow label="Bomba B-01" value={ciclo.bomba ? 'En marcha' : 'Detenida'} />
        </div>
      </Stage>
    </div>
  );
}
