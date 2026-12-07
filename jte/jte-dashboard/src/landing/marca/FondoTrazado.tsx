// Fondo "Trazado vivo": red de pistas de circuito muy tenue detrás de toda la página.
// En los márgenes (lo que queda vacío en pantallas grandes) la red es densa; en la columna
// de contenido casi desaparece. Con mouse, un foco sigue al cursor y deja ver la misma red
// con más tinta.
//
// Rendimiento: la red se dibuja una vez en dos canvas (base y encendida). El foco es una
// ventana circular que se mueve con transform, y adentro el canvas encendido se mueve al
// revés: solo compositor, sin repintar en cada movimiento.
import { useEffect, useRef } from 'react';
import { generarRed, type Pista, type TipoPista } from './red';

const VERDE = '0, 133, 34';
const AGUA = '79, 163, 217';
const COLUMNA = 1200; // ancho del contenido (.container)
const RADIO_FOCO = 260;

type Tinta = Record<TipoPista, number>;
const TINTA_BASE: Tinta = { suave: 0.09, fuerte: 0.18, agua: 0.26 };
const TINTA_FOCO: Tinta = { suave: 0.42, fuerte: 0.85, agua: 0.9 };

function dibujar(canvas: HTMLCanvasElement, pistas: Pista[], paso: number, ancho: number, alto: number, dpr: number, tinta: Tinta) {
  canvas.width = Math.round(ancho * dpr);
  canvas.height = Math.round(alto * dpr);
  canvas.style.width = `${ancho}px`;
  canvas.style.height = `${alto}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, ancho, alto);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const xy = (c: number) => c * paso + paso / 2;
  const grosor: Record<TipoPista, number> = { suave: 1.6, fuerte: 2, agua: 2.6 };

  for (const tipo of ['suave', 'fuerte', 'agua'] as TipoPista[]) {
    const color = `rgba(${tipo === 'agua' ? AGUA : VERDE}, ${tinta[tipo]})`;
    const lista = pistas.filter((p) => p.tipo === tipo);
    ctx.strokeStyle = color;
    ctx.lineWidth = grosor[tipo];
    ctx.beginPath();
    for (const { celdas } of lista) {
      celdas.forEach(([c, f], i) => (i ? ctx.lineTo(xy(c), xy(f)) : ctx.moveTo(xy(c), xy(f))));
    }
    ctx.stroke();
    // Nodos: círculo lleno con el hueco recortado de verdad (destination-out).
    const r = grosor[tipo] * 1.7;
    const extremos = lista.flatMap(({ celdas }) => [celdas[0], celdas[celdas.length - 1]]);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [c, f] of extremos) {
      ctx.moveTo(xy(c) + r, xy(f));
      ctx.arc(xy(c), xy(f), r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    for (const [c, f] of extremos) {
      ctx.moveTo(xy(c) + r * 0.45, xy(f));
      ctx.arc(xy(c), xy(f), r * 0.45, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
}

export default function FondoTrazado() {
  const baseRef = useRef<HTMLCanvasElement>(null);
  const focoRef = useRef<HTMLDivElement>(null);
  const luzRef = useRef<HTMLCanvasElement>(null);

  // Generar y dibujar la red; se rehace solo cuando cambia el ancho o crece el alto.
  useEffect(() => {
    let ultimo = { ancho: 0, alto: 0 };
    let espera = 0;
    const construir = () => {
      const ancho = window.innerWidth;
      const alto = Math.max(window.innerHeight, ultimo.alto);
      if (ancho === ultimo.ancho && alto <= ultimo.alto) return;
      ultimo = { ancho, alto: alto + 160 };
      const movil = ancho < 768;
      const paso = movil ? 18 : 16;
      const cols = Math.ceil(ancho / paso);
      const filas = Math.ceil(ultimo.alto / paso);
      const centro = ancho / 2;
      const media = Math.min(COLUMNA, ancho) / 2 - 40;
      const densidad = (c: number) => {
        if (movil) return 0.22;
        const fuera = Math.abs(c * paso + paso / 2 - centro) - media;
        if (fuera <= 0) return 0.14;
        return Math.min(0.95, 0.14 + (fuera / 180) * 0.81);
      };
      const margen = (ancho - COLUMNA) / 2;
      const colHilo = margen > 96 ? Math.floor(margen / 2 / paso) : 2;
      const pistas = generarRed(cols, filas, 2026, densidad, { inicio: [colHilo, 0], rumbo: 2 });
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (baseRef.current) dibujar(baseRef.current, pistas, paso, ancho, ultimo.alto, dpr, TINTA_BASE);
      if (luzRef.current) dibujar(luzRef.current, pistas, paso, ancho, ultimo.alto, dpr, TINTA_FOCO);
    };
    construir();
    const alCambiar = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(construir, 180);
    };
    window.addEventListener('resize', alCambiar);
    return () => {
      window.removeEventListener('resize', alCambiar);
      window.clearTimeout(espera);
    };
  }, []);

  // Foco que sigue al mouse con un leve retraso (curva de marca aproximada con interpolación).
  useEffect(() => {
    const conMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const foco = focoRef.current;
    const luz = luzRef.current;
    if (!conMouse || !foco || !luz) return;
    const reducir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const meta = { x: -1000, y: -1000 };
    const pos = { x: -1000, y: -1000 };
    let frame = 0;
    const aplicar = () => {
      const x = pos.x - RADIO_FOCO;
      const y = pos.y - RADIO_FOCO;
      foco.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      luz.style.transform = `translate3d(${-x}px, ${-y}px, 0)`;
    };
    const paso = () => {
      const k = reducir ? 1 : 0.16;
      pos.x += (meta.x - pos.x) * k;
      pos.y += (meta.y - pos.y) * k;
      aplicar();
      frame = Math.abs(meta.x - pos.x) + Math.abs(meta.y - pos.y) > 0.5 ? requestAnimationFrame(paso) : 0;
    };
    const mover = (e: PointerEvent) => {
      if (pos.x < -900) {
        pos.x = e.clientX;
        pos.y = e.clientY;
      }
      meta.x = e.clientX;
      meta.y = e.clientY;
      foco.classList.add('is-visible');
      if (!frame) frame = requestAnimationFrame(paso);
    };
    const salir = () => foco.classList.remove('is-visible');
    window.addEventListener('pointermove', mover, { passive: true });
    document.documentElement.addEventListener('pointerleave', salir);
    return () => {
      window.removeEventListener('pointermove', mover);
      document.documentElement.removeEventListener('pointerleave', salir);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="fondo-trazado" aria-hidden>
      <canvas ref={baseRef} />
      <div ref={focoRef} className="fondo-foco" style={{ width: RADIO_FOCO * 2, height: RADIO_FOCO * 2 }}>
        <canvas ref={luzRef} />
      </div>
    </div>
  );
}
