// Recorrido por el mundo isométrico guiado por el scroll (idea de scroll-world,
// dibujado en SVG en vez de video generado). La sección mide N pantallas; adentro
// hay una vista "sticky" y el avance del scroll mueve la cámara de isla en isla.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from '@phosphor-icons/react';
import { ESCENA_INTRO, ESCENA_PANEL, TIPOS, type SceneId } from '../content';
import { PAL, p, pts } from './iso';
import { renderScene } from './scenes';

const GRID: Record<Exclude<SceneId, 'intro'>, [number, number]> = {
  pozos: [0, 0],
  apr: [18, 0],
  tableros: [18, -18],
  agro: [36, -18],
  terreno: [36, -36],
  finanzas: [54, -36],
  panel: [54, -54],
};
const ORDEN: Exclude<SceneId, 'intro'>[] = ['pozos', 'apr', 'tableros', 'agro', 'terreno', 'finanzas', 'panel'];
// Se dibujan primero las islas de atrás (x + y menor).
const ORDEN_DIBUJO = [...ORDEN].sort((a, b) => GRID[a][0] + GRID[a][1] - (GRID[b][0] + GRID[b][1]));

interface Parada {
  id: SceneId;
  nav: string;
  eyebrow: string;
  titulo: string;
  texto: string;
  puntos: string[];
  para?: string;
}

const PARADAS: Parada[] = [
  { id: 'intro', nav: 'Inicio', ...ESCENA_INTRO, puntos: [] },
  ...TIPOS,
  { id: 'panel', nav: 'Su panel', ...ESCENA_PANEL },
];

const BBOX = { x: -250, y: -270, w: 2370, h: 640 };
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

interface Cam {
  x: number;
  y: number;
  s: number;
}

function camaras(W: number, H: number) {
  const desktop = W >= 960;
  const focus = desktop ? { x: W * 0.64, y: H * 0.55 } : { x: W * 0.5, y: H * 0.31 };
  // Tope de 1,7: en pantallas muy grandes las islas crecían hasta chocar con la tarjeta.
  const sEscena = desktop ? Math.min(1.7, (W * 0.5) / 470, (H * 0.72) / 420) : Math.min((W * 0.96) / 470, (H * 0.46) / 420);
  const sGeneral = desktop
    ? Math.min((W * 0.62) / BBOX.w, (H * 0.8) / BBOX.h)
    : Math.max(0.2, Math.min((W * 0.98) / BBOX.w, (H * 0.5) / BBOX.h));
  const cams: Cam[] = PARADAS.map((s) => {
    if (s.id === 'intro') return { x: BBOX.x + BBOX.w / 2, y: BBOX.y + BBOX.h / 2, s: sGeneral };
    const [gx, gy] = GRID[s.id as Exclude<SceneId, 'intro'>];
    const [x, y] = p(gx, gy, 0);
    return { x, y: y - 46, s: sEscena };
  });
  return { cams, focus };
}

