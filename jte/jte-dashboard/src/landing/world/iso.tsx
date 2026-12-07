// Primitivas isométricas en SVG. Coordenadas del mundo en "unidades":
// x crece hacia abajo a la derecha, y hacia abajo a la izquierda, z hacia arriba.
import type { ReactNode, SVGProps } from 'react';

type PolyProps = Omit<SVGProps<SVGPolygonElement>, 'x' | 'y' | 'z' | 'd' | 'w' | 'h' | 'points' | 'ref'>;

export const U = 20;
const C = 0.8660254;
const S = 0.5;

export type Pt = [number, number];

export function p(x: number, y: number, z = 0): Pt {
  return [(x - y) * C * U, (x + y) * S * U - z * U];
}

export function pts(list: Pt[]): string {
  return list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');
}

export const PAL = {
  paper: '#F4F1EA',
  ink: '#16201A',
  grass: ['#D5E4BE', '#B6C99B', '#A0B486'],
  grassDeep: ['#C3DAA6', '#A5BE88', '#8FA874'],
  soil: ['#CDA67C', '#B48D65', '#9C7853'],
  gravel: ['#DCCDB2', '#C8B897', '#B5A482'],
  aquifer: ['#9FD0EE', '#6FB4E0', '#4F9ACB'],
  concrete: ['#ECE8DF', '#D3CEC3', '#BEB8AC'],
  metal: ['#E3EAEE', '#C3D0D7', '#A9B9C2'],
  steel: ['#9AA8B1', '#7E8D97', '#68767F'],
  wall: ['#F7F2E8', '#E6DCCB', '#D4C8B3'],
  roofA: ['#E08F67', '#C9744D', '#B36340'],
  roofB: ['#7FA4B8', '#668DA2', '#557A8E'],
  roofC: ['#D9B45B', '#C29C45', '#A98536'],
  leaf: ['#7DB062', '#669A4D', '#55833F'],
  trunk: '#8A6A4A',
  water: '#4FA3D9',
  waterLight: '#9FD0EE',
  brand: '#008522',
  brandLight: '#7CC48D',
  amber: '#E3A42B',
  red: '#D9534F',
  glass: ['rgba(236,246,249,0.55)', 'rgba(214,234,241,0.6)', 'rgba(196,222,232,0.65)'],
  screen: '#1F2A24',
};

type Tri = string[];

interface BoxProps {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  c: Tri;
  stroke?: string;
  opacity?: number;
  className?: string;
}

/** Prisma rectangular. c = [arriba, cara izquierda (+y), cara derecha (+x)]. */
export function Box({ x, y, z = 0, w, d, h, c, stroke, opacity, className }: BoxProps) {
  const top = [p(x, y, z + h), p(x + w, y, z + h), p(x + w, y + d, z + h), p(x, y + d, z + h)];
  const left = [p(x, y + d, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x, y + d, z + h)];
  const right = [p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d, z + h), p(x + w, y, z + h)];
  const sp = stroke ? { stroke, strokeWidth: 0.6, strokeLinejoin: 'round' as const } : {};
  return (
    <g opacity={opacity} className={className}>
      <polygon points={pts(left)} fill={c[1]} {...sp} />
      <polygon points={pts(right)} fill={c[2]} {...sp} />
      <polygon points={pts(top)} fill={c[0]} {...sp} />
    </g>
  );
}

interface CylProps {
  x: number;
  y: number;
  z?: number;
  r: number;
  h: number;
  c: Tri;
  children?: ReactNode;
}

/** Cilindro vertical. c = [tapa, cuerpo, sombra derecha]. */
export function Cylinder({ x, y, z = 0, r, h, c, children }: CylProps) {
  const [cx, by] = p(x, y, z);
  const ty = by - h * U;
  const rx = r * U * 1.2247;
  const ry = r * U * 0.7071;
  const body = `M${cx - rx},${ty} L${cx - rx},${by} A${rx},${ry} 0 0 0 ${cx + rx},${by} L${cx + rx},${ty} Z`;
  const shade = `M${cx + rx * 0.25},${ty} L${cx + rx * 0.25},${by + ry * 0.97} A${rx},${ry} 0 0 0 ${cx + rx},${by} L${cx + rx},${ty} Z`;
  return (
    <g>
      <path d={body} fill={c[1]} />
      <path d={shade} fill={c[2]} />
      {children}
      <ellipse cx={cx} cy={ty} rx={rx} ry={ry} fill={c[0]} />
    </g>
  );
}

/** Techo a dos aguas con la cumbrera a lo largo de x, sobre una caja de base (x, y, zt, w, d). */
export function GableRoof({ x, y, z, w, d, rh, c }: { x: number; y: number; z: number; w: number; d: number; rh: number; c: Tri }) {
  const o = 0.25;
  const back = [p(x - o, y - o, z), p(x + w + o, y - o, z), p(x + w + o, y + d / 2, z + rh), p(x - o, y + d / 2, z + rh)];
  const front = [p(x - o, y + d + o, z), p(x + w + o, y + d + o, z), p(x + w + o, y + d / 2, z + rh), p(x - o, y + d / 2, z + rh)];
  const gable = [p(x + w, y, z), p(x + w, y + d, z), p(x + w, y + d / 2, z + rh)];
  return (
    <g>
      <polygon points={pts(back)} fill={c[0]} />
      <polygon points={pts(gable)} fill={c[2]} />
      <polygon points={pts(front)} fill={c[1]} />
    </g>
  );
}

