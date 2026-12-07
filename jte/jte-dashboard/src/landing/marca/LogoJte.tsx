// Logo de JTE en SVG en línea, armado con las 8 piezas del circuito.
// Fuente: jte/marca/logo/piezas.json (esta carpeta tiene una copia; si cambia el logo, cópiala de nuevo).
// - ensamble: las piezas entran al montar, como en marca/animado/jte-ensamble.svg
// - al pasar el cursor, los nodos emiten un pulso
import { useId, type CSSProperties } from 'react';
import piezas from './piezas.json';

const ENTRADA: [keyof typeof piezas, number, number][] = [
  ['j-cuerpo', -36, 14],
  ['j-cuna', -24, -28],
  ['t-barra', 0, -36],
  ['t-franja', 0, 36],
  ['t-fuste', 0, 44],
  ['e-cuerpo', 36, 0],
  ['e-brazo-sup', 36, -18],
  ['e-brazo-medio', 44, 0],
];

export const NODOS: [number, number][] = [
  [173.64, 317.85],
  [413.56, 36.28],
];

/** Trazado completo en un solo atributo d (para usarlo dentro de otros SVG). */
export const LOGO_D = ENTRADA.map(([n]) => piezas[n]).join(' ');

interface Props {
  alto: number;
  ensamble?: boolean;
  color?: string;
  titulo?: string;
  className?: string;
}

export default function LogoJte({ alto, ensamble = false, color = 'var(--brand)', titulo = 'JTE Analytics', className }: Props) {
  const ancho = Math.round((alto * 685) / 377);
  const clip = `forma-${useId().replace(/:/g, '')}`;
  return (
    <svg
      className={`logo-jte${ensamble ? ' is-ensamble' : ''}${className ? ` ${className}` : ''}`}
      viewBox="0 0 685 377"
      width={ancho}
      height={alto}
      role="img"
      aria-label={titulo}
      style={{ color }}
      overflow="visible"
    >
      {ENTRADA.map(([n, dx, dy], i) => (
        <path
          key={n}
          className="logo-pieza"
          d={piezas[n]}
          style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${0.1 + i * 0.08}s` } as CSSProperties}
        />
      ))}
      <defs>
        <clipPath id={clip}>
          <path d={LOGO_D} />
        </clipPath>
      </defs>
      {/* Pulso de los nodos: anillo claro que recorre el logo por dentro y núcleo que se enciende. */}
      <g clipPath={`url(#${clip})`}>
        {NODOS.map(([cx, cy], i) => (
          <circle key={i} className="logo-anillo" cx={cx} cy={cy} r={19} style={{ animationDelay: `${i * 0.18}s` }} />
        ))}
      </g>
      {NODOS.map(([cx, cy], i) => (
        <circle key={i} className="logo-nucleo" cx={cx} cy={cy} r={8} style={{ animationDelay: `${i * 0.18}s` }} />
      ))}
    </svg>
  );
}
