import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowRight, Drop, Gauge, Lightning, WhatsappLogo } from '@phosphor-icons/react';
import { ScadaHero, useCicloEstanque, useEnPantalla } from '../scada/Diagramas';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

// Vista de ejemplo con el diagrama SCADA de los paneles reales (skill scada-css-diagrams).
// Los valores son simulados y la tarjeta lo dice.
function PanelEjemplo() {
  const { ref, visible } = useEnPantalla<HTMLDivElement>();
  const ciclo = useCicloEstanque({ inicial: 2.5, min: 1.3, max: 5.4, alarma: 1.8, baja: 0.16, sube: 0.32, pasoMs: 1200 }, visible);
  const caudal = ciclo.bomba ? 4.8 : 0;
  const pct = Math.round((ciclo.nivel / 6) * 100);
  return (
    <div ref={ref} className="panel" aria-label="Vista de ejemplo de un panel de monitoreo">
      <div className="panel-head">
        <div>
          <p className="title-4">SSR de ejemplo</p>
          <p className="caption-5 muted">Vista ilustrativa con datos simulados</p>
        </div>
        <span className="pill-ok caption-4">
          <span className="dot" /> Datos al día, hace 1 min
        </span>
      </div>
      <div className="panel-diagram">
        <ScadaHero ciclo={ciclo} caudal={caudal} />
      </div>
      <ul className="panel-metrics">
        <li>
          <Drop size={20} weight="duotone" aria-hidden />
          <div>
            <p className="caption-5 muted">Nivel estanque</p>
            <p className={`mono-lg${ciclo.alarma ? ' alarm' : ''}`}>{ciclo.nivel.toFixed(2).replace('.', ',')} m</p>
          </div>
        </li>
        <li>
          <Gauge size={20} weight="duotone" aria-hidden />
          <div>
            <p className="caption-5 muted">Caudal</p>
            <p className="mono-lg">{caudal.toFixed(1).replace('.', ',')} L/s</p>
          </div>
        </li>
        <li>
          <Lightning size={20} weight="duotone" aria-hidden />
          <div>
            <p className="caption-5 muted">Bomba B-01</p>
            <p className={`mono-lg${ciclo.bomba ? ' ok' : ''}`}>{ciclo.bomba ? 'En marcha' : 'Detenida'}</p>
          </div>
        </li>
      </ul>
      <AnimatePresence mode="wait">
        {ciclo.aviso && (
          <motion.div
            key={ciclo.aviso}
            className="toast"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.5, ease: EASE }}
            role="presentation"
          >
            <WhatsappLogo size={22} weight="fill" aria-hidden />
            <div>
              <p className="body-5">{ciclo.aviso === 'bajo' ? 'Aviso al comité' : 'Nivel recuperado'}</p>
              <p className="caption-5 muted">
                {ciclo.aviso === 'bajo'
                  ? `Estanque bajo el mínimo (${pct} %). La bomba arrancó.`
                  : `El estanque volvió sobre el mínimo (${pct} %).`}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Hero() {
  return (
    <section id="inicio" className="hero">
      <div className="container hero-grid">
        <motion.div initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }}>
          <p className="proof caption-1">
            <span className="dot" aria-hidden /> Más de 30 instalaciones de agua monitoreadas hoy
          </p>
          <h1 className="heading-1 hero-title balance">
            Sepa qué pasa en sus pozos,
            <br /> estanques y bombas
            <br /> sin ir a terreno
          </h1>
          <p className="body-3 hero-sub pretty">
            Conectamos sus equipos a un panel web con alertas por WhatsApp y reporte automático a la DGA. Trabajamos con comités de
            agua potable rural, agrícolas, viñas y empresas que necesitan ordenar su gestión.
          </p>
          <div className="hero-actions">
            <a href="#contacto" className="btn-primary button-md">
              Agenda una reunión técnica <ArrowRight size={18} weight="bold" aria-hidden />
            </a>
            <a href="#soluciones" className="link-quiet body-5">
              Ver lo que hacemos <ArrowDown size={16} aria-hidden />
            </a>
          </div>
          <p className="caption-2 muted hero-note pretty">
            Revisamos su instalación y le decimos qué se puede medir con los equipos que ya tiene.
          </p>
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: EASE, delay: 0.15 }}
        >
          <PanelEjemplo />
        </motion.div>
      </div>
    </section>
  );
}
