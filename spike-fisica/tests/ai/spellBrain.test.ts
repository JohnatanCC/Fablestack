import { describe, it, expect } from 'vitest';
import { Board } from '../../src/board';
import { DEFAULTS } from '../../src/config';
import type { MatchView } from '../../src/controllers';
import type { ChosenPlan } from '../../src/ai/aiController';
import { shouldCast } from '../../src/ai/spellBrain';

const never = () => 0.99;
const mk = () => new Board({ ...DEFAULTS, gemHeight: 60 });
const view = (opponents: Board[] = [], timeToSwap = 30): MatchView => ({ opponents, gemHeight: 60, timeToSwap });
const plan = (o: { tilt?: number; residual?: number; roughness?: number; support?: number } = {}): ChosenPlan =>
  ({ c: { support: o.support ?? 1 }, r: { tilt: o.tilt ?? 0, residual: o.residual ?? 0, roughness: o.roughness ?? 0 } }) as unknown as ChosenPlan;
const hold = (b: Board, element: 'air' | 'earth' | 'water' | 'fire', arcane = false) => {
  b.spells.slot = { element, arcane };
};
const withActive = (b: Board) => { b.active = {} as never; };

describe('shouldCast', () => {
  it('curse is cast immediately', () => {
    const b = mk();
    b.curses.slot = { element: 'earth', arcane: false };
    expect(shouldCast(b, view(), null, () => 0, 1)).toBe(true);
  });

  it('water waits for an opponent curse', () => {
    const b = mk();
    hold(b, 'water');
    const o = mk();
    expect(shouldCast(b, view([o]), null, never, 0)).toBe(false);
    o.curses.slot = { element: 'fire', arcane: false };
    expect(shouldCast(b, view([o]), null, never, 0)).toBe(true);
  });

  it('earth needs an active piece', () => {
    const b = mk();
    hold(b, 'earth');
    b.active = null;
    const risky = plan({ tilt: 0.5 });
    expect(shouldCast(b, view(), risky, never, 0)).toBe(false);
    withActive(b);
    expect(shouldCast(b, view(), risky, never, 0)).toBe(true);
  });

  it('air on overhang', () => {
    const b = mk();
    hold(b, 'air');
    withActive(b);
    expect(shouldCast(b, view(), plan({ support: 0.4 }), never, 0)).toBe(true);
    expect(shouldCast(b, view(), plan({ support: 1 }), never, 0)).toBe(false);
  });

  it('fire after a bad piece', () => {
    const b = mk();
    hold(b, 'fire');
    const body = b.world.createBody({ type: 'dynamic', position: { x: 0, y: 1 } });
    b.addPlaced(body);
    body.setAngle((35 * Math.PI) / 180);
    expect(shouldCast(b, view(), null, never, 0)).toBe(true);
    body.setAngle(Math.PI / 2 + 0.02);
    expect(shouldCast(b, view(), null, never, 0)).toBe(false);
  });

  it('expiry casts harmless spells', () => {
    const b = mk();
    hold(b, 'water');
    expect(shouldCast(b, view([], 2), null, never, 0)).toBe(true);
    expect(shouldCast(b, view([], 20), null, never, 0)).toBe(false);
    hold(b, 'fire');
    expect(shouldCast(b, view([], 2), null, never, 0)).toBe(false);
  });

  it('skip respects difficulty', () => {
    const b = mk();
    hold(b, 'water');
    const o = mk();
    o.curses.slot = { element: 'fire', arcane: false };
    expect(shouldCast(b, view([o]), null, () => 0, 0.5)).toBe(false);
    expect(shouldCast(b, view([o]), null, never, 0.5)).toBe(true);
  });
});
