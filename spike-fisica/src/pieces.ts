/** Tipo de arte (construção) de cada peça. */
export type ArtId =
  | 'crate' | 'bridge' | 'lamp' | 'banner' | 'pillar' | 'stairsR' | 'stairsL'
  | 'watchtower' | 'cottage' | 'gate' | 'water';

export interface PieceDef {
  name: string; // código curto (usado em testes)
  label: string; // nome mostrado no painel
  art: ArtId;
  cells: [number, number][]; // células relativas ao centro da peça (y para cima)
  color: string; // cor de destaque (usada em efeitos)
  special?: boolean; // peça grande: aparece com menos frequência
}

// Construções medievais. As células definem a COLISÃO; enfeites (lampião, bandeira,
// chaminé) são só desenho e ficam numa camada por cima, sem colisão.
// Orientação de nascimento = "em pé", como a construção é lida.
const DEFS: PieceDef[] = [
  // O 2×2
  { name: 'O', label: 'Caixa', art: 'crate', color: '#9a6235', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  // T invertido: tabuleiro de 3 em cima, pilar no meio
  { name: 'T', label: 'Ponte', art: 'bridge', color: '#9a6235', cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  // L em pé: poste de 3 + braço no topo para a direita (lampião pendurado embaixo do braço, sem colisão)
  { name: 'L', label: 'Poste', art: 'lamp', color: '#f2c14e', cells: [[0, 0], [0, 1], [0, 2], [1, 2]] },
  // J em pé: poste de 3 + braço no topo para a esquerda (estandarte pendurado, sem colisão)
  { name: 'J', label: 'Estandarte', art: 'banner', color: '#c2413b', cells: [[1, 0], [1, 1], [1, 2], [0, 2]] },
  // I em pé: pilar de pedra
  { name: 'I', label: 'Pilar', art: 'pillar', color: '#8c8f99', cells: [[0, 0], [0, 1], [0, 2], [0, 3]] },
  // S: escadaria subindo para a direita
  { name: 'S', label: 'Escada', art: 'stairsR', color: '#8c8f99', cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  // Z: escadaria subindo para a esquerda
  { name: 'Z', label: 'Escada', art: 'stairsL', color: '#8c8f99', cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  // Torre 3×3: corpo 3×2 + duas ameias com um vão de 1 bloco no meio (o vão é real, encaixa peça)
  { name: 'TW', label: 'Torre', art: 'watchtower', color: '#8c8f99', special: true,
    cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [2, 2]] },
  // Casinha 3×2 (chaminé é enfeite)
  { name: 'H', label: 'Casinha', art: 'cottage', color: '#c2413b', special: true,
    cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]] },
  // Portão 3×2 com o vão do arco aberto embaixo no meio
  { name: 'G', label: 'Portão', art: 'gate', color: '#8c8f99', special: true,
    cells: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]] },
];

function center(cells: [number, number][]): [number, number][] {
  const xs = cells.map((c) => c[0]);
  const ys = cells.map((c) => c[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return cells.map(([x, y]) => [x - cx, y - cy]);
}

/** bloco único de água (feitiço Água arcano) */
export const WATER_CELL: PieceDef = { name: 'W', label: 'Água', art: 'water', cells: [[0, 0]], color: '#5fb4f0' };

export const PIECES: PieceDef[] = DEFS.map((p) => ({ ...p, cells: center(p.cells) }));

/**
 * Saco aleatório: as 7 clássicas em todo ciclo; as 3 especiais (torre, casinha, portão)
 * entram a cada dois ciclos. Embaralha cada ciclo.
 */
export class Bag {
  private queue: PieceDef[] = [];
  private cycle = 0;
  constructor(private rng: () => number = Math.random) {}
  next(): PieceDef {
    if (this.queue.length === 0) {
      const withSpecials = this.cycle++ % 2 === 1;
      this.queue = PIECES.filter((p) => !p.special || withSpecials);
      for (let i = this.queue.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
      }
    }
    return this.queue.pop()!;
  }
}

export interface Rect {
  cx: number;
  cy: number;
  hw: number; // meia largura
  hh: number; // meia altura
}

/** Junta as células em poucos retângulos (sem emendas internas que enganchem). */
export function toRects(cells: [number, number][]): Rect[] {
  // 1) sequências horizontais por linha
  const rows = new Map<number, number[]>();
  for (const [x, y] of cells) rows.set(y, [...(rows.get(y) ?? []), x]);
  let runs: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const [y, xs] of rows) {
    xs.sort((a, b) => a - b);
    let start = xs[0];
    for (let i = 1; i <= xs.length; i++) {
      if (i === xs.length || xs[i] !== xs[i - 1] + 1) {
        runs.push({ x0: start - 0.5, x1: xs[i - 1] + 0.5, y0: y - 0.5, y1: y + 0.5 });
        start = xs[i];
      }
    }
  }
  // 2) junta sequências idênticas empilhadas
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (const a of runs) {
      for (const b of runs) {
        if (a !== b && a.x0 === b.x0 && a.x1 === b.x1 && a.y1 === b.y0) {
          a.y1 = b.y1;
          runs = runs.filter((r) => r !== b);
          merged = true;
          break outer;
        }
      }
    }
  }
  return runs.map((r) => ({
    cx: (r.x0 + r.x1) / 2,
    cy: (r.y0 + r.y1) / 2,
    hw: (r.x1 - r.x0) / 2,
    hh: (r.y1 - r.y0) / 2,
  }));
}

/** Retângulo com cantos chanfrados; folgas separadas para os eixos locais x e y. */
export function bevelRect(r: Rect, insetX: number, insetY: number, bevel: number): { x: number; y: number }[] {
  const hw = r.hw - insetX;
  const hh = r.hh - insetY;
  const k = Math.min(bevel, hw * 0.5, hh * 0.5);
  if (k <= 0.001) {
    return [
      { x: r.cx - hw, y: r.cy - hh }, { x: r.cx + hw, y: r.cy - hh },
      { x: r.cx + hw, y: r.cy + hh }, { x: r.cx - hw, y: r.cy + hh },
    ];
  }
  return [
    { x: r.cx - hw + k, y: r.cy - hh }, { x: r.cx + hw - k, y: r.cy - hh },
    { x: r.cx + hw, y: r.cy - hh + k }, { x: r.cx + hw, y: r.cy + hh - k },
    { x: r.cx + hw - k, y: r.cy + hh }, { x: r.cx - hw + k, y: r.cy + hh },
    { x: r.cx - hw, y: r.cy + hh - k }, { x: r.cx - hw, y: r.cy - hh + k },
  ];
}
