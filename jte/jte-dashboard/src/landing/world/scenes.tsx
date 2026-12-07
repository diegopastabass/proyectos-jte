// Escenas del mundo: una isla por tipo de proyecto. Cada escena se dibuja en
// coordenadas locales (isla de -6 a 6 en x e y) y World.tsx la ubica en la grilla.
import type { SceneId } from '../content';
import { LOGO_D } from '../marca/LogoJte';
import {
  Box,
  Callout,
  Cylinder,
  FaceRectX,
  FaceRectY,
  Flat,
  GableRoof,
  House,
  Island,
  PAL,
  Pipe,
  Tree,
  U,
  p,
  pts,
} from './iso';

function Signal({ x, y, z }: { x: number; y: number; z: number }) {
  const [cx, cy] = p(x, y, z);
  return (
    <g fill="none" stroke={PAL.brand} strokeWidth={2} strokeLinecap="round">
      {[10, 18, 26].map((r, i) => (
        <path
          key={r}
          d={`M${cx - r * 0.7},${cy - r * 0.7} A${r},${r} 0 0 1 ${cx + r * 0.7},${cy - r * 0.7}`}
          className="w-wave"
          style={{ animationDelay: `${i * 0.35}s` }}
        />
      ))}
    </g>
  );
}

function Antenna({ x, y, h = 5 }: { x: number; y: number; h?: number }) {
  return (
    <g>
      <Box x={x - 0.5} y={y - 0.4} w={1} d={0.8} h={1.1} c={PAL.concrete} />
      <FaceRectY x={x - 0.3} y={y + 0.4} z={0.5} w={0.25} h={0.15} fill={PAL.brand} className="w-blink" />
      <Box x={x - 0.08} y={y - 0.08} z={1.1} w={0.16} d={0.16} h={h} c={PAL.steel} />
      <Signal x={x} y={y} z={h + 1.3} />
    </g>
  );
}

/* ---------- 1. Pozos y reporte DGA ---------- */
function ScenePozos() {
  const capaY = 6;
  const pozoX = -2.2;
  return (
    <g>
      <Island
        thick={3.4}
        layers={[
          { from: -3.4, to: -2.1, c: PAL.aquifer },
          { from: -2.1, to: -1.1, c: PAL.gravel },
        ]}
      />
      {/* corte: tubería del pozo bajando al acuífero y nivel freático */}
      <polyline
        points={pts([p(pozoX, capaY, -0.35), p(pozoX, capaY, -3.1)])}
        stroke={PAL.steel[2]}
        strokeWidth={6}
      />
      <polyline points={pts([p(pozoX, capaY, -3.1), p(pozoX, capaY, -2.8)])} stroke={PAL.ink} strokeWidth={8} />
      <polyline
        points={pts([p(-6, capaY, -2.25), p(6, capaY, -2.25)])}
        stroke="#FFFFFF"
        strokeWidth={1.5}
        strokeDasharray="5 5"
        className="w-dash"
      />
      <Tree x={-4.8} y={-4.6} s={1.1} />
      <Tree x={-5} y={-1.6} s={0.8} />
      <Box x={-1} y={-4.6} w={4.2} d={3} h={2.4} c={PAL.wall} />
      <FaceRectY x={0.2} y={-1.6} z={0} w={1} h={1.6} fill="#9C7853" />
      <GableRoof x={-1} y={-4.6} z={2.4} w={4.2} d={3} rh={1.1} c={PAL.roofB} />
      <Antenna x={4.3} y={-3.2} />
      {/* cabezal del pozo, cañería y caudalímetro */}
      <Flat x={pozoX - 1} y={capaY - 2.6} w={2} d={2} fill={PAL.concrete[1]} />
      <Pipe path={[[pozoX, 4.4], [2, 4.4], [2, 1.2], [6.2, 1.2]]} z={0.55} flow />
      <Cylinder x={pozoX} y={4.4} r={0.55} h={1.1} c={PAL.steel} />
      <Box x={0.1} y={3.9} z={0.1} w={1.1} d={1} h={1} c={PAL.metal} />
      <circle cx={p(0.65, 4.9, 0.6)[0]} cy={p(0.65, 4.9, 0.6)[1]} r={5} fill="#FFFFFF" stroke={PAL.ink} strokeWidth={1} />
      <Tree x={4.6} y={4.6} s={0.9} />
      <Callout at={p(0.65, 4.4, 1.3)} text="Caudal 12,4 L/s" dot="water" w={118} />
      <Callout at={p(2.4, 6, -2.25)} dy={-4} text="Nivel freático 23,6 m" w={142} />
      <Callout at={p(4.3, -3.2, 7.4)} text="Envío DGA recibido" dot="ok" w={140} />
    </g>
  );
}

