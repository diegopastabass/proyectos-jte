import React from "react";

interface BoosterPumpProps {
  /** Centro de la voluta (sobre el eje de la tubería). */
  x: number;
  y: number;
  isActive: boolean;
  fault?: boolean;
  tag?: string;
}

const R = 30;

/** Bomba centrífuga de superficie: voluta sobre la línea y motor a la izquierda. */
const BoosterPump: React.FC<BoosterPumpProps> = ({ x, y, isActive, fault = false, tag = "B-02" }) => (
  <div className={`booster${isActive ? " is-on" : ""}${fault ? " is-fault" : ""}`}>
    <div className="booster__base" style={{ left: x - 74, top: y + R - 2, width: 110, height: 10 }} />
    <div className="booster__motor" style={{ left: x - 72, top: y - 18, width: 50, height: 46 }} />
    <div className="booster__led" style={{ left: x - 52, top: y - 24 }} />
    <div
      className="booster__volute"
      style={{ left: x - R, top: y - R, width: R * 2, height: R * 2 }}
      title={isActive ? "Bomba encendida" : "Bomba apagada"}
    />
    <div className="booster__eye" style={{ left: x - 15, top: y - 15, width: 30, height: 30 }}>
      <div className="booster__impeller" />
    </div>
    <span className="scada-tag" style={{ position: "absolute", left: x - 12, top: y + R + 14 }}>
      {tag}
    </span>
  </div>
);

export default BoosterPump;
