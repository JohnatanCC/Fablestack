import type { Params } from './config';
import type { Match } from './match';

export interface Cam { x: number; y: number; viewHeight: number }
export const MAX_VIEW_HEIGHT = 44;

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
  const want = Math.max(p.viewHeight, span / aspect, topMax - topMin + 10);
  const vh = Math.min(Math.max(want, p.viewHeight), MAX_VIEW_HEIGHT);
  return { x: (left + right) / 2, y: Math.max(vh * 0.3, topMax + vh * 0.1), viewHeight: vh };
}
