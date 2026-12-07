// Red de pistas "Trazado vivo" (jte/marca/piezas/filosofia-trazado-vivo.md), portada de
// jte/marca/piezas/generar_piezas.py: grilla fija, giros de 45°, sin cruces, separación
// mínima de una celda y un nodo con hueco en cada extremo. Determinista por semilla.

export type Celda = [number, number];
export type TipoPista = 'suave' | 'fuerte' | 'agua';
export interface Pista {
  celdas: Celda[];
  tipo: TipoPista;
}

const DIRS: Celda[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/** PRNG mulberry32: misma semilla, misma red. */
function azar(semilla: number) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generarRed(
  cols: number,
  filas: number,
  semilla: number,
  densidad: (c: number, f: number) => number,
  hilo?: { inicio: Celda; rumbo: number },
): Pista[] {
  const rnd = azar(semilla);
  const ocupado = new Uint8Array(cols * filas);
  const idx = (c: number, f: number) => f * cols + c;
  const pistas: Pista[] = [];

  const libre = (c: number, f: number, propias: Set<number>) => {
    if (c < 0 || f < 0 || c >= cols || f >= filas) return false;
    for (let dc = -1; dc <= 1; dc++) {
      for (let df = -1; df <= 1; df++) {
        const x = c + dc;
        const y = f + df;
        if (x < 0 || y < 0 || x >= cols || y >= filas) continue;
        const k = idx(x, y);
        if (ocupado[k] && !propias.has(k)) return false;
      }
    }
    return true;
  };

  const cruzaDiagonal = (a: Celda, b: Celda) =>
    a[0] !== b[0] && a[1] !== b[1] && ocupado[idx(b[0], a[1])] === 1 && ocupado[idx(a[0], b[1])] === 1;

  const desvio = (k: number, rumbo: number) => Math.min((k - rumbo + 8) % 8, (rumbo - k + 8) % 8);

  const caminar = (inicio: Celda, dir: number, largo: number, giro = 0.16, rumbo?: number) => {
    const camino: Celda[] = [inicio];
    let d = dir;
    for (let paso = 0; paso < largo; paso++) {
      let opciones = [d];
      if (rnd() < giro) {
        opciones = rnd() < 0.5 ? [(d + 1) % 8, (d + 7) % 8, d] : [(d + 7) % 8, d, (d + 1) % 8];
      }
      if (rumbo !== undefined) {
        // Serpentea, pero nunca se aleja más de 45° del rumbo y tiende a volver a él.
        if (d !== rumbo && rnd() < 0.3) opciones.unshift(rumbo);
        opciones = opciones.filter((k) => desvio(k, rumbo) <= 1);
        if (!opciones.length) opciones = [rumbo];
      }
      const actual = camino[camino.length - 1];
      const propias = new Set(camino.slice(-2).map(([c, f]) => idx(c, f)));
      let avanzo = false;
      for (const nd of [...opciones, (d + 1) % 8, (d + 7) % 8]) {
        if (rumbo !== undefined && desvio(nd, rumbo) > 1) continue;
        const sig: Celda = [actual[0] + DIRS[nd][0], actual[1] + DIRS[nd][1]];
        if (libre(sig[0], sig[1], propias) && !cruzaDiagonal(actual, sig)) {
          camino.push(sig);
          d = nd;
          avanzo = true;
          break;
        }
      }
      if (!avanzo) break;
    }
    return camino;
  };

  const agregar = (celdas: Celda[], tipo: TipoPista) => {
    for (const [c, f] of celdas) ocupado[idx(c, f)] = 1;
    pistas.push({ celdas, tipo });
  };

  if (hilo) {
    const camino = caminar(hilo.inicio, hilo.rumbo, Math.max(cols, filas) + 20, 0.22, hilo.rumbo);
    if (camino.length > 8) agregar(camino, 'agua');
  }

  const intentos = cols * filas * 1.6;
  const dirsInicio = [0, 0, 2, 4, 6, 1, 3, 5, 7];
  for (let i = 0; i < intentos; i++) {
    const c = Math.floor(rnd() * cols);
    const f = Math.floor(rnd() * filas);
    if (rnd() > densidad(c, f) || !libre(c, f, new Set())) continue;
    const d = dirsInicio[Math.floor(rnd() * dirsInicio.length)];
    const camino = caminar([c, f], d, 5 + Math.floor(rnd() * 30));
    if (camino.length >= 4) agregar(camino, rnd() < 0.1 ? 'fuerte' : 'suave');
  }
  return pistas;
}
