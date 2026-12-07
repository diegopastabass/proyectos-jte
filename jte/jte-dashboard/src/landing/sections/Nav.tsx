import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from '@phosphor-icons/react';
import LogoJte from '../marca/LogoJte';
import { PORTAL_CLIENTES } from '../content';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const LINKS = [
  { href: '#soluciones', label: 'Soluciones' },
  { href: '#como-funciona', label: 'Cómo funciona' },
  { href: '#preguntas', label: 'Preguntas' },
];

export default function Nav() {
  const [abierto, setAbierto] = useState(false);
  const [actual, setActual] = useState('');

  useEffect(() => {
    document.body.style.overflow = abierto ? 'hidden' : '';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [abierto]);

  // Marca en la barra la sección que se está viendo.
  useEffect(() => {
    const ids = LINKS.map((l) => l.href.slice(1));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) setActual(`#${en.target.id}`);
        });
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  return (
    <>
      <header className="nav-shell">
        <nav className="nav" aria-label="Principal">
          <a href="#inicio" className="nav-logo" aria-label="JTE Analytics, ir al inicio">
            <LogoJte alto={29} ensamble pulso={6} retraso={1.6} titulo="JTE Analytics" />
          </a>
          <ul className="nav-links">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} className={`title-4${actual === l.href ? ' is-current' : ''}`} aria-current={actual === l.href ? 'true' : undefined}>
                  {l.label}
                </a>
              </li>
            ))}
            <li>
              <a href={PORTAL_CLIENTES} className="title-4">
                Portal clientes
              </a>
            </li>
          </ul>
          <a href="#contacto" className="btn-primary button-sm nav-cta">
            Agenda una reunión
          </a>
          <button
            type="button"
            className={`nav-toggle${abierto ? ' is-open' : ''}`}
            aria-label={abierto ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={abierto}
            aria-controls="menu-movil"
            onClick={() => setAbierto((v) => !v)}
          >
            <span />
            <span />
          </button>
        </nav>
      </header>

      <AnimatePresence>
        {abierto && (
          <motion.div
            id="menu-movil"
            className="menu-movil"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
          >
            <ul>
              {[...LINKS, { href: PORTAL_CLIENTES, label: 'Portal clientes' }].map((l, i) => (
                <motion.li
                  key={l.href}
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: EASE, delay: Math.min(i * 0.06, 0.4) }}
                >
                  <a href={l.href} className="heading-5" onClick={() => setAbierto(false)}>
                    {l.label}
                  </a>
                </motion.li>
              ))}
            </ul>
            <a href="#contacto" className="btn-primary button-md" onClick={() => setAbierto(false)}>
              Agenda una reunión técnica <ArrowRight size={18} weight="bold" aria-hidden />
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