export default function World() {
  const sectionRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<SVGGElement>(null);
  const [activa, setActiva] = useState(0);
  const [pausado, setPausado] = useState(true);
  const activaRef = useRef(0);

  const reducir = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const actualizar = useCallback(() => {
    const sec = sectionRef.current;
    const sticky = stickyRef.current;
    const g = camRef.current;
    if (!sec || !sticky || !g) return;
    const W = sticky.clientWidth;
    const H = sticky.clientHeight;
    if (!W || !H) return;
    const rect = sec.getBoundingClientRect();
    const recorrido = sec.offsetHeight - H;
    const t = clamp(-rect.top / Math.max(1, recorrido));
    const n = PARADAS.length;
    const f = t * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const local = f - i;
    // Pausa en cada parada: la cámara solo se mueve en el tramo central.
    const e = reducir ? (local < 0.5 ? 0 : 1) : easeInOut(clamp((local - 0.2) / 0.6));
    const { cams, focus } = camaras(W, H);
    const a = cams[i];
    const b = cams[i + 1];
    const x = a.x + (b.x - a.x) * e;
    const y = a.y + (b.y - a.y) * e;
    const vuelo = PARADAS[i].id !== 'intro' ? 1 - 0.3 * Math.sin(Math.PI * e) : 1;
    const s = Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * e) * vuelo;
    if (!Number.isFinite(x + y + s)) return;
    g.setAttribute('transform', `translate(${(focus.x - x * s).toFixed(2)} ${(focus.y - y * s).toFixed(2)}) scale(${s.toFixed(4)})`);
    const nueva = i + (e >= 0.5 ? 1 : 0);
    if (nueva !== activaRef.current) {
      activaRef.current = nueva;
      setActiva(nueva);
    }
  }, [reducir]);

  useLayoutEffect(() => {
    actualizar();
  }, [actualizar]);

  useEffect(() => {
    let frame = 0;
    const pedir = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        actualizar();
      });
    };
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    const io = new IntersectionObserver(([en]) => setPausado(!en.isIntersecting), { rootMargin: '100px' });
    if (sectionRef.current) io.observe(sectionRef.current);
    return () => {
      window.removeEventListener('scroll', pedir);
      window.removeEventListener('resize', pedir);
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [actualizar]);

  const irA = (idx: number) => {
    const sec = sectionRef.current;
    const sticky = stickyRef.current;
    if (!sec || !sticky) return;
    const recorrido = sec.offsetHeight - sticky.clientHeight;
    const top = sec.getBoundingClientRect().top + window.scrollY + (recorrido * idx) / (PARADAS.length - 1);
    window.scrollTo({ top, behavior: reducir ? 'auto' : 'smooth' });
  };

  const parada = PARADAS[activa];

  const conectores = ORDEN.slice(0, -1).map((id, k) => {
    const [ax, ay] = GRID[id];
    const [bx, by] = GRID[ORDEN[k + 1]];
    const dx = Math.sign(bx - ax);
    const dy = Math.sign(by - ay);
    const desde: [number, number] = [ax + dx * 6, ay + dy * 6];
    const hasta: [number, number] = [bx - dx * 6, by - dy * 6];
    return { id, desde, hasta };
  });

  return (
    <section
      ref={sectionRef}
      id="soluciones"
      className={`world${pausado ? ' is-paused' : ''}`}
      style={{ height: `${PARADAS.length * 100}svh` }}
      aria-label="Tipos de proyecto"
    >
      <div ref={stickyRef} className="world-sticky">
        <svg className="world-svg" role="img" aria-label="Ilustración de un pozo, un sistema de agua potable rural, un tablero eléctrico, un campo con riego, un equipo en terreno, una oficina y un panel de datos, conectados entre sí">
          <g ref={camRef}>
            {conectores.map(({ id, desde, hasta }) => (
              <g key={id}>
                <polyline
                  points={pts([p(desde[0], desde[1], -0.2), p(hasta[0], hasta[1], -0.2)])}
                  stroke={PAL.gravel[1]}
                  strokeWidth={22}
                  strokeLinecap="round"
                />
                <polyline
                  points={pts([p(desde[0], desde[1], 0.1), p(hasta[0], hasta[1], 0.1)])}
                  stroke={PAL.brand}
                  strokeWidth={3}
                  strokeDasharray="2 10"
                  strokeLinecap="round"
                  className="w-data"
                />
              </g>
            ))}
            {ORDEN_DIBUJO.map((id) => {
              const [x, y] = p(GRID[id][0], GRID[id][1], 0);
              return (
                <g key={id} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
                  {renderScene(id)}
                </g>
              );
            })}
          </g>
        </svg>

        <div className="world-card-wrap">
          <AnimatePresence mode="wait">
            <motion.article
              key={parada.id}
              className="world-card"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: reducir ? 0.2 : 0.5, ease: EASE }}
              aria-live="polite"
            >
              <p className="caption-3 eyebrow">
                {activa > 0 && activa <= TIPOS.length ? `${String(activa).padStart(2, '0')} / ${String(TIPOS.length).padStart(2, '0')} · ` : ''}
                {parada.eyebrow}
              </p>
              <h3 className="heading-5 balance">{parada.titulo}</h3>
              <p className="body-6 pretty muted">{parada.texto}</p>
              {parada.puntos.length > 0 && (
                <ul className="world-tags">
                  {parada.puntos.map((t) => (
                    <li key={t} className="caption-4">
                      {t}
                    </li>
                  ))}
                </ul>
              )}
              {parada.para && <p className="caption-5 muted">Para: {parada.para}</p>}
              {parada.id === 'intro' && (
                <button type="button" className="btn-ghost button-sm" onClick={() => irA(1)}>
                  Empezar el recorrido <ArrowRight size={16} weight="bold" aria-hidden />
                </button>
              )}
              {parada.id === 'panel' && (
                <a href="#contacto" className="btn-primary button-md">
                  Agenda una reunión técnica <ArrowRight size={18} weight="bold" aria-hidden />
                </a>
              )}
            </motion.article>
          </AnimatePresence>
        </div>

        <nav className="world-rail" aria-label="Paradas del recorrido">
          <ol>
            {PARADAS.map((s, idx) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={idx === activa ? 'is-active' : undefined}
                  aria-current={idx === activa ? 'step' : undefined}
                  onClick={() => irA(idx)}
                >
                  <span className="rail-dot" aria-hidden />
                  <span className="rail-label caption-4">{s.nav}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="world-progress" aria-hidden>
          <span style={{ transform: `scaleX(${(activa + 1) / PARADAS.length})` }} />
        </div>
      </div>
    </section>
  );
}