/* ---------- 2. APR / SSR ---------- */
function Phone({ at }: { at: [number, number] }) {
  const [x, y] = at;
  return (
    <g transform={`translate(${x},${y})`}>
      <g className="w-float">
      <rect x={-26} y={-92} width={52} height={92} rx={10} fill={PAL.ink} />
      <rect x={-22} y={-86} width={44} height={80} rx={6} fill="#ECF3EE" />
      <g className="w-pop">
        <rect x={-19} y={-66} width={38} height={28} rx={6} fill="#25D366" />
        <rect x={-14} y={-60} width={22} height={3} rx={1.5} fill="#FFFFFF" />
        <rect x={-14} y={-53} width={28} height={3} rx={1.5} fill="#FFFFFF" fillOpacity={0.8} />
        <rect x={-14} y={-46} width={16} height={3} rx={1.5} fill="#FFFFFF" fillOpacity={0.8} />
      </g>
      <rect x={-19} y={-32} width={30} height={14} rx={5} fill="#FFFFFF" />
      </g>
    </g>
  );
}

function SceneApr() {
  const tx = -2.2;
  const ty = -2.4;
  const legZ = 4;
  const tank = { r: 1.7, h: 2.6 };
  const [lx, lyBottom] = p(tx, ty, legZ);
  const rx = tank.r * U * 1.2247;
  const winTop = lyBottom - tank.h * U + 10;
  const winH = tank.h * U - 12;
  return (
    <g>
      <Island />
      <Flat x={-1} y={-1} w={7} d={1} fill={PAL.gravel[0]} />
      <Flat x={1} y={-1} w={1} d={7} fill={PAL.gravel[0]} />
      <Tree x={-5} y={-5} s={1} />
      <Tree x={-5.2} y={4.8} s={0.9} />
      <Tree x={5} y={-5} s={0.8} />
      {/* torre y estanque elevado */}
      {[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([dx, dy]) => (
        <Box key={`${dx}${dy}`} x={tx + dx * 1.05 - 0.13} y={ty + dy * 1.05 - 0.13} w={0.26} d={0.26} h={legZ} c={PAL.steel} />
      ))}
      <Box x={tx - 1.4} y={ty - 1.4} z={legZ - 0.2} w={2.8} d={2.8} h={0.2} c={PAL.steel} />
      <polyline points={pts([p(tx + 0.5, ty + 1.1, legZ), p(tx + 0.5, ty + 1.1, 0.4)])} stroke={PAL.steel[1]} strokeWidth={5} />
      <Cylinder x={tx} y={ty} z={legZ} r={tank.r} h={tank.h} c={PAL.metal}>
        <g>
          <rect x={lx - rx * 0.55} y={winTop} width={9} height={winH} rx={4} fill="#FFFFFF" fillOpacity={0.85} />
          <rect
            x={lx - rx * 0.55 + 2}
            y={winTop + 2}
            width={5}
            height={winH - 4}
            rx={2.5}
            fill={PAL.water}
            className="w-level"
          />
        </g>
      </Cylinder>
      <Pipe path={[[tx + 0.5, ty + 1.1], [tx + 0.5, -0.5], [6.2, -0.5]]} flow />
      <Pipe path={[[1.5, -0.5], [1.5, 2.2]]} flow width={4} />
      <House x={2.6} y={-4.4} roof={PAL.roofA} />
      <House x={-4.2} y={1.6} roof={PAL.roofC} />
      <House x={2.4} y={2.2} roof={PAL.roofB} />
      <House x={-1.2} y={3.4} w={2} d={1.8} roof={PAL.roofA} />
      <Callout at={p(tx, ty, legZ + tank.h + 0.2)} text="Estanque 78 %" dot="water" w={112} />
      <Phone at={p(5.5, -1.2, 5.2)} />
    </g>
  );
}

