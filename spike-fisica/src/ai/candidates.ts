import type { Body } from 'planck';
import type { Board } from '../board';
import type { PieceDef } from '../pieces';

export interface Candidate {
  x: number;
  rot: number;
  /** altura do centro da peça ao pousar */
  landY: number;
  /** fração (0..1) das células de baixo apoiadas na superfície */
  support: number;
  /** nota geométrica barata (maior = melhor) */
  probe: number;
}

export const SUPPORT_TOL = 0.15;
const RAY_BOTTOM = -2;

type Cell = [number, number];

/** gira as células rot·90° (anti-horário) */
export function rotateCells(cells: Cell[], rot: number): Cell[] {
  let out = cells;
  for (let i = 0; i < rot; i++) out = out.map(([x, y]) => [-y, x] as Cell);
  return out;
}

function shapeKey(cells: Cell[]): string {
  const mx = Math.min(...cells.map((c) => c[0]));
  const my = Math.min(...cells.map((c) => c[1]));
  return cells
    .map(([x, y]) => `${Math.round((x - mx) * 2)},${Math.round((y - my) * 2)}`)
    .sort()
    .join(';');
}

/** rotações distintas (simetrias eliminadas pelo conjunto de células) */
function distinctRotations(def: PieceDef): { rot: number; cells: Cell[] }[] {
  const seen = new Set<string>();
  const out: { rot: number; cells: Cell[] }[] = [];
  for (let rot = 0; rot < 4; rot++) {
    const cells = rotateCells(def.cells, rot);
    const key = shapeKey(cells);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ rot, cells });
  }
  return out;
}

/** a célula mais baixa de cada coluna: [dx, cy] */
export function bottomCells(cells: Cell[]): Cell[] {
  const cols = new Map<string, Cell>();
  for (const c of cells) {
    const k = c[0].toFixed(3);
    const cur = cols.get(k);
    if (!cur || c[1] < cur[1]) cols.set(k, c);
  }
  return [...cols.values()];
}

function rayStartY(board: Board): number {
  let hi = board.towerTop;
  for (const b of board.placed) {
    for (let f = b.getFixtureList(); f; f = f.getNext()) hi = Math.max(hi, f.getAABB(0).upperBound.y);
  }
  return hi + 6;
}

/** altura da superfície mais alta sob x (ignora a peça controlada), ou null se não houver */
function surfaceAt(board: Board, x: number, fromY: number, ignore: Body | null): number | null {
  const active = board.active?.body ?? null;
  let best: number | null = null;
  board.world.rayCast({ x, y: fromY }, { x, y: RAY_BOTTOM }, (fixture, point, _n, fraction) => {
    if (fixture.isSensor() || (active && fixture.getBody() === active) || (ignore && fixture.getBody() === ignore)) return -1;
    best = point.y;
    return fraction;
  });
  return best;
}

const COLUMN_OFFSETS = [-0.4, 0, 0.4];

/** superfície mais alta sob a coluna: 3 raios (centro e ±0,4), pega a maior altura */
export function columnSurface(board: Board, x: number, fromY: number, ignore: Body | null = null): number | null {
  let hi: number | null = null;
  for (const o of COLUMN_OFFSETS) {
    const s = surfaceAt(board, x + o, fromY, ignore);
    if (s !== null && (hi === null || s > hi)) hi = s;
  }
  return hi;
}

export function listCandidates(board: Board, def: PieceDef): Candidate[] {
  const { islandWidth, moveStep } = board.p;
  const lim = islandWidth / 2 + 3;
  const fromY = rayStartY(board);
  const out: Candidate[] = [];
  for (const { rot, cells } of distinctRotations(def)) {
    const bottoms = bottomCells(cells);
    const xs = new Set<number>();
    for (let k = -Math.ceil(lim / moveStep); k <= Math.ceil(lim / moveStep); k++) {
      const x = board.gridX(def, rot, k * moveStep);
      if (Math.abs(x) <= lim + 1e-6) xs.add(Math.round(x * 1000) / 1000);
    }
    for (const x of [...xs].sort((a, b) => a - b)) {
      const surf = bottoms.map(([dx]) => columnSurface(board, x + dx, fromY));
      // centro da peça quando a célula mais "pendurada" toca a superfície mais alta
      let landY = -Infinity;
      bottoms.forEach(([, cy], i) => {
        const s = surf[i];
        if (s !== null) landY = Math.max(landY, s - (cy - 0.5));
      });
      if (landY === -Infinity) landY = 0.5 - Math.min(...bottoms.map((b) => b[1])); // sobre o mar: só cai
      let supported = 0;
      bottoms.forEach(([, cy], i) => {
        const s = surf[i];
        if (s !== null && Math.abs(landY + cy - 0.5 - s) <= SUPPORT_TOL) supported++;
      });
      const support = supported / bottoms.length;
      const probe = 2 * support - 0.6 * (landY - board.towerTop) - (support === 0 ? 100 : 0);
      out.push({ x, rot, landY, support, probe });
    }
  }
  return out;
}

export function topCandidates(board: Board, def: PieceDef, n: number): Candidate[] {
  return listCandidates(board, def).sort((a, b) => b.probe - a.probe).slice(0, n);
}
