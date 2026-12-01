import type { Board } from '../board';
import type { MatchView } from '../controllers';
import type { ChosenPlan } from './aiController';

const QUARTER = Math.PI / 2;
const FIRE_TILT = (20 * Math.PI) / 180;
const EXPIRY_WINDOW = 3;

/** ângulo (rad) entre o corpo e o quarto de volta mais próximo */
function tiltOf(angle: number): number {
  return Math.abs(angle - Math.round(angle / QUARTER) * QUARTER);
}

/** a última peça colocada que ainda está na torre e não é fixa (feitiço de terra) */
function lastLoosePiece(board: Board) {
  for (let i = board.placedOrder.length - 1; i >= 0; i--) {
    const b = board.placedOrder[i];
    if (board.placed.has(b) && !b.isStatic()) return b;
  }
  return null;
}

/**
 * Decide se a IA lança a magia guardada agora. Maldição: sempre. Feitiço: por regras de
 * situação; `rng() < skip` ignora a decisão nesta janela (dificuldade).
 */
export function shouldCast(
  board: Board, ctx: MatchView, plan: ChosenPlan | null, rng: () => number, skip: number,
): boolean {
  if (board.curses.slot) return true;
  const s = board.spells.slot;
  if (!s) return false;
  if (rng() < skip) return false;
  const hasActive = !!board.active;

  if (s.element === 'life') return true; // Vida: lança sempre
  if (s.arcane) {
    switch (s.element) {
      case 'air':
      case 'water': return true;
      case 'earth': return board.towerTop > 4;
      case 'fire': return !!plan && plan.r.roughness > 3;
    }
  }
  const expiring = ctx.timeToSwap <= EXPIRY_WINDOW;
  switch (s.element) {
    case 'earth':
      return hasActive && (!!plan && (plan.r.tilt > 0.15 || plan.r.residual > 0.3) || board.maxSpeed > 0.5
        || expiring);
    case 'air':
      return hasActive && !!plan && plan.c.support < 0.6;
    case 'water':
      return expiring || ctx.opponents.some((o) => !!o.curses.slot);
    case 'fire': {
      const b = lastLoosePiece(board);
      return !!b && tiltOf(b.getAngle()) > FIRE_TILT;
    }
  }
  return false;
}