/* ---------- 3. Tableros eléctricos y bombas ---------- */
function SceneTableros() {
  const cx = -3.2;
  const cy = -2.6;
  const face = cy + 1.1;
  return (
    <g>
      <Island top={PAL.grass} />
      <Box x={-5.2} y={-4.8} z={0} w={9.6} d={7.4} h={0.25} c={PAL.concrete} />
      {/* poste y alimentación */}
      <Box x={-5.6} y={-5.6} w={0.24} d={0.24} h={6.2} c={['#B08A63', '#9C7853', '#86664A']} />
      <Box x={-6.3} y={-5.6} z={5.6} w={1.6} d={0.2} h={0.2} c={['#B08A63', '#9C7853', '#86664A']} />
      <polyline
        points={pts([p(-5.5, -5.5, 5.8), p(-4.6, -4, 4.4), p(cx + 0.5, cy, 3.9)])}
        fill="none"
        stroke={PAL.ink}
        strokeOpacity={0.55}
        strokeWidth={1.4}
      />
      {/* tablero principal con medidores animados */}
      <Box x={cx} y={cy} z={0.25} w={3.2} d={1.1} h={3.8} c={['#F1F3F4', '#DDE2E5', '#C5CCD1']} />
      <FaceRectY x={cx + 0.2} y={face} z={0.45} w={2.8} h={3.4} fill="#E8ECEE" stroke="#B8C1C7" strokeWidth={0.8} />
      <FaceRectY x={cx + 0.45} y={face} z={2.9} w={1.3} h={0.65} fill={PAL.screen} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <FaceRectY x={cx + 0.5 + i * 0.75} y={face} z={0.8} w={0.4} h={1.7} fill="#CBD3D8" />
          <FaceRectY
            x={cx + 0.5 + i * 0.75}
            y={face}
            z={0.8}
            w={0.4}
            h={1.7}
            fill={i === 2 ? PAL.amber : PAL.brand}
            className="w-bar"
            style={{ animationDelay: `${i * 0.4}s` }}
          />
        </g>
      ))}
      {[PAL.brand, PAL.brand, PAL.amber].map((col, i) => {
        const [lx, ly] = p(cx + 2.05 + i * 0.32, face, 3.2);
        return <circle key={i} cx={lx} cy={ly} r={3} fill={col} className={i === 2 ? 'w-blink' : undefined} />;
      })}
      <Box x={cx + 3.5} y={cy + 0.2} z={0.25} w={1.3} d={0.9} h={2.4} c={['#F1F3F4', '#DDE2E5', '#C5CCD1']} />
      {/* bandeja de cables hacia la bomba */}
      <Pipe path={[[cx + 1.6, cy + 1.2], [cx + 1.6, 0.8], [0.6, 0.8]]} z={0.3} color={PAL.ink} width={2.5} />
      {/* grupo motor bomba */}
      <Box x={0.4} y={-0.4} z={0.25} w={3.4} d={1.6} h={0.4} c={PAL.steel} />
      <Box x={0.7} y={-0.2} z={0.65} w={1.6} d={1.2} h={1.2} c={['#5F8FB0', '#4C7A99', '#3E6782']} />
      <Cylinder x={3} y={0.4} z={0.65} r={0.55} h={1.4} c={['#5F8FB0', '#4C7A99', '#3E6782']} />
      <Pipe path={[[3, 0.4], [3, 3.5], [6.2, 3.5]]} z={1.6} flow />
      <Pipe path={[[3, 0.4], [3, -3.4], [6.2, -3.4]]} z={0.7} />
      <Tree x={-5} y={4.4} s={0.9} />
      <Tree x={4.8} y={5} s={1} />
      <Callout at={p(cx + 1.6, cy, 4.2)} text="Desbalance 2,1 %" dot="warn" w={130} />
      <Callout at={p(1.9, 0.4, 2.2)} text="Salud bomba 92/100" dot="ok" w={144} />
    </g>
  );
}

