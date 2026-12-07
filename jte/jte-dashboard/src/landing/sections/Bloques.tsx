import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BellRinging,
  CalendarCheck,
  CaretDown,
  CheckCircle,
  CloudArrowUp,
  FileXls,
  FlowArrow,
  PaperPlaneTilt,
  Plugs,
  WarningCircle,
} from '@phosphor-icons/react';
import { ScadaCompleto } from '../scada/Diagramas';
import { CIFRAS, FUNCIONES, PASOS, PORTAL_CLIENTES, PREGUNTAS, PROBLEMAS, TAGLINE } from '../content';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: 0.7, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

/* Problema → solución (PAS) */
export function Problemas() {
  return (
    <section className="section" aria-labelledby="problemas-titulo">
      <div className="container">
        <Reveal>
          <p className="caption-3 eyebrow">Por qué medir</p>
          <h2 id="problemas-titulo" className="heading-3 balance section-title">
            Lo que hoy se resuelve con llamadas y planillas
          </h2>
        </Reveal>
        <div className="grid-3">
          {PROBLEMAS.map((x, i) => (
            <Reveal key={x.dolor} delay={i * 0.08}>
              <article className="card problem">
                <p className="problem-pain body-4">
                  <WarningCircle size={20} weight="duotone" aria-hidden /> {x.dolor}
                </p>
                <p className="problem-fix body-6 pretty">
                  <CheckCircle size={20} weight="fill" aria-hidden /> {x.solucion}
                </p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* Frase destacada que se ilumina palabra por palabra */
export function Tagline() {
  const ref = useRef<HTMLParagraphElement>(null);
  const palabras = TAGLINE.split(' ');
  const [encendidas, setEncendidas] = useState(0);

  useEffect(() => {
    const reducir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducir) {
      setEncendidas(palabras.length);
      return;
    }
    let frame = 0;
    const calcular = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const linea = window.innerHeight * 0.62;
      const spans = el.querySelectorAll('span');
      let n = 0;
      spans.forEach((s) => {
        if (s.getBoundingClientRect().top < linea) n += 1;
      });
      // Dentro de una misma línea se encienden de izquierda a derecha según el avance.
      const r = el.getBoundingClientRect();
      const avance = Math.min(1, Math.max(0, (linea - r.top) / Math.max(1, r.height)));
      setEncendidas(Math.min(n, Math.round(avance * palabras.length)));
    };
    const pedir = () => {
      if (!frame) frame = requestAnimationFrame(calcular);
    };
    calcular();
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    return () => {
      window.removeEventListener('scroll', pedir);
      window.removeEventListener('resize', pedir);
      cancelAnimationFrame(frame);
    };
  }, [palabras.length]);

  return (
    <section className="section tagline" aria-label="Nuestra propuesta">
      <div className="container">
        <p ref={ref} className="heading-2 tagline-text balance">
          {palabras.map((w, i) => (
            <span key={i} className={i < encendidas ? 'on' : undefined}>
              {w}{' '}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}

/* Cómo funciona */
const ICONOS_PASO = [Plugs, CloudArrowUp, BellRinging];

export function Pasos() {
  return (
    <section id="como-funciona" className="section" aria-labelledby="pasos-titulo">
      <div className="container">
        <Reveal>
          <p className="caption-3 eyebrow">Cómo funciona</p>
          <h2 id="pasos-titulo" className="heading-3 balance section-title">
            De su equipo en terreno a su celular, en tres pasos
          </h2>
        </Reveal>
        <ol className="grid-3 steps">
          {PASOS.map((s, i) => {
            const Icono = ICONOS_PASO[i];
            return (
              <Reveal key={s.titulo} delay={i * 0.08}>
                <li className="card step">
                  <span className="step-num mono-sm" aria-hidden>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <Icono size={28} weight="duotone" aria-hidden className="step-icon" />
                  <h3 className="heading-6">{s.titulo}</h3>
                  <p className="body-6 muted pretty">{s.texto}</p>
                </li>
              </Reveal>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/* Funciones en grilla bento */
const ICONOS_FUNCION = [FlowArrow, BellRinging, PaperPlaneTilt, FileXls, CalendarCheck];

export function Funciones() {
  return (
    <section className="section" aria-labelledby="funciones-titulo">
      <div className="container">
        <Reveal>
          <p className="caption-3 eyebrow">Lo que trae cada panel</p>
          <h2 id="funciones-titulo" className="heading-3 balance section-title">
            Herramientas que ya usan nuestros clientes todos los días
          </h2>
        </Reveal>
        <div className="bento">
          {FUNCIONES.map((f, i) => {
            const Icono = ICONOS_FUNCION[i];
            return (
              <Reveal key={f.titulo} delay={i * 0.06} className={f.destacado ? 'bento-big' : undefined}>
                <article className="card bento-card">
                  {f.destacado ? <div className="bento-scada"><ScadaCompleto /></div> : <Icono size={28} weight="duotone" aria-hidden className="step-icon" />}
                  <h3 className="title-1">{f.titulo}</h3>
                  <p className="body-6 muted pretty">{f.texto}</p>
                </article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* Cifras (prueba) */
export function Cifras() {
  return (
    <section className="section cifras" aria-label="JTE en cifras">
      <div className="container">
        <ul className="cifras-grid">
          {CIFRAS.map((c, i) => (
            <Reveal key={c.etiqueta} delay={i * 0.06}>
              <li>
                <p className="cifra mono-xl">{c.valor}</p>
                <p className="body-6 muted pretty">{c.etiqueta}</p>
              </li>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* Preguntas frecuentes */
export function Preguntas() {
  const [abierta, setAbierta] = useState<number | null>(0);
  return (
    <section id="preguntas" className="section" aria-labelledby="faq-titulo">
      <div className="container faq-wrap">
        <Reveal>
          <p className="caption-3 eyebrow">Preguntas frecuentes</p>
          <h2 id="faq-titulo" className="heading-3 balance section-title">
            Lo que nos preguntan antes de partir
          </h2>
        </Reveal>
        <div className="faq">
          {PREGUNTAS.map((q, i) => {
            const open = abierta === i;
            return (
              <div key={q.p} className={`faq-item${open ? ' is-open' : ''}`}>
                <h3 className="title-2">
                  <button type="button" aria-expanded={open} aria-controls={`faq-${i}`} id={`faq-b-${i}`} onClick={() => setAbierta(open ? null : i)}>
                    <span>{q.p}</span>
                    <CaretDown size={20} aria-hidden className="faq-caret" />
                  </button>
                </h3>
                <div id={`faq-${i}`} role="region" aria-labelledby={`faq-b-${i}`} className="faq-panel" hidden={!open}>
                  <p className="body-6 muted pretty">
                    {q.r}{' '}
                    {i === PREGUNTAS.length - 1 && (
                      <a href={PORTAL_CLIENTES} className="link-brand">
                        Ir al portal de clientes <ArrowRight size={14} aria-hidden />
                      </a>
                    )}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
