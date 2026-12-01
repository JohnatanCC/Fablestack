import type { Params } from './config';
import type { Match } from './match';

export interface Cam { x: number; y: number; viewHeight: number }
export const MAX_VIEW_HEIGHT = 44;
/** espaço acima da torre mais alta, para ver a peça nascendo e o cavaleiro (fração do zoom base) */
const HEADROOM = 0.35;
/** quanto da torre mais baixa fica visível abaixo do topo dela (blocos) */
export const TRAIL_DEPTH = 8;
/** nunca precisa mostrar mais baixo que isto: a ilha e um pouco do mar */
const FLOOR_Y = -2;

/** Pure camera target; smoothing stays in main.ts. aspect = canvas width / height. */
export function cameraTarget(match: Match, aspect: number, solo: boolean, p: Params): Cam {
  if (solo) {
    const vh = p.viewHeight;
    const top = match.human.board.towerTop;
    return { x: match.islandX(match.human.index), y: Math.max(vh * 0.3, top + vh * 0.1), viewHeight: vh };
  }
  const margin = p.islandWidth / 2 + 8;
  const left = match.islandX(0) - margin;
  const right = match.islandX(match.players.length - 1) + margin;
  const span = right - left;
  const tops = match.players.map((pl) => pl.board.towerTop);
  const topMax = tops.length ? Math.max(...tops) : 0;
  const topMin = tops.length ? Math.min(...tops) : 0;
  // faixa vertical que precisa caber: do topo do líder (com folga para a peça nova) até bem abaixo
  // do topo do último colocado — assim quem ficou para trás continua vendo a própria torre
  const hi = topMax + p.viewHeight * HEADROOM;
  const lo = Math.max(FLOOR_Y, topMin - TRAIL_DEPTH);
  const want = Math.max(p.viewHeight, span / aspect, hi - lo);
  const vh = Math.min(want, MAX_VIEW_HEIGHT);
  let y: number;
  if (hi - lo > vh) {
    y = (lo + hi) / 2; // não cabe tudo nem no zoom máximo: divide a diferença
  } else {
    // segue o líder como antes, mas sem deixar a parte de baixo da faixa sair da tela
    y = Math.min(Math.max(vh * 0.3, topMax + vh * 0.1, hi - vh / 2), lo + vh / 2);
  }
  return { x: (left + right) / 2, y, viewHeight: vh };
}