/* ---------- 4. Riego, viñas e invernaderos ---------- */
function SceneAgro() {
  const rows = [0, 1, 2, 3, 4, 5, 6];
  return (
    <g>
      <Island top={PAL.grassDeep} />
      {/* sectores de riego */}
      <Flat x={-5.6} y={-5.6} w={6} d={3.6} fill="#BCD69B" />
      <Flat x={-5.6} y={-2} w={6} d={3.6} fill="#A9CDB5" />
      <Flat x={-5.6} y={1.6} w={6} d={4} fill="#C6D9A0" />
      {rows.map((i) => (
        <g key={i}>
          <Box x={-5.3} y={-5.2 + i * 1.5} z={0} w={5.4} d={0.32} h={0.85} c={PAL.leaf} />
        </g>
      ))}
      {/* aspersores del sector 2, que está regando */}
      {[
        [-4, -0.3],
        [-1.5, -0.3],
      ].map(([sx, sy], i) => {
        const [x, y] = p(sx, sy, 0.1);
        return (
          <g key={i}>
            <ellipse cx={x} cy={y} rx={26} ry={15} fill="none" stroke={PAL.water} strokeWidth={2} className="w-ring" style={{ animationDelay: `${i * 0.6}s` }} />
            <ellipse cx={x} cy={y} rx={26} ry={15} fill="none" stroke={PAL.water} strokeWidth={2} className="w-ring" style={{ animationDelay: `${i * 0.6 + 1}s` }} />
          </g>
        );
      })}
      {/* invernadero */}
      <g>
        {[0, 1, 2].map((i) => (
          <Box key={i} x={1.6} y={-3.4 + i * 1.4} z={0} w={3.6} d={0.5} h={0.5} c={PAL.leaf} />
        ))}
        <Box x={1.2} y={-4.2} w={4.4} d={4.6} h={1.8} c={PAL.glass} stroke="rgba(255,255,255,0.9)" />
        <GableRoof x={1.2} y={-4.2} z={1.8} w={4.4} d={4.6} rh={1.4} c={PAL.glass} />
      </g>
      {/* sensor de clima */}
      <Box x={3.3} y={2.6} w={0.14} d={0.14} h={2.6} c={PAL.steel} />
      <Box x={3} y={2.4} z={2.6} w={0.7} d={0.5} h={0.5} c={['#FFFFFF', '#E6ECEF', '#CED7DC']} />
      <Signal x={3.35} y={2.65} z={3.6} />
      {/* válvulas */}
      <Pipe path={[[0.8, -6.2], [0.8, 5.4]]} z={0.3} flow />
      {[-3.8, -0.2, 3.6].map((vy, i) => (
        <Box key={i} x={0.5} y={vy - 0.3} z={0.1} w={0.6} d={0.6} h={0.6} c={i === 1 ? ['#9FD0EE', '#6FB4E0', '#4F9ACB'] : PAL.steel} />
      ))}
      <Tree x={4.9} y={5} s={0.9} />
      <Callout at={p(-2.7, -0.2, 1.2)} text="Sector 2 regando" dot="water" w={128} />
      <Callout at={p(3.4, -1.9, 3.4)} text="VPD 1,1 kPa" dot="ok" w={104} />
    </g>
  );
}

/* ---------- 5. Gestión en terreno ---------- */
function Technician({ x, y }: { x: number; y: number }) {
  const [cx, cy] = p(x, y, 0);
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={10} ry={5} fill="rgba(22,32,26,0.15)" />
      <rect x={cx - 5} y={cy - 16} width={4} height={16} rx={2} fill="#3B4A55" />
      <rect x={cx + 1} y={cy - 16} width={4} height={16} rx={2} fill="#3B4A55" />
      <rect x={cx - 8} y={cy - 34} width={16} height={20} rx={6} fill="#F08A24" />
      <rect x={cx - 8} y={cy - 26} width={16} height={3} fill="#F7E3A1" />
      <circle cx={cx} cy={cy - 41} r={6.5} fill="#E2B48C" />
      <path d={`M${cx - 8},${cy - 43} A8,7 0 0 1 ${cx + 8},${cy - 43} Z`} fill="#F7C531" />
    </g>
  );
}

function Tablet({ at }: { at: [number, number] }) {
  const [x, y] = at;
  return (
    <g transform={`translate(${x},${y}) rotate(-6)`}>
      <g className="w-float">
      <rect x={-46} y={-118} width={92} height={118} rx={10} fill={PAL.ink} />
      <rect x={-40} y={-112} width={80} height={106} rx={5} fill="#FFFFFF" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={-32} y={-102 + i * 17} width={10} height={10} rx={2} fill={i < 3 ? PAL.brand : '#E3E7E5'} />
          {i < 3 && <path d={`M${-30},${-97 + i * 17} l3,3 l5,-6`} stroke="#FFFFFF" strokeWidth={1.6} fill="none" />}
          <rect x={-16} y={-99 + i * 17} width={i % 2 ? 34 : 46} height={4} rx={2} fill="#CED6D1" />
        </g>
      ))}
      <path d="M-30,-22 c6,-10 10,8 16,-2 s10,-8 14,0 s8,4 12,-4" stroke={PAL.ink} strokeWidth={1.6} fill="none" className="w-sign" />
      <rect x={-32} y={-14} width={64} height={1} fill="#CED6D1" />
      </g>
    </g>
  );
}

