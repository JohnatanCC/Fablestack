import { describe, it, expect, vi } from 'vitest';
import { Board, type Input } from '../src/board';
import { DEFAULTS } from '../src/config';

const NONE: Input = {
  moveLeft: false, moveRight: false, rotateCW: false, rotateCCW: false,
  softDrop: false, pushLeft: false, pushRight: false, cast: false,
};
const DT = 1 / 60;
const run = (b: Board, n: number) => { for (let i = 0; i < n; i++) b.step(DT, NONE); };
const untilActive = (b: Board) => { for (let i = 0; i < 300 && !b.active; i++) b.step(DT, NONE); };

describe('Board', () => {
  it('spawnPaused blocks new pieces', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    run(b, 120);
    expect(b.active).toBeNull();
  });

  it('active piece keeps falling while paused', () => {
    const b = new Board({ ...DEFAULTS });
    untilActive(b);
    expect(b.active).not.toBeNull();
    const y0 = b.active!.body.getPosition().y;
    b.spawnPaused = true;
    run(b, 30);
    expect(b.active!.body.getPosition().y).toBeLessThan(y0);
  });

  it('curse is routed through onCurseCast', () => {
    const b = new Board({ ...DEFAULTS });
    b.curses.grant({ element: 'earth', arcane: false });
    const spy = vi.fn();
    b.onCurseCast = spy;
    b.castMagic();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ element: 'earth', arcane: false });
    expect(b.curses.slot).toBeNull();
  });

  it('bubble blocks a received curse', () => {
    const b = new Board({ ...DEFAULTS });
    b.spells.grant({ element: 'water', arcane: false });
    b.castMagic();
    expect(b.receiveCurse({ element: 'earth', arcane: false })).toBe(false);
    expect(b.curses.quakeTime).toBe(0);
    expect(b.spells.bubbleTime).toBe(0);
  });

  it('received curse applies and resets held piece', () => {
    const b = new Board({ ...DEFAULTS });
    untilActive(b);
    const a = b.active!;
    a.body.setTransform({ x: 3, y: a.body.getPosition().y }, 0);
    expect(b.receiveCurse({ element: 'earth', arcane: false })).toBe(true);
    expect(b.curses.quakeTime).toBe(3);
    expect(b.active!.body.getPosition().x).toBe(b.spawnX(b.active!));
  });

  it('shatter makes placed pieces dynamic and throws them', () => {
    const b = new Board({ ...DEFAULTS });
    b.stressTower(3);
    const [first] = [...b.placed];
    first.setStatic();
    b.shatter();
    expect(first.isDynamic()).toBe(true);
    expect(b.events.some((e) => e.type === 'explode')).toBe(true);
    for (const p of b.placed) expect(p.getLinearVelocity().y).toBeGreaterThanOrEqual(4);
  });
});