export function House({ x, y, w = 2.2, d = 2, h = 1.4, roof = PAL.roofA }: { x: number; y: number; w?: number; d?: number; h?: number; roof?: Tri }) {
  return (
    <g>
      <Box x={x} y={y} w={w} d={d} h={h} c={PAL.wall} />
      <FaceRectY x={x + w * 0.35} y={y + d} z={0} w={w * 0.3} h={h * 0.65} fill="#9C7853" />
      <FaceRectX x={x + w} y={y + d * 0.25} z={h * 0.35} w={d * 0.5} h={h * 0.35} fill="#BFD9E6" />
      <GableRoof x={x} y={y} z={h} w={w} d={d} rh={1} c={roof} />
    </g>
  );
}

/** Rectángulo dibujado sobre la cara +y (cara izquierda visible) de un objeto. */
export function FaceRectY({ x, y, z, w, h, ...rest }: { x: number; y: number; z: number; w: number; h: number } & PolyProps) {
  return <polygon points={pts([p(x, y, z), p(x + w, y, z), p(x + w, y, z + h), p(x, y, z + h)])} {...rest} />;
}

/** Rectángulo dibujado sobre la cara +x (cara derecha visible) de un objeto. */
export function FaceRectX({ x, y, z, w, h, ...rest }: { x: number; y: number; z: number; w: number; h: number } & PolyProps) {
  return <polygon points={pts([p(x, y, z), p(x, y + w, z), p(x, y + w, z + h), p(x, y, z + h)])} {...rest} />;
}

/** Polígono sobre el plano horizontal z. */
export function Flat({ x, y, z = 0, w, d, ...rest }: { x: number; y: number; z?: number; w: number; d: number } & PolyProps) {
  return <polygon points={pts([p(x, y, z), p(x + w, y, z), p(x + w, y + d, z), p(x, y + d, z)])} {...rest} />;
}

export function Tree({ x, y, z = 0, s = 1, c = PAL.leaf }: { x: number; y: number; z?: number; s?: number; c?: Tri }) {
  const [bx, byy] = p(x, y, z);
  const top = byy - 1.1 * U * s;
  return (
    <g>
      <ellipse cx={bx} cy={byy} rx={0.9 * U * s} ry={0.45 * U * s} fill="rgba(22,32,26,0.12)" />
      <rect x={bx - 2 * s} y={top} width={4 * s} height={1.1 * U * s} fill={PAL.trunk} />
      <circle cx={bx} cy={top - 0.55 * U * s} r={0.95 * U * s} fill={c[1]} />
      <circle cx={bx - 0.25 * U * s} cy={top - 0.8 * U * s} r={0.6 * U * s} fill={c[0]} />
    </g>
  );
}

export function Pipe({ path, z = 0.4, color = PAL.steel[1], width = 5, flow = false, flowColor = PAL.water }: { path: [number, number][]; z?: number; color?: string; width?: number; flow?: boolean; flowColor?: string }) {
  const d = pts(path.map(([x, y]) => p(x, y, z)));
  return (
    <g>
      <polyline points={d} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" />
      {flow && (
        <polyline points={d} fill="none" stroke={flowColor} strokeWidth={width * 0.45} strokeLinecap="round" className="w-flow" />
      )}
    </g>
  );
}

/** Isla de terreno con espesor. layers dibuja estratos en la cara izquierda (corte del suelo). */
export function Island({
  w = 12,
  d = 12,
  thick = 1.6,
  top = PAL.grass,
  layers,
}: {
  w?: number;
  d?: number;
  thick?: number;
  top?: Tri;
  layers?: { from: number; to: number; c: Tri }[];
}) {
  const x = -w / 2;
  const y = -d / 2;
  return (
    <g>
      <ellipse cx={0} cy={p(0, 0, -thick)[1] + 14} rx={w * U * 0.95} ry={d * U * 0.32} fill="rgba(22,32,26,0.07)" />
      <Box x={x} y={y} z={-thick} w={w} d={d} h={thick - 0.35} c={PAL.soil} />
      {layers?.map((l, i) => (
        <Box key={i} x={x} y={y} z={l.from} w={w} d={d} h={l.to - l.from} c={l.c} />
      ))}
      <Box x={x} y={y} z={-0.35} w={w} d={d} h={0.35} c={top} />
    </g>
  );
}

/** Etiqueta flotante en el espacio de pantalla, anclada a un punto del mundo. */
export function Callout({ at, text, dot, w = 112, dy = 0 }: { at: Pt; text: string; dot?: 'ok' | 'warn' | 'water'; w?: number; dy?: number }) {
  const [x, y] = at;
  const h = 24;
  const col = dot === 'warn' ? PAL.amber : dot === 'water' ? PAL.water : PAL.brand;
  return (
    <g transform={`translate(${x.toFixed(1)},${(y + dy).toFixed(1)})`}>
      <g className="w-float">
      <line x1={0} y1={0} x2={0} y2={-14} stroke={PAL.ink} strokeOpacity={0.35} strokeWidth={1} />
      <circle cx={0} cy={0} r={2.5} fill={PAL.ink} fillOpacity={0.5} />
      <g transform={`translate(${-w / 2},${-14 - h})`}>
        <rect width={w} height={h} rx={12} fill="#FFFFFF" stroke="rgba(22,32,26,0.12)" />
        {dot && <circle cx={13} cy={h / 2} r={4} fill={col} className={dot === 'ok' ? 'w-pulse' : undefined} />}
        <text x={dot ? 24 : w / 2} y={h / 2 + 4} textAnchor={dot ? 'start' : 'middle'} className="w-label">
          {text}
        </text>
      </g>
      </g>
    </g>
  );
}
