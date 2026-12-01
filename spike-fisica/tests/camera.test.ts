import { describe, it, expect } from 'vitest';
import { DEFAULTS } from '../src/config';
import { EMPTY_INPUT, type Controller } from '../src/controllers';
import { Match, type MatchConfig } from '../src/match';
import { cameraTarget, MAX_VIEW_HEIGHT, TRAIL_DEPTH } from '../src/camera';

const DT = 1 / 60;
const idle: Controller = { poll: () => EMPTY_INPUT };
const mk = (cfg: MatchConfig) => new Match({ ...DEFAULTS }, cfg, idle, () => idle);
const race = (aiCount: 1 | 2 | 3): MatchConfig => ({ mode: 'race', aiCount, difficulty: 'normal' });
const span = (m: Match, p = DEFAULTS) =>
  m.islandX(m.players.length - 1) - m.islandX(0) + 2 * (p.islandWidth / 2 + 8);

describe('cameraTarget', () => {
  it('solo centers on the human island with base zoom', () => {
    const m = mk(race(1));
    const c = cameraTarget(m, 16 / 9, true, DEFAULTS);
    expect(c.x).toBe(m.islandX(m.human.index));
    expect(c.viewHeight).toBe(DEFAULTS.viewHeight);
  });

  it('global centers between the islands', () => {
    const m = mk(race(1));
    expect(cameraTarget(m, 16 / 9, false, DEFAULTS).x).toBe(m.islandX(1) / 2);
  });

  it('global fits all islands horizontally', () => {
    for (const n of [1, 2, 3] as const) {
      const m = mk(race(n));
      for (const a of [16 / 9, 4 / 3, 2, 1]) {
        const c = cameraTarget(m, a, false, DEFAULTS);
        expect(c.viewHeight * a >= span(m) - 1e-9 || c.viewHeight === MAX_VIEW_HEIGHT).toBe(true);
      }
    }
  });

  it('global follows the highest tower', () => {
    const m = mk(race(1));
    m.players[1].board.stressTower(6);
    for (let i = 0; i < 60; i++) m.step(DT);
    const top = m.players[1].board.towerTop;
    expect(top).toBeGreaterThan(8);
    const c = cameraTarget(m, 16 / 9, false, DEFAULTS);
    expect(c.y).toBeGreaterThanOrEqual(12 - c.viewHeight / 2 + 1);
    expect(top).toBeLessThanOrEqual(c.y + c.viewHeight / 2);
  });

  it('global keeps the trailing tower in view when the leader is far ahead', () => {
    const m = mk(race(1));
    m.players[0].board.towerTop = 7.8; // o humano ficou para trás (caso do print)
    m.players[1].board.towerTop = 22; // a IA disparou
    const c = cameraTarget(m, 16 / 9, false, DEFAULTS);
    const bottom = c.y - c.viewHeight / 2;
    const top = c.y + c.viewHeight / 2;
    expect(bottom).toBeLessThanOrEqual(7.8 - TRAIL_DEPTH + 1e-9); // vê bem a torre de quem está atrás
    expect(top).toBeGreaterThanOrEqual(22 + 4); // e ainda vê a peça nova do líder
  });

  it('global shows the island bases while the trailing tower is short', () => {
    const m = mk(race(2));
    m.players[0].board.towerTop = 3;
    m.players[2].board.towerTop = 25;
    const c = cameraTarget(m, 16 / 9, false, DEFAULTS);
    expect(c.y - c.viewHeight / 2).toBeLessThanOrEqual(0);
  });

  it('global stays tight when towers are close together', () => {
    const m = mk(race(1));
    m.players[0].board.towerTop = 20;
    m.players[1].board.towerTop = 21;
    const c = cameraTarget(m, 16 / 9, false, DEFAULTS);
    expect(c.viewHeight).toBeLessThan(30); // não afasta à toa
    expect(c.y - c.viewHeight / 2).toBeGreaterThan(5); // nem fica preso mostrando a ilha
  });

  it('zoom never exceeds the max', () => {
    const c = cameraTarget(mk(race(3)), 1, false, DEFAULTS);
    expect(c.viewHeight).toBeLessThanOrEqual(MAX_VIEW_HEIGHT);
  });
});