function SceneTerreno() {
  return (
    <g>
      <Island />
      <Flat x={-6} y={-0.6} w={12} d={2.6} fill={PAL.gravel[0]} />
      <Tree x={-5} y={-5} s={1.1} />
      <Tree x={4.8} y={4.8} s={0.9} />
      <Tree x={-5.2} y={4.6} s={0.8} />
      <Box x={-4.4} y={-4.6} w={3.4} d={2.8} h={2.2} c={PAL.wall} />
      <FaceRectY x={-3.4} y={-1.8} z={0} w={1.2} h={1.6} fill={PAL.steel[1]} />
      <GableRoof x={-4.4} y={-4.6} z={2.2} w={3.4} d={2.8} rh={0.9} c={PAL.roofC} />
      {/* camioneta */}
      <g>
        {[
          [0.6, 1.95],
          [3.4, 1.95],
        ].map(([wx, wy], i) => {
          const [x, y] = p(wx, wy, 0.35);
          return <ellipse key={i} cx={x} cy={y} rx={7} ry={8} fill={PAL.ink} />;
        })}
        <Box x={0} y={0} z={0.35} w={2.4} d={1.9} h={0.8} c={['#FFFFFF', '#E3E7EA', '#C9D0D5']} />
        <Box x={2.4} y={0} z={0.35} w={1.8} d={1.9} h={1.5} c={['#FFFFFF', '#E3E7EA', '#C9D0D5']} />
        <FaceRectY x={2.6} y={1.9} z={1.15} w={1.1} h={0.55} fill="#9CC4D8" />
        <FaceRectX x={4.2} y={0.2} z={1.15} w={1.5} h={0.55} fill="#9CC4D8" />
        <FaceRectY x={0.3} y={1.9} z={0.6} w={1.6} h={0.25} fill={PAL.brand} />
        <Box x={0.3} y={0.3} z={1.15} w={1.2} d={0.8} h={0.5} c={['#E3A42B', '#C98E1F', '#B07C18']} />
      </g>
      <Box x={-0.6} y={3.6} w={0.5} d={0.5} h={0.7} c={['#F08A24', '#D9761A', '#BF6612']} />
      <Technician x={-1.6} y={3} />
      <Tablet at={p(-2.4, 2.4, 6.6)} />
      <Callout at={p(-2.7, -3.2, 3.3)} text="Mantención firmada" dot="ok" w={140} />
    </g>
  );
}

/* ---------- 6. Conciliación bancaria ---------- */
function DocCard({ x, y, title, color, delay }: { x: number; y: number; title: string; color: string; delay: string }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <g className="w-float" style={{ animationDelay: delay }}>
        <rect x={0} y={0} width={96} height={66} rx={8} fill="#FFFFFF" stroke="rgba(22,32,26,0.12)" />
        <rect x={10} y={10} width={30} height={6} rx={3} fill={color} />
        <text x={46} y={16} className="w-label-sm">
          {title}
        </text>
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect x={10} y={26 + i * 12} width={46} height={4} rx={2} fill="#D7DDD9" />
            <rect x={66} y={26 + i * 12} width={20} height={4} rx={2} fill="#AEB8B2" />
          </g>
        ))}
      </g>
    </g>
  );
}

