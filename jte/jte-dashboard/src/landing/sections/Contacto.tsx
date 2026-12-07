import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle, WhatsappLogo } from '@phosphor-icons/react';
import LogoJte from '../marca/LogoJte';
import { CONTACTO, PORTAL_CLIENTES, TIPOS_INSTALACION } from '../content';
import { Reveal } from './Bloques';

type Campos = { nombre: string; correo: string; tipo: string; mensaje: string };
type Errores = Partial<Record<keyof Campos | 'general', string>>;

const CORREO_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const destinoConfigurado = !CONTACTO.email.startsWith('{{');

function validar(c: Campos): Errores {
  const e: Errores = {};
  if (!c.nombre.trim()) e.nombre = 'Escriba su nombre.';
  if (!c.correo.trim()) e.correo = 'Escriba su correo.';
  else if (!CORREO_OK.test(c.correo.trim())) e.correo = 'Revise el correo, parece incompleto.';
  if (!c.tipo) e.tipo = 'Elija el tipo de instalación.';
  return e;
}

export function Contacto() {
  const [campos, setCampos] = useState<Campos>({ nombre: '', correo: '', tipo: '', mensaje: '' });
  const [errores, setErrores] = useState<Errores>({});
  const [listo, setListo] = useState(false);

  const set = (k: keyof Campos) => (v: string) => {
    setCampos((c) => ({ ...c, [k]: v }));
    if (errores[k]) setErrores((e) => ({ ...e, [k]: undefined }));
  };

  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    const e = validar(campos);
    if (!destinoConfigurado) e.general = 'El formulario todavía no tiene un correo de destino configurado.';
    setErrores(e);
    if (Object.values(e).some(Boolean)) return;
    const asunto = `Reunión técnica: ${campos.tipo}`;
    const cuerpo = `Nombre: ${campos.nombre}\nCorreo: ${campos.correo}\nInstalación: ${campos.tipo}\n\n${campos.mensaje}`;
    window.location.href = `mailto:${CONTACTO.email}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
    setListo(true);
  };

  return (
    <section id="contacto" className="section contacto" aria-labelledby="contacto-titulo">
      <div className="container contacto-grid">
        <Reveal>
          <p className="caption-3 eyebrow">Conversemos</p>
          <h2 id="contacto-titulo" className="heading-3 balance">
            Cuéntenos qué instalación quiere ver desde su celular
          </h2>
          <p className="body-3 muted pretty contacto-sub">
            En la reunión revisamos sus equipos, lo que ya transmite y lo que falta, y le proponemos qué medir primero.
          </p>
          <ul className="contacto-lista">
            {['Revisión de los equipos que ya tiene', 'Propuesta por escrito', 'Ejemplo de panel con su tipo de instalación'].map((t) => (
              <li key={t} className="body-5">
                <CheckCircle size={20} weight="fill" aria-hidden /> {t}
              </li>
            ))}
          </ul>
          {CONTACTO.whatsapp && (
            <a className="link-brand body-4" href={`https://wa.me/${CONTACTO.whatsapp}`} target="_blank" rel="noopener noreferrer">
              <WhatsappLogo size={20} weight="fill" aria-hidden /> Escríbanos por WhatsApp
            </a>
          )}
        </Reveal>

        <Reveal delay={0.1}>
          <form className="card form" onSubmit={enviar} noValidate aria-describedby={errores.general ? 'form-error' : undefined}>
            {listo ? (
              <div className="form-ok" role="status">
                <CheckCircle size={32} weight="fill" aria-hidden />
                <p className="title-2">Su correo quedó listo para enviar</p>
                <p className="body-6 muted pretty">
                  Se abrió su programa de correo con el mensaje para {CONTACTO.email}. Si no se abrió, escríbanos directamente a esa dirección.
                </p>
                <button type="button" className="btn-ghost button-sm" onClick={() => setListo(false)}>
                  Volver al formulario
                </button>
              </div>
            ) : (
              <>
                <Campo id="nombre" label="Nombre" error={errores.nombre}>
                  <input id="nombre" autoComplete="name" value={campos.nombre} onChange={(e) => set('nombre')(e.target.value)} aria-invalid={!!errores.nombre} aria-describedby={errores.nombre ? 'nombre-err' : undefined} />
                </Campo>
                <Campo id="correo" label="Correo" error={errores.correo}>
                  <input id="correo" type="email" autoComplete="email" inputMode="email" value={campos.correo} onChange={(e) => set('correo')(e.target.value)} aria-invalid={!!errores.correo} aria-describedby={errores.correo ? 'correo-err' : undefined} />
                </Campo>
                <Campo id="tipo" label="Tipo de instalación" error={errores.tipo}>
                  <select id="tipo" value={campos.tipo} onChange={(e) => set('tipo')(e.target.value)} aria-invalid={!!errores.tipo} aria-describedby={errores.tipo ? 'tipo-err' : undefined}>
                    <option value="">Elija una opción</option>
                    {TIPOS_INSTALACION.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </Campo>
                <Campo id="mensaje" label="Mensaje (opcional)">
                  <textarea id="mensaje" rows={3} value={campos.mensaje} onChange={(e) => set('mensaje')(e.target.value)} placeholder="Ejemplo: tenemos dos pozos y un estanque de 100 m³" />
                </Campo>
                {errores.general && (
                  <p id="form-error" className="field-error body-6" role="alert">
                    {errores.general}
                  </p>
                )}
                <button type="submit" className="btn-primary button-md form-submit">
                  Agenda una reunión técnica <ArrowRight size={18} weight="bold" aria-hidden />
                </button>
                <p className="caption-5 muted">Solo usamos sus datos para responderle.</p>
              </>
            )}
          </form>
        </Reveal>
      </div>
    </section>
  );
}

function Campo({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id} className="title-4">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-err`} className="field-error caption-2">
          {error}
        </p>
      )}
    </div>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <LogoJte alto={35} pulso={3.6} className="footer-logo" />
          <p className="caption-2 muted">Telemetría y software para agua, agro y gestión. Chile.</p>
        </div>
        <nav aria-label="Pie de página">
          <ul className="footer-links">
            <li>
              <a href="#soluciones" className="body-6">
                Soluciones
              </a>
            </li>
            <li>
              <a href="#como-funciona" className="body-6">
                Cómo funciona
              </a>
            </li>
            <li>
              <a href="#contacto" className="body-6">
                Contacto
              </a>
            </li>
            <li>
              <a href={PORTAL_CLIENTES} className="body-6">
                Portal de clientes
              </a>
            </li>
          </ul>
        </nav>
        <p className="caption-5 muted">© {new Date().getFullYear()} JTE Analytics</p>
      </div>
    </footer>
  );
}

// Barra fija en móvil: aparece al dejar atrás el hero y se esconde en el formulario.
export function CtaMovil() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const vistos = new Map<string, boolean>();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => vistos.set(en.target.id, en.isIntersecting));
      setVisible(!vistos.get('inicio') && !vistos.get('contacto'));
    });
    ['inicio', 'contacto'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return (
    <div className={`cta-movil${visible ? ' is-visible' : ''}`} aria-hidden={!visible}>
      <a href="#contacto" className="btn-primary button-md" tabIndex={visible ? undefined : -1}>
        Agenda una reunión técnica <ArrowRight size={18} weight="bold" aria-hidden />
      </a>
    </div>
  );
}
