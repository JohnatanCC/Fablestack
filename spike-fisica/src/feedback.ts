import type { Body } from 'planck';
import type { Board, PieceData } from './board';
import { bottomCells, columnSurface, rotateCells, SUPPORT_TOL } from './ai/candidates';

export const PERFECT_DELAY = 1; // s depois de soltar
const PERFECT_SPEED = 0.06;
const PERFECT_ANGLE = (2 * Math.PI) / 180;
const QUARTER = Math.PI / 2;

/** peça parada, a ≤2° de um quarto de volta e com todas as colunas de baixo apoiadas */
export function isPerfect(board: Board, body: Body): boolean {
  const data = body.getUserData() as PieceData | null;
  if (!data || data.kind !== 'piece') return false;
  const v = body.getLinearVelocity();
  if (Math.hypot(v.x, v.y) + Math.abs(body.getAngularVelocity()) * 0.5 >= PERFECT_SPEED) return false;
  const turns = Math.round(body.getAngle() / QUARTER);
  if (Math.abs(body.getAngle() - turns * QUARTER) > PERFECT_ANGLE) return false;
  const pos = body.getPosition();
  const cells = rotateCells(data.def.cells, ((turns % 4) + 4) % 4);
  for (const [dx, cy] of bottomCells(cells)) {
    const bottom = pos.y + cy - 0.5;
    const s = columnSurface(board, pos.x + dx, bottom + 0.05, body);
    if (s === null || bottom - s > SUPPORT_TOL) return false;
  }
  return true;
}

/** anuncia recordes: só a partir de minHeight e a cada step blocos acima do último anunciado */
export class RecordTracker {
  private last: number;
  constructor(private minHeight = 4, private step = 1) {
    this.last = minHeight - step;
  }
  update(top: number): boolean {
    if (top < this.minHeight || top < this.last + this.step - 1e-9) return false;
    this.last = top;
    return true;
  }
  reset() {
    this.last = this.minHeight - this.step;
  }
}

export interface FloatText {
  text: string;
  x: number; // mundo
  y: number;
  life: number;
  max: number;
  color: string;
}

export class FloatTexts {
  items: FloatText[] = [];
  add(text: string, x: number, y: number, color: string, max = 1.4) {
    if (this.items.length >= 6) this.items.shift();
    this.items.push({ text, x, y, life: max, max, color });
  }
  update(dt: number) {
    for (const t of this.items) t.life -= dt;
    this.items = this.items.filter((t) => t.life > 0);
  }
  clear() { this.items = []; }
}