function SceneFinanzas() {
  const bx = -4;
  const by = -4.4;
  const w = 4.6;
  const d = 3.8;
  const h = 5.2;
  return (
    <g>
      <Island />
      <Flat x={-5} y={0.2} w={10} d={1.4} fill={PAL.concrete[0]} />
      <Tree x={4.8} y={-4.8} s={1} />
      <Tree x={-5.2} y={4.8} s={0.9} />
      <Tree x={4.6} y={4.6} s={0.8} />
      <Box x={bx} y={by} w={w} d={d} h={h} c={['#E9EEF0', '#D2DBDF', '#BCC7CC']} />
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2].map((c) => (
          <FaceRectY key={`l${r}${c}`} x={bx + 0.4 + c * 1.4} y={by + d} z={0.6 + r * 1.15} w={0.9} h={0.7} fill="#8FB9CF" />
        )),
      )}
      {[0, 1, 2, 3].map((r) =>
        [0, 1].map((c) => (
          <FaceRectX key={`r${r}${c}`} x={bx + w} y={by + 0.45 + c * 1.6} z={0.6 + r * 1.15} w={1.1} h={0.7} fill="#7FA9C0" />
        )),
      )}
      <Box x={bx + 1} y={by + 0.8} z={h} w={1.4} d={1.2} h={0.6} c={PAL.concrete} />
      {/* banca y monedas */}
      <Box x={1.2} y={2.6} w={2} d={0.5} h={0.4} c={['#B08A63', '#9C7853', '#86664A']} />
      {[0, 1, 2].map((i) => (
        <Cylinder key={i} x={3.6 + (i % 2) * 0.9} y={0.6 + i * 0.5} z={0} r={0.45} h={0.3 + i * 0.25} c={['#F2CF63', '#D9B045', '#C09634']} />
      ))}
      <DocCard x={p(1.2, -2.6, 5)[0] - 20} y={p(1.2, -2.6, 5)[1] - 40} title="Cartola" color={PAL.water} delay="0s" />
      <DocCard x={p(1.2, -2.6, 5)[0] + 60} y={p(1.2, -2.6, 5)[1] + 22} title="SII" color={PAL.amber} delay="0.8s" />
      <g transform={`translate(${p(1.2, -2.6, 5)[0] + 64},${p(1.2, -2.6, 5)[1] + 12})`}>
        <circle r={13} fill={PAL.brand} className="w-pop" />
        <path d="M-6,0 l4,4 l8,-8" stroke="#FFFFFF" strokeWidth={2.4} fill="none" strokeLinecap="round" />
      </g>
    </g>
  );
}

/* ---------- 7. Panel central ---------- */
function ScenePanel() {
  const sx = -3.2;
  const sy = -1.6;
  const sw = 6.4;
  const sh = 3.8;
  const z0 = 1.6;
  const face = sy + 0.35;
  // gráfico sobre la pantalla
  const serie = [0.2, 0.45, 0.35, 0.7, 0.55, 0.8, 0.65, 0.9];
  const chart = serie.map((v, i) => p(sx + 0.6 + i * 0.42, face, z0 + 0.5 + v * 1.4));
  return (
    <g>
      <Island top={PAL.grass} />
      <Flat x={-4} y={-3} w={8} d={6} fill={PAL.concrete[0]} />
      <Tree x={-5} y={-5} s={1} />
      <Tree x={5} y={-4.8} s={0.9} />
      <Tree x={-5} y={4.8} s={0.9} />
      <Tree x={4.8} y={4.6} s={1.1} />
      <Box x={-0.4} y={sy - 0.2} w={0.8} d={0.6} h={z0} c={PAL.steel} />
      <Box x={-1.4} y={sy - 0.6} w={2.8} d={1.4} h={0.2} c={PAL.steel} />
      <Box x={sx} y={sy} z={z0} w={sw} d={0.35} h={sh} c={[PAL.ink, '#2C3832', '#24302A']} />
      <FaceRectY x={sx + 0.2} y={face} z={z0 + 0.2} w={sw - 0.4} h={sh - 0.4} fill="#F7FAF8" />
      <FaceRectY x={sx + 0.2} y={face} z={z0 + sh - 0.75} w={sw - 0.4} h={0.55} fill="#E6EFE9" />
      <polyline points={pts(chart)} fill="none" stroke={PAL.brand} strokeWidth={2.5} strokeLinejoin="round" className="w-draw" />
      {[0.5, 0.8, 0.35, 0.65].map((v, i) => (
        <FaceRectY key={i} x={sx + 4.2 + i * 0.45} y={face} z={z0 + 0.5} w={0.3} h={v * 1.6} fill={i === 1 ? PAL.water : PAL.brandLight} />
      ))}
      {(() => {
        const [lx, ly] = p(sx + 0.45, face, z0 + sh - 0.28);
        return (
          <g transform={`translate(${lx.toFixed(1)},${ly.toFixed(1)}) skewY(30)`}>
            <path d={LOGO_D} fill={PAL.brand} transform="translate(0 -11) scale(0.032)" />
          </g>
        );
      })()}
      <Callout at={p(sx + sw, sy, z0 + sh + 0.3)} text="Datos al día, hace 1 min" dot="ok" w={170} />
    </g>
  );
}

export function renderScene(id: SceneId) {
  switch (id) {
    case 'pozos':
      return <ScenePozos />;
    case 'apr':
      return <SceneApr />;
    case 'tableros':
      return <SceneTableros />;
    case 'agro':
      return <SceneAgro />;
    case 'terreno':
      return <SceneTerreno />;
    case 'finanzas':
      return <SceneFinanzas />;
    case 'panel':
      return <ScenePanel />;
    default:
      return null;
  }
}
