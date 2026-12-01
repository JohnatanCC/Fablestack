import { describe, it, expect, vi } from 'vitest';
import { Board, CAST_WINDUP, type Input } from '../src/board';
import { DEFAULTS } from '../src/config';
import { PIECES } from '../src/pieces';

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
    b.resolvePendingCast();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ element: 'earth', arcane: false });
    expect(b.curses.slot).toBeNull();
  });

  it('bubble blocks a received curse', () => {
    const b = new Board({ ...DEFAULTS });
    b.spells.grant({ element: 'water', arcane: false });
    b.castMagic();
    b.resolvePendingCast();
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

describe('Board: ganchos para a Sobrevivência', () => {
  it('spawnLimit para de tirar peças do saco', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnLimit = 2;
    expect(b.pileDone).toBe(false);
    for (let i = 0; i < 3000 && !b.pileDone; i++) b.step(DT, NONE);
    expect(b.spawnCount).toBe(2);
    expect(b.active).toBeNull();
    expect(b.pileDone).toBe(true);
    run(b, 300);
    expect(b.spawnCount).toBe(2);
  });

  it('sabão devolvido nasce mesmo depois do limite e segura pileDone', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnLimit = 0;
    b.curses.returnQueue.push(PIECES[0]);
    expect(b.pileDone).toBe(false);
    untilActive(b);
    expect(b.active).not.toBeNull();
    expect(b.spawnCount).toBe(0);
  });

  it('onLost é chamado para a peça ativa que cai fora da ilha', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    const got: [number, number][] = [];
    b.onLost = (x, y) => got.push([x, y]);
    b.placeTestPiece(PIECES[0], 12, 0, 5);
    b.active!.body.setGravityScale(1);
    run(b, 600);
    expect(got.length).toBe(1);
    expect(b.lost).toBe(1);
  });

  it('discardActive destrói a peça ativa sem evento nem lost', () => {
    const b = new Board({ ...DEFAULTS });
    untilActive(b);
    b.events = [];
    b.discardActive();
    expect(b.active).toBeNull();
    expect(b.lost).toBe(0);
    expect(b.events.some((e) => e.type === 'lost')).toBe(false);
  });

  it('magia de Vida chama onLifeSpell com arcane', () => {
    const b = new Board({ ...DEFAULTS });
    const got: boolean[] = [];
    b.onLifeSpell = (a) => got.push(a);
    b.spells.grant({ element: 'life', arcane: true });
    b.castMagic();
    b.resolvePendingCast();
    expect(got).toEqual([true]);
    expect(b.events.some((e) => e.type === 'cast')).toBe(true);
  });
});

describe('Board: lançamento agendado', () => {
  it('cancelar um lançamento pendente avisa a tela (castCancel); sem pendente, não avisa', () => {
    const b = new Board({ ...DEFAULTS });
    b.cancelPendingCast();
    expect(b.events.some((e) => e.type === 'castCancel')).toBe(false);
    b.spells.grant({ element: 'fire', arcane: false });
    b.castMagic();
    b.cancelPendingCast();
    expect(b.events.some((e) => e.type === 'castCancel')).toBe(true);
    expect(b.pendingCast).toBeNull();
  });

  it('castMagic agenda: emite castStart e só aplica depois de CAST_WINDUP', () => {
    const b = new Board({ ...DEFAULTS });
    b.spells.grant({ element: 'water', arcane: false });
    b.castMagic();
    expect(b.spells.slot).toBeNull();
    expect(b.events.some((e) => e.type === 'castStart')).toBe(true);
    expect(b.spells.bubbleTime).toBe(0);
    run(b, Math.ceil(CAST_WINDUP / DT) + 1);
    expect(b.spells.bubbleTime).toBeGreaterThan(0);
    expect(b.events.some((e) => e.type === 'cast')).toBe(true);
  });

  it('pedir de novo durante o atraso não lança duas vezes', () => {
    const b = new Board({ ...DEFAULTS });
    b.curses.grant({ element: 'earth', arcane: false });
    const spy = vi.fn();
    b.onCurseCast = spy;
    b.castMagic();
    b.castMagic();
    run(b, Math.ceil(CAST_WINDUP / DT) + 1);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('encantamento com a peça assentada no atraso vai para a próxima peça', () => {
    const b = new Board({ ...DEFAULTS });
    untilActive(b);
    b.spells.grant({ element: 'earth', arcane: false });
    b.castMagic();
    b.active = null; // a peça "assentou" durante o atraso
    b.resolvePendingCast();
    expect(b.spells.takeQueuedEnchant()).toBe('earth');
  });

  it('reset e cancelPendingCast descartam o pendente', () => {
    const b = new Board({ ...DEFAULTS });
    b.spells.grant({ element: 'water', arcane: false });
    b.castMagic();
    b.cancelPendingCast();
    run(b, Math.ceil(CAST_WINDUP / DT) + 1);
    expect(b.spells.bubbleTime).toBe(0);
    b.spells.grant({ element: 'water', arcane: false });
    b.castMagic();
    b.reset();
    run(b, Math.ceil(CAST_WINDUP / DT) + 1);
    expect(b.spells.bubbleTime).toBe(0);
  });
});
